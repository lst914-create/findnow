import { reviewPlanningNotice } from "./review-planning-notice";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { REDEVELOPMENT_DATA } from "../src/lib/redevelopment";
import { SIDO_LIST } from "../src/lib/regionData";
import { extractStatusFromNotice, extractZoneNameFromTitle } from "../src/lib/redevelopmentSync";
import { LOCAL_GOVERNMENT_COVERAGE_UNITS, LOCAL_MUNICIPALITY_AUDIT_UNITS, REDEVELOPMENT_SOURCE_CATALOG } from "../src/lib/redevelopmentSourceCatalog";
import { assertR2TransactionArchiveConfigured, getR2GzippedSourceFile, getR2JsonObject, putR2GzippedSourceFile, putR2JsonObject } from "../src/lib/r2TransactionArchive";

const MANIFEST_KEY = "redevelopment/local-sources/v1/manifest.json.gz";
const CURRENT_KEY = "redevelopment/local-sources/v1/current.json.gz";
const DATABASE_VERSION_PREFIX = "redevelopment/database/v1/versions";
const PAGE_SIZE = 1000;

type ProjectStageCode = "district_designated" | "committee_formed" | "union_established" | "project_implementation" | "management_disposition" | "relocation_demolition" | "construction" | "completed" | "cancelled" | "unknown";
type ProjectChangeEvent = {
  id: string;
  observedAt: string;
  projectId: string;
  sourceId: string;
  sourceRecordId: string;
  type: "record_added" | "stage_changed" | "project_data_changed" | "source_record_removed";
  previous?: Record<string, unknown>;
  current?: Record<string, unknown>;
};

type SourceRow = Record<string, unknown>;
type LocalSourceRecord = {
  id: string;
  sourceId: string;
  sourceName: string;
  publisher: string;
  scope: "national" | "local";
  province: string;
  municipality: string;
  projectName: string;
  projectId: string;
  projectType: string;
  location: string;
  stage: string;
  stageCode: ProjectStageCode;
  areaM2: number | null;
  plannedUnits: number | null;
  designationDate: string;
  issuedAt: string;
  sourceUpdatedAt: string;
  sourceRecordId: string;
  sourceUrl: string;
  fetchedAt: string;
  matchStatus: "matched" | "ambiguous" | "unmatched";
  matchedZoneIds: string[];
  reviewClass: "likely_redevelopment" | "needs_review" | "not_redevelopment";
  reviewReasons: string[];
};

type SourceFileMetadata = {
  sourceUrl: string;
  fileUrl: string;
  sourceModifiedAt: string | null;
  sourceDataDateMin: string | null;
  sourceDataDateMax: string | null;
  fileRowCount: number;
  fileSha256: string;
  headers: string[];
  objectKey: string;
  readbackVerified: boolean;
};

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
}

const sha256 = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
/** 받을 때마다 달라지는 시각과 실행 기록. 이것만 바뀐 자료는 새 사본을 남기지 않는다. */
const RUN_FIELDS = new Set(["fetchedAt", "observedAt", "lastObservedAt", "lastFetchedAt", "lastEvidenceFetchedAt", "lastCheckedAt", "lastSuccessfulAt", "contentChanged", "changeState"]);
const contentJson = (value: unknown) => JSON.stringify(value, (name, item) => (RUN_FIELDS.has(name) ? undefined : item));
/** 서울 UPIS는 같은 행을 날마다 다른 순서로 준다. 고시 관리번호(날짜로 시작)가 최근인 것부터로 순서를 고정한다. */
const newestFirst = (rows: SourceRow[]) => rows.map((row) => [JSON.stringify(row), row] as const).sort((a, b) => (a[0] > b[0] ? -1 : a[0] < b[0] ? 1 : 0)).map(([, row]) => row);

async function archiveAndVerifySourceFile(key: string, bytes: Buffer, expectedSha256: string): Promise<void> {
  // 이름이 내용 해시라, 같은 원문이 이미 있으면 다시 쓰지 않는다
  const kept = await getR2GzippedSourceFile(key).catch(() => null);
  if (kept && sha256(kept) === expectedSha256) return;
  await putR2GzippedSourceFile(key, bytes);
  const stored = await getR2GzippedSourceFile(key);
  if (!stored) throw new Error(`R2 원문 사후 읽기 실패: ${key}`);
  const readbackSha256 = createHash("sha256").update(stored).digest("hex");
  if (readbackSha256 !== expectedSha256) throw new Error(`R2 원문 해시 불일치: ${key}`);
}

function pick(row: SourceRow, aliases: string[]): string {
  const wanted = new Set(aliases.map((name) => name.replace(/[\s_]/g, "").toLowerCase()));
  const key = Object.keys(row).find((candidate) => wanted.has(candidate.replace(/[\s_]/g, "").toLowerCase()));
  return key ? String(row[key] ?? "").trim() : "";
}

function numberValue(value: string): number | null {
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function dateOnly(value: string): string {
  const match = value.match(/(\d{4})[-./]?(\d{2})[-./]?(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
}

function sourceDateRange(records: LocalSourceRecord[]): { min: string | null; max: string | null } {
  const dates = records.map((record) => dateOnly(record.sourceUpdatedAt || record.issuedAt)).filter(Boolean).sort();
  return { min: dates[0] || null, max: dates.at(-1) || null };
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[\s·ㆍ,()（）]/g, "").replace(/제\d+/g, "").replace(/(주택재개발|주택재건축|재개발|재건축|정비사업|정비구역|구역|지구|아파트)$/g, "");
}

function normalizeLocality(value: string): string {
  return value.toLowerCase().replace(/[\s·ㆍ,()（）]/g, "")
    .replace(/특별자치도|특별자치시|특별시|광역시|자치구/g, "")
    .replace(/(도|시|군|구)$/g, "");
}

function provinceCode(value: string): string {
  const normalized = normalizeLocality(value);
  return SIDO_LIST.find((item) => item.code !== "전체" &&
    (normalized === normalizeLocality(item.code) || normalized === normalizeLocality(item.fullName)))?.code || normalized;
}

function normalizeProjectStage(value: string): ProjectStageCode {
  const stage = value.replace(/\s+/g, "");
  if (/해제|취소|폐지|실효/.test(stage)) return "cancelled";
  if (/준공|입주/.test(stage)) return "completed";
  if (/착공|공사중/.test(stage)) return "construction";
  if (/이주|철거/.test(stage)) return "relocation_demolition";
  if (/관리처분/.test(stage)) return "management_disposition";
  if (/사업시행|시행인가/.test(stage)) return "project_implementation";
  if (/조합설립/.test(stage)) return "union_established";
  if (/추진위원회|추진위/.test(stage)) return "committee_formed";
  if (/정비구역.*지정|구역지정/.test(stage)) return "district_designated";
  return "unknown";
}

function makeProjectId(province: string, municipality: string, projectName: string): string {
  const identity = [normalizeLocality(province), normalizeLocality(municipality), normalizeName(projectName)].join("|");
  return createHash("sha256").update(identity, "utf8").digest("hex").slice(0, 24);
}

function stageLabel(code: ProjectStageCode): string {
  const labels: Record<ProjectStageCode, string> = {
    district_designated: "정비구역 지정", committee_formed: "추진위원회", union_established: "조합설립",
    project_implementation: "사업시행인가", management_disposition: "관리처분인가", relocation_demolition: "이주·철거",
    construction: "착공·공사", completed: "준공·입주", cancelled: "해제·취소", unknown: "단계 미확인",
  };
  return labels[code];
}

function semanticRecord(record: LocalSourceRecord): Record<string, unknown> {
  return {
    province: record.province, municipality: record.municipality, projectName: record.projectName,
    projectType: record.projectType, location: record.location, stage: record.stage, stageCode: record.stageCode || normalizeProjectStage(record.stage),
    areaM2: record.areaM2, plannedUnits: record.plannedUnits, designationDate: record.designationDate,
    issuedAt: record.issuedAt, sourceUpdatedAt: record.sourceUpdatedAt, sourceUrl: record.sourceUrl,
    reviewClass: record.reviewClass,
  };
}

function matchExistingZones(name: string, province: string, municipality: string): string[] {
  const normalizedName = normalizeName(name);
  if (!normalizedName) return [];
  const normalizedProvince = normalizeLocality(province);
  const normalizedMunicipality = normalizeLocality(municipality);
  // Without both levels of locality, a same-name zone elsewhere in the country/city
  // is not enough evidence to link a source row to a map feature.
  if (!normalizedProvince || !normalizedMunicipality) return [];
  return REDEVELOPMENT_DATA.filter((zone) => {
    if (normalizeName(zone.name) !== normalizedName) return false;
    const area = normalizeLocality([zone.region, zone.district, zone.address].join(" "));
    const provinceMatch = !normalizedProvince || area.includes(normalizedProvince);
    const municipalityMatch = !normalizedMunicipality || area.includes(normalizedMunicipality);
    return provinceMatch && municipalityMatch;
  }).map((zone) => zone.id);
}

const SEOUL_REDEVELOPMENT_TERMS = /재개발|재건축|정비사업|정비구역|정비계획|가로주택|소규모주택정비|소규모재건축|재정비촉진|주거환경개선|주택재개발|주택재건축/;
const SEOUL_STAGE_TERMS = /추진위원회|조합설립|사업시행|관리처분|이주(?:\s|및)?철거|착공|준공|정비구역\s*지정/;
const SEOUL_GENERAL_PLAN_TERMS = /지구단위계획|도시계획시설|공원조성계획|도로\s*결정|학교\s*결정/;

function classifyRecord(sourceId: string, row: SourceRow, title: string): { reviewClass: LocalSourceRecord["reviewClass"]; reviewReasons: string[] } {
  if (sourceId === "local-standard-national") {
    return { reviewClass: "likely_redevelopment", reviewReasons: ["공공데이터포털 전국 정비사업 표준데이터에 등록된 사업 행"] };
  }
  if (sourceId === "busan-maintenance-api") {
    return { reviewClass: "likely_redevelopment", reviewReasons: ["부산광역시 공식 정비사업 추진현황 API 행; 사업구역 경계·자치구는 별도 검수 필요"] };
  }
  if (sourceId === "incheon-maintenance-monthly") {
    return { reviewClass: "likely_redevelopment", reviewReasons: ["인천광역시 공식 도시·주거환경 정비사업 추진현황 API 행; 지도 연결은 군·구와 구역명 일치 여부를 별도 확인"] };
  }
  if (sourceId !== "seoul-upis-notices") {
    return { reviewClass: "needs_review", reviewReasons: ["출처별 사업 데이터 의미 검수 필요"] };
  }

  const content = pick(row, ["CN", "고시내용", "내용"]);
  const type = pick(row, ["ANCMNT_TYPE", "고시유형", "공고유형"]);
  const text = `${title} ${content} ${type}`.replace(/\s+/g, " ");
  const reasons: string[] = [];
  const hasProjectTerm = SEOUL_REDEVELOPMENT_TERMS.test(text);
  const hasStageTerm = SEOUL_STAGE_TERMS.test(text);
  const hasZoneLikeName = Boolean(extractZoneNameFromTitle(title));
  const hasGeneralPlanOnly = SEOUL_GENERAL_PLAN_TERMS.test(text) && !hasProjectTerm;

  if (hasProjectTerm) reasons.push("제목·본문·고시유형에서 정비사업 키워드 확인");
  if (hasStageTerm) reasons.push("사업 추진 단계 키워드 확인");
  if (hasGeneralPlanOnly) reasons.push("일반 도시계획 키워드 포함 — 정비사업 여부는 별도 확인");

  if (hasProjectTerm) return { reviewClass: "likely_redevelopment", reviewReasons: reasons };
  if (!hasGeneralPlanOnly && hasStageTerm && hasZoneLikeName) {
    // 일반 도시계획의 '자동차', '운동장', '토지구획' 등도 동·지구명으로 추출된다.
    const result = reviewPlanningNotice(title, content, pick(row, ["ANCMNT_MNG_CD"]));
    if (result) return result;
    return { reviewClass: "needs_review", reviewReasons: ["사업 단계·구역명 형태는 있으나 정비사업 유형을 확인할 키워드가 없음"] };
  }
  return {
    reviewClass: "not_redevelopment",
    reviewReasons: [hasGeneralPlanOnly ? "일반 도시계획 공고로 분류; 정비사업 명시 없음" : "정비사업 근거 키워드 미확인"],
  };
}

function makeRecord(sourceId: string, sourceName: string, publisher: string, scope: "national" | "local", sourceUrl: string, row: SourceRow, fetchedAt: string, sourceRecordIdHint = ""): LocalSourceRecord {
  const issuer = pick(row, ["ANCMNT_INST", "고시기관", "TKCG_INST", "담당기관"]);
  const province = sourceId === "seoul-upis-notices" ? "서울특별시" : sourceId === "busan-maintenance-api" ? "부산광역시" : sourceId === "incheon-maintenance-monthly" ? "인천광역시" : pick(row, ["시도명", "시도", "광역시도", "광역자치단체", "CTPV_NM"]);
  const municipality = sourceId === "seoul-upis-notices"
    ? (issuer.match(/[가-힣]+구/)?.[0] || "")
    : sourceId === "incheon-maintenance-monthly"
      ? pick(row, ["구명", "구별", "자치구", "군구", "시군구명"])
      : sourceId === "busan-maintenance-api"
      ? (pick(row, ["location", "loc", "address", "위치", "소재지", "주소"]).match(/[가-힣]+구/)?.[0] || "관할 구 미확인")
      : pick(row, ["시군구명", "시군구", "자치구", "기초자치단체", "관할구역", "SGG_NM"]);
  const title = pick(row, sourceId === "busan-maintenance-api"
    ? ["areaName", "areaNm", "zoneName", "구역명", "사업명"]
    : ["구역명", "구역명칭", "사업명", "정비사업명", "사업장명", "명칭", "TTL", "ZONE_NM"]);
  const projectName = sourceId === "seoul-upis-notices" ? extractZoneNameFromTitle(title) || title : title;
  const review = classifyRecord(sourceId, row, title);
  const projectType = pick(row, sourceId === "busan-maintenance-api" ? ["areaName"] : ["사업유형", "사업구분", "정비사업유형", "유형"])
    || (sourceId === "busan-maintenance-api" ? (title.match(/재개발|재건축|주거환경개선|소규모주택정비/)?.[0] || "") : "");
  const issuedAt = pick(row, ["고시일자", "고시일", "공고일", "ANCMNT_YMD", "지정일자"]);
  const sourceRecordId = sourceRecordIdHint || pick(row, ["고시관리코드", "ANCMNT_MNG_CD", "사업관리번호", "관리번호", "고시번호", "ANCMNT_NO", "연번"])
    || (sourceId === "busan-maintenance-api" ? createHash("sha256").update([title, pick(row, ["location", "loc", "address", "위치", "소재지", "주소"]), pick(row, ["businessEntities", "businessEntity", "사업주체"])].join("|"), "utf8").digest("hex") : "");
  const id = createHash("sha256").update([sourceId, sourceRecordId || province, municipality, projectName, issuedAt].join("|"), "utf8").digest("hex");
  const stage = pick(row, sourceId === "busan-maintenance-api" ? ["step", "사업추진단계"] : ["현사업추진단계", "추진단계", "진행단계", "진행단계내용", "사업추진단계", "사업단계", "PRGRS_STP_CN"]) || extractStatusFromNotice(`${projectName} ${pick(row, ["내용", "CN", "고시내용"])}`) || "";
  // Avoid assigning unrelated planning notices to a project just because their short title
  // happens to resemble a known zone. Only explicitly relevant records can be auto-matched.
  const matchedZoneIds = review.reviewClass === "likely_redevelopment" && sourceRecordId !== "11000NTC197412101326" ? matchExistingZones(projectName, province, municipality) : [];
  return {
    id,
    sourceId,
    sourceName,
    publisher,
    scope,
    province,
    municipality,
    projectName,
    projectId: makeProjectId(province, municipality, projectName),
    projectType,
    location: pick(row, ["location", "loc", "address", "위치", "소재지", "주소", "사업위치"]),
    stage,
    stageCode: normalizeProjectStage(stage),
    areaM2: numberValue(pick(row, sourceId === "busan-maintenance-api" ? ["areaUnit", "구역면적"] : ["총면적", "구역면적", "면적(제곱미터)", "면적", "정비구역면적", "GFA"])),
    plannedUnits: numberValue(pick(row, sourceId === "busan-maintenance-api" ? ["generationJoo", "세대수"] : ["세대수", "공급예정세대수", "예정세대수", "계획세대수", "HH_CNT"])),
    designationDate: pick(row, ["구역지정일자", "지정일자", "정비구역지정일", "고시일자", "DSGN_YMD"]),
    issuedAt,
    sourceUpdatedAt: pick(row, ["데이터기준일", "데이터기준일자", "DATA_CRTR_YMD", "수정일자", "최종수정일", "기준일자"]),
    sourceRecordId,
    sourceUrl: pick(row, ["원문URL", "상세URL", "URL", "링크"]) || sourceUrl,
    fetchedAt,
    matchStatus: matchedZoneIds.length === 1 ? "matched" : matchedZoneIds.length > 1 ? "ambiguous" : "unmatched",
    matchedZoneIds,
    ...review,
  };
}

async function fetchSeoulNotices(key: string, source: (typeof REDEVELOPMENT_SOURCE_CATALOG)[number], fetchedAt: string): Promise<{ records: LocalSourceRecord[]; bytes: Buffer; headers: string[]; dateMin: string | null; dateMax: string | null }> {
  const rows: SourceRow[] = [];
  let totalCount = 0;
  for (let start = 1; start <= 100_000; start += PAGE_SIZE) {
    const end = start + PAGE_SIZE - 1;
    // Seoul's official OpenAPI examples and the existing redevelopment sync helper
    // use plain HTTP on port 8088. HTTPS handshakes on this port fail in Node runners.
    const url = `http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/upisAnnouncement/${start}/${end}/`;
    const response = await fetchSource(url, { signal: AbortSignal.timeout(45_000), headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`서울 UPIS API HTTP ${response.status}`);
    const payload = await response.json() as Record<string, { list_total_count?: number; row?: SourceRow[]; RESULT?: { CODE?: string; MESSAGE?: string } }>;
    const result = payload.upisAnnouncement;
    if (!result) {
      const error = Object.values(payload).find((value) => value?.RESULT)?.RESULT;
      if (error?.CODE === "INFO-200") break;
      throw new Error(`서울 UPIS API 응답 오류: ${error?.CODE || "응답 형식 오류"}`);
    }
    totalCount = Number(result.list_total_count || totalCount);
    rows.push(...(result.row || []));
    if (!result.row?.length || (totalCount && rows.length >= totalCount)) break;
  }
  if (!rows.length) throw new Error("서울 UPIS API에서 공개 행을 받지 못했습니다.");
  const ordered = newestFirst(rows);
  const records = ordered.map((row) => makeRecord(source.id, source.name, source.publisher, "local", source.sourceUrl, row, fetchedAt));
  const dates = records.map((record) => dateOnly(record.issuedAt)).filter(Boolean).sort();
  return {
    records,
    bytes: Buffer.from(JSON.stringify(ordered), "utf8"),
    headers: [...new Set(rows.flatMap((row) => Object.keys(row)))].sort(),
    dateMin: dates[0] || null,
    dateMax: dates.at(-1) || null,
  };
}

function findApiRows(value: unknown): SourceRow[] | null {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) return value.every((item) => item && typeof item === "object") ? value as SourceRow[] : null;
  const object = value as Record<string, unknown>;
  for (const [key, nested] of Object.entries(object)) {
    if (key.toLowerCase() === "item") {
      if (Array.isArray(nested)) return nested as SourceRow[];
      if (nested && typeof nested === "object") return [nested as SourceRow];
    }
  }
  for (const nested of Object.values(object)) {
    const rows = findApiRows(nested);
    if (rows) return rows;
  }
  return null;
}

function findApiNumber(value: unknown, keyName: string): number {
  if (!value || typeof value !== "object") return 0;
  if (Array.isArray(value)) return 0;
  const object = value as Record<string, unknown>;
  for (const [key, nested] of Object.entries(object)) {
    if (key.toLowerCase() === keyName.toLowerCase()) {
      const result = Number(nested);
      if (Number.isFinite(result) && result >= 0) return result;
    }
  }
  for (const nested of Object.values(object)) {
    const result = findApiNumber(nested, keyName);
    if (result) return result;
  }
  return 0;
}

async function fetchBusanMaintenanceApi(key: string, source: (typeof REDEVELOPMENT_SOURCE_CATALOG)[number], fetchedAt: string): Promise<{ records: LocalSourceRecord[]; bytes: Buffer; headers: string[] }> {
  const rows: SourceRow[] = [];
  const pages: unknown[] = [];
  let totalCount = 0;
  const pageSize = 1000;
  let serviceKey = key.trim();
  try { serviceKey = decodeURIComponent(serviceKey); } catch { /* 저장된 키가 이미 원문일 수 있음 */ }
  for (let pageNo = 1; pageNo <= 1000; pageNo += 1) {
    const url = new URL("https://apis.data.go.kr/6260000/MaintenanceBusinessStatus1/getMaintenanceBusiness1");
    url.searchParams.set("ServiceKey", serviceKey);
    url.searchParams.set("pageNo", String(pageNo));
    url.searchParams.set("numOfRows", String(pageSize));
    url.searchParams.set("resultType", "json");
    const response = await fetchSource(url, { signal: AbortSignal.timeout(45_000), headers: { accept: "application/json" } });
    if (!response.ok) {
      const detail = (await response.text()).replaceAll(key, "[REDACTED]").replaceAll(serviceKey, "[REDACTED]").slice(0, 300);
      throw new Error(`부산시 정비사업 API HTTP ${response.status}: ${detail}`);
    }
    const payload = await response.json() as unknown;
    const pageRows = findApiRows(payload);
    if (!pageRows) throw new Error(`부산시 정비사업 API 응답에서 item 목록을 찾지 못했습니다 (페이지 ${pageNo}).`);
    const responseCode = findApiNumber(payload, "resultCode");
    if (responseCode && responseCode !== 0) throw new Error(`부산시 API 결과 코드 ${responseCode}`);
    totalCount = findApiNumber(payload, "totalCount") || totalCount;
    pages.push(payload);
    rows.push(...pageRows);
    if (!pageRows.length || (totalCount && rows.length >= totalCount) || pageRows.length < pageSize) break;
  }
  if (!rows.length) throw new Error("부산시 정비사업 API에서 자료 행을 받지 못했습니다.");
  if (totalCount && rows.length !== totalCount) throw new Error(`부산시 API 전체 건수 불일치: 전체 ${totalCount}건, 수집 ${rows.length}건.`);
  if (!rows.every((row) => pick(row, ["areaName", "areaNm", "zoneName", "구역명", "사업명"]))) {
    throw new Error(`부산시 API 행에서 구역명이 누락되었습니다. 응답 필드: ${Object.keys(rows[0] || {}).join(", ")}`);
  }
  const records = rows.map((row) => makeRecord(
    source.id, source.name, source.publisher, "local", source.sourceUrl, row, fetchedAt,
    createHash("sha256").update([pick(row, ["areaName", "areaNm", "zoneName", "구역명", "사업명"]), pick(row, ["location", "loc", "address", "위치", "소재지", "주소"]), pick(row, ["businessEntities", "businessEntity", "사업주체"])].join("|"), "utf8").digest("hex")
  ));
  return { records, bytes: Buffer.from(JSON.stringify({ sourceUrl: source.sourceUrl, totalCount: totalCount || rows.length, pages }), "utf8"), headers: [...new Set(rows.flatMap((row) => Object.keys(row)))].sort() };
}

async function fetchIncheonMaintenanceApi(endpoint: string, key: string, source: (typeof REDEVELOPMENT_SOURCE_CATALOG)[number], fetchedAt: string): Promise<{ records: LocalSourceRecord[]; bytes: Buffer; headers: string[]; totalCount: number }> {
  const rows: SourceRow[] = [];
  const pages: unknown[] = [];
  const perPage = 1000;
  let totalCount = 0;
  // This is the official ODCloud OpenAPI operation documented for data.go.kr dataset 15055212.

  let serviceKey = key.trim();
  try { serviceKey = decodeURIComponent(serviceKey); } catch { /* 원문 키일 수 있음 */ }
  for (let page = 1; page <= 1000; page += 1) {
    const url = new URL(endpoint);
    url.searchParams.set("serviceKey", serviceKey);
    url.searchParams.set("page", String(page));
    url.searchParams.set("perPage", String(perPage));
    url.searchParams.set("returnType", "JSON");
    let response: Response;
    try {
      response = await fetchSource(url, { signal: AbortSignal.timeout(45_000), headers: { accept: "application/json" } });
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : "";
      throw new Error(`인천시 OpenAPI 요청 연결 실패${cause}`);
    }
    const body = await response.text();
    if (!response.ok) throw new Error(`인천시 OpenAPI HTTP ${response.status}: ${body.replaceAll(key, "[REDACTED]").replaceAll(serviceKey, "[REDACTED]").slice(0, 300)}`);
    let payload: Record<string, unknown>;
    try { payload = JSON.parse(body) as Record<string, unknown>; }
    catch { throw new Error(`인천시 OpenAPI JSON 응답 파싱 실패: ${body.slice(0, 200)}`); }
    if (!Array.isArray(payload.data)) {
      const message = String(payload.message || payload.errMsg || payload.error || "응답에 data 배열이 없습니다.");
      throw new Error(`인천시 OpenAPI 오류: ${message.replaceAll(key, "[REDACTED]").slice(0, 300)}`);
    }
    const pageRows = payload.data as SourceRow[];
    totalCount = Number(payload.totalCount || payload.matchCount || totalCount);
    pages.push(payload);
    rows.push(...pageRows);
    if (!pageRows.length || (totalCount && rows.length >= totalCount) || pageRows.length < perPage) break;
  }
  if (!rows.length) throw new Error("인천시 정비사업 OpenAPI에서 자료 행을 받지 못했습니다.");
  if (totalCount && rows.length !== totalCount) throw new Error(`인천시 API 전체 건수 불일치: 전체 ${totalCount}건, 수집 ${rows.length}건.`);
  const invalidRowIndex = rows.findIndex((row) => !pick(row, ["구명", "구별", "구청", "자치구"]) || !pick(row, ["구역명", "구 역 명", "구역 명"]));
  if (invalidRowIndex >= 0) {
    throw new Error(`인천시 API ${invalidRowIndex + 1}번째 행에 군·구 또는 구역명이 없습니다. 응답 필드: ${Object.keys(rows[invalidRowIndex]).join(", ")}`);
  }
  const records = rows.map((row) => makeRecord(
    source.id, source.name, source.publisher, "local", source.sourceUrl, row, fetchedAt,
    createHash("sha256").update([pick(row, ["구명", "구별", "구청", "자치구"]), pick(row, ["구역명"]), pick(row, ["위치"]), pick(row, ["사업유형"])].join("|"), "utf8").digest("hex")
  ));
  return { records, bytes: Buffer.from(JSON.stringify({ sourceUrl: source.sourceUrl, totalCount: totalCount || rows.length, pages }), "utf8"), headers: [...new Set(rows.flatMap((row) => Object.keys(row)))].sort(), totalCount: totalCount || rows.length };
}

async function fetchOfficialStandardFile(fetchedAt: string): Promise<{ records: LocalSourceRecord[]; bytes: Buffer; metadata: { sourceUrl: string; fileUrl: string; sourceModifiedAt: string | null; sourceDataDateMin: string | null; sourceDataDateMax: string | null; fileRowCount: number; fileSha256: string; headers: string[] } }> {
  const source = REDEVELOPMENT_SOURCE_CATALOG.find((item) => item.id === "local-standard-national")!;
  let portalModifiedAt: string | null = null;
  try {
    const catalogResponse = await fetchSource("https://www.data.go.kr/catalog/15155703/standard.json", { signal: AbortSignal.timeout(30_000), headers: { accept: "application/ld+json,application/json" } });
    if (catalogResponse.ok) {
      const catalog = await catalogResponse.json() as { dateModified?: string };
      portalModifiedAt = catalog.dateModified || null;
    }
  } catch { /* 행별 데이터 기준일은 별도로 보존 */ }
  // These endpoints are the same-origin requests used by data.go.kr's official CSV download button
  // (verified in /js/biz/mvc/std/std-download-manager.js on the dataset page).
  const headersResponse = await fetchSource("https://www.data.go.kr/download/columList.json?pk=15155703&ext=CSV", { signal: AbortSignal.timeout(45_000), headers: { accept: "application/json" } });
  if (!headersResponse.ok) throw new Error(`공식 CSV 헤더 조회 HTTP ${headersResponse.status}`);
  const header = await headersResponse.json() as { fileName?: string; totalCount?: number; columList?: Array<{ columCode: string; columNm: string }>; tableVO?: { colNmList?: string[]; svcTableNm?: string } };
  const totalCount = Number(header.totalCount || 0);
  const columnCodes = header.tableVO?.colNmList || [];
  const serviceTable = header.tableVO?.svcTableNm || "";
  if (!totalCount || !columnCodes.length || !serviceTable) throw new Error("공식 CSV 다운로드 메타데이터에서 전체 행 수/컬럼을 확인할 수 없습니다.");
  const headers = (header.columList || []).map((column) => column.columCode);
  const rawPages: Buffer[] = [];
  const rows: SourceRow[] = [];
  const perPage = 10_000;
  const pageCount = Math.ceil(totalCount / perPage);
  for (let page = 1; page <= pageCount; page += 1) {
    const url = new URL("https://www.data.go.kr/download/standard.json");
    url.searchParams.set("publicDataPk", "15155703");
    url.searchParams.set("totalCount", String(totalCount));
    url.searchParams.set("svcTableNm", serviceTable);
    url.searchParams.set("perPage", String(perPage));
    url.searchParams.set("page", String(page));
    for (const code of columnCodes) url.searchParams.append("colNmList", code);
    const response = await fetchSource(url, { signal: AbortSignal.timeout(90_000), headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`공식 CSV 원문 데이터 페이지 ${page}/${pageCount} HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    rawPages.push(bytes);
    const payload = JSON.parse(bytes.toString("utf8")) as SourceRow[];
    if (!Array.isArray(payload)) throw new Error("공식 CSV 다운로드 데이터 응답 형식이 배열이 아닙니다.");
    rows.push(...payload);
  }
  const bytes = Buffer.concat(rawPages.flatMap((page, index) => index ? [Buffer.from("\n"), page] : [page]));
  if (rows.length !== totalCount) throw new Error(`공식 원문 행 수 불일치: 메타데이터 ${totalCount}건, 수집 ${rows.length}건. 기존 원장을 유지했습니다.`);
  if (!rows.every((row) => row.CTPV_NM && row.SGG_NM && row.ZONE_NM)) throw new Error("공식 표준데이터 행에서 필수 시도·시군구·구역명 필드가 누락되었습니다.");
  const records = rows.map((row) => makeRecord(
    source.id, source.name, source.publisher, "national", source.sourceUrl, row, fetchedAt,
    createHash("sha256").update(JSON.stringify(row)).digest("hex")
  ));
  const rowDates = records.map((record) => record.sourceUpdatedAt).filter((value) => /^\d{4}[-./]?\d{2}[-./]?\d{2}$/.test(value)).sort();
  return {
    records,
    bytes,
    metadata: {
      sourceUrl: source.sourceUrl,
      fileUrl: `https://www.data.go.kr/download/standard.json?publicDataPk=15155703&svcTableNm=${encodeURIComponent(serviceTable)}&perPage=${perPage}&page=1`,
      sourceModifiedAt: portalModifiedAt,
      sourceDataDateMin: rowDates[0] || null,
      sourceDataDateMax: rowDates.at(-1) || null,
      fileRowCount: records.length,
      fileSha256: createHash("sha256").update(bytes).digest("hex"),
      headers: headers.length ? headers : columnCodes,
    },
  };
}

async function main() {
  loadEnvLocal();
  assertR2TransactionArchiveConfigured();
  const fetchedAt = new Date().toISOString();
  const sources = REDEVELOPMENT_SOURCE_CATALOG.filter((source) => source.id !== "molit-national-baseline").map((source) => ({
    id: source.id,
    name: source.name,
    publisher: source.publisher,
    scope: source.scope,
    coverage: source.coverage,
    sourceUrl: source.sourceUrl,
    updateCycle: source.updateCycle,
    connectorStatus: source.status,
    status: (source.status === "manual_review" ? "manual_review" : "not_configured") as "not_configured" | "synced" | "failed" | "manual_review" | "stale_retained",
    fetchedAt: null as string | null,
    lastCheckedAt: null as string | null,
    lastSuccessfulAt: null as string | null,
    sourceModifiedAt: null as string | null,
    sourceDataDateMin: null as string | null,
    sourceDataDateMax: null as string | null,
    contentChanged: null as boolean | null,
    changeState: "not_checked" as "not_checked" | "changed" | "no_change" | "first_observation" | "failed" | "manual_review",
    receivedCount: 0,
    error: "",
  }));
  const allRecords: LocalSourceRecord[] = [];
  const sourceFileMetadata: Record<string, SourceFileMetadata> = {};
  const seoulSource = REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === "seoul-upis-notices")!;
  const seoulKey = process.env.SEOUL_OPENAPI_KEY?.trim();
  if (seoulKey && seoulKey !== "sample") {
    try {
      const { records, bytes, headers, dateMin, dateMax } = await fetchSeoulNotices(seoulKey, seoulSource, fetchedAt);
      const fileSha256 = createHash("sha256").update(bytes).digest("hex");
      const objectKey = `redevelopment/local-sources/v1/source-files/seoul-upis-notices/${fileSha256}.json.gz`;
      await archiveAndVerifySourceFile(objectKey, bytes, fileSha256);
      allRecords.push(...records);
      sourceFileMetadata["seoul-upis-notices"] = {
        sourceUrl: seoulSource.sourceUrl,
        fileUrl: "https://data.seoul.go.kr/dataList/OA-20283/A/1/datasetView.do",
        sourceModifiedAt: null,
        sourceDataDateMin: dateMin,
        sourceDataDateMax: dateMax,
        fileRowCount: records.length,
        fileSha256,
        headers,
        objectKey,
        readbackVerified: true,
      };
      const status = sources.find((source) => source.id === seoulSource.id)!;
      status.status = "synced";
      status.fetchedAt = fetchedAt;
      status.receivedCount = records.length;
    } catch (error) {
      sources.find((source) => source.id === seoulSource.id)!.status = "failed";
      sources.find((source) => source.id === seoulSource.id)!.error = error instanceof Error ? error.message : String(error);
    }
  } else {
    const status = sources.find((source) => source.id === seoulSource.id)!;
    status.status = "failed";
    status.error = "필수 비밀변수 SEOUL_OPENAPI_KEY가 설정되지 않았습니다.";
  }

  const busanSource = REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === "busan-maintenance-api")!;
  const publicDataKey = process.env.DATA_GO_KR_API_KEY?.trim();
  if (publicDataKey && publicDataKey !== "sample") {
    try {
      const { records, bytes, headers } = await fetchBusanMaintenanceApi(publicDataKey, busanSource, fetchedAt);
      const fileSha256 = createHash("sha256").update(bytes).digest("hex");
      const objectKey = `redevelopment/local-sources/v1/source-files/busan-maintenance-api/${fileSha256}.json.gz`;
      await archiveAndVerifySourceFile(objectKey, bytes, fileSha256);
      allRecords.push(...records);
      sourceFileMetadata[busanSource.id] = {
        sourceUrl: busanSource.sourceUrl,
        fileUrl: "https://apis.data.go.kr/6260000/MaintenanceBusinessStatus1/getMaintenanceBusiness1",
        sourceModifiedAt: null,
        sourceDataDateMin: sourceDateRange(records).min,
        sourceDataDateMax: sourceDateRange(records).max,
        fileRowCount: records.length,
        fileSha256,
        headers,
        objectKey,
        readbackVerified: true,
      };
      const status = sources.find((source) => source.id === busanSource.id)!;
      status.status = "synced";
      status.fetchedAt = fetchedAt;
      status.receivedCount = records.length;
    } catch (error) {
      const status = sources.find((source) => source.id === busanSource.id)!;
      status.status = "failed";
      status.error = error instanceof Error ? error.message : String(error);
    }
  } else {
    const status = sources.find((source) => source.id === busanSource.id)!;
    status.status = "failed";
    status.error = "필수 비밀변수 DATA_GO_KR_API_KEY가 설정되지 않았습니다.";
  }

  const incheonSource = REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === "incheon-maintenance-monthly")!;
  if (publicDataKey && publicDataKey !== "sample") {
    try {
      const spec = await fetchSource("https://infuser.odcloud.kr/oas/docs?namespace=15055212/v1",{signal:AbortSignal.timeout(30000)});
      if(!spec.ok) throw Error("인천 API 목록 조회 실패");
      const {paths} = await spec.json() as {paths:Record<string,{get:{summary:string}}>};
      const latest = Object.entries(paths).filter(([path,v])=>/^\/15055212\/v1\/uddi:[a-f0-9-]+$/.test(path)&&/\d{8}$/.test(v.get.summary))
        .sort((a,b)=>b[1].get.summary.slice(-8).localeCompare(a[1].get.summary.slice(-8)))[0];
      if(!latest) throw Error("인천 최신 월보 미확인");
      const endpoint = "https://api.odcloud.kr/api"+latest[0];
      const { records, bytes, headers, totalCount } = await fetchIncheonMaintenanceApi(endpoint, publicDataKey, incheonSource, fetchedAt);
      const fileSha256 = createHash("sha256").update(bytes).digest("hex");
      const objectKey = `redevelopment/local-sources/v1/source-files/incheon-maintenance-monthly/${fileSha256}.json.gz`;
      await archiveAndVerifySourceFile(objectKey, bytes, fileSha256);
      allRecords.push(...records);
      sourceFileMetadata[incheonSource.id] = {
        sourceUrl: incheonSource.sourceUrl,
        fileUrl: endpoint,
        sourceModifiedAt: null,
        sourceDataDateMin: sourceDateRange(records).min,
        sourceDataDateMax: sourceDateRange(records).max,
        fileRowCount: totalCount,
        fileSha256,
        headers,
        objectKey,
        readbackVerified: true,
      };
      const status = sources.find((source) => source.id === incheonSource.id)!;
      status.status = "synced";
      status.fetchedAt = fetchedAt;
      status.receivedCount = records.length;
    } catch (error) {
      const status = sources.find((source) => source.id === incheonSource.id)!;
      status.status = "failed";
      status.error = error instanceof Error ? error.message : String(error);
    }
  } else {
    const status = sources.find((source) => source.id === incheonSource.id)!;
    status.status = "failed";
    status.error = "필수 비밀변수 DATA_GO_KR_API_KEY가 설정되지 않았습니다.";
  }

  try {
      const { records, bytes, metadata } = await fetchOfficialStandardFile(fetchedAt);
      const sourceFileKey = `redevelopment/local-sources/v1/source-files/15155703/${metadata.fileSha256}.json.gz`;
      await archiveAndVerifySourceFile(sourceFileKey, bytes, metadata.fileSha256);
      allRecords.push(...records);
      sourceFileMetadata["local-standard-national"] = { ...metadata, objectKey: sourceFileKey, readbackVerified: true };
      const status = sources.find((source) => source.id === "local-standard-national")!;
      status.status = "synced";
      status.fetchedAt = fetchedAt;
      status.receivedCount = records.length;
  } catch (error) {
      const status = sources.find((source) => source.id === "local-standard-national")!;
      status.status = "failed";
      status.error = error instanceof Error ? error.message : String(error);
  }

  const sourceFailures = sources.filter((source) => source.status === "failed");
  if (sourceFailures.length) {
    for (const source of sourceFailures) console.error(`[${source.id}] ${source.error || "수집 실패"}`);
  }
  const refreshedSourceIds = new Set(sources.filter((source) => source.status === "synced").map((source) => source.id));
  const previousSnapshot = await getR2JsonObject<{ records?: LocalSourceRecord[]; sources?: Array<{ id: string; status?: string; fetchedAt?: string | null; lastSuccessfulAt?: string | null; receivedCount?: number }>; sourceDigests?: Record<string, string>; sourceFileMetadata?: typeof sourceFileMetadata; changeHistoryKey?: string } | null>(CURRENT_KEY, null);
  if (refreshedSourceIds.size === 0) {
    throw new Error("새 원문 수집에 성공한 출처가 없습니다. R2의 마지막 정상 원장은 보존했습니다.");
  }
  const retainedRecords = (previousSnapshot?.records || [])
    .filter((record) => !refreshedSourceIds.has(record.sourceId))
    .map((record) => {
      if (record.reviewClass) return record;
      // Legacy UPIS snapshots did not keep original title fields or review evidence.
      // Keep them for provenance, but downgrade them to manual review instead of trusting
      // old title-only matches after this stricter policy is introduced.
      if (record.sourceId === "local-standard-national") {
        return { ...record, reviewClass: "likely_redevelopment" as const, reviewReasons: ["공식 전국 정비사업 표준데이터 (이전 원장)"] };
      }
      return {
        ...record,
        matchStatus: "unmatched" as const,
        matchedZoneIds: [],
        reviewClass: "needs_review" as const,
        reviewReasons: ["이전 원장에 원문 제목·분류 근거가 없어 재검수 필요"],
      };
    });
  const combinedRecords = [...allRecords, ...retainedRecords];
  const deduplicated = [...new Map(combinedRecords.map((record) => [record.id, record])).values()];
  const lastSuccessfulBySource = new Map((previousSnapshot?.sources || [])
    .filter((source) => Boolean(source.fetchedAt) && ["synced", "stale_retained"].includes(source.status || ""))
    .map((source) => [source.id, source]));
  for (const [sourceId, metadata] of Object.entries(previousSnapshot?.sourceFileMetadata || {})) {
    if (!refreshedSourceIds.has(sourceId) && !sourceFileMetadata[sourceId]) sourceFileMetadata[sourceId] = metadata;
  }
  for (const source of sources) {
    if (source.status === "synced") continue;
    const prior = lastSuccessfulBySource.get(source.id);
    if (prior) {
      source.fetchedAt = prior.fetchedAt || null;
      source.receivedCount = prior.receivedCount || 0;
      source.error = source.status === "failed" ? source.error : "이번 실행에서 재조회하지 않아 마지막 정상 수집본을 유지합니다.";
      if (source.status !== "failed") source.status = "stale_retained" as typeof source.status;
    }
  }
  const redevelopmentCandidates = deduplicated.filter((record) => record.reviewClass === "likely_redevelopment");
  const matchCounts = {
    matched: redevelopmentCandidates.filter((record) => record.matchStatus === "matched").length,
    ambiguous: redevelopmentCandidates.filter((record) => record.matchStatus === "ambiguous").length,
    unmatched: redevelopmentCandidates.filter((record) => record.matchStatus === "unmatched").length,
  };
  const reviewCounts = {
    likelyRedevelopment: redevelopmentCandidates.length,
    needsReview: deduplicated.filter((record) => record.reviewClass === "needs_review").length,
    excludedWithoutEvidence: deduplicated.filter((record) => record.reviewClass === "not_redevelopment").length,
  };
  const sourceReviewCounts = Object.fromEntries(sources.map((source) => {
    const sourceRecords = deduplicated.filter((record) => record.sourceId === source.id);
    return [source.id, {
      likelyRedevelopment: sourceRecords.filter((record) => record.reviewClass === "likely_redevelopment").length,
      needsReview: sourceRecords.filter((record) => record.reviewClass === "needs_review").length,
      excludedWithoutEvidence: sourceRecords.filter((record) => record.reviewClass === "not_redevelopment").length,
    }];
  }));
  const sourceDigests = Object.fromEntries(sources.map((source) => [source.id, sha256(contentJson(deduplicated.filter((record) => record.sourceId === source.id)))]));
  for (const source of sources) {
    const currentDigest = sourceDigests[source.id];
    const previousDigest = previousSnapshot?.sourceDigests?.[source.id];
    const previousRun = previousSnapshot?.sources?.find((item) => item.id === source.id);
    const file = sourceFileMetadata[source.id];
    if (source.status === "synced" || source.status === "failed") source.lastCheckedAt = fetchedAt;
    source.lastSuccessfulAt = source.status === "synced" ? fetchedAt : previousRun?.lastSuccessfulAt || previousRun?.fetchedAt || null;
    source.sourceModifiedAt = file?.sourceModifiedAt || null;
    source.sourceDataDateMin = file?.sourceDataDateMin || null;
    source.sourceDataDateMax = file?.sourceDataDateMax || null;
    source.contentChanged = source.status === "synced" && previousDigest ? currentDigest !== previousDigest : null;
    source.changeState = source.status === "failed" ? "failed"
      : source.status === "manual_review" ? "manual_review"
        : source.status !== "synced" ? "not_checked"
          : !previousDigest ? "first_observation"
            : currentDigest !== previousDigest ? "changed" : "no_change";
  }
  const digest = createHash("sha256").update(JSON.stringify({ sourceDigests, matchCounts, reviewCounts, sourceReviewCounts, localityAuditUnits: LOCAL_MUNICIPALITY_AUDIT_UNITS.map((unit) => unit.id), totalUnique: deduplicated.length })).digest("hex");
  const coverageUnits = LOCAL_GOVERNMENT_COVERAGE_UNITS.map((unit) => {
    const localSourceIds = new Set(REDEVELOPMENT_SOURCE_CATALOG.filter((source) => source.scope === "local").map((source) => source.id));
    const provinceRecords = redevelopmentCandidates.filter((record) =>
      normalizeLocality(record.province) === normalizeLocality(unit.name) && localSourceIds.has(record.sourceId));
    const freshRecords = provinceRecords.filter((record) => refreshedSourceIds.has(record.sourceId));
    const retainedRecordCount = provinceRecords.filter((record) => !refreshedSourceIds.has(record.sourceId)).length;
    const checkedSources = sources.filter((source) => refreshedSourceIds.has(source.id)
      && source.scope === "local" && source.coverage.includes(unit.name)).map((source) => source.id);
    return {
      name: unit.name,
      status: freshRecords.length ? "reported" as const : retainedRecordCount ? "stale" as const
        : checkedSources.length ? "queried" as const : "not_inventoried" as const,
      reportedRecordCount: freshRecords.length,
      retainedRecordCount,
      needsReviewCount: deduplicated.filter((record) => normalizeLocality(record.province) === normalizeLocality(unit.name) && record.reviewClass === "needs_review").length,
      checkedSources,
    };
  });

  // Municipality coverage is explicitly observational: it lists only localities present
  // in source rows and never treats an absent row as proof that no project exists.
  const municipalityGroups = new Map<string, LocalSourceRecord[]>();
  for (const record of deduplicated.filter((item) => item.reviewClass !== "not_redevelopment" && item.province && item.municipality && !item.municipality.includes("미확인"))) {
    const key = `${normalizeLocality(record.province)}|${normalizeLocality(record.municipality)}`;
    municipalityGroups.set(key, [...(municipalityGroups.get(key) || []), record]);
  }
  const municipalityCoverage = [...municipalityGroups.values()].map((records) => {
    const first = records[0];
    const sourcesSeen = [...new Set(records.map((record) => record.sourceId))];
    return {
      province: first.province,
      municipality: first.municipality,
      candidateCount: records.filter((record) => record.reviewClass === "likely_redevelopment").length,
      needsReviewCount: records.filter((record) => record.reviewClass === "needs_review").length,
      sourceIds: sourcesSeen,
      lastFetchedAt: records.map((record) => record.fetchedAt).sort().at(-1) || null,
      coverageMeaning: "observed_records_only" as const,
    };
  }).sort((left, right) => left.province.localeCompare(right.province, "ko") || left.municipality.localeCompare(right.municipality, "ko"));

  // Full audit scaffold: every locality in the site's current administrative selector
  // is listed, while inventory/notices/boundaries stay unverified until there is
  // jurisdiction-specific evidence of a complete official source review.
  const municipalityAudit = LOCAL_MUNICIPALITY_AUDIT_UNITS.map((unit) => {
    const provinceKey = provinceCode(unit.province);
    const municipalityKey = normalizeLocality(unit.municipality);
    const observedRows = deduplicated.filter((record) => {
      if (record.reviewClass === "not_redevelopment" || !record.province || !record.municipality) return false;
      const recordProvinceKey = provinceCode(record.province);
      const provinceMatches = recordProvinceKey === provinceKey;
      if (!provinceMatches) return false;
      const recordMunicipalityKey = normalizeLocality(record.municipality);
      return recordMunicipalityKey === municipalityKey ||
        (recordMunicipalityKey.length >= 2 && municipalityKey.endsWith(recordMunicipalityKey));
    });
    const evidence = observedRows.filter((record) => record.sourceId !== "molit-national-baseline");
    const observedSourceIds = [...new Set(evidence.map((record) => record.sourceId))];
    const sourceReferences = (ids: string[]) => ids.map((id) => {
      const definition = REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === id);
      const run = sources.find((source) => source.id === id);
      const file = sourceFileMetadata[id];
      const currentDigest = sourceDigests[id];
      const previousDigest = previousSnapshot?.sourceDigests?.[id];
      return {
        id,
        name: definition?.name || id,
        publisher: definition?.publisher || "발행기관 미확인",
        url: definition?.sourceUrl || "",
        sourceDataCategory: definition?.sourceDataCategory || "baseline",
        updateCycle: definition?.updateCycle || "갱신주기 미확인",
        connectorStatus: definition?.status || "needs_endpoint",
        runStatus: run?.status || "not_collected",
        lastCheckedAt: run?.status === "synced" ? run.fetchedAt : null,
        lastSuccessfulAt: run?.status === "synced" ? run.fetchedAt : previousSnapshot?.sources?.find((item) => item.id === id)?.fetchedAt || null,
        sourceModifiedAt: file?.sourceModifiedAt || null,
        sourceDataDateMin: file?.sourceDataDateMin || null,
        sourceDataDateMax: file?.sourceDataDateMax || null,
        receivedCount: run?.status === "synced" ? run.receivedCount : previousSnapshot?.sources?.find((item) => item.id === id)?.receivedCount || 0,
        contentChanged: currentDigest && previousDigest ? currentDigest !== previousDigest : null,
        changeState: currentDigest && previousDigest ? (currentDigest !== previousDigest ? "changed" : "no_change") : "first_observation",
        error: run?.status === "failed" ? run.error : "",
      };
    });
    const cityPrefix = unit.municipality.split(/\s+/)[0];
    const regionSourceCatalog = REDEVELOPMENT_SOURCE_CATALOG.filter((source) =>
      source.scope === "local" && (source.coverage.includes(unit.province) || source.coverage.includes(cityPrefix)));
    const categorySourceIds = (category: "project_inventory" | "notices" | "boundary") => regionSourceCatalog
      .filter((source) => source.sourceDataCategory === category).map((source) => source.id);
    const withObserved = (ids: string[], observed: string[]) => [...new Set([...ids, ...observed])];
    const inventorySourceIds = withObserved(categorySourceIds("project_inventory"), observedSourceIds.filter((id) => {
      const definition = REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === id);
      return definition?.sourceDataCategory === "project_inventory";
    }));
    const noticeSourceIds = withObserved(categorySourceIds("notices"), observedSourceIds.filter((id) => {
      const definition = REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === id);
      return definition?.sourceDataCategory === "notices";
    }));
    const boundarySourceIds = withObserved(categorySourceIds("boundary"), observedSourceIds.filter((id) => {
      const definition = REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === id);
      return definition?.sourceDataCategory === "boundary";
    }));
    const sourceCategoryStatus = (ids: string[]) => {
      if (!ids.length) return "not_inventoried" as const;
      const states = ids.map((id) => sources.find((source) => source.id === id)?.status || "not_configured");
      if (states.includes("synced")) return "source_checked_completeness_unverified" as const;
      if (states.includes("failed")) return "source_check_failed" as const;
      if (states.includes("stale_retained")) return "stale_source_retained" as const;
      if (states.includes("manual_review")) return "known_source_manual_review" as const;
      return "known_source_not_collected" as const;
    };
    const makeSourceType = (category: "project_inventory" | "notices" | "boundary", ids: string[], records: LocalSourceRecord[]) => ({
      status: sourceCategoryStatus(ids),
      officialSourceName: ids.map((id) => REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === id)?.name).filter(Boolean).join("; ") || null,
      officialSourceUrl: ids.map((id) => REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === id)?.sourceUrl).filter(Boolean).join("; ") || null,
      sourceDataAsOf: records.map((record) => dateOnly(record.sourceUpdatedAt || record.issuedAt)).filter(Boolean).sort().at(-1) || null,
      lastReviewedAt: null as string | null,
      recordCountObserved: records.length,
      sourceIdsObserved: observedSourceIds.filter((id) => ids.includes(id)),
      sourceReferences: sourceReferences(ids),
      completeness: "not_proven_by_observed_rows" as const,
    });
    const sourceTypes = {
      officialProjectInventory: makeSourceType("project_inventory", inventorySourceIds, evidence.filter((record) => inventorySourceIds.includes(record.sourceId))),
      officialNotices: makeSourceType("notices", noticeSourceIds, evidence.filter((record) => noticeSourceIds.includes(record.sourceId))),
      officialBoundary: {
        ...makeSourceType("boundary", boundarySourceIds, evidence.filter((record) => boundarySourceIds.includes(record.sourceId))),
        geometryFeatureCount: 0,
        coordinateReferenceSystem: null as string | null,
      },
    };
    return {
      id: unit.id,
      province: unit.province,
      municipality: unit.municipality,
      seedSource: unit.seedSource,
      jurisdictionRosterStatus: unit.baselineStatus,
      auditStatus: "needs_source_audit" as const,
      projectCountObserved: evidence.filter((record) => record.reviewClass === "likely_redevelopment").length,
      reviewCountObserved: evidence.filter((record) => record.reviewClass === "needs_review").length,
      observedSourceIds,
      sourceRegister: {
        registryBasis: "known official endpoints and the application's current municipality roster; unknown municipalities stay explicitly not inventoried",
        nationalBaselineSources: sourceReferences(["molit-national-baseline", "local-standard-national"]),
        projectInventory: sourceTypes.officialProjectInventory,
        notices: sourceTypes.officialNotices,
        boundaries: sourceTypes.officialBoundary,
      },
      projectInventory: sourceTypes.officialProjectInventory,
      notices: sourceTypes.officialNotices,
      boundary: sourceTypes.officialBoundary,
      lastEvidenceFetchedAt: evidence.map((record) => record.fetchedAt).sort().at(-1) || null,
      completenessMeaning: "source_rows_are_observations_not_proof_of_complete_local_coverage" as const,
    };
  });

  const projectGroups = new Map<string, LocalSourceRecord[]>();
  for (const record of deduplicated.filter((item) => item.reviewClass !== "not_redevelopment")) {
    const projectId = record.projectId || makeProjectId(record.province, record.municipality, record.projectName);
    projectGroups.set(projectId, [...(projectGroups.get(projectId) || []), record]);
  }
  const projects = [...projectGroups.entries()].map(([projectId, records]) => {
    const stageReports = records.map((record) => ({
      sourceId: record.sourceId,
      sourceRecordId: record.sourceRecordId,
      stage: record.stage,
      stageCode: record.stageCode || normalizeProjectStage(record.stage),
      observedAt: record.fetchedAt,
      sourceUpdatedAt: record.sourceUpdatedAt,
      issuedAt: record.issuedAt,
    })).sort((left, right) => (right.sourceUpdatedAt || right.issuedAt || right.observedAt).localeCompare(left.sourceUpdatedAt || left.issuedAt || left.observedAt));
    const knownStages = [...new Set(stageReports.map((report) => report.stageCode).filter((stage) => stage !== "unknown"))];
    const currentStage = stageReports.find((report) => report.stageCode !== "unknown") || stageReports[0];
    return {
      id: projectId,
      province: records[0].province,
      municipality: records[0].municipality,
      name: records[0].projectName,
      projectType: records.find((record) => record.projectType)?.projectType || "",
      currentStage: currentStage?.stageCode || "unknown",
      currentStageLabel: stageLabel(currentStage?.stageCode || "unknown"),
      stageConflict: knownStages.length > 1,
      stageReports,
      sourceRecordIds: records.map((record) => ({ sourceId: record.sourceId, id: record.sourceRecordId || record.id })),
      sourceCount: new Set(records.map((record) => record.sourceId)).size,
      lastObservedAt: records.map((record) => record.fetchedAt).sort().at(-1) || null,
      reviewClass: records.some((record) => record.reviewClass === "likely_redevelopment") ? "likely_redevelopment" : "needs_review",
      candidateMapZoneIds: [...new Set(records.flatMap((record) => record.matchedZoneIds))],
      boundaryStatus: "unverified" as const,
      geometry: null,
    };
  }).sort((left, right) => left.province.localeCompare(right.province, "ko") || left.municipality.localeCompare(right.municipality, "ko") || left.name.localeCompare(right.name, "ko"));

  const previousBySourceIdentity = new Map((previousSnapshot?.records || []).map((record) => [
    `${record.sourceId}|${record.sourceRecordId || record.id}`, record,
  ]));
  const currentRefreshed = deduplicated.filter((record) => refreshedSourceIds.has(record.sourceId));
  const currentSourceIdentities = new Set(currentRefreshed.map((record) => `${record.sourceId}|${record.sourceRecordId || record.id}`));
  const changeEvents: ProjectChangeEvent[] = [];
  const addChange = (event: Omit<ProjectChangeEvent, "id" | "observedAt">) => {
    const observedAt = fetchedAt;
    const stableChange = { ...event, previous: event.previous || null, current: event.current || null };
    const id = createHash("sha256").update(JSON.stringify(stableChange), "utf8").digest("hex");
    changeEvents.push({ ...event, id, observedAt });
  };
  for (const record of currentRefreshed) {
    if (record.reviewClass === "not_redevelopment") continue;
    const sourceIdentity = `${record.sourceId}|${record.sourceRecordId || record.id}`;
    const previous = previousBySourceIdentity.get(sourceIdentity);
    const currentData = semanticRecord(record);
    if (!previous) {
      addChange({ projectId: record.projectId || makeProjectId(record.province, record.municipality, record.projectName), sourceId: record.sourceId, sourceRecordId: record.sourceRecordId || record.id, type: "record_added", current: currentData });
      continue;
    }
    const previousData = semanticRecord(previous);
    const beforeStage = previous.stageCode || normalizeProjectStage(previous.stage);
    const afterStage = record.stageCode || normalizeProjectStage(record.stage);
    if (beforeStage !== afterStage && afterStage !== "unknown") {
      addChange({ projectId: record.projectId || makeProjectId(record.province, record.municipality, record.projectName), sourceId: record.sourceId, sourceRecordId: record.sourceRecordId || record.id, type: "stage_changed", previous: previousData, current: currentData });
    } else if (JSON.stringify(previousData) !== JSON.stringify(currentData)) {
      addChange({ projectId: record.projectId || makeProjectId(record.province, record.municipality, record.projectName), sourceId: record.sourceId, sourceRecordId: record.sourceRecordId || record.id, type: "project_data_changed", previous: previousData, current: currentData });
    }
  }
  for (const previous of previousSnapshot?.records || []) {
    if (!refreshedSourceIds.has(previous.sourceId) || currentSourceIdentities.has(`${previous.sourceId}|${previous.sourceRecordId || previous.id}`) || previous.reviewClass === "not_redevelopment") continue;
    addChange({ projectId: previous.projectId || makeProjectId(previous.province, previous.municipality, previous.projectName), sourceId: previous.sourceId, sourceRecordId: previous.sourceRecordId || previous.id, type: "source_record_removed", previous: semanticRecord(previous) });
  }
  const historyMonth = fetchedAt.slice(0, 7);
  const monthHistoryPrefix = `redevelopment/database/v1/history/${historyMonth}/`;
  const previousHistoryKey = previousSnapshot?.changeHistoryKey?.startsWith(monthHistoryPrefix)
    ? previousSnapshot.changeHistoryKey
    : `redevelopment/database/v1/history/${historyMonth}.json.gz`;
  const previousHistory = await getR2JsonObject<{ events?: ProjectChangeEvent[] } | null>(previousHistoryKey, null);
  const historicalEvents = [...(previousHistory?.events || []), ...changeEvents];
  const uniqueEvents = [...new Map(historicalEvents.map((event) => [event.id, event])).values()].slice(-20_000);
  const historyDigest = createHash("sha256").update(JSON.stringify(uniqueEvents), "utf8").digest("hex");
  const historyKey = `redevelopment/database/v1/history/${historyMonth}/${historyDigest}.json.gz`;
  const history = { version: 1, month: historyMonth, updatedAt: fetchedAt, eventCount: uniqueEvents.length, events: uniqueEvents };
  const recentChanges = uniqueEvents.slice(-30).reverse().map((event) => ({
    id: event.id,
    observedAt: event.observedAt,
    projectId: event.projectId,
    sourceId: event.sourceId,
    type: event.type,
    projectName: String(event.current?.projectName || event.previous?.projectName || "사업명 미확인"),
    municipality: String(event.current?.municipality || event.previous?.municipality || "관할 미확인"),
    previousStage: String(event.previous?.stage || ""),
    currentStage: String(event.current?.stage || ""),
  }));
  const databaseKey = `${DATABASE_VERSION_PREFIX}/${sha256(contentJson([projects, deduplicated.filter((record) => record.reviewClass !== "not_redevelopment"), municipalityCoverage, municipalityAudit]))}.json.gz`;
  const database = {
    schemaVersion: 1,
    generatedAt: fetchedAt,
    sourceManifestKey: MANIFEST_KEY,
    storageKey: databaseKey,
    projectCount: projects.length,
    observedMunicipalityCount: municipalityCoverage.length,
    changeEventCount: changeEvents.length,
    boundaryReviewCount: projects.filter((project) => project.boundaryStatus === "unverified").length,
    stageConflictCount: projects.filter((project) => project.stageConflict).length,
    completeness: "incomplete_until_locality_inventory_and_official_sources_are_cross_checked",
    projects,
    sourceRecords: deduplicated.filter((record) => record.reviewClass !== "not_redevelopment"),
    municipalityCoverage,
    municipalityAudit,
  };
  const snapshot = {
    version: 1,
    fetchedAt,
    coverageUnits,
    municipalityCoverage,
    municipalityAudit,
    databaseKey,
    changeHistoryKey: historyKey,
    changeEventCount: changeEvents.length,
    monthlyHistoryEventCount: uniqueEvents.length,
    projectCount: projects.length,
    observedMunicipalityCount: municipalityCoverage.length,
    boundaryReviewCount: projects.length,
    stageConflictCount: projects.filter((project) => project.stageConflict).length,
    sources,
    sourceDigests,
    sourceFileMetadata,
    totalReceived: allRecords.length,
    totalUnique: deduplicated.length,
    matchCounts,
    reviewCounts,
    sourceReviewCounts,
    records: deduplicated,
    policy: "원문 파일과 정규화 레코드를 함께 보관합니다. UPIS 전체 공고는 정비사업 키워드로 분류하며, 미분류·일반 공고는 지도 사업 후보에서 제외합니다. 후보 매칭만으로 지도 경계나 사업 단계를 자동 변경하지 않습니다.",
  };
  const existing = await getR2JsonObject<{ sourceDigest?: string; databaseKey?: string; changeHistoryKey?: string } | null>(MANIFEST_KEY, null);
  if (existing?.sourceDigest !== digest) await putR2JsonObject(`redevelopment/local-sources/v1/snapshots/${digest}.json.gz`, snapshot);
  if (existing?.databaseKey !== databaseKey) await putR2JsonObject(databaseKey, database);
  if (existing?.changeHistoryKey !== historyKey) await putR2JsonObject(historyKey, history);
  const completedAt = new Date().toISOString();
  const runHealth = {
    status: sourceFailures.length === 0 && allRecords.length > 0 ? "success" : "failed",
    runStartedAt: fetchedAt,
    completedAt,
    durationSeconds: Math.max(0, Math.round((Date.parse(completedAt) - Date.parse(fetchedAt)) / 1000)),
    allRequiredSourcesChecked: sources.filter((source) => ["seoul-upis-notices", "busan-maintenance-api", "incheon-maintenance-monthly"].includes(source.id)).every((source) => source.status === "synced"),
    r2ReadbackVerified: true,
    failedSources: sourceFailures.map((source) => ({ id: source.id, error: source.error })),
  };
  const manifest = {
    version: 1,
    fetchedAt,
    runHealth,
    sourceDigest: digest,
    sourceCount: sources.length,
    activeSourceCount: sources.filter((source) => source.status === "synced").length,
    failedSourceCount: sourceFailures.length,
    totalReceived: allRecords.length,
    totalUnique: deduplicated.length,
    matchCounts,
    reviewCounts,
    sourceReviewCounts,
    sourceFileMetadata,
    sources,
    coverageUnits,
    municipalityCoverage,
    municipalityAudit,
    municipalityAuditSummary: {
      expectedJurisdictions: municipalityAudit.length,
      // No municipality/category can be promoted to verified_complete from observed rows.
      fullyAuditedJurisdictions: 0,
      needsSourceAudit: municipalityAudit.length,
      unverifiedProjectInventories: municipalityAudit.length,
      unverifiedNoticeSources: municipalityAudit.length,
      unverifiedBoundaries: municipalityAudit.length,
      jurisdictionRosterSource: "site-region-master; reconcile with official administrative-code roster before completeness claims",
    },
    databaseKey,
    changeHistoryKey: historyKey,
    changeEventCount: changeEvents.length,
    monthlyHistoryEventCount: uniqueEvents.length,
    projectCount: projects.length,
    observedMunicipalityCount: municipalityCoverage.length,
    boundaryReviewCount: projects.length,
    stageConflictCount: projects.filter((project) => project.stageConflict).length,
    databaseReadbackVerified: true,
    historyReadbackVerified: true,
    recentChanges,
    storageKey: CURRENT_KEY,
    sourceFailures,
  };
  // Publish the manifest last so readers never see metadata for a database/history
  // object that was not successfully written and read back.
  const databaseReadback = await getR2JsonObject<typeof database | null>(databaseKey, null);
  if (!databaseReadback || databaseReadback.projectCount !== projects.length || databaseReadback.observedMunicipalityCount !== municipalityCoverage.length || databaseReadback.municipalityAudit?.length !== municipalityAudit.length) {
    throw new Error("정비사업 정규화 DB R2 사후 읽기 검증에 실패했습니다. 기존 manifest는 유지했습니다.");
  }
  const historyReadback = await getR2JsonObject<typeof history | null>(historyKey, null);
  if (!historyReadback || historyReadback.eventCount !== uniqueEvents.length) {
    throw new Error("정비사업 변경 이력 R2 사후 읽기 검증에 실패했습니다. 기존 manifest는 유지했습니다.");
  }
  await putR2JsonObject(CURRENT_KEY, snapshot);
  await putR2JsonObject(MANIFEST_KEY, manifest);
  const result = { success: runHealth.status === "success", fetchedAt, completedAt, totalReceived: allRecords.length, totalUnique: deduplicated.length, projectCount: projects.length, observedMunicipalityCount: municipalityCoverage.length, changeEventCount: changeEvents.length, databaseReadbackVerified: true, historyReadbackVerified: true, reviewCounts, sourceReviewCounts, matchCounts, sources: sources.map(({ id, status, receivedCount, lastCheckedAt, lastSuccessfulAt, sourceDataDateMax, changeState, error }) => ({ id, status, receivedCount, lastCheckedAt, lastSuccessfulAt, sourceDataDateMax, changeState, error })), coverage: coverageUnits };
  console.log(JSON.stringify(result));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const summaryLines = [
      "## 정비사업 원문 수집 결과",
      `- 실행 상태: **${runHealth.status === "success" ? "성공" : "실패"}** · 시작 ${fetchedAt} · 완료 ${completedAt} (${runHealth.durationSeconds}초)`,
      `- R2 사후 읽기: **${runHealth.r2ReadbackVerified ? "통과" : "실패"}** · 원문 ${allRecords.length.toLocaleString("ko-KR")}건 · 정규화 후보 ${projects.length.toLocaleString("ko-KR")}건 · 변경 이벤트 ${changeEvents.length.toLocaleString("ko-KR")}건`,
      "| 출처 | 상태 | 행 수 | 자료 기준일(원문에서 확인된 경우) | 변경 감지 | 마지막 확인 |",
      "|---|---:|---:|---|---|---|",
      ...sources.map((source) => `| ${source.name} | ${source.status} | ${source.receivedCount.toLocaleString("ko-KR")} | ${source.sourceDataDateMax || "원문 기준일 미제공"} | ${source.changeState} | ${source.lastCheckedAt || "이번 실행 미확인"} |`),
      ...(sourceFailures.length ? ["", "### 수집 실패", ...sourceFailures.map((source) => `- ${source.id}: ${source.error}`)] : []),
      "",
      "실행 시각은 한국시간이 아니라 UTC ISO 형식입니다. 원문 기준일이 없으면 수집 시각을 기준일처럼 표기하지 않습니다.",
    ];
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryLines.join("\n")}\n`, "utf8");
  }
  if (!allRecords.length) throw new Error("이번 실행에서 수집된 지자체 원문이 없습니다. SEOUL_OPENAPI_KEY 설정과 공식 표준 CSV 다운로드 상태를 확인하세요.");
  if (sourceFailures.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

async function fetchSource(url: string | URL, init: RequestInit) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, init);
      if (attempt >= 2 || ![502, 503, 504].includes(response.status)) return response;
      await response.body?.cancel();
    } catch (error) {
      if (attempt >= 2 || init.signal?.aborted) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
  }
}