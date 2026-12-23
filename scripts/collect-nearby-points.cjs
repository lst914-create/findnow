#!/usr/bin/env node
/**
 * 전국 지하철역·초등학교 좌표를 카카오 로컬(카테고리 검색)에서 모아 src/lib/nearby-points.json에 둔다.
 * 단지의 '역세권'·'초품아'·도보 시간을 실제 거리로 계산하는 데 쓴다. (몇 달에 한 번 다시 실행하면 충분)
 *
 *   node scripts/collect-nearby-points.cjs
 *
 * 키: .env.local 의 KAKAO_REST_API_KEY
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const env = fs.readFileSync(path.join(ROOT, ".env.local"), "utf8");
const KEY = (env.match(/^KAKAO_REST_API_KEY=(.*)$/m) || env.match(/^NEXT_PUBLIC_KAKAO_REST_KEY=(.*)$/m) || [])[1]?.trim().replace(/^"|"$/g, "");
if (!KEY) throw new Error("KAKAO_REST_API_KEY가 .env.local에 없습니다.");
const CONCURRENCY = 3;
const CELL = 0.1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const load = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "src/lib", f), "utf8"));
const cells = new Set();
for (const a of [...load("apartments-master.json"), ...load("molit-source-apartments.json")]) {
  if (a.lat > 33 && a.lat < 39 && a.lng > 124 && a.lng < 132) cells.add(`${Math.floor(a.lng / CELL)},${Math.floor(a.lat / CELL)}`);
}

let calls = 0;
async function page(code, rect, n) {
  const url = `https://dapi.kakao.com/v2/local/search/category.json?category_group_code=${code}&rect=${rect.join(",")}&size=15&page=${n}`;
  for (let i = 0; i < 9; i++) {
    calls++;
    const res = await fetch(url, { headers: { Authorization: `KakaoAK ${KEY}` }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (res?.ok) return res.json();
    const body = res ? await res.text() : "";
    // 초당 호출 제한(code -10)도 400으로 온다: 쉬었다 다시 한다
    if (/"code":-10/.test(body)) { await sleep(2000 * (i + 1)); continue; }
    if (res && res.status !== 429 && res.status < 500) throw new Error(`카카오 ${res.status}: ${body.slice(0, 200)}`);
    await sleep(700 * (i + 1));
  }
  throw new Error("카카오 응답 없음");
}
async function collect(code, rect, out, depth = 0) {
  const first = await page(code, rect, 1);
  const total = first.meta.total_count;
  if (total > 45 && depth < 8) {
    const [x1, y1, x2, y2] = rect, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    for (const r of [[x1, y1, mx, my], [mx, y1, x2, my], [x1, my, mx, y2], [mx, my, x2, y2]]) await collect(code, r, out, depth + 1);
    return;
  }
  const docs = [...first.documents];
  for (let n = 2; n <= 3 && docs.length < total; n++) docs.push(...(await page(code, rect, n)).documents);
  for (const d of docs) out.set(d.id, d);
}

(async () => {
  const stations = new Map(), schools = new Map();
  const jobs = [...cells].flatMap((c) => {
    const [x, y] = c.split(",").map(Number);
    const rect = [x * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL].map((v) => Number(v.toFixed(5)));
    return [["SW8", rect, stations], ["SC4", rect, schools]];
  });
  let i = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (i < jobs.length) await collect(...jobs[i++]); }));
  const pt = (d, name) => [name, Number(Number(d.y).toFixed(5)), Number(Number(d.x).toFixed(5))];
  // 환승역은 노선마다 따로 나오므로 이름이 같고 400m 안이면 하나로 본다
  const st = [];
  for (const d of stations.values()) {
    const name = d.place_name.split(" ")[0];
    if (!/역$/.test(name)) continue;
    const p = pt(d, name);
    if (!st.some((q) => q[0] === name && Math.hypot((q[1] - p[1]) * 111, (q[2] - p[2]) * 88) < 0.4)) st.push(p);
  }
  const el = [...schools.values()].filter((d) => /초등학교$/.test(d.place_name) && /초등학교/.test(d.category_name)).map((d) => pt(d, d.place_name));
  st.sort((a, b) => a[0].localeCompare(b[0], "ko")); el.sort((a, b) => a[0].localeCompare(b[0], "ko"));
  fs.writeFileSync(path.join(ROOT, "src/lib/nearby-points.json"), JSON.stringify({ collectedAt: new Date().toISOString().slice(0, 10), stations: st, elementary: el }));
  console.log(`칸 ${cells.size}, 호출 ${calls}회 → 지하철역 ${st.length}곳, 초등학교 ${el.length}곳`);
})().catch((e) => { console.error(e.message); process.exit(1); });
