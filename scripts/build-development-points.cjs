/**
 * 주변 개발호재(철도·도로) 자료 만들기 → src/lib/development-points.json
 *
 * 실행: node scripts/build-development-points.cjs [받아 둔 OSM 파일 폴더]
 * 원본은 OpenStreetMap(ODbL, 화면에 출처 표시 필요)의 공사 중·계획 시설이다. 누구나 고칠 수 있는 지도라서
 * 아래 LINES·ROADS에 적어 둔, 따로 확인한 사업만 싣는다. 개통하면 그 줄을 지우고 다시 실행한다.
 */
const fs = require("fs"), path = require("path");
const CHECKED = "2026-12-26"; // 아래 표를 마지막으로 확인한 날

/** 표시 이름, 단계, 개통 목표(자료마다 다르면 비움), OSM 노선 이름 */
const LINES = [
  { name: "9호선 4단계 연장", stage: "공사 중", target: 2028, osm: /^9호선$/ },
  { name: "강동하남남양주선(9호선 연장)", stage: "계획", target: 2031, osm: /^강동하남남양주선$/ },
  { name: "동북선", stage: "공사 중", target: 2028, osm: /동북선$/ },
  { name: "월곶판교선", stage: "공사 중", target: 2029, osm: /^경강선$/, only: (p) => p[1] < 127.12 && p[0] < 37.5 },
  { name: "동탄인덕원선", stage: "공사 중", target: 2029, osm: /^동탄인덕원선$/ },
  { name: "신분당선 연장(광교~호매실)", stage: "공사 중", target: 2029, osm: /^신분당선$/, only: (p) => p[0] < 37.32 },
  { name: "신안산선", stage: "공사 중", target: 2028, osm: /^신안산선$/ },
  { name: "대장홍대선", stage: "공사 중", target: 2031, osm: /^대장홍대선$/ },
  { name: "7호선 도봉산~옥정 연장", stage: "공사 중", target: 2029, osm: /도봉산옥정선$/ },
  { name: "7호선 옥정~포천 연장", stage: "공사 중", osm: /^옥정포천선$/ },
  { name: "7호선 청라 연장", stage: "공사 중", target: 2029, osm: /^서울 지하철 7호선$/, only: (p) => p[1] < 126.75 },
  { name: "위례선(트램)", stage: "공사 중", target: 2027, osm: /^위례선( 지선)?$/ },
  { name: "송파하남선(3호선 연장)", stage: "계획", osm: /^송파하남선$/ },
  { name: "우이신설 연장선", stage: "공사 중", target: 2032, osm: /^우이신설 연장선$/ },
  { name: "GTX-A", stage: "공사 중", target: 2028, osm: null },
  { name: "GTX-B", stage: "공사 중", target: 2031, osm: null },
  { name: "GTX-C", stage: "공사 중", target: 2031, osm: null },
  { name: "동탄 트램", stage: "공사 중", target: 2031, osm: /^동탄트램 [12]호선$/ },
  { name: "부산 사상하단선", stage: "공사 중", target: 2029, osm: /^부산 도시철도 5호선$/ },
  { name: "부전마산선", stage: "공사 중", target: 2027, osm: /^(부전마산선|부전~마산 복선전철)$/ },
  { name: "대구산업선", stage: "공사 중", target: 2030, osm: /^대구산업선$/ },
  { name: "대구 4호선", stage: "계획", target: 2030, osm: /^대구 도시철도 4호선$/ },
  { name: "광주 2호선", stage: "공사 중", osm: /^광주 도시철도 2호선$/ },
  { name: "대전 2호선(트램)", stage: "공사 중", osm: /^대전 도시철도 2호선/ },
  { name: "춘천속초선", stage: "공사 중", target: 2029, osm: /^춘천속초선$/ },
  { name: "동해선 강릉~제진", stage: "공사 중", target: 2030, osm: /^동해선$/, only: (p) => p[0] > 37.75 },
  { name: "남부내륙선", stage: "공사 중", osm: /^남부내륙선$/ },
  { name: "4호선", stage: "공사 중", target: 2027 }, { name: "수인분당선", stage: "공사 중", target: 2028 },
  { name: "1호선", stage: "공사 중", target: 2030 }, { name: "대경선", stage: "계획", target: 2029 }, { name: "서해선", stage: "공사 중", target: 2028 },
];
/** 가까운 노선만으로 알 수 없는 역 */
const STATIONS = { 과천정보타운: "4호선", 학익: "수인분당선", 회천중앙: "1호선", 창릉: "GTX-A", 내포: "서해선", 원대: "대경선", "948": "강동하남남양주선(9호선 연장)", "949": "강동하남남양주선(9호선 연장)", 양양: "춘천속초선", 양구: "춘천속초선", 테크노폴리스: "대구산업선", "서재·세천": "대구산업선", "005-1": "7호선 청라 연장" };
/** 기존 역에 새로 서는 GTX (공사 중·개통 전인 역만) */
const GTX = {
  "GTX-A": ["삼성"],
  "GTX-B": ["인천대입구", "인천시청", "부평", "부천종합운동장", "신도림", "여의도", "용산", "서울", "청량리", "상봉", "별내", "평내호평", "마석"],
  "GTX-C": ["덕정", "의정부", "창동", "광운대", "청량리", "왕십리", "삼성", "양재", "정부과천청사", "인덕원", "금정", "의왕", "수원", "상록수"],
};
/** 새로 짓는 구간이 확인된 고속도로. 그 밖의 고속도로는 보수·나들목 공사가 섞여 있어 싣지 않는다. */
const MOTORWAYS = /^(세종포천고속도로(오송지선)?|수도권제2순환고속도로|계양강화고속도로|울산외곽순환고속도로|함양울산고속도로|익산평택고속도로)$/;
const ROADS = /(대교|지하도로|광역도로|우회도로|연결도로|간 ?도로|확포장|도로 ?개설|터널|진입도로)/;
const OLD = /^\(?구\)?[ )]|완공|폐/;

const KR = 'area["ISO3166-1"="KR"][admin_level=2]->.k;';
const QUERIES = {
  rail: `(node["railway"~"^(construction|proposed)$"](area.k);node[~"^(construction|proposed):railway$"~"^(station|tram_stop)$"](area.k););out tags center;`,
  railgeom: `(way["railway"~"^(construction|proposed)$"]["name"](area.k);way[~"^(construction|proposed):railway$"~"^(rail|subway|light_rail|tram)$"]["name"]["railway"!~"^(rail|subway|light_rail)$"](area.k););out tags geom;`,
  openst: `node["railway"="station"](area.k);out tags center;`,
  roadgeom: `way["highway"~"^(construction|proposed)$"]["name"](area.k);out tags geom;`,
};
const HOSTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function load(kind) {
  const cached = process.argv[2] && path.join(process.argv[2], `osm-${kind}.json`);
  if (cached && fs.existsSync(cached)) return JSON.parse(fs.readFileSync(cached, "utf8")).elements;
  for (let i = 0; i < 6; i++) {
    try {
      const res = await fetch(HOSTS[i % 2], { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "map-data-check/1.0" }, body: "data=" + encodeURIComponent(`[out:json][timeout:90];${KR}${QUERIES[kind]}`), signal: AbortSignal.timeout(90000) });
      if (res.ok) {
        const json = await res.json();
        if (!json.remark && json.elements.length) { if (cached) fs.writeFileSync(cached, JSON.stringify(json)); return json.elements; }
      }
    } catch { /* 다른 서버로 다시 */ }
    await wait(4000);
  }
  throw new Error(`${kind} 자료를 받지 못했습니다.`);
}

const meters = (a, b) => Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 88800);
const round = (n) => Math.round(n * 1e5) / 1e5;
/** 선을 약 150m 간격의 점으로 바꾼다 */
function sample(ways, keep = () => true) {
  const out = [];
  for (const way of ways) {
    let prev = null;
    for (const v of way.geometry || []) {
      const p = [v.lat, v.lon];
      if (prev) for (let n = Math.floor(meters(prev, p) / 150), i = 1; i <= n; i++) out.push([prev[0] + ((p[0] - prev[0]) * i) / (n + 1), prev[1] + ((p[1] - prev[1]) * i) / (n + 1)]);
      out.push(p); prev = p;
    }
  }
  const kept = [], cells = new Map();
  for (const p of out.filter(keep)) {
    const x = Math.round(p[0] / 0.0015), y = Math.round(p[1] / 0.0015);
    let near = false;
    for (let i = -1; i <= 1 && !near; i++) for (let j = -1; j <= 1 && !near; j++) near = (cells.get(`${x + i},${y + j}`) || []).some((q) => meters(p, q) < 110);
    if (near) continue;
    kept.push([round(p[0]), round(p[1])]);
    cells.set(`${x},${y}`, [...(cells.get(`${x},${y}`) || []), p]);
  }
  return kept;
}

(async () => {
  const rail = await load("rail"), geom = await load("railgeom"), open = await load("openst"), road = await load("roadgeom");
  const lines = LINES.map((l) => ({ ...l, points: l.osm ? sample(geom.filter((w) => l.osm.test(w.tags.name)), l.only) : [] }));

  const stations = [], dropped = [];
  const push = (line, name, p) => { if (!stations.some((s) => s.line === line && s.name === name && meters(s.p, p) < 1000)) stations.push({ line, name, p: p.map(round) }); };
  for (const e of rail) {
    const t = e.tags || {}, kind = t["construction:railway"] || t["proposed:railway"] || t.proposed || t.construction;
    if (e.type !== "node" || !t.name || !/^(station|tram_stop)$/.test(kind || "")) continue;
    const p = [e.lat, e.lon], name = t.name.replace(/역$/, "");
    if (STATIONS[name]) { push(STATIONS[name], name, p); continue; }
    const near = lines.map((l) => ({ l, d: Math.min(Infinity, ...l.points.map((q) => meters(p, q))) })).filter((x) => x.d < 250).sort((a, b) => a.d - b.d);
    if (!near.length) { dropped.push(name); continue; }
    for (const { l } of near.slice(0, 2)) push(l.name, name, p);
  }
  for (const [line, names] of Object.entries(GTX)) for (const name of names) {
    const hit = open.find((s) => (s.tags.name === name || s.tags.name === name + "역") && s.lat > 37 && s.lat < 38.1 && s.lon < 127.6);
    if (hit) push(line, name, [hit.lat, hit.lon]); else dropped.push(line + " " + name);
  }

  const roads = new Map();
  for (const w of road) {
    const name = w.tags.name.replace(/\s*\((20\d\d).*$/, "").trim(), type = w.tags.construction || w.tags.proposed || "";
    if (OLD.test(name) || !(MOTORWAYS.test(name) || (!/고속도로/.test(name) && ROADS.test(name) && /^(motorway|trunk|primary|secondary|tertiary)$/.test(type)))) continue;
    const key = name.replace(/\s/g, "").replace(/-/g, "~"), r = roads.get(key) || { name, ways: [], building: 0 };
    r.ways.push(w); if (w.tags.highway === "construction") r.building++;
    roads.set(key, r);
  }
  const out = {
    checked: CHECKED,
    lines: lines.filter((l) => l.points.length || stations.some((s) => s.line === l.name)).map(({ name, stage, target, points }) => ({ name, stage, ...(target ? { target } : {}), points })),
    stations: stations.map(({ line, name, p }) => [line, name, ...p]),
    roads: [...roads.values()].map((r) => ({ name: r.name, stage: r.building ? "공사 중" : "계획", points: sample(r.ways) })),
  };
  fs.writeFileSync(path.join(__dirname, "../src/lib/development-points.json"), JSON.stringify(out));
  console.log("노선", out.lines.map((l) => `${l.name}:${l.points.length}점/${stations.filter((s) => s.line === l.name).length}역`).join(", "));
  console.log("역", stations.length, "뺀 역:", dropped.join(" "));
  console.log("도로", out.roads.length, out.roads.map((r) => r.name + "/" + r.stage + r.points.length).join("; "));
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
