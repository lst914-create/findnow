import { manwonText } from "./aptSummaryTypes";

/** 단지의 신고 거래를 문장으로 풀어 쓴다. 건수가 모자라 믿기 어려운 항목은 만들지 않는다. */

type Row = Record<string, unknown>;
type Deal = { month: number; amount: number; area: number; floor: number };

const MIN_DEALS = 3;
const MIN_RANKED = 5;

const median = (values: number[]) => {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};
/** 가운데 값이 두 금액의 평균이면 만원 단위가 지저분해져 100만원에서 반올림한다 */
const won = (manwon: number) => manwonText(Math.round(manwon / 100) * 100);
const monthText = (m: number) => `${Math.floor((m - 1) / 12)}년 ${((m - 1) % 12) + 1}월`;
/** 받침에 맞춰 은/는 */
const topic = (name: string) => {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  return code >= 0 && code < 11172 ? `${name}${code % 28 ? "은" : "는"}` : `${name}은(는)`;
};

/** 계약 후 30일인 신고 기한이 모두 지난 마지막 달 (연*12+월) */
export function lastCompleteMonth(now: Date): number {
  const d = new Date(now.getTime() + 9 * 3600_000 - 30 * 86400_000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

const deals = (rows: Row[], key: "dealAmount" | "depositAmount"): Deal[] => rows
  .filter((r) => !r.isCanceled && !String(r.cdealDay || "").trim() && Number(r[key]) > 0 && Number(r.excluUseAr) > 0)
  .map((r) => ({ month: Number(r.dealYear) * 12 + Number(r.dealMonth), amount: Number(r[key]), area: Math.floor(Number(r.excluUseAr)), floor: Number(r.floor) || 0 }));

export type DongRank = { dong: string; rank: number; total: number };

export function dealInsights({ name, trades, rents, households, rank, now = new Date() }: {
  name: string; trades: Row[]; rents: Row[]; households: number; rank?: DongRank | null; now?: Date;
}): string[] {
  const end = lastCompleteMonth(now);
  const within = (from: number, to: number) => (d: Deal) => d.month >= from && d.month <= to;
  const thisYear = within(end - 11, end), lastYear = within(end - 23, end - 12);
  const sales = deals(trades, "dealAmount");
  const jeonse = deals(rents.filter((r) => !Number(r.monthlyRent)), "depositAmount");
  const now12 = sales.filter(thisYear), prev12 = sales.filter(lastYear);
  const out: string[] = [];

  // 1. 가장 많이 거래된 평형의 1년 전 대비 값
  const byArea = new Map<number, number>();
  for (const d of now12) byArea.set(d.area, (byArea.get(d.area) || 0) + 1);
  const main = [...byArea].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
  const mainNow = now12.filter((d) => d.area === main).map((d) => d.amount);
  const mainPrev = prev12.filter((d) => d.area === main).map((d) => d.amount);
  const period = `${monthText(end - 11)}부터 ${monthText(end)}까지`;
  if (main && mainNow.length >= MIN_DEALS) {
    const mid = median(mainNow);
    let line = `${period} 가장 많이 팔린 평형은 전용 ${main}㎡로, ${mainNow.length}건의 가운데 값은 ${won(mid)}입니다.`;
    if (mainPrev.length >= MIN_DEALS) {
      const before = median(mainPrev), change = (mid / before - 1) * 100;
      line += Math.abs(change) < 1
        ? ` 그 앞 1년의 ${won(before)}과 거의 같습니다.`
        : ` 그 앞 1년(${mainPrev.length}건, ${won(before)})보다 ${Math.abs(change).toFixed(1)}% ${change > 0 ? "높습니다" : "낮습니다"}.`;
    }
    out.push(line);
  }

  // 2. 거래량
  if (now12.length + prev12.length >= MIN_DEALS) {
    const diff = now12.length - prev12.length;
    let line = `같은 기간 매매는 모두 ${now12.length}건으로, 그 앞 1년 ${prev12.length}건`;
    line += diff === 0 ? "과 같습니다." : `보다 ${Math.abs(diff)}건 ${diff > 0 ? "늘었습니다" : "줄었습니다"}.`;
    if (households >= 100 && now12.length >= MIN_DEALS) line += ` ${households.toLocaleString("ko-KR")}세대 가운데 ${((now12.length / households) * 100).toFixed(1)}%가 주인이 바뀐 셈입니다.`;
    out.push(out.length ? line : line.replace("같은 기간", period));
  }

  // 3. 전세가율
  const mainJeonse = jeonse.filter((d) => thisYear(d) && d.area === main).map((d) => d.amount);
  if (main && mainNow.length >= MIN_DEALS && mainJeonse.length >= MIN_DEALS) {
    const sale = median(mainNow), rent = median(mainJeonse), ratio = (rent / sale) * 100;
    if (ratio < 100) out.push(`전용 ${main}㎡ 전세는 ${mainJeonse.length}건의 가운데 값이 ${won(rent)}으로 매매가의 ${ratio.toFixed(0)}%입니다. 두 값의 차이는 ${won(sale - rent)}입니다.`);
    else out.push(`전용 ${main}㎡ 전세는 ${mainJeonse.length}건의 가운데 값이 ${won(rent)}으로 매매가와 같거나 더 높습니다. 보증금을 돌려받지 못할 위험이 크니 보증보험 가입 여부를 먼저 확인하세요.`);
  }

  // 4. 층별 차이 (최근 2년, 같은 평형)
  const two = sales.filter((d) => d.month > end - 24 && d.month <= end && d.area === main && d.floor > 0);
  const low = two.filter((d) => d.floor <= 2).map((d) => d.amount), high = two.filter((d) => d.floor >= 5).map((d) => d.amount);
  if (low.length >= MIN_DEALS && high.length >= MIN_DEALS) {
    const gap = (1 - median(low) / median(high)) * 100;
    if (gap >= 1) out.push(`최근 2년 동안 이 평형의 1~2층은 5층 이상보다 ${gap.toFixed(0)}% 낮은 값에 거래됐습니다.`);
  }

  // 5. 월세 비중
  const leases = rents.filter((r) => !r.isCanceled && thisYear({ month: Number(r.dealYear) * 12 + Number(r.dealMonth), amount: 0, area: 0, floor: 0 }));
  if (leases.length >= 10) {
    const monthly = leases.filter((r) => Number(r.monthlyRent) > 0).length;
    out.push(monthly === leases.length ? `전월세 계약 ${leases.length.toLocaleString("ko-KR")}건은 모두 월세였습니다.`
      : `전월세 계약 ${leases.length.toLocaleString("ko-KR")}건 중 월세가 ${monthly.toLocaleString("ko-KR")}건(${Math.round((monthly / leases.length) * 100)}%)이었습니다.`);
  }

  // 6. 동네 안에서의 가격 위치
  if (rank && rank.total >= MIN_RANKED) {
    out.push(`${topic(name)} ${rank.dong}에서 최근 2년 안에 매매된 단지 ${rank.total}곳 가운데 면적당 매매가가 ${rank.rank === 1 ? "가장" : `${rank.rank}번째로`} 높습니다.`);
  }
  return out;
}

type Priced = { id: string; sale?: { amount: number; areaSqm: number; dealDate: string } | null };

/** 같은 동 단지 중 면적당 매매가 순위. 오래된 가격과 비교하지 않도록 최근 2년 안에 팔린 단지만 센다. */
export function dongRank(id: string, dong: string, list: Priced[], now = new Date()): DongRank | null {
  const since = new Date(now.getTime() - 730 * 86400_000).toISOString().slice(0, 10);
  const unit = new Map(list.filter((a) => a.sale && a.sale.areaSqm > 0 && a.sale.dealDate >= since).map((a) => [a.id, a.sale!.amount / a.sale!.areaSqm]));
  const mine = unit.get(id);
  if (!mine || !dong) return null;
  return { dong, rank: 1 + [...unit.values()].filter((v) => v > mine).length, total: unit.size };
}
