import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { REDEVELOPMENT_DATA } from "../src/lib/redevelopment";
import { assertR2TransactionArchiveConfigured, getR2JsonObject, putR2JsonObject } from "../src/lib/r2TransactionArchive";

const API_URL = "https://api.odcloud.kr/api/15160169/v1/uddi:4d7f16a9-b0fd-4d07-b266-d0ad82aeaf34";
const PAGE_SIZE = 1000;
const DATA_KEY = "redevelopment/national-baseline/v1/current.json.gz";
const MANIFEST_KEY = "redevelopment/national-baseline/v1/manifest.json.gz";

type SourceRow = Record<string, unknown>;
type BaselineRecord = {
  id: string;
  province: string;
  municipality: string;
  zoneName: string;
  stage: string;
  projectType: string;
  implementer: string;
  plannedUnits: number | null;
  sourceRow: SourceRow;
  mapMatch: "matched" | "ambiguous" | "unmatched";
  matchedZoneIds: string[];
};

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
}

function pick(row: SourceRow, names: string[]): string {
  const key = Object.keys(row).find((candidate) => names.includes(candidate.replace(/\s+/g, "").toLowerCase()));
  return key ? String(row[key] ?? "").trim() : "";
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[\s·ㆍ,()（）]/g, "").replace(/제\d+/g, "").replace(/(주택재개발|주택재건축|재개발|재건축|정비사업|구역|지구|아파트)$/g, "");
}

function normalizeLocality(value: string): string {
  return normalizeName(value)
    .replace(/특별자치도|특별자치시|특별시|광역시|자치구/g, "")
    .replace(/(?<=[가-힣])시(?=[가-힣]*구)/g, "")
    .replace(/(도|시|군|구)$/g, "");
}

function parseUnits(value: string): number | null {
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function mapRecord(row: SourceRow): BaselineRecord {
  const province = pick(row, ["시도", "시도명", "광역시도"]);
  const municipality = pick(row, ["시군구", "시군구명", "자치구"]);
  const zoneName = pick(row, ["구역명칭", "구역명", "사업명", "정비구역명"]);
  const stage = pick(row, ["현사업추진단계", "사업추진단계", "추진단계", "추진현황"]);
  const projectType = pick(row, ["사업유형", "사업구분", "정비사업유형"]);
  const implementer = pick(row, ["사업시행자", "시행자"]);
  const plannedUnits = parseUnits(pick(row, ["공급예정세대수", "공급예정세대", "예정세대수", "계획세대수"]));
  const normalized = normalizeName(zoneName);
  const normalizedProvince = normalizeLocality(province);
  const normalizedMunicipality = normalizeLocality(municipality);
  const candidates = normalized ? REDEVELOPMENT_DATA.filter((zone) => {
    if (normalizeName(zone.name) !== normalized) return false;
    const mapArea = normalizeLocality([zone.region, zone.district, zone.address].join(" "));
    const provinceMatches = !normalizedProvince || mapArea.includes(normalizedProvince) || normalizedProvince.includes(normalizeLocality(zone.region));
    const municipalityMatches = !normalizedMunicipality || mapArea.includes(normalizedMunicipality) || normalizedMunicipality.includes(normalizeLocality(zone.district));
    return provinceMatches && municipalityMatches;
  }) : [];
  const id = createHash("sha256").update([province, municipality, zoneName, projectType].join("|"), "utf8").digest("hex");
  return {
    id,
    province,
    municipality,
    zoneName,
    stage,
    projectType,
    implementer,
    plannedUnits,
    sourceRow: row,
    mapMatch: candidates.length === 1 ? "matched" : candidates.length > 1 ? "ambiguous" : "unmatched",
    matchedZoneIds: candidates.map((zone) => zone.id),
  };
}

async function fetchAllRows(apiKey: string): Promise<{ rows: SourceRow[]; totalCount: number | null }> {
  const rows: SourceRow[] = [];
  let totalCount: number | null = null;
  let serviceKey = apiKey.trim();
  try { serviceKey = decodeURIComponent(serviceKey); } catch {}
  for (let page = 1; ; page++) {
    const url = new URL(API_URL);
    url.searchParams.set("page", String(page));
    url.searchParams.set("perPage", String(PAGE_SIZE));
    url.searchParams.set("serviceKey", serviceKey);
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { accept: "application/json" } });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500).replaceAll(serviceKey, "[REDACTED]");
      if (response.status === 401 || detail.includes("유효하지 않은 인증키") || detail.includes("등록되지 않은")) {
        throw new Error("국토부 전국 정비사업 API가 인증키를 거부했습니다. 공공데이터포털에서 데이터 15160169 OpenAPI 활용신청 및 승인 상태를 확인해 주세요.");
      }
      throw new Error("국토부 전국 정비사업 API HTTP " + response.status + ": " + detail);
    }
    const payload = await response.json() as { data?: SourceRow[]; totalCount?: number; currentCount?: number; page?: number; perPage?: number; [key: string]: unknown };
    if (!Array.isArray(payload.data)) throw new Error(`API 응답에 data 배열이 없습니다: ${JSON.stringify(Object.keys(payload))}`);
    if (payload.totalCount != null && Number.isFinite(Number(payload.totalCount))) totalCount = Number(payload.totalCount);
    rows.push(...payload.data);
    if (!payload.data.length || (totalCount !== null && rows.length >= totalCount)) break;
    if (page > 100) throw new Error("API 페이지 수가 비정상적으로 많아 중단했습니다.");
  }
  return { rows, totalCount };
}

async function main() {
  loadEnvLocal();
  assertR2TransactionArchiveConfigured();
  const key = process.env.DATA_GO_KR_API_KEY || process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY;
  if (!key) throw new Error("DATA_GO_KR_API_KEY 설정이 필요합니다.");

  const { rows, totalCount } = await fetchAllRows(key);
  if (rows.length === 0 || (totalCount !== null && rows.length !== totalCount)) {
    throw new Error(`전국 데이터 수집 건수 검증 실패 (수집 ${rows.length} / API 전체 ${totalCount ?? "미제공"})`);
  }
  const records = rows.map(mapRecord);
  const missingRequired = records.filter((row) => !row.province || !row.municipality || !row.zoneName).length;
  if (missingRequired > Math.max(5, Math.ceil(records.length * 0.01))) {
    throw new Error(`필수 식별값 누락이 기준을 초과했습니다 (${missingRequired}/${records.length}). R2에는 저장하지 않았습니다.`);
  }

  const provinceCounts: Record<string, number> = {};
  for (const row of records) provinceCounts[row.province || "시도 미상"] = (provinceCounts[row.province || "시도 미상"] || 0) + 1;
  const identityCounts = new Map<string, number>();
  for (const row of records) identityCounts.set(row.id, (identityCounts.get(row.id) || 0) + 1);
  const duplicateCount = [...identityCounts.values()].reduce((total, count) => total + Math.max(0, count - 1), 0);
  const matchCounts = {
    matched: records.filter((row) => row.mapMatch === "matched").length,
    ambiguous: records.filter((row) => row.mapMatch === "ambiguous").length,
    unmatched: records.filter((row) => row.mapMatch === "unmatched").length,
  };
  const snapshotDate = new Date().toISOString();
  const digest = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
  const snapshot = {
    version: 1,
    dataset: { id: "15160169", name: "국토교통부 전국 도시정비사업 통합 데이터", sourceUrl: "https://www.data.go.kr/data/15160169/fileData.do", apiUrl: API_URL },
    fetchedAt: snapshotDate,
    expectedCount: totalCount,
    receivedCount: records.length,
    sourceDigest: digest,
    limitation: "공식 전국 데이터는 사업명·시도·시군구·단계 등 명부이며 지도 좌표와 구역 경계를 제공하지 않습니다. 좌표 없는 레코드는 지도 마커로 임의 생성하지 않습니다.",
    provinceCounts,
    matchCounts,
    duplicateCount,
    missingRequired,
    records,
  };
  const existing = await getR2JsonObject<{ sourceDigest?: string } | null>(DATA_KEY, null);
  if (existing?.sourceDigest !== digest) {
    await putR2JsonObject(`redevelopment/sources/molit-national/snapshots/${digest}.json.gz`, snapshot);
  }
  await putR2JsonObject(DATA_KEY, snapshot);
  const manifest = {
    version: 1,
    datasetId: "15160169",
    fetchedAt: snapshotDate,
    expectedCount: totalCount,
    receivedCount: records.length,
    sourceDigest: digest,
    changed: existing?.sourceDigest !== digest,
    provinceCounts,
    matchCounts,
    duplicateCount,
    missingRequired,
    storageKey: DATA_KEY,
    coordinatesAvailable: false,
  };
  await putR2JsonObject(MANIFEST_KEY, manifest);
  console.log(JSON.stringify({ success: true, receivedCount: records.length, expectedCount: totalCount, changed: manifest.changed, provinceCount: Object.keys(provinceCounts).length, matchCounts, duplicateCount, missingRequired }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
