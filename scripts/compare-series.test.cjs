const assert = require("node:assert/strict");
const { monthlySeries } = require("../src/lib/compareAnalysis.ts");
const trade = (dealMonth, dealAmount) => ({ dealYear: 2025, dealMonth, dealAmount, excluUseAr: 59 });
const input = (id, ...trades) => ({ apt: { id }, trades });
const rows = monthlySeries([
  input("a", trade(8, 60000), trade(3, 40000), trade(3, 50000), {...trade(9, 90000), isCanceled:true}),
  input("b", trade(4, 30000)),
  input("c", {...trade(1, 50000), excluUseAr:84}),
], [59,59,59], new Date(2026, 11, 1));
assert.equal(rows.length, 60);
for (const r of rows) {
  assert.equal(r.a, r.month < "2025.08" ? 45000 : 60000);
  assert.equal(r.b, 30000);
  assert.equal(r.c, undefined);
  assert.equal(r["source:a"], ["2025.03","2025.08"].includes(r.month) ? undefined : r.month < "2025.08" ? "2025.03" : "2025.08");
}
console.log("60-month comparison series OK");
