// Fold management units of one complex into the unit that carries its trades, and list the
// remaining no-price complexes with RTMS name candidates for review.
//
// K-apt registers one complex as several entries (주상복합동/아파트동, 제1·제2, 1관리·2관리) on
// different parcels. MOLIT reports all trades under one of them, so the others never get a
// price and are hidden on the map. An alias hides the duplicate and shows its trades together.
//
//   node --env-file=.env.local --import tsx scripts/reconcile-complex-units.cjs 41310 11380 [--apply]
//   node --env-file=.env.local --import tsx scripts/reconcile-complex-units.cjs --all [--apply]
const fs = require("node:fs");
const catalog = require("../src/lib/apartments-master.json");
const overrides = require("../src/lib/apartment-overrides.json");
const sources = require("../src/lib/molit-source-apartments.json");
const aliases = require("../src/lib/apartment-id-aliases.json");
const { buildR2MarkerPriceForApartment } = require("../src/lib/markerPriceLogic.ts");
const { getR2MarkerPriceIndex } = require("../src/lib/r2TransactionArchive.ts");
const { getApartmentIdsForCanonicalId } = require("../src/lib/apartments.ts");

const MAX_DISTANCE_M = 300;
const TRANSLITERATION = [[/디엠씨/g, "dmc"], [/에스케이/g, "sk"], [/엘에이치/g, "lh"], [/지에스/g, "gs"], [/케이씨씨/g, "kcc"], [/이편한세상/g, "e편한세상"]];
const clean = (value) => {
  let s = String(value || "").normalize("NFKC").toLowerCase();
  for (const [from, to] of TRANSLITERATION) s = s.replace(from, to);
  return s.replace(/[\s()[\]·.,-]/g, "");
};
// 같은 단지의 관리 단위를 구분하는 꼬리표만 지운다. 단지·차수 번호(5단지, 2차)는 남긴다.
function unitBase(name) {
  let s = clean(name).replace(/주상복합|오피스텔|상가|아파트/g, "");
  for (let i = 0; i < 3; i++) s = s.replace(/(?:제?\d+관리|제\d+|\d+동(?:~\d+동)?|\d+~\d+동|[a-z]\d*)$/, "");
  return s;
}
const rental = (row) => Boolean(row.isRentalOnly) || /임대|행복주택|청년|안심주택|국민주택/.test(String(row.name || ""));
const dongOf = (row) => clean(row.umd_nm || row.district);
const meters = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
const years = (() => { const y = new Date().getFullYear(); return [y - 5, y - 4, y - 3, y - 2, y - 1, y]; })();

const has = (p) => Boolean(p && (p.sale || p.jeonse || p.wolse));
// 지역별 마커 가격 인덱스를 먼저 보고, 인덱스에 없는 단지만 거래를 직접 읽는다.
async function priced(row, cache, index) {
  if (index?.complete && Object.hasOwn(index.prices, row.id)) return has(index.prices[row.id]);
  if (!cache.has(row.id)) {
    cache.set(row.id, buildR2MarkerPriceForApartment(row, years, 0, getApartmentIdsForCanonicalId(row.id))
      .then(has)
      .catch(() => null));
  }
  return cache.get(row.id);
}

async function main() {
  const args = process.argv.slice(2);
  const all = [...catalog, ...overrides].filter((row) => !aliases[row.id] && /^\d{5}$/.test(String(row.sgg_cd || "")) && row.lat > 33 && row.lng > 124);
  const codes = args.includes("--all") ? [...new Set(all.map((row) => row.sgg_cd))] : args.filter((a) => /^\d{5}$/.test(a));
  if (!codes.length) throw new Error("시군구 코드 또는 --all을 지정하세요");
  const updates = new Map(), review = [], cache = new Map();
  let checked = 0, missing = 0;
  for (const code of codes) {
    const rows = all.filter((row) => row.sgg_cd === code);
    const index = await getR2MarkerPriceIndex(code).catch(() => null);
    const flags = [];
    for (let i = 0; i < rows.length; i += 8) flags.push(...await Promise.all(rows.slice(i, i + 8).map((row) => priced(row, cache, index))));
    const noPrice = rows.filter((_, i) => flags[i] === false);
    checked += rows.length;
    missing += noPrice.length;
    for (const row of noPrice) {
      if (rental(row)) continue; // 임대 단지는 매매가 없는 게 정상
      const siblings = rows.filter((other, i) => other.id !== row.id && flags[i] === true
        && dongOf(other) === dongOf(row) && unitBase(other.name).length >= 3 && unitBase(other.name) === unitBase(row.name)
        && rental(other) === rental(row) && meters(row, other) <= MAX_DISTANCE_M);
      if (siblings.length === 1) {
        updates.set(row.id, siblings[0].id);
        continue;
      }
      // 지번이 실거래와 다른 단지: 같은 동의 RTMS 단지명 후보를 붙여 검수 목록으로 남긴다.
      const base = unitBase(row.name);
      const candidates = sources.filter((s) => s.sgg_cd === code && clean(s.district).endsWith(dongOf(row))
        && base.length >= 2 && (unitBase(s.name).includes(base) || base.includes(unitBase(s.name)) && unitBase(s.name).length >= 2));
      review.push({ id: row.id, name: row.name, dong: row.umd_nm || row.district, jibun: row.jibun,
        siblings: siblings.map((s) => s.name), rtms: candidates.slice(0, 5).map((s) => `${s.name} ${s.jibun}`) });
    }
    console.log(`[${code}] 단지 ${rows.length} · 시세 없음 ${noPrice.length} · 묶음 ${[...updates.values()].filter((t) => rows.some((r) => r.id === t)).length}`);
  }
  const named = (id) => all.find((row) => row.id === id)?.name;
  console.log(JSON.stringify({ checked, noPrice: missing, aliases: updates.size, review: review.length,
    examples: [...updates].slice(0, 15).map(([from, to]) => `${named(from)} → ${named(to)}`) }, null, 1));
  fs.writeFileSync(".tools/complex-unit-review.json", JSON.stringify(review, null, 1));
  if (args.includes("--apply") && updates.size) {
    for (const id of Object.keys(aliases)) aliases[id] = updates.get(aliases[id]) || aliases[id];
    for (const [id, target] of updates) aliases[id] = target;
    const file = require.resolve("../src/lib/apartment-id-aliases.json");
    fs.writeFileSync(file + ".tmp", JSON.stringify(Object.fromEntries(Object.entries(aliases).sort(([a], [b]) => a.localeCompare(b))), null, 2) + "\n");
    fs.renameSync(file + ".tmp", file);
    console.log("apartment-id-aliases.json 갱신");
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
