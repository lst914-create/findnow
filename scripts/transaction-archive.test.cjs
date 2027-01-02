/* eslint-disable @typescript-eslint/no-require-imports */
// node --import tsx --test scripts/transaction-archive.test.cjs
const test = require("node:test"), assert = require("node:assert");
const { dropRenumberedCopies, applyRowUpdates } = require("../src/lib/r2TransactionArchive.ts");
const row = (id, o = {}) => ({ id, source_record_id: id, apartment_id: "a", trade_type: "매매", deal_date: "2026-11-05", area_sqm: 84.9, floor: 7, price: 90000, monthly_rent: 0, is_canceled: false, cancel_date: null, ...o });
const run = (stored, updates, today = "2027-01-02") => {
  const merged = new Map(stored.map((r) => [r.id, r]));
  const dropped = dropRenumberedCopies(merged, updates);
  const changed = applyRowUpdates(merged, updates, today);
  return { rows: [...merged.values()], dirty: dropped || changed };
};
test("등기로 번호가 바뀐 거래는 한 건으로 남고 처음 수집한 날짜를 지킨다", () => {
  const { rows } = run([row("old", { seen_at: "2026-11-20" })], [row("new")]);
  assert.deepEqual(rows.map((r) => [r.id, r.seen_at]), [["new", "2026-11-20"]]);
});
test("이미 두 벌로 저장된 거래도 하나로 합친다", () => {
  const { rows, dirty } = run([row("old", { seen_at: "2026-11-20" }), row("new", { seen_at: "2026-12-28" })], [row("new")]);
  assert.ok(dirty);
  assert.deepEqual(rows.map((r) => [r.id, r.seen_at]), [["new", "2026-11-20"]]);
});
test("수집 날짜가 없던 옛 거래는 새 거래로 바뀌지 않는다", () => {
  const { rows } = run([row("old")], [row("new")]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].seen_at, undefined);
});
test("원본에 같은 내용이 두 건이면 둘 다 남는다 (취소 후 다시 신고)", () => {
  const { rows } = run([row("a")], [row("a", { is_canceled: true, cancel_date: "2026-12-10" }), row("b")]);
  assert.deepEqual(rows.map((r) => [r.id, r.is_canceled]).sort(), [["a", true], ["b", false]]);
});
test("이번에 오지 않은 다른 거래는 지우지 않는다", () => {
  const { rows } = run([row("x", { floor: 3 }), row("y", { deal_date: "2026-10-05" }), row("z", { trade_type: "전세" })], [row("new")]);
  assert.equal(rows.length, 4);
});
test("바뀐 것이 없으면 다시 쓰지 않는다", () => {
  assert.equal(run([row("new", { seen_at: "2026-11-20" })], [row("new")]).dirty, false);
});
