// Run with node --env-file=.env.local --import tsx. Writes a per-complex audit to the supplied path.
const fs = require("node:fs");
const archive = require("../src/lib/r2TransactionArchive.ts");
const {getDateWindow, normalizeJibun} = require("../src/lib/markerPriceLogic.ts");
const {equivalentTransactionDong} = require("../src/lib/transactionDong.ts");
const master = require("../src/lib/apartments-master.json");
const catalog = [...master, ...require("../src/lib/molit-source-apartments.json"), ...require("../src/lib/apartment-overrides.json")];
const aliases = require("../src/lib/apartment-id-aliases.json");
const originalIds = new Map();
for (const [id,target] of Object.entries(aliases)) {
  if (!originalIds.has(target)) originalIds.set(target, []);
  originalIds.get(target).push(id);
}
const window = getDateWindow(60);
const prefix = process.argv.includes("--kapt") ? "kapt-" : "kakao-";
const compact = name => String(name || "").normalize("NFKC").replace(/\s/g,"").replace(/아파트$/,"");
async function examine(code) {
  const index = await archive.getR2MarkerPriceIndex(code);
  if (!index?.complete) throw Error("Incomplete index " + code);
  const targets = master.filter(r => r.sgg_cd === code && r.id.startsWith(prefix) && !aliases[r.id] && !index.prices[r.id]?.sale);
  if (!targets.length) return [];
  const source = await archive.getR2JsonObject("transactions/source-apartments/v1/"+code+".json.gz", null);
  const candidates = catalog.filter(r => r.sgg_cd === code).map(r => ({id:r.id,name:r.name,dong:r.umd_nm || r.district,lot:r.jibun}));
  for (const e of Object.values(source?.entities || {}))
    candidates.push({id:e.id,target:e.site_apartment_id,name:e.name,dong:e.umd_name,lot:e.jibun});
  const cache = new Map(), results = [];
  for (const apt of targets) {
    const dong = apt.umd_nm || apt.district;
    const lot = normalizeJibun(apt.jibun);
    const sameParcel = r => lot && normalizeJibun(r.lot) === lot && equivalentTransactionDong(dong,r.dong);
    const ids = new Set([apt.id]);
    for (const r of candidates.filter(r => sameParcel(r) || (equivalentTransactionDong(dong,r.dong) && compact(r.name) === compact(apt.name)))) {
      ids.add(r.id);
      if (r.target) ids.add(r.target);
    }
    for (const id of [...ids]) {
      const target = aliases[id] || id;
      ids.add(target);
      for (const alias of originalIds.get(target) || []) ids.add(alias);
    }
    const sales = [];
    for (const id of ids) {
      if (!cache.has(id)) cache.set(id, await archive.getApartmentTransactionsFromR2(id,window.years));
      const rows = cache.get(id).filter(r => r.trade_type === "매매" && !r.is_canceled && r.price > 0 && r.deal_date >= window.fromDate && String(r.lawd_code) === code);
      const matches = rows.filter(r => sameParcel({lot:r.jibun_raw,dong:r.umd_name}));
      if (rows.length) sales.push({id,total:rows.length,parcel:matches.length,names:[...new Set(matches.map(r=>r.apt_name_raw))],otherNames:[...new Set(rows.filter(r=>!matches.includes(r)).map(r=>r.apt_name_raw))]});
    }
    results.push({id:apt.id,name:apt.name,code,dong,lot,sales});
  }
  return results;
}
async function main() {
  const codes=[...new Set(master.filter(r=>r.id.startsWith(prefix)&&!aliases[r.id]&&r.sgg_cd).map(r=>r.sgg_cd))];
  let cursor=0;
  const results=[];
  await Promise.all(Array.from({length:6},async()=>{while(cursor<codes.length)results.push(...await examine(codes[cursor++]));}));
  fs.writeFileSync(process.argv[2],JSON.stringify(results));
  console.log({targets:results.length,withParcelSales:results.filter(r=>r.sales.some(s=>s.parcel)).length});
}
main().catch(e=>{console.error(e);process.exitCode=1;});
