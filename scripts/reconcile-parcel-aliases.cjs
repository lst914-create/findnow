// Run from the repository root. Preview by default, persist with --apply.
const fs = require("node:fs");
const directory = "./src/lib/";
const read = name => JSON.parse(fs.readFileSync(directory + name + ".json", "utf8"));
const aliases = read("apartment-id-aliases");
const rows = new Map([...read("apartments-master"), ...read("apartment-overrides")].map(row => [row.id, row]));
const clean = value => String(value || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const groups = new Map();
for (const row of rows.values()) {
  if (aliases[row.id]) continue;
  const dong = clean(row.umd_nm || row.district);
  const lot = clean(row.jibun);
  const name = clean(row.name).replace(/아파트$/, "");
  if (!/^\d{5}$/.test(row.sgg_cd) || !dong || !/^산?\d+(?:-\d+)?$/.test(lot) || !name) continue;
  const key = [row.sgg_cd, dong, lot, name].join("|");
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(row);
}
const updates = new Map();
// A phase number can be recorded as either "4" or "4차" in the same lot.
const phaseKey = row => {
  const dong = clean(row.umd_nm || row.district);
  const lot = clean(row.jibun);
  const name = clean(row.name).replace(/아파트$/, "").replace(/(\d+)차$/, "$1");
  if (!/^\d{5}$/.test(row.sgg_cd) || !dong || !/^산?\d+(?:-\d+)?$/.test(lot) || !name) return null;
  return JSON.stringify([row.sgg_cd, dong, lot, name]);
};
const masters = new Map();
for (const row of rows.values()) {
  const key = phaseKey(row);
  if (!key || aliases[row.id] || !row.id.startsWith("kapt-")) continue;
  masters.set(key, [...(masters.get(key) || []), row]);
}
for (const row of [...rows.values(), ...read("molit-source-apartments")]) {
  if (aliases[row.id] || !/^(kakao|molit)-/.test(row.id)) continue;
  const candidates = masters.get(phaseKey(row));
  if (candidates?.length !== 1) continue;
  const target = candidates[0];
  if (row.built_year > 0 && row.built_year === target.built_year &&
      Boolean(row.isRentalOnly) === Boolean(target.isRentalOnly)) updates.set(row.id, target.id);
}
for (const group of groups.values()) {
  if (group.length !== 2) continue;
  const kapt = group.find(row => row.id.startsWith("kapt-"));
  const kakao = group.find(row => row.id.startsWith("kakao-"));
  if (!kapt || !kakao || ![kapt, kakao].every(row => row.lat > 33 && row.lat < 39 && row.lng > 124 && row.lng < 132)) continue;
  if (Boolean(kapt.isRentalOnly) !== Boolean(kakao.isRentalOnly)) continue;
  const distance = Math.hypot((kapt.lat - kakao.lat) * 111320, (kapt.lng - kakao.lng) * 111320 * Math.cos(kapt.lat * Math.PI / 180));
  if (distance <= 50) updates.set(kakao.id, kapt.id);
}
console.log(JSON.stringify({ newAliases: updates.size, examples: [...updates].slice(0, 5) }));
if (process.argv.includes("--apply") && updates.size) {
  for (const id of Object.keys(aliases)) aliases[id] = updates.get(aliases[id]) || aliases[id];
  for (const [id, target] of updates) aliases[id] = target;
  const file = directory + "apartment-id-aliases.json";
  fs.writeFileSync(file + ".tmp", JSON.stringify(Object.fromEntries(Object.entries(aliases).sort(([a], [b]) => a.localeCompare(b))), null, 2) + "\n");
  fs.renameSync(file + ".tmp", file);
}
