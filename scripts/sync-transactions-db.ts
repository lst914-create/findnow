/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import masterApartments from "../src/lib/apartments-master.json";
import apartmentOverrides from "../src/lib/apartment-overrides.json";
import apartmentIdAliases from "../src/lib/apartment-id-aliases.json";
import { matchesApartmentTransactionName } from "../src/lib/apartmentTransactionAliases";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import { normalizeAptName } from "../src/lib/normalizeAptName";
import {
  getApartmentIdentityRegistry,
  learnApartmentIdentity,
  normalizeOfficialAptSeq,
  saveApartmentIdentityRegistry,
  type ApartmentIdentityRegistry,
} from "../src/lib/apartmentIdentityRegistry";
import {
  assertR2TransactionArchiveConfigured,
  getR2TransactionArchiveBytes,
  getTransactionCoverageFromR2,
  getApartmentTransactionsFromR2,
  getUnmatchedTransactionsFromR2,
  listR2TransactionObjectKeys,
  markTransactionMonthInR2,
  replaceUnmatchedTransactionsInR2,
  upsertTransactionsToR2,
} from "../src/lib/r2TransactionArchive";

const PAGE_SIZE = 1000;
const THROTTLE_MS = 300;
const RATE_LIMIT_BACKOFF_MS = 5_000;
const TRADE_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade";
const RENT_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent";
const RIGHTS_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade";
// Stop with 2 GB of headroom below R2's 10 GB-month free storage allowance.
const ARCHIVE_STOP_BYTES = 8_000_000_000;

type SourceType = "매매" | "전월세" | "입주권";
type MasterApartment = {
  id: string;
  name: string;
  region?: string;
  district?: string;
  umd_nm?: string;
  jibun?: string;
  sgg_cd?: string;
  bjd_code?: string;
  built_year?: number;
  kapt_code?: string;
};

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim();
  }
}

function xmlTag(xml: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = xml.match(new RegExp(`<${escaped}>([\\s\\S]*?)<\\/${escaped}>`, "i"))?.[1]?.trim() || "";
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function xmlItems(xml: string): string[] {
  return xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
}

function normalizeLegalDong(value: unknown) {
  return String(value || "").normalize("NFKC").replace(/[\s()（）]/g, "");
}

function normalizeJibun(raw: string): string {
  if (!raw) return "";
  let value = raw.trim().replace(/\s+/g, "");
  const isMountain = value.startsWith("산");
  if (isMountain) value = value.slice(1);
  const parts = value.split("-");
  const main = Number.parseInt(parts[0], 10);
  if (Number.isNaN(main)) return raw.trim();
  let sub = parts.length > 1 ? Number.parseInt(parts[1], 10) : 0;
  if (Number.isNaN(sub)) sub = 0;
  const normalized = sub > 0 ? `${main}-${sub}` : `${main}`;
  return isMountain ? `산${normalized}` : normalized;
}

function canonicalName(value: string) {
  return normalizeAptName(value).replace(/(아파트|apt)$/i, "");
}

function findStrongApartmentMatch(transaction: any, candidates: MasterApartment[], validAptIds: Set<string>) {
  const txName = canonicalName(transaction._match?.aptName || transaction.apt_name_raw);
  const txJibunRaw = transaction._match?.jibun ?? transaction.jibun_raw;
  const txJibun = normalizeJibun(txJibunRaw);
  const txDong = normalizeLegalDong(transaction._match?.umdName || transaction.umd_name);
  if (!txName || !txJibun || !txDong) return { apartmentId: null as string | null, candidateIds: [] as string[] };

  const exactCandidates = candidates.filter((apt) => {
    if (!validAptIds.has(apt.id)) return false;
    const aptDong = normalizeLegalDong(apt.umd_nm || apt.district || "");
    const sameParcel = normalizeJibun(apt.jibun || "") === txJibun;
    const aptName = canonicalName(apt.name);
    const sameName = aptName === txName || matchesApartmentTransactionName(
      transaction._match?.aptName || transaction.apt_name_raw,
      apt,
    );
    return aptDong === txDong && sameParcel && sameName;
  });
  const ids = [...new Set(exactCandidates.map((apt) => apt.id))];
  return { apartmentId: ids.length === 1 ? ids[0] : null, candidateIds: ids };
}

function findReviewCandidates(transaction: any, candidates: MasterApartment[], validAptIds: Set<string>): string[] {
  const name = transaction._match?.aptName || transaction.apt_name_raw;
  const dong = normalizeLegalDong(transaction._match?.umdName || transaction.umd_name);
  const jibun = normalizeJibun(transaction._match?.jibun ?? transaction.jibun_raw);
  return [...new Set(candidates.filter((apt) => {
    if (!validAptIds.has(apt.id) || normalizeLegalDong(apt.umd_nm || apt.district || "") !== dong) return false;
    return (jibun && normalizeJibun(apt.jibun || "") === jibun)
      || matchesApartmentTransactionName(name, apt);
  }).map((apt) => apt.id))];
}

function resolveTransactionIdentity(
  transaction: any,
  candidates: MasterApartment[],
  validAptIds: Set<string>,
  registry: ApartmentIdentityRegistry,
) {
  const aptSeq = normalizeOfficialAptSeq(transaction.apt_seq);
  const entry = aptSeq ? registry.entries[aptSeq] : undefined;
  if (entry?.status === "review") {
    return { apartmentId: null, method: "review", confidence: "unresolved", reason: "apt_seq_conflict", candidateIds: entry.candidate_apartment_ids };
  }
  const strong = findStrongApartmentMatch(transaction, candidates, validAptIds);
  if (entry?.status === "matched" && validAptIds.has(entry.evidence.apartment_id)) {
    if (strong.apartmentId && strong.apartmentId !== entry.evidence.apartment_id) {
      return { apartmentId: null, method: "review", confidence: "unresolved", reason: "apt_seq_identity_conflict", candidateIds: [...new Set([entry.evidence.apartment_id, strong.apartmentId])] };
    }
    return { apartmentId: entry.evidence.apartment_id, method: "apt_seq_registry", confidence: "high", reason: "verified_apt_seq", candidateIds: [entry.evidence.apartment_id] };
  }
  if (strong.apartmentId) {
    return { apartmentId: strong.apartmentId, method: "exact_name_dong_parcel", confidence: "high", reason: "unique_exact_identity", candidateIds: [strong.apartmentId] };
  }
  const candidatesForReview = findReviewCandidates(transaction, candidates, validAptIds);
  return {
    apartmentId: null,
    method: "review",
    confidence: "unresolved",
    reason: aptSeq ? (candidatesForReview.length ? "identity_not_unique" : "master_identity_missing") : "official_apt_seq_missing",
    candidateIds: candidatesForReview,
  };
}

function stableIds(identity: string) {
  const hex = createHash("sha256").update(identity).digest("hex");
  const uuidHex = `${hex.slice(0, 12)}5${hex.slice(13, 16)}${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}${hex.slice(20, 32)}`;
  const id = `${uuidHex.slice(0, 8)}-${uuidHex.slice(8, 12)}-${uuidHex.slice(12, 16)}-${uuidHex.slice(16, 20)}-${uuidHex.slice(20, 32)}`;
  return { id, sourceRecordId: hex.slice(0, 64) };
}

function itemValue(item: string, tag: string) {
  return xmlTag(item, tag);
}

function parseSourceItem(item: string, type: SourceType, lawdCode: string) {
  const aptName = itemValue(item, "aptNm") || itemValue(item, "mhouseNm");
  const umdName = itemValue(item, "umdNm");
  const jibun = itemValue(item, "jibun");
  const dealYear = Number(itemValue(item, "dealYear"));
  const dealMonth = Number(itemValue(item, "dealMonth"));
  const dealDay = Number(itemValue(item, "dealDay"));
  const areaSqm = Number(itemValue(item, "excluUseAr"));
  const floor = Number(itemValue(item, "floor")) || null;
  const buildYear = Number(itemValue(item, "buildYear")) || null;
  const amountText = itemValue(item, type === "전월세" ? "deposit" : "dealAmount").replace(/,/g, "");
  const price = Number(amountText);
  const monthlyRent = type === "전월세" ? Number(itemValue(item, "monthlyRent").replace(/,/g, "")) || 0 : 0;
  const cancelType = itemValue(item, "cdealType");
  const cancelDateRaw = itemValue(item, "cdealDay");
  const isCanceled = cancelType === "O" || Boolean(cancelDateRaw);
  const cancelDigits = cancelDateRaw.replace(/\D/g, "");
  const normalizedCancelDate = cancelDigits.length === 8
    ? `${cancelDigits.slice(0, 4)}-${cancelDigits.slice(4, 6)}-${cancelDigits.slice(6, 8)}`
    : cancelDigits.length === 6
      ? `20${cancelDigits.slice(0, 2)}-${cancelDigits.slice(2, 4)}-${cancelDigits.slice(4, 6)}`
      : null;
  const dealDate = `${dealYear}-${String(dealMonth).padStart(2, "0")}-${String(dealDay).padStart(2, "0")}`;
  const sggCode = itemValue(item, "sggCd") || lawdCode;
  const umdCode = itemValue(item, "umdCd");
  const bjdCode = `${sggCode}${umdCode}`;
  const aptSeq = itemValue(item, "aptSeq");
  const contractTerm = itemValue(item, "contractTerm") || itemValue(item, "contractType");
  const tradeType = type === "입주권" ? "입주권" : type === "매매" ? "매매" : monthlyRent > 0 ? "월세" : "전세";

  const hasValidPrice = type !== "전월세" ? price > 0 : price >= 0 && monthlyRent >= 0 && (price > 0 || monthlyRent > 0);
  if (!aptName || !umdName || !dealYear || !dealMonth || !dealDay || !(areaSqm > 0) || !hasValidPrice) return null;

  // 거래 취소 여부는 동일 계약 레코드의 갱신값이므로 식별 키에는 넣지 않습니다.
  const unitDong = itemValue(item, "aptDong") || itemValue(item, "aptDongNm");
  const identity = [type, lawdCode, dealDate, aptSeq, umdName, normalizeJibun(jibun), canonicalName(aptName), buildYear || "", areaSqm, floor || "", unitDong, price, monthlyRent].join("|");
  const { id, sourceRecordId } = stableIds(identity);
  return {
    id,
    source_record_id: sourceRecordId,
    apartment_id: null as string | null,
    bjd_code: bjdCode || lawdCode,
    lawd_code: lawdCode,
    umd_code: umdCode || null,
    umd_name: umdName,
    trade_type: tradeType,
    deal_date: dealDate,
    deal_year: dealYear,
    deal_month: dealMonth,
    deal_day: dealDay,
    price,
    monthly_rent: monthlyRent,
    area_sqm: areaSqm,
    floor,
    apt_name_raw: aptName,
    jibun_raw: jibun || null,
    build_year: buildYear,
    apt_seq: aptSeq || null,
    is_canceled: isCanceled,
    cancel_date: normalizedCancelDate,
    contract_term: contractTerm || null,
    // Data sources are informational only; null permits imports before catalog seeding.
    data_source_id: null,
    _match: { aptName, umdName, jibun, buildYear },
  };
}

function getMonthsBack(months: number) {
  const now = new Date();
  return Array.from({ length: months }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
}

async function fetchEndpointMonth(
  endpoint: string,
  apiKey: string,
  lawdCode: string,
  dealMonth: string,
  type: SourceType
) {
  const records: any[] = [];
  let totalCount: number | null = null;
  let pageNo = 1;
  let pageCount = 0;
  let sourceItemCount = 0;
  const seenPageFingerprints = new Set<string>();
  const sourceOccurrences = new Map<string, number>();

  while (true) {
    const url = new URL(endpoint);
    url.searchParams.set("serviceKey", apiKey);
    url.searchParams.set("LAWD_CD", lawdCode);
    url.searchParams.set("DEAL_YMD", dealMonth);
    url.searchParams.set("numOfRows", String(PAGE_SIZE));
    url.searchParams.set("pageNo", String(pageNo));
    let xml = "";
    let lastError = "";
    let responseSucceeded = false;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        const response = await fetch(url);
        xml = await response.text();
        if (response.status === 429 || response.status >= 500) {
          const errorBody = xml.replace(/\s+/g, " ").trim().slice(0, 500);
          lastError = `HTTP ${response.status}${errorBody ? `: ${errorBody}` : ""}`;
          const quotaRejected = response.status === 429 &&
            /LIMITED_NUMBER_OF_SERVICE_REQUESTS|LIMIT_EXCEEDED|SERVICE_KEY|요청 제한|트래픽 초과|사용량 초과/i.test(errorBody);
          xml = "";
          if (quotaRejected) {
            console.error(`  API 사용 한도 응답: ${lastError}`);
            fs.writeFileSync(
              path.resolve(process.cwd(), "nationwide-sync-r2-blocker.txt"),
              `${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}\n${lastError}\n`,
              "utf8"
            );
            break;
          }
          if (attempt < 5) {
            const retryAfterSeconds = Number(response.headers.get("retry-after"));
            const retryAfterMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
              ? retryAfterSeconds * 1_000
              : 0;
            const exponentialBackoff = response.status === 429
              ? RATE_LIMIT_BACKOFF_MS * 2 ** (attempt - 1)
              : THROTTLE_MS * attempt * 2;
            const delay = Math.min(60_000, Math.max(exponentialBackoff, retryAfterMs));
            console.warn(`  HTTP ${response.status}: ${lawdCode}/${dealMonth} ${attempt}/5 재시도 대기 ${Math.ceil(delay / 1_000)}초`);
            await new Promise((resolve) => setTimeout(resolve, delay));
          }
          continue;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        responseSucceeded = true;
        break;
      } catch (error: any) {
        lastError = error?.message || "network error";
        if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, THROTTLE_MS * attempt * 2));
      }
    }
    if (!responseSucceeded || !xml) throw new Error(`${lawdCode}/${dealMonth} 요청 재시도 초과: ${lastError}`);

    const resultCode = xmlTag(xml, "resultCode") || xmlTag(xml, "errCode");
    const resultMessage = xmlTag(xml, "resultMsg") || xmlTag(xml, "errMsg") || xmlTag(xml, "returnAuthMsg");
    if (/OpenAPI_ServiceResponse|cmmMsgHeader|SERVICE_KEY|LIMITED_NUMBER_OF_SERVICE_REQUESTS/i.test(xml)) {
      throw new Error(`${lawdCode}/${dealMonth} API 오류 응답: ${resultMessage || "서비스 응답 오류"}`);
    }
    if (resultCode && !["00", "000", "0000", "0"].includes(resultCode)) {
      throw new Error(`${lawdCode}/${dealMonth} API ${resultCode}: ${resultMessage}`);
    }

    const pageItems = xmlItems(xml);
    const pageFingerprint = createHash("sha256").update(pageItems.join("\n")).digest("hex");
    if (seenPageFingerprints.has(pageFingerprint)) {
      throw new Error(`${lawdCode}/${dealMonth} API가 중복 페이지를 반환해 수집 완료 처리하지 않았습니다 (page ${pageNo})`);
    }
    seenPageFingerprints.add(pageFingerprint);
    const rawCount = xmlTag(xml, "totalCount");
    const count = Number(rawCount);
    if (!rawCount || !Number.isSafeInteger(count) || count < 0) {
      throw new Error(`${lawdCode}/${dealMonth} 응답에 유효한 totalCount가 없습니다 (page ${pageNo})`);
    }
    if (totalCount === null) totalCount = count;
    else if (totalCount !== count) throw new Error(`${lawdCode}/${dealMonth} 페이지 간 totalCount가 달라졌습니다 (${totalCount}/${count})`);
    const parsedItems = pageItems.map((item) => parseSourceItem(item, type, lawdCode));
    if (parsedItems.some((record) => record === null)) {
      throw new Error(`${lawdCode}/${dealMonth} ${type}에 필수 항목이 누락된 원본 거래가 있습니다 (page ${pageNo})`);
    }
    for (const record of parsedItems as any[]) {
      const baseId = record.source_record_id;
      const occurrence = sourceOccurrences.get(baseId) || 0;
      sourceOccurrences.set(baseId, occurrence + 1);
      if (occurrence > 0) {
        const duplicateIds = stableIds(`${baseId}|same-detail-record:${occurrence}`);
        record.id = duplicateIds.id;
        record.source_record_id = duplicateIds.sourceRecordId;
      }
    }
    records.push(...parsedItems);
    sourceItemCount += pageItems.length;
    pageCount++;

    if (totalCount === 0 || sourceItemCount >= totalCount || pageItems.length < PAGE_SIZE) break;
    if (pageCount >= 1000) throw new Error(`${lawdCode}/${dealMonth} 페이지 수 제한 초과`);
    pageNo++;
    await new Promise((resolve) => setTimeout(resolve, THROTTLE_MS));
  }

  if (totalCount !== null && sourceItemCount !== totalCount) {
    throw new Error(`${lawdCode}/${dealMonth} 페이지 누락 (${sourceItemCount}/${totalCount})`);
  }
  return { records, totalCount: totalCount || 0, pageCount };
}

async function rematchUnmatchedTransactions(
  lawdCode: string,
  years: string[],
  candidates: MasterApartment[],
  validAptIds: Set<string>,
  registry: ApartmentIdentityRegistry,
  matchedObjectKeys: string[],
) {
  let linked = 0;
  let reviewPending = 0;
  const registryBefore = JSON.stringify(registry.entries);
  const rowsByYear = new Map<string, any[]>();
  for (const year of years) rowsByYear.set(year, await getUnmatchedTransactionsFromR2(lawdCode, year));

  // Learn high-confidence source IDs from the entire region before applying links,
  // so one well-identified record can safely resolve its sibling records in the same run.
  for (const rows of rowsByYear.values()) {
    for (const row of rows) {
      const strong = findStrongApartmentMatch(row, candidates, validAptIds);
      if (!strong.apartmentId) continue;
      learnApartmentIdentity(registry, {
        apt_seq: row.apt_seq,
        apartment_id: strong.apartmentId,
        source_record_id: String(row.source_record_id || row.id || ""),
        apt_name_raw: String(row.apt_name_raw || ""),
        umd_name: String(row.umd_name || ""),
        jibun_raw: row.jibun_raw ? String(row.jibun_raw) : null,
        build_year: Number(row.build_year || 0) || null,
        method: "exact_name_dong_parcel",
      });
    }
  }

  // Bootstrap the durable source-ID map from already-linked history. Only trust a
  // historical link when its current catalog ID still agrees with exact name + legal
  // dong + parcel evidence; legacy fuzzy links are left untouched and untrusted.
  const neededAptSeqs = new Set([...rowsByYear.values()].flatMap((rows) => rows
    .map((row) => normalizeOfficialAptSeq(row.apt_seq)).filter(Boolean)));
  const candidateIds = new Set<string>();
  for (const rows of rowsByYear.values()) {
    for (const row of rows) {
      for (const candidateId of findReviewCandidates(row, candidates, validAptIds)) candidateIds.add(candidateId);
      const strongId = findStrongApartmentMatch(row, candidates, validAptIds).apartmentId;
      if (strongId) candidateIds.add(strongId);
    }
  }
  const matchedKeys = matchedObjectKeys.filter((key) => {
    const parts = key.split("/");
    return neededAptSeqs.size > 0 && parts.length === 4 && candidateIds.has(parts[2]) && years.includes(parts[3].slice(0, 4));
  });
  let scannedObjects = 0;
  let seededIdentities = 0;
  let objectCursor = 0;
  const scanMatchedObjects = async () => {
    while (objectCursor < matchedKeys.length) {
      const key = matchedKeys[objectCursor++];
      const parts = key.split("/");
      const apartmentId = parts[2];
      const year = Number(parts[3].slice(0, 4));
      const rows = await getApartmentTransactionsFromR2(apartmentId, [year]);
      scannedObjects++;
      for (const row of rows) {
        const aptSeq = normalizeOfficialAptSeq(row.apt_seq);
        if (!aptSeq || !neededAptSeqs.has(aptSeq)) continue;
        const existingIdentity = registry.entries[aptSeq];
        if (existingIdentity?.status === "matched" && existingIdentity.evidence.apartment_id === apartmentId) continue;
        if (String(row.apartment_id || "") !== apartmentId) continue;
        const strong = findStrongApartmentMatch(row, candidates, validAptIds);
        if (strong.apartmentId !== apartmentId) continue;
        const priorStatus = existingIdentity?.status;
        const priorCandidates = existingIdentity?.status === "review" ? existingIdentity.candidate_apartment_ids.join(",") : "";
        learnApartmentIdentity(registry, {
          apt_seq: aptSeq,
          apartment_id: apartmentId,
          source_record_id: String(row.source_record_id || row.id || ""),
          apt_name_raw: String(row.apt_name_raw || ""),
          umd_name: String(row.umd_name || ""),
          jibun_raw: row.jibun_raw ? String(row.jibun_raw) : null,
          build_year: Number(row.build_year || 0) || null,
          method: "exact_name_dong_parcel",
        });
        const learned = registry.entries[aptSeq];
        const changed = !priorStatus
          || learned?.status !== priorStatus
          || (learned?.status === "review" && learned.candidate_apartment_ids.join(",") !== priorCandidates);
        if (changed) seededIdentities++;
      }
      if (scannedObjects % 250 === 0) {
        console.log(`  [${lawdCode}] 기존 연결 거래에서 식별키 초기화 ${scannedObjects}/${matchedKeys.length}개 객체 · 신규/충돌 ${seededIdentities}개`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, matchedKeys.length) }, () => scanMatchedObjects()));
  console.log(`  [${lawdCode}] 기존 연결 이력 대조 ${scannedObjects}개 객체 · 식별키 신규/충돌 ${seededIdentities}개`);
  if (JSON.stringify(registry.entries) !== registryBefore) await saveApartmentIdentityRegistry(registry);

  for (const year of years) {
    const existing = rowsByYear.get(year) || [];
    if (!existing.length) continue;
    const remaining: any[] = [];
    const rematched: any[] = [];
    for (const row of existing) {
      const result = resolveTransactionIdentity(row, candidates, validAptIds, registry);
      if (result.apartmentId) {
        rematched.push({
          ...row,
          apartment_id: result.apartmentId,
          apartment_match_method: result.method,
          apartment_match_confidence: result.confidence,
          apartment_match_at: new Date().toISOString(),
        });
      } else {
        reviewPending++;
        remaining.push({
          ...row,
          match_status: "review_pending",
          match_reason: result.reason,
          match_candidate_apartment_ids: result.candidateIds,
        });
      }
    }
    if (rematched.length) {
      await upsertTransactionsToR2(rematched);
      linked += rematched.length;
    }
    await replaceUnmatchedTransactionsInR2(lawdCode, year, remaining);
  }
  return { linked, reviewPending, identityKeys: Object.keys(registry.entries).length };
}

async function main() {
  loadEnvLocal();
  const args = process.argv.slice(2);
  const monthsArg = args.find((arg) => arg.startsWith("--months"));
  const months = Math.min(60, Math.max(1, Number(monthsArg?.split("=")[1] || (monthsArg ? args[args.indexOf(monthsArg) + 1] : 60)) || 60));
  const requestedCodes = args.filter((arg) => /^\d{5}$/.test(arg));
  const codes = requestedCodes.length ? requestedCodes : args.includes("--all") ? [...new Set(LAWD_CODES.map((entry) => entry.code))] : [];
  const resume = args.includes("--resume");
  const rematchOnly = args.includes("--rematch-only");
  const rightsOnly = args.includes("--rights-only");
  if (codes.length === 0) throw new Error("실행 범위를 지정하세요: --all 또는 5자리 시군구 코드");

  const apiKeyRaw = process.env.DATA_GO_KR_API_KEY || process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY;
  if (!apiKeyRaw) throw new Error("DATA_GO_KR_API_KEY 설정이 필요합니다.");
  assertR2TransactionArchiveConfigured();
  const quotaBlockerPath = path.resolve(process.cwd(), "nationwide-sync-r2-blocker.txt");
  if (fs.existsSync(quotaBlockerPath)) fs.unlinkSync(quotaBlockerPath);
  let apiKey = apiKeyRaw.trim();
  try { apiKey = decodeURIComponent(apiKey); } catch {}

  const master = [
    ...(masterApartments as MasterApartment[]),
    ...(apartmentOverrides as MasterApartment[]),
  ].filter((apartment) => !(apartmentIdAliases as Record<string, string>)[apartment.id]);
  const validAptIds = new Set(master.map((apartment) => apartment.id));
  const monthsList = getMonthsBack(months);
  const yearsList = [...new Set(monthsList.map((month) => month.slice(0, 4)))];
  const allEndpoints: { type: SourceType; url: string }[] = [
    { type: "매매", url: TRADE_ENDPOINT },
    { type: "전월세", url: RENT_ENDPOINT },
    { type: "입주권", url: RIGHTS_ENDPOINT },
  ];
  const endpoints = rightsOnly ? allEndpoints.filter((endpoint) => endpoint.type === "입주권") : allEndpoints;
  const matchedObjectKeys = rematchOnly
    ? await listR2TransactionObjectKeys("transactions/apartments/")
    : [];
  if (rematchOnly) console.log(`기존 연결 거래 R2 객체 ${matchedObjectKeys.length.toLocaleString()}개 중 검증된 원본 ID를 초기화합니다.`);
  let totalUpserted = 0;
  let totalUnmatched = 0;
  let totalRelinked = 0;
  let storageLimitHit = false;
  let lastKnownArchiveBytes = 0;
  let lastStorageCheckAt = 0;
  let storageCheckPromise: Promise<boolean> | null = null;

  const checkArchiveStorage = async () => {
    lastKnownArchiveBytes = await getR2TransactionArchiveBytes();
    const gib = (lastKnownArchiveBytes / 1_000_000_000).toFixed(2);
    console.log(`R2 현재 저장량: ${gib} GB / 안전 중지선 8.00 GB`);
    if (lastKnownArchiveBytes >= ARCHIVE_STOP_BYTES) storageLimitHit = true;
    return !storageLimitHit;
  };

  const checkArchiveStorageIfDue = async () => {
    if (storageLimitHit) return false;
    if (Date.now() - lastStorageCheckAt < 60_000) return true;
    if (storageCheckPromise) return storageCheckPromise;
    storageCheckPromise = checkArchiveStorage()
      .then((hasRoom) => {
        lastStorageCheckAt = Date.now();
        return hasRoom;
      })
      .finally(() => { storageCheckPromise = null; });
    return storageCheckPromise;
  };

  const concurrencyArg = args.find((arg) => arg.startsWith("--concurrency"));
  const concurrency = Math.min(4, Math.max(1, Number(concurrencyArg?.split("=")[1] || 1) || 1));

  const syncLawdCode = async (lawdCode: string) => {
    if (storageLimitHit || !(await checkArchiveStorageIfDue())) return;
    const lawdEntry = LAWD_CODES.find((entry) => entry.code === lawdCode);
    const candidates = master.filter((apt) =>
      apt.sgg_cd === lawdCode || String(apt.bjd_code || "").startsWith(lawdCode) || apt.region === lawdEntry?.region
    );
    console.log(`[${lawdCode}] ${months}개월 수집 시작 · 후보 단지 ${candidates.length}개`);
    const identityRegistry = await getApartmentIdentityRegistry(lawdCode);
    if (rematchOnly) {
      const relinked = await rematchUnmatchedTransactions(lawdCode, yearsList, candidates, validAptIds, identityRegistry, matchedObjectKeys);
      totalRelinked += relinked.linked;
      if (relinked.linked) console.log(`  R2 미연결 거래 ${relinked.linked}건 재연결 · 검수 대기 ${relinked.reviewPending}건 · 식별키 ${relinked.identityKeys}개`);
      else console.log(`  R2 미연결 거래 재검토 완료 · 검수 대기 ${relinked.reviewPending}건 · 식별키 ${relinked.identityKeys}개`);
      return;
    }

    let completed = new Set<string>();
    if (resume) {
      const coverage = await getTransactionCoverageFromR2(lawdCode);
      completed = new Set(monthsList.flatMap((month) =>
        Object.keys(coverage[month] || {}).map((tradeType) => `${month}:${tradeType}`)
      ));
    }

    for (const dealMonth of monthsList) {
      if (storageLimitHit) return;
      for (const endpoint of endpoints) {
        if (storageLimitHit) return;
        if (completed.has(`${dealMonth}:${endpoint.type}`)) continue;
        const result = await fetchEndpointMonth(endpoint.url, apiKey, lawdCode, dealMonth, endpoint.type);
        let unmatched = 0;
        const registryBefore = JSON.stringify(identityRegistry.entries);
        for (const row of result.records) {
          const strong = findStrongApartmentMatch(row, candidates, validAptIds);
          if (!strong.apartmentId) continue;
          learnApartmentIdentity(identityRegistry, {
            apt_seq: row.apt_seq,
            apartment_id: strong.apartmentId,
            source_record_id: row.source_record_id,
            apt_name_raw: row._match.aptName,
            umd_name: row._match.umdName,
            jibun_raw: row._match.jibun || null,
            build_year: row._match.buildYear || null,
            method: "exact_name_dong_parcel",
          });
        }
        const matchReasons: Record<string, number> = {};
        for (const row of result.records) {
          const match = resolveTransactionIdentity(row, candidates, validAptIds, identityRegistry);
          row.apartment_id = match.apartmentId;
          row.apartment_match_method = match.method;
          row.apartment_match_confidence = match.confidence;
          row.apartment_match_at = new Date().toISOString();
          if (!match.apartmentId) {
            unmatched++;
            row.match_status = "review_pending";
            row.match_reason = match.reason;
            row.match_candidate_apartment_ids = match.candidateIds;
            matchReasons[match.reason] = (matchReasons[match.reason] || 0) + 1;
          }
        }

        if (JSON.stringify(identityRegistry.entries) !== registryBefore) await saveApartmentIdentityRegistry(identityRegistry);
        const storedCount = await upsertTransactionsToR2(result.records);
        await markTransactionMonthInR2(lawdCode, dealMonth, endpoint.type, {
          total_count: result.totalCount,
          stored_count: storedCount,
          page_count: result.pageCount,
          completed_at: new Date().toISOString(),
        });
        totalUpserted += storedCount;
        totalUnmatched += unmatched;
        console.log(`  ${dealMonth} ${endpoint.type}: 원본 ${result.totalCount}, 저장 ${storedCount}, 미연결 ${unmatched}, 사유 ${JSON.stringify(matchReasons)}, 페이지 ${result.pageCount}`);
      }
    }
  };

  const queue = [...codes];
  const failures: string[] = [];
  const worker = async () => {
    while (!storageLimitHit && queue.length > 0) {
      const lawdCode = queue.shift();
      if (!lawdCode) return;
      try {
        await syncLawdCode(lawdCode);
        if (!storageLimitHit) await checkArchiveStorageIfDue();
      } catch (error: any) {
        const message = error?.message || String(error);
        failures.push(`${lawdCode}: ${message}`);
        console.error(`[${lawdCode}] 동기화 실패: ${message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, codes.length) }, () => worker()));

  if (rematchOnly) {
    console.log(`재연결 완료: ${codes.length}개 지역, ${months}개월, 새로 연결 ${totalRelinked}건`);
  } else {
    console.log(`완료: ${codes.length}개 지역, ${months}개월, R2 저장 ${totalUpserted}건, 단지 미연결 ${totalUnmatched}건`);
  }
  if (storageLimitHit) {
    console.log(`무료 저장 한도 보호를 위해 적재를 멈췄습니다. 마지막 확인 용량: ${(lastKnownArchiveBytes / 1_000_000_000).toFixed(2)} GB. --resume로 이어서 진행할 수 있습니다.`);
  }
  if (failures.length > 0) throw new Error(`${failures.length}개 지역 실패. --resume로 재실행하세요.`);
}

main().catch((error) => {
  console.error("R2 거래 아카이브 동기화 실패:", error.message || error);
  process.exitCode = 1;
});

