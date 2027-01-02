/* eslint-disable @typescript-eslint/no-require-imports */
// 검색에서 뺄 단지 목록(src/data/sparseApts.json)에, 거래가 적어 요약 문장(aptInsights.ts)이 하나도 안 나오는 단지를 더한다.
// node --env-file=.env.local --import tsx scripts/build-sparse-apts.cjs   (저장소는 읽기만 한다)
const Module = require("module"), fs = require("fs"), load = Module._load;
Module._load = function (name, ...rest) {
  if (name === "server-only") return {};
  if (name === "next/cache") return { unstable_cache: (fn) => fn };
  return load.call(this, name, ...rest);
};
const FILE = "src/data/sparseApts.json";

async function main() {
  const { REGIONS, getRegionPrices, lastDealDate } = require("../src/lib/aptIndex.ts");
  const { dealInsights, dongRank } = require("../src/lib/aptInsights.ts");
  const { getApartmentIdsForCanonicalId } = require("../src/lib/apartments.ts");
  const { getApartmentTransactionsFromDatabase } = require("../src/lib/transactionDatabase.ts");
  const { findTransactionTarget } = require("../src/lib/transactionTarget.ts");
  const { matchesSiteArchive } = require("../src/lib/transactionSites.ts");
  const known = JSON.parse(fs.readFileSync(FILE, "utf8"));
  const todo = [];
  let total = 0;
  const regions = [...REGIONS];
  await Promise.all(Array.from({ length: 20 }, async () => {
    for (let r = regions.pop(); r; r = regions.pop()) {
      const prices = await getRegionPrices(r.codes);
      const dongs = new Map();
      for (const a of r.apts) dongs.set(a.district, [...(dongs.get(a.district) || []), { id: a.id, sale: prices[a.id]?.sale }]);
      for (const a of r.apts) {
        const last = lastDealDate(prices[a.id]);
        if (!last || (known[a.id] && last <= known[a.id])) continue;
        total++;
        // 동네 순위 문장이 나오는 단지는 거래를 읽지 않아도 요약이 있다
        const rank = a.district ? dongRank(a.id, a.district, dongs.get(a.district)) : null;
        if (!dealInsights({ name: a.name, trades: [], rents: [], households: 0, rank }).length) todo.push([a, last]);
      }
    }
  }));
  console.log(`검색 대상 ${total}곳 중 거래를 읽어 볼 곳 ${todo.length}곳`);
  const found = {};
  let i = 0, failed = 0;
  await Promise.all(Array.from({ length: 40 }, async () => {
    while (i < todo.length) {
      const [a, last] = todo[i++];
      let data;
      for (let n = 0; n < 3 && !data?.ok; n++) data = await getApartmentTransactionsFromDatabase(a.id, 36, findTransactionTarget(a.id), getApartmentIdsForCanonicalId(a.id), matchesSiteArchive).catch(() => null);
      if (!data?.ok) { failed++; continue; }
      if (dealInsights({ name: a.name, trades: data.trades, rents: data.rents, households: Number(a.household_count) || 0 }).length) continue;
      const pad = (v) => String(v).padStart(2, "0");
      found[a.id] = [last, ...[...data.trades, ...data.rents, ...data.rights].filter((r) => !r.isCanceled && !String(r.cdealDay || "").trim()).map((r) => `${r.dealYear}-${pad(r.dealMonth)}-${pad(r.dealDay)}`)].sort().at(-1);
    }
  }));
  if (failed) throw new Error(`거래를 못 읽은 단지가 ${failed}곳 있어 목록을 바꾸지 않았습니다.`);
  const next = { ...known, ...found };
  fs.writeFileSync(FILE, JSON.stringify(Object.fromEntries(Object.keys(next).sort().map((id) => [id, next[id]]))));
  console.log(`새로 뺄 단지 ${Object.keys(found).length}곳, 남는 단지 ${total - Object.keys(found).length}곳`);
}
main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
