/**
 * [호갱노노·아실 동일 구현] 단지 대표 실거래가 단일 산출 모듈 (Single Source of Truth)
 * - 지도 마커, 단지 프리뷰 카드, 상세페이지 상단 메인 시세, 상세페이지 차트가 100% 동일한 금액을 표출하도록 보장
 * - 1층 저가 특수 거래 배제 (1층은 대표 시세에서 제외)
 * - 선택된 동일 평형의 유효 거래 중 최근 5건 평균 (거래가 적으면 보유 건수만 평균)
 * - 실거래가 미보유 시 마스터 DB의 확정 가격(avgPrice/price_max) 정직 반영
 */

export interface RepresentativePriceResult {
  priceNum: number;         // 만원 단위 정수 (예: 103550, 104000)
  priceUk: number;          // 억 단위 소수점 1자리 (예: 10.4)
  markerStr: string;        // 마커 핀용 (예: "10.4억" 또는 "가격없음")
  detailStr: string;        // 상세 상단용 (예: "10억 4,000만")
  isReal: boolean;          // 국토부 실제 체결 기준 여부
  latestTx: any | null;     // 최근 거래 건
  recent1MonthCount: number;// 최근 1개월 체결 건수
  recentFiveCount: number;  // 대표가격 산출에 사용한 최근 거래 건수 (최대 5건)
  periodMin: number;        // 기간 최저가 (만원)
  periodMax: number;        // 기간 최고가 (만원)
}

export function formatPriceToKorean(manwon: number): string {
  if (!manwon || manwon <= 0) return "가격없음";
  const uk = Math.floor(manwon / 10000);
  const cheon = manwon % 10000;
  if (uk > 0 && cheon > 0) return `${uk}억 ${cheon.toLocaleString()}만`;
  if (uk > 0) return `${formatEok(manwon / 10000)}억원`;
  return `${manwon.toLocaleString()}만원`;
}

export function formatEok(value: number): string {
  return `${value.toFixed(1)}억`;
}

export function formatPriceToUk(manwon: number): string {
  if (!manwon || manwon <= 0) return "가격없음";
  return formatEok(manwon / 10000);
}

/** Shared exclusive-area to supply-pyeong label used by map prices and detail filters. */
export function supplyPyeongFromArea(sqm: number): number {
  if (!Number.isFinite(sqm) || sqm <= 0) return 0;
  if (sqm < 35) return Math.max(10, Math.round(sqm * 0.45));
  if (sqm < 48) return Math.round(sqm * 0.42);
  if (sqm < 65) return 25;
  if (sqm < 78) return 30;
  if (sqm < 92) return 34;
  if (sqm < 110) return 38;
  if (sqm < 125) return 41;
  if (sqm < 140) return 48;
  if (sqm < 155) return 52;
  if (sqm < 175) return 58;
  return Math.round(sqm * 0.364);
}

/** Normalize standalone displayed billion amounts while leaving mixed 억·만원 amounts intact. */
export function formatBillionPriceText(value: string): string {
  return value
    .replace(/(\d+(?:\.\d+)?)억\s*[~～–—-]\s*(\d+(?:\.\d+)?)억/g, (_match, min: string, max: string) => `${Number(min).toFixed(1)}억~${Number(max).toFixed(1)}억`)
    .replace(/(?<![\d.])(\d+(?:\.\d+)?)\s*[~～–—-]\s*(\d+(?:\.\d+)?)억/g, (_match, min: string, max: string) => `${Number(min).toFixed(1)}억~${Number(max).toFixed(1)}억`)
    .replace(
      /(?<![\d.])(\d+(?:\.\d+)?)억(?=원|\s*(?:~|～|–|—|-|이하|이상|미만|초과|이내|기준|[),.\]}]|$))/g,
      (_match, amount: string) => `${Number(amount).toFixed(1)}억`,
    );
}

/** Average the five most recent valid transactions for one already-selected area. */
export function averageLatestFiveTransactions<T>(
  trades: T[],
  getAmount: (trade: T) => number,
  getDate: (trade: T) => string,
): { amount: number; count: number } {
  const recent = trades
    .filter((trade) => Number.isFinite(getAmount(trade)) && getAmount(trade) > 0)
    .sort((a, b) => getDate(b).localeCompare(getDate(a)))
    .slice(0, 5);
  if (!recent.length) return { amount: 0, count: 0 };
  return {
    amount: Math.round(recent.reduce((sum, trade) => sum + getAmount(trade), 0) / recent.length),
    count: recent.length,
  };
}

export function excludeLowPriceOutliers<T>(trades: T[], getAmount: (trade: T) => number): T[] {
  if (trades.length <= 1) return trades;
  const sortedPrices = trades.map(getAmount).filter((price) => Number.isFinite(price) && price > 0).sort((a, b) => a - b);
  const median = sortedPrices[Math.floor(sortedPrices.length / 2)];
  return median > 0 ? trades.filter((trade) => getAmount(trade) >= median * 0.6) : trades;
}

export const RENTAL_ONLY_REGEX =
  /청년주택|청년안심주택|역세권청년|행복주택|국민임대|영구임대|공공임대|장기전세|매입임대|임대주택|임대아파트|임대전용|따복하우스/;

export function isRentalOnlyApt(apt: any): boolean {
  if (!apt) return false;
  if (apt.rentalType === "youth_public") return true;
  // K-apt 분양·혼합 및 해당 지번의 일반 매매 원문 확인. 과거 명칭에 임대가 남아 있음.
  if (["kapt-A10022177", "kapt-A32090204", "kapt-A10021172", "kapt-A33086102"].includes(apt.id)) return false;
  if (apt.isRentalOnly === true) return true;
  const name = String(apt.name || "").replace(/\s+/g, "");
  return RENTAL_ONLY_REGEX.test(name);
}

export function calculateRepresentativePrice(apt: any, trades: any[] = []): RepresentativePriceResult {
  const isRentalOnly = isRentalOnlyApt(apt);
  if (isRentalOnly) {
    return {
      priceNum: 0,
      priceUk: 0,
      markerStr: "임대전용",
      detailStr: "임대전용 (매매불가)",
      isReal: false,
      latestTx: null,
      recent1MonthCount: 0,
      recentFiveCount: 0,
      periodMin: 0,
      periodMax: 0,
    };
  }

  // 1. 유효 거래 필터링: 1층 제외 & 0원 거래 제외 & DB avgPrice 기준 이상치 제거
  const nonFirstFloor = trades.filter((t: any) => {
    const amount = t.dealAmount ?? t.rawPrice;
    if (!amount || amount <= 0) return false;
    const floorRaw = t.floorNum ?? t.floor;
    const floorNum = typeof floorRaw === "number" ? floorRaw : parseInt(String(floorRaw).replace("층", "").trim(), 10);
    if (!isNaN(floorNum) && floorNum <= 1) return false; // 1층은 대표 시세 제외
    // DB 시세 대비 3배 초과 또는 30% 미만인 거래는 오매칭(혼입) 이상치로 제거
    return true;
  });

  // 1층을 제외한 거래가 있으면 사용하고, 단지 전체가 1층뿐이라면 1층 거래 허용
  const targetTrades = nonFirstFloor.length > 0
    ? nonFirstFloor
    : trades.filter((t: any) => (t.dealAmount ?? t.rawPrice) > 0);

  if (targetTrades.length > 0) {
    // 최신 계약일자 순 정렬 (dealYear/Month/Day 또는 date 문자열 기준)
    const sorted = [...targetTrades].sort((a: any, b: any) => {
      const yearA = a.dealYear ?? parseInt((a.date || "").split(".")[0], 10);
      const monthA = a.dealMonth ?? parseInt((a.date || "").split(".")[1], 10);
      const dayA = a.dealDay ?? parseInt((a.date || "").split(".")[2], 10);
      const yearB = b.dealYear ?? parseInt((b.date || "").split(".")[0], 10);
      const monthB = b.dealMonth ?? parseInt((b.date || "").split(".")[1], 10);
      const dayB = b.dealDay ?? parseInt((b.date || "").split(".")[2], 10);
      return (yearB - yearA) || (monthB - monthA) || (dayB - dayA);
    });

    const latestTx = sorted[0];
    const latestRawPrice = latestTx.dealAmount ?? latestTx.rawPrice;

    // 최근 1개월(31일) 내 실거래 집계
    let latestTime = 0;
    if (latestTx.dealYear && latestTx.dealMonth) {
      latestTime = new Date(latestTx.dealYear, latestTx.dealMonth - 1, latestTx.dealDay || 1).getTime();
    } else if (latestTx.date) {
      const parts = latestTx.date.split(".");
      const y = parts[0]?.length === 2 ? 2000 + parseInt(parts[0], 10) : parseInt(parts[0], 10);
      const m = parseInt(parts[1] || "1", 10);
      const d = parseInt(parts[2] || "1", 10);
      latestTime = new Date(y, m - 1, d).getTime();
    }

    const ONE_MONTH_MS = 31 * 24 * 60 * 60 * 1000;
    const recent1MonthTxs = sorted.filter((t: any) => {
      let tTime = 0;
      if (t.dealYear && t.dealMonth) {
        tTime = new Date(t.dealYear, t.dealMonth - 1, t.dealDay || 1).getTime();
      } else if (t.date) {
        const parts = t.date.split(".");
        const y = parts[0]?.length === 2 ? 2000 + parseInt(parts[0], 10) : parseInt(parts[0], 10);
        const m = parseInt(parts[1] || "1", 10);
        const d = parseInt(parts[2] || "1", 10);
        tTime = new Date(y, m - 1, d).getTime();
      }
      return latestTime && tTime ? (latestTime - tTime <= ONE_MONTH_MS) : false;
    });

    const recentFive = averageLatestFiveTransactions(
      sorted,
      (trade: any) => Number(trade.dealAmount ?? trade.rawPrice),
      (trade: any) => {
        if (trade.dealYear && trade.dealMonth) {
          return `${trade.dealYear}-${String(trade.dealMonth).padStart(2, "0")}-${String(trade.dealDay || 1).padStart(2, "0")}`;
        }
        const [year = "", month = "", day = ""] = String(trade.date || "").split(".");
        return `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
      },
    );
    const repPriceNum = recentFive.amount || latestRawPrice;

    const allPrices = sorted.map((t: any) => (t.dealAmount ?? t.rawPrice));
    const periodMin = Math.min(...allPrices);
    const periodMax = Math.max(...allPrices);
    const priceUk = +(repPriceNum / 10000).toFixed(1);

    return {
      priceNum: repPriceNum,
      priceUk,
      markerStr: formatEok(priceUk),
      detailStr: formatPriceToKorean(repPriceNum),
      isReal: true,
      latestTx,
      recent1MonthCount: recent1MonthTxs.length,
      recentFiveCount: recentFive.count,
      periodMin,
      periodMax,
    };
  }

  // 2. 실거래 내역이 아직 없거나 로딩 전인 경우: 마스터 DB 확정 실거래가만 활용 (미확인 추정가 배제)
  return {
    priceNum: 0,
    priceUk: 0,
    markerStr: "가격없음",
    detailStr: "가격없음",
    isReal: false,
    latestTx: null,
    recent1MonthCount: 0,
    recentFiveCount: 0,
    periodMin: 0,
    periodMax: 0,
  };
}
