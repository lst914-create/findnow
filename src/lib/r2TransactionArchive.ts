import { createHash, createHmac } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

export interface TransactionCoverageEntry {
  total_count: number;
  stored_count: number;
  page_count: number;
  completed_at: string;
}

export type TransactionCoverage = Record<string, Record<string, TransactionCoverageEntry>>;

export interface R2MarkerPriceIndex {
  version: 7;
  generatedAt: string;
  complete: boolean;
  prices: Record<string, unknown>;
}

export interface R2SourceApartmentEntity {
  id: string;
  lawd_code: string;
  apt_seq: string | null;
  name: string;
  umd_name: string;
  jibun: string | null;
  build_year: number | null;
  source: "molit_transaction";
  site_apartment_match: "unmatched" | "matched" | "source_catalog_created";
  site_apartment_id?: string;
  site_match_method?: "unique_legal_dong_parcel" | "parcel_name_similarity" | "dong_name_similarity" | "source_catalog_identity";
  site_match_confidence?: "high" | "source_catalog";
  site_match_warning?: string;
  match_candidate_apartment_ids?: string[];
  first_seen_at: string;
  last_seen_at: string;
  sample_source_record_ids: string[];
}

export interface R2SourceApartmentEntityIndex {
  version: 1;
  lawd_code: string;
  updated_at: string;
  entities: Record<string, R2SourceApartmentEntity>;
}

type TransactionRow = Record<string, unknown> & {
  id: string;
  source_record_id?: string;
  apartment_id?: string | null;
  lawd_code?: string;
  deal_date: string;
};

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

function getConfig(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET_NAME?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

export function isR2TransactionArchiveConfigured(): boolean {
  return getConfig() !== null;
}

export function assertR2TransactionArchiveConfigured(): void {
  if (!getConfig()) {
    throw new Error(
      "R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME 설정이 필요합니다."
    );
  }
}

function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeObjectKey(key: string): string {
  return key.split("/").map(awsEncode).join("/");
}

async function requestObject(
  method: "GET" | "PUT" | "DELETE",
  key: string,
  body?: Buffer,
  query = new URLSearchParams()
): Promise<Response> {
  const config = getConfig();
  if (!config) throw new Error("R2 저장소 설정이 없습니다.");

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${awsEncode(config.bucket)}${key ? `/${encodeObjectKey(key)}` : ""}`;
  const canonicalQuery = [...query.entries()]
    .map(([name, value]) => [awsEncode(name), awsEncode(value)] as const)
    .sort(([leftName, leftValue], [rightName, rightValue]) =>
      leftName.localeCompare(rightName) || leftValue.localeCompare(rightValue)
    )
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
  const url = `https://${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ""}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256(body || Buffer.alloc(0));
  const contentType = method === "PUT" ? "application/gzip" : "";
  const canonicalHeaders = [
    ...(contentType ? [`content-type:${contentType}`] : []),
    `host:${host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
  ].sort().join("\n") + "\n";
  const signedHeaders = (contentType
    ? "content-type;host;x-amz-content-sha256;x-amz-date"
    : "host;x-amz-content-sha256;x-amz-date");
  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256(canonicalRequest),
  ].join("\n");

  const dateKey = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, "auto");
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    authorization,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headers["content-type"] = contentType;

  let lastError: unknown;
  // A large unmatched-city year can take longer than a normal JSON lookup.
  // Keep the timeout configurable, but allow enough time for archive reads and retry once more.
  const maxAttempts = method === "GET" ? 3 : 5;
  const configuredReadTimeout = Number(process.env.R2_READ_TIMEOUT_MS || 30_000);
  const timeoutMs = method === "GET" ? Math.max(8_000, configuredReadTimeout) : 30_000;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: method === "PUT" && body ? new Uint8Array(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status !== 429 && response.status < 500) return response;
      lastError = new Error(`R2 HTTP ${response.status} ${response.statusText}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < maxAttempts) await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** (attempt - 1)));
  }
  throw new Error(`R2 요청 재시도 초과 (${method} ${key || "버킷"}): ${String(lastError)}`);
}

/** Current bucket bytes, used to pause bulk imports before the R2 free storage allowance is reached. */
export async function getR2TransactionArchiveBytes(): Promise<number> {
  assertR2TransactionArchiveConfigured();
  let totalBytes = 0;
  let continuationToken = "";
  let isTruncated = false;

  do {
    const query = new URLSearchParams({ "list-type": "2", "max-keys": "1000" });
    if (continuationToken) query.set("continuation-token", continuationToken);
    const response = await requestObject("GET", "", undefined, query);
    if (!response.ok) {
      throw new Error(`R2 객체 용량 확인 실패: ${response.status} ${response.statusText}`);
    }
    const xml = await response.text();
    const objectBlocks = xml.match(/<Contents>[\s\S]*?<\/Contents>/gi) || [];
    for (const objectBlock of objectBlocks) {
      const sizeText = objectBlock.match(/<Size>(\d+)<\/Size>/i)?.[1];
      const size = Number(sizeText || 0);
      if (Number.isSafeInteger(size) && size > 0) totalBytes += size;
    }
    isTruncated = /<IsTruncated>true<\/IsTruncated>/i.test(xml);
    continuationToken = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/i)?.[1] || "";
  } while (isTruncated && continuationToken);

  return totalBytes;
}

type ReadThrough = (key: string, fetchText: () => Promise<string | null>) => Promise<string | null>;
let readThrough: ReadThrough | null = null;

/** 전국 집계가 이미 받아 둔 원문을 다시 쓰도록 읽기를 가로챈다 (r2ArchiveBundle). 사이트 서버에서는 쓰지 않는다. */
export function setR2ReadThrough(next: ReadThrough | null): void {
  readThrough = next;
}

async function readObjectText(key: string): Promise<string | null> {
  const response = await requestObject("GET", key);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`R2 읽기 실패 (${key}): ${response.status} ${response.statusText}`);
  }
  const compressed = Buffer.from(await response.arrayBuffer());
  try {
    return gunzipSync(compressed).toString("utf8");
  } catch (error) {
    throw new Error(`R2 압축 데이터 해석 실패 (${key}): ${String(error)}`);
  }
}

async function readJsonObject<T>(key: string, fallback: T): Promise<T> {
  const text = readThrough ? await readThrough(key, () => readObjectText(key)) : await readObjectText(key);
  if (text === null) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new Error(`R2 압축 데이터 해석 실패 (${key}): ${String(error)}`);
  }
}

async function writeJsonObject(key: string, value: unknown): Promise<void> {
  const compressed = gzipSync(Buffer.from(JSON.stringify(value), "utf8"), { level: 9 });
  const response = await requestObject("PUT", key, compressed);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`R2 저장 실패 (${key}): ${response.status} ${detail}`);
  }
}

export async function getR2JsonObject<T>(key: string, fallback: T): Promise<T> {
  assertR2TransactionArchiveConfigured();
  return readJsonObject(key, fallback);
}

export async function putR2JsonObject(key: string, value: unknown): Promise<void> {
  assertR2TransactionArchiveConfigured();
  await writeJsonObject(key, value);
}

/** Store an unmodified source file as gzip bytes so its provenance can be audited later. */
export async function putR2GzippedSourceFile(key: string, bytes: Buffer): Promise<void> {
  assertR2TransactionArchiveConfigured();
  const compressed = gzipSync(bytes, { level: 9 });
  const response = await requestObject("PUT", key, compressed);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`R2 원문 파일 저장 실패 (${key}): ${response.status} ${detail}`);
  }
}

/** Store bytes as they are (already-compressed images such as webp gain nothing from gzip). */
export async function putR2RawObject(key: string, bytes: Buffer): Promise<void> {
  assertR2TransactionArchiveConfigured();
  const response = await requestObject("PUT", key, bytes);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`R2 파일 저장 실패 (${key}): ${response.status} ${detail}`);
  }
}

export async function getR2RawObject(key: string): Promise<Buffer | null> {
  assertR2TransactionArchiveConfigured();
  const response = await requestObject("GET", key);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`R2 파일 읽기 실패 (${key}): ${response.status} ${response.statusText}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Read and decompress a stored source file for provenance verification. */
export async function getR2GzippedSourceFile(key: string): Promise<Buffer | null> {
  assertR2TransactionArchiveConfigured();
  const response = await requestObject("GET", key);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`R2 원문 파일 읽기 실패 (${key}): ${response.status} ${response.statusText}`);
  return gunzipSync(Buffer.from(await response.arrayBuffer()));
}

export async function deleteR2Object(key: string): Promise<void> {
  assertR2TransactionArchiveConfigured();
  await deleteObject(key);
}

async function deleteObject(key: string): Promise<void> {
  const response = await requestObject("DELETE", key);
  if (!response.ok && response.status !== 404) {
    throw new Error(`R2 삭제 실패 (${key}): ${response.status} ${response.statusText}`);
  }
}

function safeAptId(apartmentId: string): string {
  return apartmentId;
}

function yearOf(row: TransactionRow): string {
  return String(row.deal_date || "").slice(0, 4);
}

function rowIdentity(row: TransactionRow): string {
  return String(row.source_record_id || row.id);
}

function stripInternalFields(row: TransactionRow): TransactionRow {
  const stored = Object.fromEntries(Object.entries(row).filter(([key]) => key !== "_match"));
  return stored as TransactionRow;
}

/** 수집 날짜(KST). 처음 들어온 거래에 seen_at으로 남겨 '어제 새로 신고된 거래'를 셀 수 있게 한다. */
const kstDate = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/**
 * 같은 거래를 다시 쓸 때 처음 수집한 날짜(seen_at)를 유지한다.
 * 이미 있던 거래에 seen_at이 없으면(기능 도입 전 수집분) 그대로 비워 둔다.
 */
function withSeenAt(row: TransactionRow, prior: TransactionRow | undefined, today: string): TransactionRow {
  const stored = stripInternalFields(row) as TransactionRow & { seen_at?: string };
  const seenAt = (prior as (TransactionRow & { seen_at?: string }) | undefined)?.seen_at
    || stored.seen_at
    || (prior ? undefined : today);
  if (seenAt) stored.seen_at = seenAt;
  else delete stored.seen_at;
  return stored;
}

/** 매번 새로 찍히는 연결 시각을 뺀 내용. 항목 순서가 달라도 같은 거래면 같은 값이 나온다. */
function rowContent(row: TransactionRow): string {
  return JSON.stringify(Object.entries(row)
    .filter(([key, value]) => key !== "apartment_match_at" && value !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : 1)));
}

/** 받은 거래로 갱신한다. 이미 같은 내용이면 저장된 행을 그대로 두며, 하나라도 달라졌는지 돌려준다. */
export function applyRowUpdates(merged: Map<string, TransactionRow>, updates: TransactionRow[], today = kstDate()): boolean {
  let changed = false;
  for (const row of updates) {
    const prior = merged.get(rowIdentity(row));
    const next = withSeenAt(row, prior, today);
    if (prior && rowContent(prior) === rowContent(next)) continue;
    merged.set(rowIdentity(row), next);
    changed = true;
  }
  return changed;
}

/** 계약 내용이 같은지 본다. 등기가 끝나면 원본에 동이 추가돼 식별번호가 바뀌므로 번호 대신 내용으로 비교한다. */
function dealKey(row: TransactionRow): string {
  return [row.trade_type, row.deal_date, Number(row.area_sqm), row.floor ?? "", Number(row.price), Number(row.monthly_rent) || 0].join("|");
}
const placeKey = (row: TransactionRow) => [row.umd_name, row.jibun_raw, row.apt_name_raw, dealKey(row)].join("|");

/**
 * 한 달치를 모두 받았을 때만 쓴다. 이번에 온 거래와 내용이 같은데 번호가 다른 저장본은 번호가 바뀌기 전의 같은 거래이므로 지운다.
 * 처음 수집한 날짜는 새 번호로 옮겨 '새 거래'로 다시 알리지 않게 한다. 원본에 같은 내용이 두 건이면 둘 다 번호가 와서 그대로 남는다.
 */
export function dropRenumberedCopies(merged: Map<string, TransactionRow>, updates: TransactionRow[], keyOf = dealKey): boolean {
  const incoming = new Set(updates.map(rowIdentity));
  const fresh = new Map<string, TransactionRow[]>();
  for (const row of updates) fresh.set(keyOf(row), [...(fresh.get(keyOf(row)) || []), row]);
  let dropped = false;
  for (const [id, old] of [...merged] as [string, TransactionRow & { seen_at?: string }][]) {
    const same = incoming.has(id) ? undefined : fresh.get(keyOf(old));
    if (!same) continue;
    merged.delete(id);
    dropped = true;
    for (const row of same) {
      const stored = merged.get(rowIdentity(row)) as (TransactionRow & { seen_at?: string }) | undefined;
      if (stored) {
        // 이미 두 벌이면 먼저 수집한 날짜를 남긴다 (없으면 기능 도입 전 수집분)
        if (!old.seen_at || (stored.seen_at && old.seen_at < stored.seen_at)) {
          const next = { ...stored };
          if (old.seen_at) next.seen_at = old.seen_at; else delete next.seen_at;
          merged.set(rowIdentity(row), next);
        }
      } else merged.set(rowIdentity(row), { ...old, id: row.id, source_record_id: row.source_record_id });
    }
  }
  return dropped;
}

async function mergeRows(key: string, updates: TransactionRow[], fullMonth = false): Promise<void> {
  const existing = await readJsonObject<TransactionRow[]>(key, []);
  const merged = new Map(existing.map((row) => [rowIdentity(row), row]));
  // 최근 두 달을 매일 다시 받으므로 대부분은 어제와 같다. 바뀐 파일만 써야 저장소 쓰기 한도를 넘지 않는다.
  const dropped = fullMonth && dropRenumberedCopies(merged, updates);
  if (!applyRowUpdates(merged, updates) && !dropped) return;
  const sorted = [...merged.values()].sort((a, b) =>
    String(b.deal_date).localeCompare(String(a.deal_date)) || String(a.id).localeCompare(String(b.id))
  );
  await writeJsonObject(key, sorted);
}

async function runLimited<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  const worker = async () => {
    while (index < items.length) {
      const current = items[index++];
      await task(current);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

/**
 * Stores apartment histories as compressed apartment/year objects and keeps unmatched records for later rematching.
 * fullMonth: rows가 한 지역·한 거래유형의 한 달치 전부일 때만 켠다.
 */
export async function upsertTransactionsToR2(rows: TransactionRow[], { fullMonth = false } = {}): Promise<number> {
  assertR2TransactionArchiveConfigured();
  const matched = new Map<string, TransactionRow[]>();
  const unmatched = new Map<string, TransactionRow[]>();
  const matchedIdsByLawdYear = new Map<string, Set<string>>();

  for (const row of rows) {
    const year = yearOf(row);
    if (!/^\d{4}$/.test(year)) throw new Error(`거래 연도가 유효하지 않습니다: ${row.deal_date}`);
    if (row.apartment_id) {
      const key = `${row.apartment_id}/${year}`;
      const group = matched.get(key) || [];
      group.push(row);
      matched.set(key, group);
      const unmatchedKey = `${row.lawd_code || "unknown"}/${year}`;
      const ids = matchedIdsByLawdYear.get(unmatchedKey) || new Set<string>();
      ids.add(rowIdentity(row));
      matchedIdsByLawdYear.set(unmatchedKey, ids);
    } else {
      const key = `${row.lawd_code || "unknown"}/${year}`;
      const group = unmatched.get(key) || [];
      group.push(row);
      unmatched.set(key, group);
    }
  }

  const unmatchedKeys = new Set([...unmatched.keys(), ...matchedIdsByLawdYear.keys()]);
  const unmatchedTasks = [...unmatchedKeys].map(async (groupKey) => {
    const [lawdCode, year] = groupKey.split("/");
    const objectKey = `transactions/unmatched/${lawdCode}/${year}.json.gz`;
    const existing = await readJsonObject<TransactionRow[]>(objectKey, []);
    const resolvedIds = matchedIdsByLawdYear.get(groupKey) || new Set<string>();
    const merged = new Map(existing.filter((row) => !resolvedIds.has(rowIdentity(row))).map((row) => [rowIdentity(row), row]));
    const updates = unmatched.get(groupKey) || [];
    if (fullMonth) {
      // 번호가 바뀌면서 단지에 연결된 거래의 옛 미연결 사본도 지운다
      const linked = new Set(rows.filter((row) => row.apartment_id && `${row.lawd_code || "unknown"}/${yearOf(row)}` === groupKey).map(placeKey));
      const pending = new Set(updates.map(placeKey));
      for (const [id, row] of merged) if (linked.has(placeKey(row)) && !pending.has(placeKey(row))) merged.delete(id);
    }
    const removed = merged.size !== existing.length;
    const dropped = fullMonth && dropRenumberedCopies(merged, updates, placeKey);
    if (!applyRowUpdates(merged, updates) && !removed && !dropped) return;
    const records = [...merged.values()].sort((a, b) =>
      String(b.deal_date).localeCompare(String(a.deal_date)) || String(a.id).localeCompare(String(b.id))
    );
    if (records.length) await writeJsonObject(objectKey, records);
    else if (existing.length) await deleteObject(objectKey);
  });
  await Promise.all(unmatchedTasks);

  const matchedTasks = [...matched.entries()];
  await runLimited(matchedTasks, 4, async ([groupKey, groupRows]) => {
    const slash = groupKey.lastIndexOf("/");
    const apartmentId = groupKey.slice(0, slash);
    const year = groupKey.slice(slash + 1);
    await mergeRows(`transactions/apartments/${safeAptId(apartmentId)}/${year}.json.gz`, groupRows, fullMonth);
  });

  return rows.length;
}

export async function getApartmentTransactionsFromR2(
  apartmentId: string,
  years: number[]
): Promise<TransactionRow[]> {
  assertR2TransactionArchiveConfigured();
  const objects = await Promise.all(years.map((year) =>
    readJsonObject<TransactionRow[]>(`transactions/apartments/${safeAptId(apartmentId)}/${year}.json.gz`, [])
  ));
  return objects.flat();
}

/** Lists archive keys for offline materialization jobs; never downloads object bodies. */
export async function listR2TransactionObjectKeys(prefix: string): Promise<string[]> {
  return [...(await listR2ObjectEtags(prefix)).keys()];
}

/** 파일 이름과 ETag(내용이 바뀌면 달라지는 값) 목록 */
export async function listR2ObjectEtags(prefix: string): Promise<Map<string, string>> {
  assertR2TransactionArchiveConfigured();
  const unescapeXml = (value: string) => value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, "&");
  const etags = new Map<string, string>();
  let continuationToken = "";
  let isTruncated = false;
  do {
    const query = new URLSearchParams({ "list-type": "2", "max-keys": "1000", prefix });
    if (continuationToken) query.set("continuation-token", continuationToken);
    const response = await requestObject("GET", "", undefined, query);
    if (!response.ok) throw new Error(`R2 객체 목록 실패: ${response.status} ${response.statusText}`);
    const xml = await response.text();
    for (const block of xml.match(/<Contents>[\s\S]*?<\/Contents>/gi) || []) {
      const key = block.match(/<Key>([\s\S]*?)<\/Key>/i)?.[1];
      if (key) etags.set(unescapeXml(key), unescapeXml(block.match(/<ETag>([\s\S]*?)<\/ETag>/i)?.[1] || ""));
    }
    isTruncated = /<IsTruncated>true<\/IsTruncated>/i.test(xml);
    continuationToken = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/i)?.[1] || "";
  } while (isTruncated && continuationToken);
  return etags;
}

export async function getR2MarkerPriceIndex(lawdCode: string): Promise<R2MarkerPriceIndex | null> {
  assertR2TransactionArchiveConfigured();
  return readJsonObject<R2MarkerPriceIndex | null>(`transactions/marker-index/v7/${lawdCode}.json.gz`, null);
}

export async function saveR2MarkerPriceIndex(lawdCode: string, index: R2MarkerPriceIndex): Promise<void> {
  assertR2TransactionArchiveConfigured();
  const old=await getR2MarkerPriceIndex(lawdCode);
  const sales=(v:R2MarkerPriceIndex)=>Object.values(v.prices).filter(p=>(p as {sale?:unknown}|null)?.sale).length;
  if(!index.complete||!Object.keys(index.prices).length||old&&(
    Object.keys(index.prices).length<Object.keys(old.prices).length*.95||
    sales(index)<sales(old)*.95))throw Error("Marker coverage check failed "+lawdCode);
  // 가격이 그대로면 다시 쓰지 않는다. 사이트가 7일 지난 색인을 버리므로(marker-prices) 사흘에 한 번은 시각을 새로 찍는다.
  if(old?.complete&&old.version===index.version&&JSON.stringify(old.prices)===JSON.stringify(index.prices)&&
    Date.now()-Date.parse(old.generatedAt)<3*24*3600_000)return;
  if(old)await writeJsonObject(`quality/marker-backup/${lawdCode}.json.gz`,old);
  await writeJsonObject(`transactions/marker-index/v7/${lawdCode}.json.gz`, index);
}

export async function getTransactionCoverageFromR2(lawdCode: string): Promise<TransactionCoverage> {
  assertR2TransactionArchiveConfigured();
  return readJsonObject<TransactionCoverage>(`transactions/coverage/${lawdCode}.json.gz`, {});
}

export async function markTransactionMonthInR2(
  lawdCode: string,
  dealMonth: string,
  tradeType: string,
  entry: TransactionCoverageEntry
): Promise<void> {
  assertR2TransactionArchiveConfigured();
  const key = `transactions/coverage/${lawdCode}.json.gz`;
  const coverage = await readJsonObject<TransactionCoverage>(key, {});
  coverage[dealMonth] ||= {};
  coverage[dealMonth][tradeType] = entry;
  await writeJsonObject(key, coverage);
}

/** 한 지역에서 받은 여러 달·유형의 기록을 한 번에 적는다 (달·유형마다 쓰면 하루 2천 번이 넘는다). */
export async function markTransactionMonthsInR2(
  lawdCode: string,
  marks: { dealMonth: string; tradeType: string; entry: TransactionCoverageEntry }[]
): Promise<void> {
  if (!marks.length) return;
  assertR2TransactionArchiveConfigured();
  const key = `transactions/coverage/${lawdCode}.json.gz`;
  const coverage = await readJsonObject<TransactionCoverage>(key, {});
  for (const { dealMonth, tradeType, entry } of marks) (coverage[dealMonth] ||= {})[tradeType] = entry;
  await writeJsonObject(key, coverage);
}

export async function getUnmatchedTransactionsFromR2(lawdCode: string, year: string): Promise<TransactionRow[]> {
  assertR2TransactionArchiveConfigured();
  return readJsonObject<TransactionRow[]>(`transactions/unmatched/${lawdCode}/${year}.json.gz`, []);
}

/** Persist transaction-derived complex identities that have no verified site catalog row yet. */
export async function upsertSourceApartmentEntitiesToR2(
  lawdCode: string,
  incoming: R2SourceApartmentEntity[]
): Promise<void> {
  assertR2TransactionArchiveConfigured();
  if (!incoming.length) return;
  const key = `transactions/source-apartments/v1/${lawdCode}.json.gz`;
  const index = await readJsonObject<R2SourceApartmentEntityIndex>(key, {
    version: 1,
    lawd_code: lawdCode,
    updated_at: "",
    entities: {},
  });
  // 마지막으로 본 시각만 달라진 것은 바뀐 내용이 아니다
  const content = () => JSON.stringify(index.entities, (name, value) => (name === "last_seen_at" ? undefined : value));
  const before = content();
  for (const entity of incoming) {
    const prior = index.entities[entity.id];
    index.entities[entity.id] = {
      ...prior,
      ...entity,
      first_seen_at: prior?.first_seen_at || entity.first_seen_at,
      sample_source_record_ids: [...new Set([
        ...(prior?.sample_source_record_ids || []),
        ...entity.sample_source_record_ids,
      ])].slice(0, 5),
    };
  }
  if (content() === before) return;
  index.updated_at = new Date().toISOString();
  await writeJsonObject(key, index);
}

export async function replaceUnmatchedTransactionsInR2(
  lawdCode: string,
  year: string,
  rows: TransactionRow[]
): Promise<void> {
  assertR2TransactionArchiveConfigured();
  const key = `transactions/unmatched/${lawdCode}/${year}.json.gz`;
  if (rows.length) await writeJsonObject(key, rows.map(stripInternalFields));
  else await deleteObject(key);
}

