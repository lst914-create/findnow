/** 매매 대표가격은 동일 면적군의 1층 제외 최근 1개월(31일) 계약 평균이다. */
export interface RepresentativePriceResult {
  priceNum: number;         // 만원 단위 정수 (예: 103550, 104000)
  priceUk: number;          // 억 단위 소수점 1자리 (예: 10.4)
  markerStr: string;        // 마커 핀용 (예: "10.4억" 또는 "가격없음")
  detailStr: string;        // 상세 상단용 (예: "10억 4,000만")
  isReal: boolean;          // 국토부 실제 체결 기준 여부
  latestTx: any | null;     // 최근 거래 건
  recent1MonthCount: number;// 최근 1개월 체결 건수
  periodMin: number;        // 기간 최저가 (만원)
  periodMax: number;        // 기간 최고가 (만원)
}

export function formatPriceToKorean(manwon: number): string {
  if (!manwon || manwon <= 0) return "가격없음";
  // Averages can be fractional; show whole 만원.
  const rounded = Math.round(manwon);
  const uk = Math.floor(rounded / 10000);
  const cheon = rounded % 10000;
  if (uk > 0 && cheon > 0) return `${uk}억 ${cheon.toLocaleString()}만`;
  // Exactly N억 (e.g. 150000 → "15억원"). formatEok already appends 억, so don't reuse it here.
  if (uk > 0) return `${uk}억원`;
  return `${rounded.toLocaleString()}만원`;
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
export function representativeAreaRows<T>(rows: T[], targetAreaSqm: number, area: (row: T) => number): T[] {
  let candidates = rows;
  if (targetAreaSqm > 0 && candidates.length) {
    const areaTolerance = Math.max(2.5, targetAreaSqm * 0.06);
    const sameArea = candidates.filter((row) => Math.abs(area(row) - targetAreaSqm) <= areaTolerance);
    // 단지 자료의 면적이 기본값(84㎡)이거나 거의 거래되지 않는 평형이면(예: 236건 중 7건) 대표로 쓰지 않는다
    if (sameArea.length >= candidates.length * 0.1 && sameArea.length) candidates = sameArea;
    else {
      const closestArea = Math.min(...candidates.map((row) => Math.abs(area(row) - targetAreaSqm)));
      const closest = candidates.filter((row) => Math.abs(area(row) - targetAreaSqm) === closestArea);
      // 거의 거래되지 않는 평형(예: 307건 중 1건)은 단지의 대표가 될 수 없으므로 가장 많이 거래된 평형을 쓴다
      if (closestArea <= Math.max(5, targetAreaSqm * 0.1) && closest.length >= candidates.length * 0.1) {
        candidates = closest;
      } else {
        const counts = new Map<number, number>();
        for (const row of candidates) {
          const pyeong = supplyPyeongFromArea(area(row));
          counts.set(pyeong, (counts.get(pyeong) || 0) + 1);
        }
        const commonPyeong = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
        if (commonPyeong) candidates = candidates.filter((row) => supplyPyeongFromArea(area(row)) === commonPyeong);
      }
    }
  } else if (candidates.length) {
    const counts = new Map<number, number>();
    for (const row of candidates) {
      const pyeong = supplyPyeongFromArea(area(row));
      counts.set(pyeong, (counts.get(pyeong) || 0) + 1);
    }
    const commonPyeong = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (commonPyeong) candidates = candidates.filter((row) => supplyPyeongFromArea(area(row)) === commonPyeong);
  }

  return candidates;
}

export function monthlyAverages<T>(rows: T[], amount: (t: T) => number, date: (t: T) => string) {
  const groups = new Map<string, { sum: number; count: number; amount: number }>();
  for (const row of rows) {
    const price = amount(row);
    const month = date(row).slice(0, 7);
    if (!Number.isFinite(price) || price <= 0 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;
    const group = groups.get(month) ?? { sum: 0, count: 0, amount: 0 };
    group.sum += price;
    group.count++;
    group.amount = Math.round(group.sum / group.count);
    groups.set(month, group);
  }
  return groups;
}

export function filterAboveFirstFloor<T>(rows: T[], getFloor: (row: T) => unknown): T[] {
  const above = rows.filter((row) => {
    const raw = getFloor(row);
    const floorNum = typeof raw === "number" ? raw : parseInt(String(raw || "").replace("층", "").trim(), 10);
    return isNaN(floorNum) || floorNum > 1;
  });
  return above.length > 0 ? above : rows;
}

export function latestOneMonthAverage<T>(rows: T[], amount: (t: T) => number, date: (t: T) => string) {
  const datedRows: { row: T; price: number; time: number }[] = [];
  for (const row of rows) {
    const price = amount(row);
    const dStr = date(row).slice(0, 10);
    if (!Number.isFinite(price) || price <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(dStr)) continue;
    const [y, m, d] = dStr.split("-").map(Number);
    const time = new Date(y, m - 1, d).getTime();
    if (Number.isFinite(time)) {
      datedRows.push({ row, price, time });
    }
  }
  if (datedRows.length === 0) return { amount: 0, count: 0 };

  let latestTime = datedRows[0].time;
  for (const item of datedRows) {
    if (item.time > latestTime) latestTime = item.time;
  }

  const ONE_MONTH_MS = 31 * 24 * 60 * 60 * 1000;
  const recent = datedRows.filter((item) => latestTime - item.time <= ONE_MONTH_MS && item.time <= latestTime);
  if (recent.length === 0) return { amount: 0, count: 0 };

  const sum = recent.reduce((acc, item) => acc + item.price, 0);
  return {
    amount: Math.round(sum / recent.length),
    count: recent.length,
  };
}

export function latestMonthAverage<T>(rows: T[], amount: (t: T) => number, date: (t: T) => string) {
  return latestOneMonthAverage(rows, amount, date);
}

export function excludeLowPriceOutliers<T>(trades: T[], getAmount: (trade: T) => number): T[] {
  if (trades.length <= 1) return trades;
  const sortedPrices = trades.map(getAmount).filter((price) => Number.isFinite(price) && price > 0).sort((a, b) => a - b);
  const median = sortedPrices[Math.floor(sortedPrices.length / 2)];
  return median > 0 ? trades.filter((trade) => getAmount(trade) >= median * 0.6) : trades;
}

export const RENTAL_ONLY_REGEX =
  /청년주택|청년안심주택|역세권청년|행복주택|국민임대|영구임대|공공임대|장기전세|매입임대|임대주택|임대아파트|임대전용|따복하우스|사택|관사|기숙사/;

export function isRentalOnlyApt(apt: any): boolean {
  if (!apt) return false;
  if (apt.rentalType === "youth_public") return true;
  // K-apt 분양·혼합 및 해당 지번의 일반 매매 원문 확인. 과거 명칭에 임대가 남아 있음.
  if (["kapt-A10022177", "kapt-A32090204", "kapt-A10021172", "kapt-A33086102"].includes(apt.id)) return false;
  if (apt.isRentalOnly === true) return true;
  const name = String(apt.name || "").replace(/\s+/g, "");
  return RENTAL_ONLY_REGEX.test(name);
}

/** 계약일이 오늘부터 한 달(31일) 안인지. "2026-10-10"과 "26.10.10"을 모두 받는다. */
export function isWithinLastMonth(date: unknown, now = Date.now()): boolean {
  const [y, m, d] = (String(date || "").match(/\d+/g) || []).map(Number);
  if (!y || !m) return false;
  const time = new Date(y < 100 ? 2000 + y : y, m - 1, d || 1).getTime();
  return now - time <= 32 * 86400000;
}

/** 대표가격이 어떤 거래의 평균인지. 마지막 거래가 한 달보다 오래됐으면 "최근 1개월"이라고 하지 않는다. */
export function priceBasisText(date: string, count: number): string {
  if (isWithinLastMonth(date)) return count > 1 ? `최근 1개월 ${count}건 평균 (최근 거래 ${date})` : `최근 1개월 1건 (${date})`;
  return count > 1 ? `마지막 거래(${date}) 전 1개월 ${count}건 평균` : `마지막 거래 1건 (${date})`;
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
      periodMin: 0,
      periodMax: 0,
    };
  }

  const validTrades = trades.filter(t => !t.isCanceled && t.cdealType !== "O" &&
    !String(t.cdealDay || "").trim() && Number(t.dealAmount ?? t.rawPrice) > 0);
  const targetTrades = filterAboveFirstFloor(validTrades, (t: any) => t.floorNum ?? t.floor);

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

    const recentMonth = latestMonthAverage(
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
    const repPriceNum = recentMonth.amount || latestRawPrice;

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
      recent1MonthCount: recentMonth.count,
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
    periodMin: 0,
    periodMax: 0,
  };
}
