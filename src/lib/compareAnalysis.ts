import type { Apartment } from "@/lib/apartments";
import { calculateRepresentativePrice, filterAboveFirstFloor, latestMonthAverage, monthlyAverages, supplyPyeongFromArea } from "@/lib/representativePrice";

/** 단지 비교 계산: 두세 단지에 모두 거래가 있는 평형을 찾아 같은 평형끼리 견준다. */

export interface CompareTrade {
  dealYear?: number; dealMonth?: number; dealDay?: number;
  excluUseAr?: number; floor?: number | string;
  dealAmount?: number; depositAmount?: number; monthlyRent?: number;
  isCanceled?: boolean; cdealDay?: string;
}

export interface CompareInput {
  apt: Apartment;
  trades: CompareTrade[];
  rents: CompareTrade[];
  /** 일반 매매가 없어 입주권·분양권 거래로 대신한 경우 (새 아파트) */
  rightsOnly: boolean;
}

/** 단지마다의 전용면적. areas[i]는 i번째 단지의 면적이다. */
export interface AreaChoice { areas: number[]; same: boolean }

export interface CompareMetrics {
  area: number;
  pyeong: number;
  sale: number;
  saleDate: string;
  jeonse: number;
  jeonseDate: string;
  jeonseRatio: number | null;
  perPyeong: number;
}

const areaOf = (t: CompareTrade) => Number(t.excluUseAr || 0);
const live = (t: CompareTrade) => !t.isCanceled && !String(t.cdealDay || "").trim() && areaOf(t) > 0;
export const tradeDate = (t: CompareTrade) =>
  t.dealYear && t.dealMonth ? `${t.dealYear}-${String(t.dealMonth).padStart(2, "0")}-${String(t.dealDay || 1).padStart(2, "0")}` : "";
const inArea = (area: number) => (t: CompareTrade) => live(t) && Math.abs(areaOf(t) - area) <= 2.5;

/** 거래가 많은 면적부터 2.5㎡ 안의 면적을 한 평형으로 묶는다. */
function areaGroups(rows: CompareTrade[]) {
  const counts = new Map<number, number>();
  for (const t of rows) if (live(t)) counts.set(areaOf(t), (counts.get(areaOf(t)) || 0) + 1);
  const groups: Array<{ area: number; count: number }> = [];
  for (const [area, count] of [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
    const near = groups.find((g) => Math.abs(g.area - area) <= 2.5);
    if (near) near.count += count;
    else groups.push({ area, count });
  }
  return groups.sort((a, b) => b.count - a.count);
}

/** 모든 단지에 매매 거래가 있는 평형 목록(거래 많은 순). 겹치는 평형이 없으면 단지별 대표 평형 하나를 돌려준다. */
export function areaChoices(inputs: CompareInput[]): AreaChoice[] {
  const groups = inputs.map((i) => areaGroups(i.trades));
  const common: Array<{ areas: number[]; score: number }> = [];
  for (const first of groups[0] || []) {
    const picked = [first];
    for (const other of groups.slice(1)) {
      const best = [...other].sort((a, b) => Math.abs(a.area - first.area) - Math.abs(b.area - first.area))[0];
      if (best && Math.abs(best.area - first.area) <= 3) picked.push(best);
    }
    if (picked.length === inputs.length) common.push({ areas: picked.map((p) => p.area), score: Math.min(...picked.map((p) => p.count)) });
  }
  if (common.length) return common.sort((a, b) => b.score - a.score).slice(0, 6).map(({ areas }) => ({ areas, same: true }));
  return [{
    areas: inputs.map((input, i) => groups[i][0]?.area || areaGroups(input.rents)[0]?.area || Number(input.apt.area_sqm || 0)),
    same: false,
  }];
}

export function metricsFor(input: CompareInput, area: number): CompareMetrics {
  const sales = input.trades.filter(inArea(area));
  // 상세 화면과 같은 계산(1층 제외, 최근 거래부터 1개월 평균)을 쓴다
  const price = calculateRepresentativePrice(input.apt, sales);
  const rents = filterAboveFirstFloor(input.rents.filter((t) => inArea(area)(t) && !Number(t.monthlyRent) && Number(t.depositAmount) > 0), (t) => t.floor);
  const jeonse = latestMonthAverage(rents, (t) => Number(t.depositAmount), tradeDate).amount;
  const pyeong = supplyPyeongFromArea(area);
  return {
    area,
    pyeong,
    sale: price.priceNum,
    saleDate: price.latestTx ? tradeDate(price.latestTx) : "",
    jeonse,
    jeonseDate: rents.map(tradeDate).sort().pop() || "",
    jeonseRatio: price.priceNum > 0 && jeonse > 0 && !input.rightsOnly ? Math.round((jeonse / price.priceNum) * 100) : null,
    perPyeong: price.priceNum > 0 && pyeong > 0 ? Math.round(price.priceNum / pyeong) : 0,
  };
}

/** 최근 60개월 월평균. 거래가 없는 달은 비워 두고 선만 잇는다. */
export function monthlySeries(inputs: CompareInput[], areas: number[], now = new Date()): Array<Record<string, string | number>> {
  const averages = inputs.map((input, i) => monthlyAverages(input.trades.filter(inArea(areas[i])), (t) => Number(t.dealAmount), tradeDate));
  const rows = Array.from({ length: 60 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 59 + index, 1);
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const row: Record<string, string | number> = { month: month.replace("-", ".") };
    return row;
  });
  // Keep display-only extensions separate from the actual monthly observations.
  inputs.forEach(({ apt }, i) => {
    const first = rows.find(row => averages[i].has(String(row.month).replace(".", "-")));
    if (!first) return;
    let source = first.month;
    for (const row of rows) {
      const hit = averages[i].get(String(row.month).replace(".", "-"));
      if (hit) source = row.month;
      row[apt.id] = averages[i].get(String(source).replace(".", "-"))!.amount;
      if (!hit) row["source:" + apt.id] = source;
    }
  });
  return rows;
}

export const eok = (manwon: number) =>
  manwon >= 10000 ? `${(manwon / 10000).toFixed(1)}억` : `${Math.round(manwon).toLocaleString()}만원`;

/** 값이 있는 단지가 둘 이상이고 1등이 뚜렷할 때만 그 위치를 돌려준다. */
export function bestIndex(values: Array<number | null | undefined>, prefer: "low" | "high"): number {
  const known = values.map((v, i) => ({ v: Number(v || 0), i })).filter((x) => x.v > 0).sort((a, b) => (prefer === "low" ? a.v - b.v : b.v - a.v));
  return known.length > 1 && known[0].v !== known[1].v ? known[0].i : -1;
}

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** 맨 위에 보여 줄 차이 요약. 1년 넘은 거래가 섞이면 가격 우열은 말하지 않는다. */
export function summaryLines(
  names: string[], metrics: CompareMetrics[], same: boolean,
  facts: Array<{ stationMeters?: number; builtYear?: number | null }>, now = Date.now(),
): string[] {
  const lines: string[] = [];
  const two = names.length === 2;
  const gap = (values: number[]) => Math.abs(values[0] - values[1]);

  if (metrics.every((m) => m.sale > 0)) {
    const prices = metrics.map((m) => (same ? m.sale : m.perPyeong));
    const best = bestIndex(prices, "low");
    const unit = same ? "" : "평당 ";
    if (metrics.some((m) => now - Date.parse(m.saleDate) > YEAR_MS)) lines.push("1년 넘은 거래가 있어 가격은 참고만 하세요");
    else if (two && gap(prices) / Math.max(...prices) < 0.01) lines.push(`${unit}매매가가 거의 같아요`);
    else if (best >= 0) lines.push(two ? `${names[best]} 쪽이 ${unit}${eok(gap(prices))} 저렴해요` : `${unit}매매가가 가장 낮은 곳: ${names[best]}`);
  }
  const stations = facts.map((f) => f.stationMeters || 0);
  if (stations.every((v) => v > 0)) {
    const best = bestIndex(stations, "low");
    if (two && gap(stations) >= 100) lines.push(`${names[best]} 쪽이 역에서 ${gap(stations).toLocaleString()}m 더 가까워요`);
    else if (!two && best >= 0) lines.push(`역이 가장 가까운 곳: ${names[best]}`);
  }
  const years = facts.map((f) => f.builtYear || 0);
  if (years.every((v) => v > 0)) {
    const best = bestIndex(years, "high");
    if (two && gap(years) >= 3) lines.push(`${names[best]} 쪽이 ${gap(years)}년 더 새 아파트예요`);
    else if (!two && best >= 0) lines.push(`가장 새 아파트: ${names[best]}`);
  }
  return lines;
}
