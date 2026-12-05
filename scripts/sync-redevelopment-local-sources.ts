import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { TextDecoder } from "node:util";
import { REDEVELOPMENT_DATA } from "../src/lib/redevelopment";
import { extractStatusFromNotice, extractZoneNameFromTitle } from "../src/lib/redevelopmentSync";
import { LOCAL_GOVERNMENT_COVERAGE_UNITS, REDEVELOPMENT_SOURCE_CATALOG } from "../src/lib/redevelopmentSourceCatalog";
import { assertR2TransactionArchiveConfigured, getR2JsonObject, putR2GzippedSourceFile, putR2JsonObject } from "../src/lib/r2TransactionArchive";

const MANIFEST_KEY = "redevelopment/local-sources/v1/manifest.json.gz";
const CURRENT_KEY = "redevelopment/local-sources/v1/current.json.gz";
const PAGE_SIZE = 1000;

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
  projectType: string;
  stage: string;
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
};

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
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

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[\s·ㆍ,()（）]/g, "").replace(/제\d+/g, "").replace(/(주택재개발|주택재건축|재개발|재건축|정비사업|정비구역|구역|지구|아파트)$/g, "");
}

function normalizeLocality(value: string): string {
  return value.toLowerCase().replace(/[\s·ㆍ,()（）]/g, "")
    .replace(/특별자치도|특별자치시|특별시|광역시|자치구/g, "")
    .replace(/(도|시|군|구)$/g, "");
}

function matchExistingZones(name: string, province: string, municipality: string): string[] {
  const normalizedName = normalizeName(name);
  if (!normalizedName) return [];
  const normalizedProvince = normalizeLocality(province);
  const normalizedMunicipality = normalizeLocality(municipality);
  return REDEVELOPMENT_DATA.filter((zone) => {
    if (normalizeName(zone.name) !== normalizedName) return false;
    const area = normalizeLocality([zone.region, zone.district, zone.address].join(" "));
    const provinceMatch = !normalizedProvince || area.includes(normalizedProvince);
    const municipalityMatch = !normalizedMunicipality || area.includes(normalizedMunicipality);
    return provinceMatch && municipalityMatch;
  }).map((zone) => zone.id);
}

function makeRecord(sourceId: string, sourceName: string, publisher: string, scope: "national" | "local", sourceUrl: string, row: SourceRow, fetchedAt: string, sourceRecordIdHint = ""): LocalSourceRecord {
  const issuer = pick(row, ["ANCMNT_INST", "고시기관", "TKCG_INST", "담당기관"]);
  const province = sourceId === "seoul-upis-notices" ? "서울특별시" : pick(row, ["시도명", "시도", "광역시도", "광역자치단체"]);
  const municipality = sourceId === "seoul-upis-notices"
    ? (issuer.includes("구") ? issuer : "")
    : pick(row, ["시군구명", "시군구", "자치구", "기초자치단체", "관할구역"]);
  const title = pick(row, ["구역명", "구역명칭", "사업명", "정비사업명", "사업장명", "명칭", "TTL"]);
  const projectName = sourceId === "seoul-upis-notices" ? extractZoneNameFromTitle(title) || title : title;
  const projectType = pick(row, ["사업유형", "사업구분", "정비사업유형", "유형"]);
  const issuedAt = pick(row, ["고시일자", "고시일", "공고일", "ANCMNT_YMD", "지정일자"]);
  const sourceRecordId = sourceRecordIdHint || pick(row, ["고시관리코드", "ANCMNT_MNG_CD", "사업관리번호", "관리번호", "고시번호", "ANCMNT_NO", "연번"]);
  const id = createHash("sha256").update([sourceId, sourceRecordId || province, municipality, projectName, issuedAt].join("|"), "utf8").digest("hex");
  const matchedZoneIds = matchExistingZones(projectName, province, municipality);
  return {
    id,
    sourceId,
    sourceName,
    publisher,
    scope,
    province,
    municipality,
    projectName,
    projectType,
    stage: pick(row, ["현사업추진단계", "추진단계", "진행단계내용", "사업추진단계", "사업단계"]) || extractStatusFromNotice(`${projectName} ${pick(row, ["내용", "CN", "고시내용"])}`) || "",
    areaM2: numberValue(pick(row, ["총면적", "구역면적", "면적", "정비구역면적"])),
    plannedUnits: numberValue(pick(row, ["세대수", "공급예정세대수", "예정세대수", "계획세대수"])),
    designationDate: pick(row, ["구역지정일자", "지정일자", "정비구역지정일", "고시일자"]),
    issuedAt,
    sourceUpdatedAt: pick(row, ["데이터기준일", "데이터기준일자", "DATA_CRTR_YMD", "수정일자", "최종수정일", "기준일자"]),
    sourceRecordId,
    sourceUrl: pick(row, ["원문URL", "상세URL", "URL", "링크"]) || sourceUrl,
    fetchedAt,
    matchStatus: matchedZoneIds.length === 1 ? "matched" : matchedZoneIds.length > 1 ? "ambiguous" : "unmatched",
    matchedZoneIds,
  };
}

async function fetchSeoulNotices(key: string, source: (typeof REDEVELOPMENT_SOURCE_CATALOG)[number], fetchedAt: string): Promise<LocalSourceRecord[]> {
  const rows: SourceRow[] = [];
  let totalCount = 0;
  for (let start = 1; start <= 100_000; start += PAGE_SIZE) {
    const end = start + PAGE_SIZE - 1;
    const url = `https://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/upisAnnouncement/${start}/${end}/`;
    const response = await fetch(url, { signal: AbortSignal.timeout(45_000), headers: { accept: "application/json" } });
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
  return rows.map((row) => makeRecord(source.id, source.name, source.publisher, "local", source.sourceUrl, row, fetchedAt));
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell); cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell); cell = "";
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  if (quoted) throw new Error("공식 CSV에 닫히지 않은 따옴표가 있습니다.");
  return rows;
}

function findOfficialCsvDownloadUrl(html: string): string {
  const decoded = html.replaceAll("&amp;", "&").replaceAll("\\u0026", "&");
  const candidates = [...decoded.matchAll(/(?:href|data-url|data-href)\s*=\s*["']([^"']+)["']/gi)]
    .map((match) => match[1].replaceAll("\\/", "/"))
    .filter((value) => /\.csv(?:[?#]|$)|fileDownload\.do|download/i.test(value));
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate, "https://www.data.go.kr");
      if (["www.data.go.kr", "data.go.kr"].includes(url.hostname) && (/fileDownload\.do/i.test(url.pathname) || /\.csv$/i.test(url.pathname))) return url.toString();
    } catch { /* ignore non-URL page attributes */ }
  }
  throw new Error("공식 표준데이터 페이지에서 CSV 원문 다운로드 링크를 확인하지 못했습니다. 페이지 구조가 바뀌었을 수 있어 기존 R2 원장은 유지했습니다.");
}

async function fetchOfficialStandardFile(fetchedAt: string): Promise<{ records: LocalSourceRecord[]; bytes: Buffer; metadata: { sourceUrl: string; fileUrl: string; sourceModifiedAt: string | null; sourceDataDateMin: string | null; sourceDataDateMax: string | null; fileRowCount: number; fileSha256: string; headers: string[] } }> {
  const source = REDEVELOPMENT_SOURCE_CATALOG.find((item) => item.id === "local-standard-national")!;
  const pageResponse = await fetch(source.sourceUrl, { signal: AbortSignal.timeout(60_000), headers: { accept: "text/html" } });
  if (!pageResponse.ok) throw new Error(`공식 표준데이터 상세페이지 HTTP ${pageResponse.status}`);
  const html = await pageResponse.text();
  let portalModifiedAt: string | null = null;
  try {
    const catalogResponse = await fetch("https://www.data.go.kr/catalog/15155703/standard.json", { signal: AbortSignal.timeout(30_000), headers: { accept: "application/ld+json,application/json" } });
    if (catalogResponse.ok) {
      const catalog = await catalogResponse.json() as { dateModified?: string };
      portalModifiedAt = catalog.dateModified || null;
    }
  } catch { /* 행별 데이터 기준일은 별도로 보존 */ }
  const fileUrl = findOfficialCsvDownloadUrl(html);
  const fileResponse = await fetch(fileUrl, { signal: AbortSignal.timeout(90_000), headers: { accept: "text/csv,text/plain,application/octet-stream,*/*" } });
  if (!fileResponse.ok) throw new Error(`공식 CSV 원문 다운로드 HTTP ${fileResponse.status}`);
  const bytes = Buffer.from(await fileResponse.arrayBuffer());
  if (bytes.length < 16) throw new Error("공식 CSV 다운로드 파일이 비어 있거나 너무 작습니다.");
  const contentType = fileResponse.headers.get("content-type") || "";
  const utf8Text = bytes.toString("utf8");
  const text = utf8Text.includes("\uFFFD") ? new TextDecoder("euc-kr").decode(bytes) : utf8Text;
  if (/text\/html/i.test(contentType) || /<!doctype html|<html/i.test(text.slice(0, 500))) throw new Error("CSV 대신 HTML 응답을 받았습니다. 다운로드 URL/권한을 확인하세요.");
  const table = parseCsv(text);
  if (table.length < 2) throw new Error(`공식 CSV 데이터 행이 없습니다 (${Math.max(0, table.length - 1)}건). 기존 원장은 유지했습니다.`);
  const headers = table[0].map((value) => value.trim());
  if (!headers.some((header) => /시도명|시도/i.test(header)) || !headers.some((header) => /시군구명|시군구/i.test(header)) || !headers.some((header) => /구역명|사업명/i.test(header))) {
    throw new Error(`공식 CSV 헤더를 확인할 수 없습니다. 파일 인코딩/형식이 바뀐 것으로 보고 기존 원장을 유지합니다 (${headers.slice(0, 8).join(", ")}).`);
  }
  const rows = table.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""])));
  const records = rows.map((row) => makeRecord(source.id, source.name, source.publisher, "national", source.sourceUrl, row, fetchedAt));
  const metadataMatch = html.match(/"dateModified"\s*:\s*"([^"]+)"/) || html.match(/수정일\s*[:：]?\s*(\d{4}-\d{2}-\d{2})/);
  const rowDates = records.map((record) => record.sourceUpdatedAt).filter((value) => /^\d{4}[-./]?\d{2}[-./]?\d{2}$/.test(value)).sort();
  return {
    records,
    bytes,
    metadata: {
      sourceUrl: source.sourceUrl,
      fileUrl,
      sourceModifiedAt: portalModifiedAt || metadataMatch?.[1] || null,
      sourceDataDateMin: rowDates[0] || null,
      sourceDataDateMax: rowDates.at(-1) || null,
      fileRowCount: records.length,
      fileSha256: createHash("sha256").update(bytes).digest("hex"),
      headers,
    },
  };
}

async function main() {
  loadEnvLocal();
  assertR2TransactionArchiveConfigured();
  const fetchedAt = new Date().toISOString();
  const sources = REDEVELOPMENT_SOURCE_CATALOG.map((source) => ({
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
    receivedCount: 0,
    error: "",
  }));
  const allRecords: LocalSourceRecord[] = [];
  const sourceFileMetadata: Record<string, { sourceUrl: string; fileUrl: string; sourceModifiedAt: string | null; sourceDataDateMin: string | null; sourceDataDateMax: string | null; fileRowCount: number; fileSha256: string; headers: string[]; objectKey: string }> = {};
  const seoulSource = REDEVELOPMENT_SOURCE_CATALOG.find((source) => source.id === "seoul-upis-notices")!;
  const seoulKey = process.env.SEOUL_OPENAPI_KEY?.trim();
  if (seoulKey && seoulKey !== "sample") {
    try {
      const records = await fetchSeoulNotices(seoulKey, seoulSource, fetchedAt);
      allRecords.push(...records);
      const status = sources.find((source) => source.id === seoulSource.id)!;
      status.status = "synced";
      status.fetchedAt = fetchedAt;
      status.receivedCount = records.length;
    } catch (error) {
      sources.find((source) => source.id === seoulSource.id)!.status = "failed";
      sources.find((source) => source.id === seoulSource.id)!.error = error instanceof Error ? error.message : String(error);
    }
  }

  try {
      const { records, bytes, metadata } = await fetchOfficialStandardFile(fetchedAt);
      allRecords.push(...records);
      const sourceFileKey = `redevelopment/local-sources/v1/source-files/15155703/${metadata.fileSha256}.csv.gz`;
      await putR2GzippedSourceFile(sourceFileKey, bytes);
      sourceFileMetadata["local-standard-national"] = { ...metadata, objectKey: sourceFileKey };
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
  const previousSnapshot = await getR2JsonObject<{ records?: LocalSourceRecord[]; sources?: Array<{ id: string; fetchedAt?: string | null; receivedCount?: number }>; sourceFileMetadata?: typeof sourceFileMetadata } | null>(CURRENT_KEY, null);
  if (refreshedSourceIds.size === 0) {
    throw new Error("새 원문 수집에 성공한 출처가 없습니다. R2의 마지막 정상 원장은 보존했습니다.");
  }
  const retainedRecords = (previousSnapshot?.records || []).filter((record) => !refreshedSourceIds.has(record.sourceId));
  const combinedRecords = [...allRecords, ...retainedRecords];
  const deduplicated = [...new Map(combinedRecords.map((record) => [record.id, record])).values()];
  const lastSuccessfulBySource = new Map((previousSnapshot?.sources || []).map((source) => [source.id, source]));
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
  const matchCounts = {
    matched: deduplicated.filter((record) => record.matchStatus === "matched").length,
    ambiguous: deduplicated.filter((record) => record.matchStatus === "ambiguous").length,
    unmatched: deduplicated.filter((record) => record.matchStatus === "unmatched").length,
  };
  const sourceDigests = Object.fromEntries(sources.map((source) => [source.id, createHash("sha256").update(JSON.stringify(deduplicated.filter((record) => record.sourceId === source.id))).digest("hex")]));
  const coverageUnits = LOCAL_GOVERNMENT_COVERAGE_UNITS.map((unit) => {
    const provinceRecords = deduplicated.filter((record) => normalizeLocality(record.province) === normalizeLocality(unit.name));
    const freshRecords = provinceRecords.filter((record) => refreshedSourceIds.has(record.sourceId));
    const retainedRecordCount = provinceRecords.length - freshRecords.length;
    const checkedSources = sources.filter((source) => refreshedSourceIds.has(source.id) && (
      source.id === "local-standard-national" || (unit.name === "서울특별시" && source.id === "seoul-upis-notices")
    )).map((source) => source.id);
    return {
      name: unit.name,
      status: freshRecords.length ? "reported" as const : retainedRecordCount ? "stale" as const : checkedSources.includes("seoul-upis-notices") ? "queried" as const : "not_inventoried" as const,
      reportedRecordCount: freshRecords.length,
      retainedRecordCount,
      checkedSources,
    };
  });
  const snapshot = {
    version: 1,
    fetchedAt,
    coverageUnits,
    sources,
    sourceDigests,
    sourceFileMetadata,
    totalReceived: allRecords.length,
    totalUnique: deduplicated.length,
    matchCounts,
    records: deduplicated,
    policy: "출처별 원본은 분리 보관합니다. 매칭 결과는 검수 후보일 뿐이며, 고시만으로 지도 경계나 사업 단계를 자동 변경하지 않습니다.",
  };
  const digest = createHash("sha256").update(JSON.stringify({ sourceDigests, matchCounts, totalUnique: deduplicated.length })).digest("hex");
  const existing = await getR2JsonObject<{ sourceDigest?: string } | null>(MANIFEST_KEY, null);
  if (existing?.sourceDigest !== digest) await putR2JsonObject(`redevelopment/local-sources/v1/snapshots/${digest}.json.gz`, snapshot);
  await putR2JsonObject(CURRENT_KEY, snapshot);
  const manifest = {
    version: 1,
    fetchedAt,
    sourceDigest: digest,
    sourceCount: sources.length,
    activeSourceCount: sources.filter((source) => source.status === "synced").length,
    failedSourceCount: sourceFailures.length,
    totalReceived: allRecords.length,
    totalUnique: deduplicated.length,
    matchCounts,
    sourceFileMetadata,
    sources,
    coverageUnits,
    storageKey: CURRENT_KEY,
    sourceFailures,
  };
  await putR2JsonObject(MANIFEST_KEY, manifest);
  console.log(JSON.stringify({ success: sourceFailures.length === 0 && allRecords.length > 0, fetchedAt, totalReceived: allRecords.length, totalUnique: deduplicated.length, matchCounts, sources: sources.map(({ id, status, receivedCount, error }) => ({ id, status, receivedCount, error })), coverage: coverageUnits }));
  if (!allRecords.length) throw new Error("이번 실행에서 수집된 지자체 원문이 없습니다. SEOUL_OPENAPI_KEY 설정과 공식 표준 CSV 다운로드 상태를 확인하세요.");
  if (sourceFailures.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
