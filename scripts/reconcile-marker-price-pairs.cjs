// node --env-file=.env.local --import tsx scripts/reconcile-marker-price-pairs.cjs [--apply]
const fs = require("node:fs");
const catalog = require("../src/lib/apartments-master.json");
const aliases = require("../src/lib/apartment-id-aliases.json");
const { getR2MarkerPriceIndex } = require("../src/lib/r2TransactionArchive.ts");
const clean = value => String(value || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
function names(row) {
  const base = clean(row.name).replace(/아파트$/, "").replace(/에스클래스/g, "s클래스");
  const variants = new Set([base]);
  for (const token of row.jibun_address.split(/\s+/)) {
    const prefix = token.replace(/[시군구읍면동리]$/, "");
    if (prefix.length >= 2 && base.startsWith(prefix) && base.length - prefix.length >= 2)
      variants.add(base.slice(prefix.length));
  }
  return variants;
}
async function main() {
  const parcels = new Map();
  for (const row of catalog) {
    if (aliases[row.id] || !row.jibun_address || !row.jibun || !/^\d{5}$/.test(row.sgg_cd)) continue;
    const key = [row.sgg_cd, clean(row.jibun_address), clean(row.jibun)].join("|");
    if (!parcels.has(key)) parcels.set(key, []);
    parcels.get(key).push(row);
  }
  const indexes = new Map(), updates = new Map(), review = [];
  let compared = 0, missingIndex = 0;
  for (const group of parcels.values()) {
    const maps = group.filter(r => r.id.startsWith("kakao-"));
    const masters = group.filter(r => r.id.startsWith("kapt-"));
    if (!maps.length || !masters.length) continue;
    const code = group[0].sgg_cd;
    if (!indexes.has(code)) indexes.set(code, await getR2MarkerPriceIndex(code));
    const index = indexes.get(code);
    for (const map of maps) for (const master of masters) {
      if (!index?.complete || !Object.hasOwn(index.prices, map.id) || !Object.hasOwn(index.prices, master.id)) {
        missingIndex++;
        continue;
      }
      compared++;
      if (Boolean(index.prices[map.id]?.sale) === Boolean(index.prices[master.id]?.sale)) continue;
      const distance = Math.hypot((map.lat-master.lat)*111320,(map.lng-master.lng)*111320*Math.cos(master.lat*Math.PI/180));
      const compatible = [...names(map)].some(n => names(master).has(n));
      if (group.length === 2 && distance <= 250 && compatible && Boolean(map.isRentalOnly) === Boolean(master.isRentalOnly))
        updates.set(map.id, master.id);
      else review.push([master.id, map.id, master.name, map.name]);
    }
  }
  console.log(JSON.stringify({ compared, missingIndex, confirmed: updates.size, reviewCount: review.length, review }));
  if (process.argv.includes("--apply") && updates.size) {
    for (const id of Object.keys(aliases)) aliases[id] = updates.get(aliases[id]) || aliases[id];
    for (const [id,target] of updates) aliases[id] = target;
    const file = require.resolve("../src/lib/apartment-id-aliases.json");
    fs.writeFileSync(file+".tmp", JSON.stringify(Object.fromEntries(Object.entries(aliases).sort(([a],[b])=>a.localeCompare(b))), null, 2)+"\n");
    fs.renameSync(file+".tmp",file);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
