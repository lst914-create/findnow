#!/usr/bin/env node
/**
 * K-apt 기본정보로 단지 목록(src/lib/apartments-master.json)의 세대수·사용승인연도·동 수·최고층을 바로잡는다.
 *
 *   node scripts/refresh-kapt-basics.cjs fetch   # K-apt에서 받아 scripts/data/kapt-basics.json에 쌓는다 (중단 후 다시 실행하면 이어서 받음)
 *   node scripts/refresh-kapt-basics.cjs apply   # 받은 값을 apartments-master.json에 반영한다
 *
 * 키: .env.local 의 DATA_GO_KR_API_KEY (또는 NEXT_PUBLIC_DATA_GO_KR_API_KEY)
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const MASTER = path.join(ROOT, "src/lib/apartments-master.json");
const CACHE_DIR = path.join(ROOT, "scripts/data");
const CACHE = path.join(CACHE_DIR, "kapt-basics.json");
const CONCURRENCY = Number(process.env.KAPT_CONCURRENCY || 1);
/** 공공데이터 키의 초당 호출 제한을 넘지 않도록 요청 사이에 쉬는 시간(ms) */
const GAP_MS = Number(process.env.KAPT_GAP_MS || 1100);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function apiKey() {
  const env = fs.readFileSync(path.join(ROOT, ".env.local"), "utf8");
  const m = env.match(/^DATA_GO_KR_API_KEY=(.*)$/m) || env.match(/^NEXT_PUBLIC_DATA_GO_KR_API_KEY=(.*)$/m);
  if (!m) throw new Error("DATA_GO_KR_API_KEY가 .env.local에 없습니다.");
  const raw = m[1].trim().replace(/^"|"$/g, "");
  return raw.includes("%") ? raw : encodeURIComponent(raw);
}

const loadCache = () => (fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, "utf8")) : {});
const saveCache = (cache) => {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify(cache));
};

async function fetchOne(key, code) {
  const url = `https://apis.data.go.kr/1613000/AptBasisInfoServiceV5/getAphusBassInfoV5?serviceKey=${key}&kaptCode=${encodeURIComponent(code)}`;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const text = await res.text();
      // 초당 호출 제한: 잠깐 쉬고 다시. 일일 호출 제한: 멈춘다.
      if (/PER_SECOND/.test(text)) { await sleep(5000 * (attempt + 1)); continue; }
      if (/LIMITED_NUMBER_OF_SERVICE_REQUESTS/.test(text)) return { limit: true };
      const json = JSON.parse(text);
      const item = json?.response?.body?.item;
      if (!item) return { missing: true };
      return {
        hh: Number(item.kaptdaCnt) || Number(item.hoCnt) || 0,
        use: String(item.kaptUsedate || ""),
        dong: Number(item.kaptDongCnt) || 0,
        top: Number(item.kaptTopFloor) || 0,
        m60: Number(item.kaptMparea60) || 0,
        m85: Number(item.kaptMparea85) || 0,
        m135: Number(item.kaptMparea135) || 0,
        m136: Number(item.kaptMparea136) || 0,
      };
    } catch {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  return null;
}

async function fetchAll() {
  const key = apiKey();
  const master = JSON.parse(fs.readFileSync(MASTER, "utf8"));
  const cache = loadCache();
  const todo = master.filter((a) => String(a.id).startsWith("kapt-") && !cache[a.id]).map((a) => a.id);
  console.log(`K-apt 기본정보: 받을 단지 ${todo.length}곳 (이미 받은 곳 ${Object.keys(cache).length})`);
  let done = 0;
  let stop = false;
  let index = 0;
  const worker = async () => {
    while (!stop && index < todo.length) {
      const id = todo[index++];
      const result = await fetchOne(key, id.slice(5));
      if (result?.limit) {
        stop = true;
        console.log("일일 호출 한도에 걸렸습니다. 내일 다시 실행하면 이어서 받습니다.");
        break;
      }
      if (result) cache[id] = result;
      await sleep(GAP_MS);
      if (++done % 100 === 0) {
        saveCache(cache);
        console.log(`  ${done}/${todo.length}`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  saveCache(cache);
  console.log(`완료: 저장된 단지 ${Object.keys(cache).length}곳`);
}

function apply() {
  const master = JSON.parse(fs.readFileSync(MASTER, "utf8"));
  const cache = loadCache();
  const stats = { household: 0, year: 0, dong: 0, floor: 0, region: 0 };
  for (const apt of master) {
    // 세종시는 구가 없어 "세종 null"로 들어간 지역명을 고친다
    if (typeof apt.region === "string" && /\bnull\b/.test(apt.region)) {
      apt.region = apt.region.replace(/\s*null\b/g, "").trim();
      stats.region++;
    }
    // K-apt 단지명에 붙은 관리사무소 표기를 뗀다 (예: "서울아파트관리사무소" → "서울아파트")
    if (typeof apt.name === "string" && /관리사무소$/.test(apt.name)) {
      const cleaned = apt.name.replace(/\s*제?\d*\s*관리사무소$/, "").trim();
      if (cleaned.length >= 2) { apt.name = cleaned; stats.name = (stats.name || 0) + 1; }
    }
    const k = cache[apt.id];
    if (!k || k.missing) continue;
    if (k.hh > 0 && apt.household_count !== k.hh) { apt.household_count = k.hh; stats.household++; }
    const year = /^\d{8}$/.test(k.use) ? Number(k.use.slice(0, 4)) : 0;
    if (year >= 1950 && year <= new Date().getFullYear() + 3 && apt.built_year !== year) {
      apt.built_year = year;
      apt.approval_date = `${k.use.slice(0, 4)}-${k.use.slice(4, 6)}-${k.use.slice(6, 8)}`;
      stats.year++;
    }
    if (k.dong > 0 && apt.dong_count !== k.dong) { apt.dong_count = k.dong; stats.dong++; }
    if (k.top > 0 && apt.floor_top !== k.top) { apt.floor_top = k.top; stats.floor++; }
  }
  fs.writeFileSync(MASTER, JSON.stringify(master));
  console.log("반영:", stats);
}

const mode = process.argv[2];
if (mode === "fetch") fetchAll().catch((e) => { console.error(e); process.exit(1); });
else if (mode === "apply") apply();
else console.log("사용법: node scripts/refresh-kapt-basics.cjs fetch|apply");
