/* eslint-disable @typescript-eslint/no-require-imports */
// node --import tsx --test scripts/apt-insights.test.cjs
const test = require("node:test"), assert = require("node:assert");
const { dealInsights, dongRank, lastCompleteMonth } = require("../src/lib/aptInsights.ts");
const now = new Date("2027-01-02T03:00:00Z");
const sale = (y, m, amount, o = {}) => ({ dealYear: y, dealMonth: m, dealDay: 5, dealAmount: amount, excluUseAr: 84.9, floor: 10, ...o });
const run = (trades, rents = [], o = {}) => dealInsights({ name: "가나", trades, rents, households: 0, now, ...o }).join("\n");
test("신고 기한이 지난 마지막 달을 고른다", () => {
  const ym = (s) => { const m = lastCompleteMonth(new Date(s)); return [Math.floor((m - 1) / 12), ((m - 1) % 12) + 1]; };
  assert.deepEqual(ym("2027-01-02T03:00:00Z"), [2026, 11]);
  assert.deepEqual(ym("2027-01-31T03:00:00Z"), [2026, 12]);
  assert.deepEqual(ym("2026-12-30T03:00:00Z"), [2026, 10]);
});
test("1년 전보다 오른 비율과 건수를 적는다", () => {
  const text = run([sale(2026, 1, 50000), sale(2026, 5, 55000), sale(2026, 11, 60000), sale(2025, 2, 50000), sale(2025, 6, 50000), sale(2025, 11, 50000)]);
  assert.match(text, /2025년 12월부터 2026년 11월까지/); assert.match(text, /5억 5,000만원입니다/); assert.match(text, /10\.0% 높습니다/); assert.match(text, /3건과 같습니다/);
});
test("취소된 거래와 아직 집계 중인 달은 세지 않는다", () => {
  assert.equal(run([sale(2026, 5, 50000), sale(2026, 6, 50000, { isCanceled: true }), sale(2026, 7, 50000, { cdealDay: "26.08.01" }), sale(2026, 12, 50000)]), "");
});
test("전세가 매매가보다 높으면 위험을 알린다", () => {
  const rent = (amount) => ({ dealYear: 2026, dealMonth: 5, dealDay: 1, depositAmount: amount, monthlyRent: 0, excluUseAr: 84.2, floor: 3 });
  assert.match(run([50000, 50000, 50000].map((a) => sale(2026, 5, a)), [52000, 52000, 52000].map(rent)), /위험이 크니/);
});
test("동 안의 순위는 최근 2년 거래만 견준다", () => {
  const list = [["a", 900, "2026-10-01"], ["b", 1000, "2026-09-01"], ["c", 2000, "2023-01-01"]].map(([id, unit, dealDate]) => ({ id, sale: { amount: unit * 84, areaSqm: 84, dealDate } }));
  assert.deepEqual(dongRank("a", "역삼동", list, now), { dong: "역삼동", rank: 2, total: 2 });
  assert.equal(dongRank("c", "역삼동", list, now), null);
});
