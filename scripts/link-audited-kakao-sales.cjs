// Apply only after audit-kakao-sale-archives.cjs has finished.
const fs = require("node:fs");
const aliases = require("../src/lib/apartment-id-aliases.json");
const master = require("../src/lib/apartments-master.json");
const source = require("../src/lib/molit-source-apartments.json");
const rows = new Map([...master,...source].map(r=>[r.id,r]));
const audit = JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
function names(name, apartment) {
  const base = name.normalize("NFKC").toLowerCase().replace(/[\s-]/g,"").replace(/아파트$/,"");
  const variants = new Set([base]);
  for (const token of [apartment.region,apartment.umd_nm,apartment.district].join(" ").split(/\s+/)) {
    const prefix = token.replace(/[시군구동읍면리]$/,"");
    if (prefix.length < 2) continue;
    for (const value of [...variants]) for (const form of [token,prefix])
      if (value.startsWith(form) && value.length-form.length >= 2) variants.add(value.slice(form.length));
  }
  return variants;
}
const proposals = [];
for (const record of audit) {
  const map = rows.get(record.id);
  if (aliases[map.id] || /예정|재건축/.test(map.name)) continue;
  const variants = names(map.name,map);
  const owners = new Set();
  for (const sale of record.sales) {
    if (!sale.parcel || sale.total !== sale.parcel || !sale.names.every(n=>[...names(n,map)].some(v=>variants.has(v)))) continue;
    owners.add(aliases[sale.id] || sale.id);
  }
  if (owners.size !== 1) continue;
  const [owner] = owners;
  if (!rows.has(owner) || map.id === owner) continue;
  const other = rows.get(owner);
  if (other.sgg_cd !== map.sgg_cd || other.jibun !== map.jibun) continue;
  if (map.id.startsWith("kapt-")) {
    // Different K-apt codes can represent distinct phases sharing a parcel.
    if (owner.startsWith("kapt-") || /예정|재건축/.test(other.name)) continue;
    if (other.built_year && map.built_year && Math.abs(other.built_year - map.built_year) > 2) continue;
    if (![...names(other.name,map)].some(v=>variants.has(v))) continue;
    if (map.isRentalOnly || /국민임대|영구임대|공공임대|행복주택|임대전용/.test(map.name)) continue;
    if (owner.startsWith("molit-") || owner.startsWith("kakao-")) proposals.push([owner,map.id]);
    continue;
  }
  if (owner.startsWith("molit-")) proposals.push([owner,map.id]);
  else if (owner.startsWith("kapt-") || owner.startsWith("kakao-")) proposals.push([map.id,owner]);
}
const links = proposals.filter(([id,to])=>proposals.filter(p=>p[0]===id).length===1 && !proposals.some(p=>p[0]===to));
console.log(JSON.stringify(links));
if (process.argv.includes("--apply")) {
  const updates = new Map(links);
  for (const id of Object.keys(aliases)) aliases[id]=updates.get(aliases[id])||aliases[id];
  for (const [id,to] of links) aliases[id]=to;
  const file=require.resolve("../src/lib/apartment-id-aliases.json");
  fs.writeFileSync(file+".tmp",JSON.stringify(Object.fromEntries(Object.entries(aliases).sort(([a],[b])=>a.localeCompare(b))),null,2)+"\n");
  fs.renameSync(file+".tmp",file);
}
