/**
 * 서울 토지거래허가(토허제) 승인 내역을 받아 자치구·월·단지별로 집계해 R2에 저장한다.
 * GitHub Actions(land-permits.yml)가 매일 실행한다.
 *
 *   npx tsx --env-file=.env.local scripts/sync-land-permits.ts          # 최근 3개월만 다시 받기
 *   npx tsx --env-file=.env.local scripts/sync-land-permits.ts --full   # 2025-10부터 전부
 *   … --dry-run  : R2에 쓰지 않고 결과만 출력
 */
import { getR2JsonObject, putR2JsonObject } from "../src/lib/r2TransactionArchive";
import { APARTMENTS_DATA } from "../src/lib/apartments";
import {
  aggregatePermits,
  complexKey,
  currentYmKst,
  fetchPermitMonth,
  LAND_PERMITS_KEY,
  LAND_PERMITS_START_YM,
  monthRange,
  normalizeJibun,
  SEOUL_GU,
  summarizeLandPermits,
  type LandPermitSnapshot,
} from "../src/lib/landPermits";

const args = new Set(process.argv.slice(2));
const FULL = args.has("--full");
const DRY = args.has("--dry-run");
const RECENT_MONTHS = 3; // 처리 지연·정정분을 반영하려고 최근 몇 달은 매일 다시 받는다

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function buildAptIndex() {
  const index = new Map<string, string>();
  const meta = new Map<string, { name: string; gu: string; dong: string }>();
  for (const a of APARTMENTS_DATA) {
    if (!a.region?.startsWith("서울 ")) continue;
    const gu = a.region.split(/\s+/)[1];
    const jibun = normalizeJibun(a.jibun || "");
    if (!gu || !a.district || !jibun) continue;
    const key = complexKey(gu, a.district, jibun);
    if (!index.has(key)) index.set(key, a.id);
    meta.set(a.id, { name: a.name, gu, dong: a.district });
  }
  return { index, meta };
}

async function main() {
  const to = currentYmKst();
  const previous = FULL ? null : await getR2JsonObject<LandPermitSnapshot | null>(LAND_PERMITS_KEY, null);
  const allMonths = monthRange(LAND_PERMITS_START_YM, to);
  const months = previous ? allMonths.slice(-RECENT_MONTHS) : allMonths;
  const snap: LandPermitSnapshot = previous || { version: 1, generatedAt: "", cells: {}, complexes: {} };
  const { index, meta } = buildAptIndex();
  console.log(`단지 지번 ${index.size.toLocaleString()}개 · 받을 달 ${months[0]}~${months.at(-1)} (${months.length}개월 × ${SEOUL_GU.length}개 구)`);

  let calls = 0, failures = 0;
  for (const { code, name } of SEOUL_GU) {
    snap.cells[name] ||= {};
    for (const ym of months) {
      try {
        const rows = await fetchPermitMonth(code, ym);
        const cell = aggregatePermits(rows, name, index);
        snap.cells[name][ym] = cell;
        for (const id of Object.keys(cell.complexes)) {
          const m = meta.get(id);
          if (m) snap.complexes[id] = m;
        }
      } catch (error) {
        failures++;
        console.error(`  실패 ${name} ${ym}: ${error instanceof Error ? error.message : error}`);
      }
      calls++;
      await sleep(400);
    }
    const s = months.map((m) => snap.cells[name][m]?.permit ?? "-").join(" ");
    console.log(`${name.padEnd(5)} ${s}`);
  }

  if (failures > calls / 4) throw new Error(`실패가 너무 많아 저장하지 않습니다 (${failures}/${calls})`);
  snap.generatedAt = new Date().toISOString();
  const sum = summarizeLandPermits(snap);
  console.log(`${sum.year}년 서울 허가 ${sum.total.toLocaleString()}건 (주거용 ${sum.residential.toLocaleString()}, 아파트 단지 매칭 ${sum.apt.toLocaleString()}) · 실패 ${failures}/${calls}`);
  console.log("월별:", sum.months.map((m) => `${m.slice(5)}월 ${sum.monthly[m].permit}/${sum.monthly[m].apt}`).join(", "));
  if (DRY) return;
  await putR2JsonObject(LAND_PERMITS_KEY, snap);
  console.log(`저장: ${LAND_PERMITS_KEY}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
