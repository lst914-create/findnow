#!/usr/bin/env node
/**
 * K-apt 기본정보로 단지 목록(src/lib/apartments-master.json)의 세대수·사용승인연도·동 수·최고층을 바로잡는다.
 *
 *   node scripts/refresh-kapt-basics.cjs fetch   # K-apt에서 받아 scripts/data/kapt-basics.json에 쌓는다 (중단 후 다시 실행하면 이어서 받음)
 *   node scripts/refresh-kapt-basics.cjs recheck # 호수(ho)를 아직 안 받은 단지 중 세대수가 부풀었을 수 있는 곳을 다시 받는다 (큰 단지부터, 이어서 받기 가능)
 *   node scripts/refresh-kapt-basics.cjs apply   # 확인된 값만 src/lib/apartment-facts.json에 쓴다 (사이트는 이 값만 보여 준다)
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
/** 사이트의 단지 상세(/api/kapt)도 같은 키의 하루 한도를 쓰므로, 한 번에 이만큼만 받고 나머지는 남겨 둔다 */
const MAX_PER_RUN = Number(process.env.KAPT_MAX || 3000);
/** 먼저 받을 단지 ID 목록 파일(JSON 배열). 거래가 많은 단지부터 채울 때 쓴다 */
const FIRST = process.env.KAPT_FIRST ? JSON.parse(fs.readFileSync(process.env.KAPT_FIRST, "utf8")) : [];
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
      // 공공데이터포털 장애 응답(HTTP_ERROR 등)은 "자료 없는 단지"가 아니다. 기록하지 않고 멈춰서 다음에 다시 받는다.
      if (!json?.response?.body) {
        if (attempt < 2) { await sleep(3000); continue; }
        return { down: true };
      }
      const item = json.response.body.item;
      if (!item) return { missing: true };
      return {
        hh: Number(item.kaptdaCnt) || 0,
        ho: Number(item.hoCnt) || 0,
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

/**
 * K-apt의 세대수(kaptdaCnt)는 평형 구간별 세대수를 더한 값인데, 같은 세대를 두 구간에 겹쳐 적은 단지가 많다
 * (예: 청라호수공원 한신더휴 898 + 898 = 1,796, 실제 898). 호수(hoCnt)가 더 작으면 호수를 쓴다. /api/kapt와 같은 규칙.
 */
const buckets = (k) => [k.m60, k.m85, k.m135, k.m136].filter(Boolean);
const overlaps = (k) => new Set(buckets(k)).size < buckets(k).length;
function households(k) {
  // 호수를 아직 못 받았는데 겹쳐 적힌 것으로 보이면, 같은 값은 한 번만 더한다 (호수를 받은 91곳 중 87곳이 이 값과 같았다)
  if (k.ho === undefined) return overlaps(k) ? Math.min([...new Set(buckets(k))].reduce((a, b) => a + b, 0), k.hh || Infinity) : k.hh || 0;
  // 호수가 한 평형 구간의 세대수보다 5% 넘게 적으면 호수를 잘못 적은 것이다 (173세대인데 호수 13).
  // 몇 세대 차이는 흔하다 (열매마을4단지: 가장 큰 구간 1,086, 호수 1,084)
  return k.ho > 0 && (!k.hh || k.ho < k.hh) && k.ho >= 0.95 * Math.max(0, ...buckets(k)) ? k.ho : k.hh || 0;
}

/** recheck: 이미 받은 단지의 호수를 채운다. 구간이 하나뿐이면 겹칠 수 없어 건너뛴다. */
async function fetchAll(recheck = false) {
  const key = apiKey();
  const master = JSON.parse(fs.readFileSync(MASTER, "utf8"));
  const cache = loadCache();
  const todo = recheck
    ? Object.keys(cache).filter((id) => cache[id].hh && cache[id].ho === undefined && buckets(cache[id]).length > 1)
        .sort((a, b) => Number(overlaps(cache[b])) - Number(overlaps(cache[a])) || cache[b].hh - cache[a].hh)
    : master.filter((a) => String(a.id).startsWith("kapt-") && !cache[a.id]).map((a) => a.id);
  const rank = new Map(FIRST.map((id, i) => [id, i]));
  if (!recheck) todo.sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity) || 0);
  const remaining = todo.length;
  todo.length = Math.min(todo.length, MAX_PER_RUN);
  console.log(`K-apt 기본정보: 남은 단지 ${remaining}곳 중 이번에 ${todo.length}곳 (이미 받은 곳 ${Object.keys(cache).length})`);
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
      if (result?.down) {
        stop = true;
        console.log("K-apt API가 오류를 돌려줍니다. 나중에 다시 실행하면 이어서 받습니다.");
        break;
      }
      if (result && !(recheck && result.missing)) cache[id] = result;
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

/**
 * 사이트가 믿고 보여 줄 값만 { 단지ID: [사용승인일 또는 연도, 세대수, 동 수, 최고층] } 으로 쓴다. 0은 모름.
 * K-apt에서 아직 못 받은 단지는 국토부 실거래에 적힌 건축연도(scripts/data/trade-build-years.json)만 쓴다.
 */
function apply() {
  // K-apt에 따로 등록되지 않아 건축물대장으로 확인한 단지를 함께 쓴다
  const cache = { ...loadCache(), ...JSON.parse(fs.readFileSync(path.join(CACHE_DIR, "building-register-facts.json"), "utf8")) };
  const yearsFile = path.join(CACHE_DIR, "trade-build-years.json");
  const tradeYears = fs.existsSync(yearsFile) ? JSON.parse(fs.readFileSync(yearsFile, "utf8")) : {};
  const facts = {};
  for (const [id, year] of Object.entries(tradeYears)) facts[id] = [year, 0, 0, 0];
  let verified = 0;
  for (const [id, k] of Object.entries(cache)) {
    if (!k || k.missing) continue;
    const year = /^\d{8}$/.test(k.use) ? Number(k.use.slice(0, 4)) : 0;
    const ok = year >= 1950 && year <= new Date().getFullYear() + 3;
    facts[id] = [ok ? Number(k.use) : facts[id]?.[0] || 0, households(k), k.dong || 0, k.top || 0];
    verified++;
  }
  const sorted = Object.fromEntries(Object.keys(facts).sort().map((id) => [id, facts[id]]));
  fs.writeFileSync(path.join(ROOT, "src/lib/apartment-facts.json"), JSON.stringify(sorted));
  console.log(`반영: K-apt 확인 ${verified}곳, 실거래 건축연도만 ${Object.keys(facts).length - verified}곳`);
}

const mode = process.argv[2];
if (mode === "fetch") fetchAll().catch((e) => { console.error(e); process.exit(1); });
else if (mode === "recheck") fetchAll(true).catch((e) => { console.error(e); process.exit(1); });
else if (mode === "apply") apply();
else console.log("사용법: node scripts/refresh-kapt-basics.cjs fetch|recheck|apply");
