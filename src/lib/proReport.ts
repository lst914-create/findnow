// PRO 리포트 계산. 신고된 실거래로만 계산하고, 자료가 없으면 null 을 돌려준다(추정값을 만들지 않는다). 금액 단위는 만원.
export type Trade = { dealYear: number; dealMonth: number; dealDay: number; excluUseAr: number; floor?: number | string; dealAmount: number; isCanceled?: boolean };
export type Rent = { dealYear: number; dealMonth: number; dealDay: number; excluUseAr: number; floor?: number | string; depositAmount: number; monthlyRent: number; isCanceled?: boolean };
type Dated = { dealYear: number; dealMonth: number; dealDay: number };

const DAY = 86400000;
export const dateOf = (t: Dated) => `${t.dealYear}.${String(t.dealMonth).padStart(2, "0")}.${String(t.dealDay).padStart(2, "0")}`;
const time = (t: Dated) => Date.UTC(Number(t.dealYear), Number(t.dealMonth) - 1, Number(t.dealDay) || 1);
export const areaKey = (t: { excluUseAr: number }) => Math.floor(Number(t.excluUseAr));
export const average = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const pct = (now: number, before: number) => Math.round((now / before - 1) * 1000) / 10;

export const validTrades = (rows: Trade[] = []) => rows.filter((t) => !t.isCanceled && Number(t.dealAmount) > 0 && Number(t.excluUseAr) > 0);
export const jeonseOnly = (rows: Rent[] = []) => rows.filter((r) => !r.isCanceled && Number(r.depositAmount) > 0 && !Number(r.monthlyRent) && Number(r.excluUseAr) > 0);

/** 거래가 있는 면적을 거래 많은 순으로. 단지 대표 면적에 거래가 있으면 그것을 맨 앞에 둔다. */
export function areaOptions(trades: Trade[], jeonse: Rent[], preferred?: number) {
  const count = new Map<number, number>();
  for (const t of [...trades, ...jeonse]) count.set(areaKey(t), (count.get(areaKey(t)) || 0) + 1);
  const main = Math.floor(Number(preferred) || 0);
  return [...count].sort((a, b) => Number(b[0] === main) - Number(a[0] === main) || b[1] - a[1]).map(([area, n]) => ({ area, count: n }));
}

export type YearRow = { year: number; count: number; average: number; min: number; max: number };
export function priceHistory(all: Trade[], area: number) {
  const rows = all.filter((t) => areaKey(t) === area).sort((a, b) => time(a) - time(b));
  if (!rows.length) return null;
  const by = new Map<number, number[]>();
  for (const t of rows) { const y = Number(t.dealYear); by.set(y, [...(by.get(y) || []), Number(t.dealAmount)]); }
  const years: YearRow[] = [...by].map(([year, xs]) => ({ year, count: xs.length, average: average(xs)!, min: Math.min(...xs), max: Math.max(...xs) }));
  const high = rows.reduce((a, b) => (Number(b.dealAmount) > Number(a.dealAmount) ? b : a));
  const low = rows.reduce((a, b) => (Number(b.dealAmount) < Number(a.dealAmount) ? b : a));
  const latest = rows.at(-1)!;
  return { years, high, low, latest, first: rows[0], count: rows.length, fromHigh: pct(Number(latest.dealAmount), Number(high.dealAmount)), fromLow: pct(Number(latest.dealAmount), Number(low.dealAmount)) };
}

/** 최근 days일(부터 ago일 전까지) 거래 평균 */
function windowAverage<T extends Dated>(rows: T[], value: (t: T) => number, now: number, days: number, ago = 0) {
  const xs = rows.filter((t) => { const d = (now - time(t)) / DAY; return d >= ago - 1 && d < ago + days; }).map(value);
  return { average: average(xs), count: xs.length };
}

export function jeonseGap(trades: Trade[], jeonse: Rent[], area: number, now = Date.now()) {
  const sales = trades.filter((t) => areaKey(t) === area), rents = jeonse.filter((t) => areaKey(t) === area);
  const price = (t: Trade) => Number(t.dealAmount), deposit = (r: Rent) => Number(r.depositAmount);
  const sale = windowAverage(sales, price, now, 365), rent = windowAverage(rents, deposit, now, 365);
  // 전세 계약은 보통 2년이라, 2년 전 보증금과 지금 보증금의 차이가 만기 때 돌려줘야 할 돈의 차이다
  const before = windowAverage(rents, deposit, now, 365, 730);
  const years = [...new Set(rents.map((r) => Number(r.dealYear)))].sort().flatMap((year) => {
    const s = average(sales.filter((t) => Number(t.dealYear) === year).map(price)), r = average(rents.filter((t) => Number(t.dealYear) === year).map(deposit));
    return s && r ? [{ year, sale: s, rent: r, ratio: Math.round((r / s) * 1000) / 10 }] : [];
  });
  const ratio = sale.average && rent.average ? Math.round((rent.average / sale.average) * 1000) / 10 : null;
  return { sale, rent, before, years, ratio, gap: ratio === null ? null : sale.average! - rent.average!, depositChange: rent.average && before.average ? rent.average - before.average : null };
}

/** 지금 가격이 이 단지의 지난 가격과 비교해 어디쯤인지 */
export function pricePosition(trades: Trade[], area: number, now = Date.now()) {
  const rows = trades.filter((t) => areaKey(t) === area), price = (t: Trade) => Number(t.dealAmount);
  const recent = windowAverage(rows, price, now, 183);
  if (!recent.average) return null;
  const compare = [["1년 전", 365], ["2년 전", 730], ["3년 전", 1095]] as const;
  return { recent, past: compare.map(([label, ago]) => { const w = windowAverage(rows, price, now, 183, ago); return { label, ...w, change: w.average ? pct(recent.average!, w.average) : null }; }) };
}

/** 정비사업 분담금. 비례율 = (총수입 - 총사업비) ÷ 종전자산 총액, 분담금 = 조합원 분양가 - 감정가 × 비례율 */
export function contribution(v: { income: number; cost: number; assets: number; rate: number; mine: number; price: number }) {
  const rate = v.rate > 0 ? v.rate : v.income > 0 && v.cost > 0 && v.assets > 0 ? ((v.income - v.cost) / v.assets) * 100 : null;
  if (rate === null) return null;
  const right = v.mine > 0 ? Math.round((v.mine * rate) / 100) : null;
  return { rate: Math.round(rate * 100) / 100, right, pay: right !== null && v.price > 0 ? v.price - right : null };
}
