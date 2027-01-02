/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import masterApartments from "../src/lib/apartments-master.json";
import molitSourceApartments from "../src/lib/molit-source-apartments.json";
import apartmentOverrides from "../src/lib/apartment-overrides.json";
import apartmentIdAliases from "../src/lib/apartment-id-aliases.json";
import { matchesApartmentTransactionName } from "../src/lib/apartmentTransactionAliases";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import { normalizeAptName } from "../src/lib/normalizeAptName";
import {
  getApartmentIdentityRegistry,
  learnApartmentIdentity,
  normalizeOfficialAptSeq,
  registryContent,
  saveApartmentIdentityRegistry,
  type ApartmentIdentityRegistry,
} from "../src/lib/apartmentIdentityRegistry";
import {
  assertR2TransactionArchiveConfigured,
  getR2TransactionArchiveBytes,
  getTransactionCoverageFromR2,
  getApartmentTransactionsFromR2,
  getR2JsonObject,
  getUnmatchedTransactionsFromR2,
  listR2TransactionObjectKeys,
  markTransactionMonthsInR2,
  putR2JsonObject,
  replaceUnmatchedTransactionsInR2,
  upsertSourceApartmentEntitiesToR2,
  upsertTransactionsToR2,
  type R2SourceApartmentEntity,
} from "../src/lib/r2TransactionArchive";

const PAGE_SIZE = 1000;
const THROTTLE_MS = 300;
const RATE_LIMIT_BACKOFF_MS = 5_000;
const TRADE_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade";
const RENT_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent";
const RIGHTS_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade";
// 공동주택 목록(K-apt)에는 있지만 실거래는 연립다세대로 신고되는 단지(예: 구리 교문동 대명빌리지)용.
// 연립다세대 거래는 대부분 일반 빌라라서, 사이트 단지와 지번·이름이 맞는 거래만 저장한다.
const ROWHOUSE_TRADE_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade";
const ROWHOUSE_RENT_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcRHRent/getRTMSDataSvcRHRent";
// Stop with 2 GB of headroom below R2's 10 GB-month free storage allowance.
const ARCHIVE_STOP_BYTES = 8_000_000_000;
// 버킷 전체 용량 확인은 목록을 다 훑어 2~3분이 걸린다. 매분 확인하면 그동안 모든 지역 수집이 멈춰
// 하루 작업의 절반 이상을 잡아먹었으므로, 시작할 때 한 번 하고 그 뒤엔 20분마다 뒤에서만 확인한다.
const STORAGE_CHECK_INTERVAL_MS = 20 * 60_000;
// API 요청 하나가 응답 없이 멈춰 있지 않도록 끊는 시간
const REQUEST_TIMEOUT_MS = 30_000;
// 연결 실패로 연달아 이만큼의 지역이 실패하면 API 장애로 보고 이번 실행을 일찍 끝낸다.
const MAX_CONSECUTIVE_NETWORK_FAILURES = 6;
// API 장애로 멈추면 이만큼 쉬었다가 남은 지역부터 다시 한다 (분 단위, 차례로)
const OUTAGE_RETRY_MINUTES = [5, 15, 30, 45];
// 지역별 마지막 최신화 시각. 오래된 지역부터 처리해, 하루에 다 못 돌아도 다음 날 이어서 돌게 한다.
const REFRESH_STATE_KEY = "transactions/sync-state/v1/refresh.json";
/** 지난 달 매매를 다시 확인한 달 (지역별 "YYYY-MM"). 못 받은 지역만 다음 날 이어서 한다. */
const RECHECK_STATE_KEY = "transactions/sync-state/v1/recheck.json";

type SourceType = "매매" | "전월세" | "입주권" | "연립다세대매매" | "연립다세대전월세";
const isRowhouseType = (type: SourceType) => type === "연립다세대매매" || type === "연립다세대전월세";
const isRentType = (type: SourceType) => type === "전월세" || type === "연립다세대전월세";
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

/**
 * 단지↔거래 매칭용 법정동 키. 국토부는 읍·면 지역을 "화도읍 창현리"로 주는데 단지 목록은 "창현리"만
 * 가진 경우가 많아(카카오·K-apt 출처 차이) 읍·면 접두어를 떼고 비교한다. 출처 ID(sourceApartmentIdentity)는
 * 바꾸지 않도록 normalizeLegalDong과 따로 둔다. 같은 리 이름이라도 지번·단지명까지 맞아야 연결된다.
 */
function dongKey(value: unknown) {
  const text = String(value || "").normalize("NFKC").trim().replace(/^\S+[읍면]\s+(\S+리)$/, "$1");
  return normalizeLegalDong(text);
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

/** The catalog still lists some complexes twice: a K-apt entry and a Kakao-map copy at
 * the same parcel. When both match, the K-apt entry is the real one. */
function preferOfficial(ids: string[]): string[] {
  const unique = [...new Set(ids)];
  return unique.some((id) => id.startsWith("kapt-")) ? unique.filter((id) => !id.startsWith("kakao-")) : unique;
}

const candidatesByDongCache = new WeakMap<MasterApartment[], Map<string, MasterApartment[]>>();

function candidatesInLegalDong(candidates: MasterApartment[], legalDong: string): MasterApartment[] {
  if (!legalDong) return [];
  let index = candidatesByDongCache.get(candidates);
  if (!index) {
    index = new Map<string, MasterApartment[]>();
    for (const apartment of candidates) {
      const dong = dongKey(apartment.umd_nm || apartment.district || "");
      if (!dong) continue;
      const rows = index.get(dong) || [];
      rows.push(apartment);
      index.set(dong, rows);
    }
    candidatesByDongCache.set(candidates, index);
  }
  return index.get(legalDong) || [];
}

function findStrongApartmentMatch(transaction: any, candidates: MasterApartment[], validAptIds: Set<string>) {
  const txName = canonicalName(transaction._match?.aptName || transaction.apt_name_raw);
  const txJibunRaw = transaction._match?.jibun ?? transaction.jibun_raw;
  const txJibun = normalizeJibun(txJibunRaw);
  const txDong = dongKey(transaction._match?.umdName || transaction.umd_name);
  if (!txName || !txJibun || !txDong) return { apartmentId: null as string | null, candidateIds: [] as string[] };

  const exactCandidates = candidatesInLegalDong(candidates, txDong).filter((apt) => {
    if (!validAptIds.has(apt.id)) return false;
    const aptDong = dongKey(apt.umd_nm || apt.district || "");
    const sameParcel = normalizeJibun(apt.jibun || "") === txJibun;
    const aptName = canonicalName(apt.name);
    const sameName = aptName === txName || matchesApartmentTransactionName(
      transaction._match?.aptName || transaction.apt_name_raw,
      apt,
    );
    return aptDong === txDong && sameParcel && sameName;
  });
  const ids = preferOfficial(exactCandidates.map((apt) => apt.id));
  return { apartmentId: ids.length === 1 ? ids[0] : null, candidateIds: ids };
}

/** Match a transaction by a unique legal-dong + parcel identity when the source
 * apartment name differs from the catalog spelling. Never use parcel alone across
 * legal dongs, and reject it when the same transaction name points to another
 * catalog complex or when multiple catalog complexes share the parcel.
 */
function findUniqueApartmentParcelMatch(transaction: any, candidates: MasterApartment[], validAptIds: Set<string>) {
  const sourceName = transaction._match?.aptName || transaction.apt_name_raw;
  const txJibun = normalizeJibun(transaction._match?.jibun ?? transaction.jibun_raw);
  const txDong = dongKey(transaction._match?.umdName || transaction.umd_name);
  if (!txJibun || !txDong) return { apartmentId: null as string | null, candidateIds: [] as string[] };

  const inDong = candidatesInLegalDong(candidates, txDong).filter((apt) =>
    validAptIds.has(apt.id) && dongKey(apt.umd_nm || apt.district || "") === txDong
  );
  const parcelIds = preferOfficial(inDong.filter((apt) => normalizeJibun(apt.jibun || "") === txJibun).map((apt) => apt.id));
  const parcelMatches = inDong.filter((apt) => apt.id === parcelIds[0]);
  if (parcelIds.length !== 1) return { apartmentId: null as string | null, candidateIds: parcelIds };

  const nameMatches = inDong.filter((apt) => matchesApartmentTransactionName(sourceName, apt));
  const nameIds = preferOfficial(nameMatches.map((apt) => apt.id));
  if (nameIds.length && (nameIds.length !== 1 || nameIds[0] !== parcelIds[0])) {
    return { apartmentId: null as string | null, candidateIds: [...new Set([...parcelIds, ...nameIds])] };
  }

  // Legal dong + a unique exact parcel is stronger identity evidence than a
  // catalog/source construction-year field, which often reflects different
  // approval/building completion dates. Preserve large year differences as a
  // warning while keeping the unambiguous parcel mapping.
  const sourceYear = Number(transaction._match?.buildYear || transaction.build_year || 0);
  const catalogYear = Number(parcelMatches[0].built_year || 0);
  const yearDiscrepancy = sourceYear && catalogYear && Math.abs(sourceYear - catalogYear) > 1
    ? { sourceBuildYear: sourceYear, catalogBuildYear: catalogYear }
    : undefined;
  return { apartmentId: parcelIds[0], candidateIds: parcelIds, yearDiscrepancy };
}

/** Match an exact official apartment name within a legal dong only when the catalog
 * has one candidate. Parcel can be absent or inconsistent in source/catalog. The
 * catalog's built_year is not used: most catalog years are placeholders (e.g. every
 * Kakao-sourced complex is 2015), so a year check only blocked correct matches.
 */
function findUniqueApartmentNameDongMatch(transaction: any, candidates: MasterApartment[], validAptIds: Set<string>) {
  const sourceName = transaction._match?.aptName || transaction.apt_name_raw;
  const txName = canonicalName(sourceName);
  const txDong = dongKey(transaction._match?.umdName || transaction.umd_name);
  if (txName.length < 2 || !txDong) return { apartmentId: null as string | null, candidateIds: [] as string[] };

  const exactCandidates = candidatesInLegalDong(candidates, txDong).filter((apt) => {
    if (!validAptIds.has(apt.id)) return false;
    return canonicalName(apt.name) === txName || matchesApartmentTransactionName(sourceName, apt);
  });
  const ids = preferOfficial(exactCandidates.map((apt) => apt.id));
  return { apartmentId: ids.length === 1 ? ids[0] : null, candidateIds: ids };
}

/** A row-house (연립다세대) trade belongs to a catalog complex only with the same legal
 * dong, the same parcel held by exactly one catalog complex, and a contained name
 * ("대명" ⊂ "대명빌리지"). Anything else is an ordinary villa and is not stored.
 */
function findCatalogRowhouseMatch(transaction: any, candidates: MasterApartment[], validAptIds: Set<string>) {
  const sourceName = transaction._match?.aptName || transaction.apt_name_raw;
  const txName = canonicalName(sourceName);
  const txJibun = normalizeJibun(transaction._match?.jibun ?? transaction.jibun_raw);
  const txDong = dongKey(transaction._match?.umdName || transaction.umd_name);
  if (txName.length < 2 || !txJibun || !txDong) return null;
  const parcel = candidatesInLegalDong(candidates, txDong).filter((apt) =>
    validAptIds.has(apt.id) && normalizeJibun(apt.jibun || "") === txJibun
  );
  const parcelIds = preferOfficial(parcel.map((apt) => apt.id));
  if (parcelIds.length !== 1) return null;
  const apt = parcel.find((row) => row.id === parcelIds[0])!;
  const aptName = canonicalName(apt.name);
  const named = matchesApartmentTransactionName(sourceName, apt)
    || (aptName.length >= 2 && (aptName.includes(txName) || txName.includes(aptName)));
  return named ? apt.id : null;
}

function findReviewCandidates(transaction: any, candidates: MasterApartment[], validAptIds: Set<string>): string[] {
  const name = transaction._match?.aptName || transaction.apt_name_raw;
  const dong = dongKey(transaction._match?.umdName || transaction.umd_name);
  const jibun = normalizeJibun(transaction._match?.jibun ?? transaction.jibun_raw);
  return [...new Set(candidatesInLegalDong(candidates, dong).filter((apt) => {
    if (!validAptIds.has(apt.id)) return false;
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
  const strong = findStrongApartmentMatch(transaction, candidates, validAptIds);
  const uniqueParcel = strong.apartmentId ? null : findUniqueApartmentParcelMatch(transaction, candidates, validAptIds);
  if (entry?.status === "review") {
    // An apt_seq can be reused or conflict across source rows. Keep the registry
    // itself in review, but don't let that global conflict suppress a row that has
    // its own unambiguous exact apartment name + legal dong + parcel evidence.
    if (strong.apartmentId) {
      return { apartmentId: strong.apartmentId, method: "exact_name_dong_parcel", confidence: "high", reason: "row_identity_over_registry_conflict", candidateIds: [strong.apartmentId] };
    }
    if (uniqueParcel?.apartmentId) {
      return { apartmentId: uniqueParcel.apartmentId, method: "unique_legal_dong_parcel", confidence: "high", reason: "row_parcel_over_registry_conflict", candidateIds: [uniqueParcel.apartmentId] };
    }
    return { apartmentId: null, method: "review", confidence: "unresolved", reason: "apt_seq_conflict", candidateIds: entry.candidate_apartment_ids };
  }
  const uniqueNameDong = strong.apartmentId || uniqueParcel?.apartmentId ? null : findUniqueApartmentNameDongMatch(transaction, candidates, validAptIds);
  if (entry?.status === "matched" && validAptIds.has(entry.evidence.apartment_id)) {
    if (strong.apartmentId && strong.apartmentId !== entry.evidence.apartment_id) {
      return { apartmentId: null, method: "review", confidence: "unresolved", reason: "apt_seq_identity_conflict", candidateIds: [...new Set([entry.evidence.apartment_id, strong.apartmentId])] };
    }
    if (uniqueParcel?.apartmentId && uniqueParcel.apartmentId !== entry.evidence.apartment_id) {
      return { apartmentId: null, method: "review", confidence: "unresolved", reason: "apt_seq_identity_conflict", candidateIds: [...new Set([entry.evidence.apartment_id, uniqueParcel.apartmentId])] };
    }
    if (entry.evidence.confidence === "medium" && uniqueNameDong?.apartmentId && uniqueNameDong.apartmentId !== entry.evidence.apartment_id) {
      return { apartmentId: null, method: "review", confidence: "unresolved", reason: "apt_seq_identity_conflict", candidateIds: [...new Set([entry.evidence.apartment_id, uniqueNameDong.apartmentId])] };
    }
    return { apartmentId: entry.evidence.apartment_id, method: "apt_seq_registry", confidence: entry.evidence.confidence, reason: "verified_apt_seq", candidateIds: [entry.evidence.apartment_id] };
  }
  if (strong.apartmentId) {
    return { apartmentId: strong.apartmentId, method: "exact_name_dong_parcel", confidence: "high", reason: "unique_exact_identity", candidateIds: [strong.apartmentId] };
  }
  if (uniqueParcel?.apartmentId) {
    return { apartmentId: uniqueParcel.apartmentId, method: "unique_legal_dong_parcel", confidence: "high", reason: "unique_legal_dong_parcel", candidateIds: [uniqueParcel.apartmentId] };
  }
  if (uniqueNameDong?.apartmentId) {
    return { apartmentId: uniqueNameDong.apartmentId, method: "unique_name_dong", confidence: "medium", reason: "unique_name_legal_dong", candidateIds: [uniqueNameDong.apartmentId] };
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

function sourceApartmentIdentity(row: any, lawdCode: string) {
  const aptSeq = normalizeOfficialAptSeq(row.apt_seq);
  const umdName = normalizeLegalDong(row.umd_name || row._match?.umdName || "");
  const jibun = normalizeJibun(String(row.jibun_raw || row._match?.jibun || ""));
  const name = canonicalName(String(row.apt_name_raw || row._match?.aptName || ""));
  const buildYear = Number(row.build_year || row._match?.buildYear || 0) || null;
  // apt_seq is only stable within a local area; keep dong/parcel in the key to
  // separate reused or conflicting source codes. Without apt_seq, include the
  // normalized source name and build year as part of the fallback identity.
  const identity = aptSeq
    ? [lawdCode, aptSeq, umdName, jibun].join("|")
    : [lawdCode, umdName, jibun, name, buildYear || ""].join("|");
  const id = `molit-${lawdCode}-${createHash("sha256").update(identity).digest("hex").slice(0, 24)}`;
  return { id, aptSeq: aptSeq || null, umdName, jibun: jibun || null, name: String(row.apt_name_raw || row._match?.aptName || "미상 단지").trim(), buildYear };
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
  const amountText = itemValue(item, isRentType(type) ? "deposit" : "dealAmount").replace(/,/g, "");
  const price = Number(amountText);
  const monthlyRent = isRentType(type) ? Number(itemValue(item, "monthlyRent").replace(/,/g, "")) || 0 : 0;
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
  const tradeType = type === "입주권" ? "입주권" : !isRentType(type) ? "매매" : monthlyRent > 0 ? "월세" : "전세";
  const houseType = isRowhouseType(type) ? itemValue(item, "houseType") || "연립다세대" : null;

  const hasValidPrice = !isRentType(type) ? price > 0 : price >= 0 && monthlyRent >= 0 && (price > 0 || monthlyRent > 0);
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
    ...(type === "입주권" ? { ownership_gbn: itemValue(item, "ownershipGbn") } : {}),
    ...(houseType ? { house_type: houseType } : {}),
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
        const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        xml = await response.text();
        if (response.status === 429 || response.status >= 500) {
          const errorBody = xml.replace(/\s+/g, " ").trim().slice(0, 500);
          lastError = `HTTP ${response.status}${errorBody ? `: ${errorBody}` : ""}`;
          // 초당 호출 제한(PER_SECOND)은 잠깐 쉬면 풀리므로 하루 한도와 달리 다시 시도한다
          const quotaRejected = response.status === 429 && !/PER_SECOND/i.test(errorBody) &&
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
    const parsedAll = pageItems.map((item) => parseSourceItem(item, type, lawdCode));
    // 연립다세대는 단지명 없는 다세대가 흔하다. 어차피 사이트 단지와 연결할 수 없으니 건너뛴다.
    const parsedItems = isRowhouseType(type) ? parsedAll.filter((record) => record !== null) : parsedAll;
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
  let catalogReviewPending = 0;
  let sourceOnlyLinked = 0;
  const registryBefore = registryContent(registry);
  const rowsByYear = new Map<string, any[]>();
  for (const year of years) rowsByYear.set(year, await getUnmatchedTransactionsFromR2(lawdCode, year));

  // Learn high-confidence source IDs from the entire region before applying links,
  // so one well-identified record can safely resolve its sibling records in the same run.
  for (const rows of rowsByYear.values()) {
    for (const row of rows) {
      const strong = findStrongApartmentMatch(row, candidates, validAptIds);
      const uniqueParcel = strong.apartmentId ? null : findUniqueApartmentParcelMatch(row, candidates, validAptIds);
      const uniqueNameDong = strong.apartmentId || uniqueParcel?.apartmentId ? null : findUniqueApartmentNameDongMatch(row, candidates, validAptIds);
      const apartmentId = strong.apartmentId || uniqueParcel?.apartmentId || uniqueNameDong?.apartmentId;
      if (!apartmentId) continue;
      learnApartmentIdentity(registry, {
        apt_seq: row.apt_seq,
        apartment_id: apartmentId,
        source_record_id: String(row.source_record_id || row.id || ""),
        apt_name_raw: String(row.apt_name_raw || ""),
        umd_name: String(row.umd_name || ""),
        jibun_raw: row.jibun_raw ? String(row.jibun_raw) : null,
        build_year: Number(row.build_year || 0) || null,
        method: strong.apartmentId ? "exact_name_dong_parcel" : uniqueParcel?.apartmentId ? "unique_legal_dong_parcel" : "unique_name_dong",
        confidence: strong.apartmentId || uniqueParcel?.apartmentId ? "high" : "medium",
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
  if (registryContent(registry) !== registryBefore) await saveApartmentIdentityRegistry(registry);

  for (const year of years) {
    const existing = rowsByYear.get(year) || [];
    if (!existing.length) continue;
    const remaining: any[] = [];
    const rematched: any[] = [];
    const sourceEntities = new Map<string, R2SourceApartmentEntity>();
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
        catalogReviewPending++;
        const source = sourceApartmentIdentity(row, lawdCode);
        const now = new Date().toISOString();
        const sourceRecordId = String(row.source_record_id || row.id || "");
        const entity = sourceEntities.get(source.id) || {
          id: source.id,
          lawd_code: lawdCode,
          apt_seq: source.aptSeq,
          name: source.name,
          umd_name: source.umdName,
          jibun: source.jibun,
          build_year: source.buildYear,
          source: "molit_transaction" as const,
          site_apartment_match: "unmatched" as const,
          first_seen_at: now,
          last_seen_at: now,
          sample_source_record_ids: [],
        };
        entity.last_seen_at = now;
        if (sourceRecordId && entity.sample_source_record_ids.length < 5) entity.sample_source_record_ids.push(sourceRecordId);
        sourceEntities.set(source.id, entity);
        rematched.push({
          ...row,
          apartment_id: source.id,
          apartment_match_method: "molit_source_identity",
          apartment_match_confidence: "source_only",
          apartment_match_at: now,
          source_entity_id: source.id,
          site_catalog_match_status: "unmatched",
          match_reason: result.reason,
          match_candidate_apartment_ids: result.candidateIds,
        });
        sourceOnlyLinked++;
      }
    }
    if (rematched.length) {
      await upsertSourceApartmentEntitiesToR2(lawdCode, [...sourceEntities.values()]);
      await upsertTransactionsToR2(rematched);
      linked += rematched.length;
      await replaceUnmatchedTransactionsInR2(lawdCode, year, remaining);
    }
  }
  return { linked, catalogReviewPending, sourceOnlyLinked, identityKeys: Object.keys(registry.entries).length };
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
  const skipHistoryScan = args.includes("--skip-history-scan");
  const rightsOnly = args.includes("--rights-only");
  const rowhouseOnly = args.includes("--rowhouse-only");
  // 계약하고 두 달이 지나 취소되는 거래가 있다. 매일 수집은 최근 두 달만 보므로 한 달에 한 번 그 앞 달의 매매를 다시 받는다.
  const recheck = args.includes("--recheck");
  // 연립다세대 전월세 API는 data.go.kr 활용신청이 따로 필요해 명시적으로 켤 때만 부른다.
  const rowhouseRent = args.includes("--rowhouse-rent");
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
    ...(molitSourceApartments as MasterApartment[]),
  ].filter((apartment) => !(apartmentIdAliases as Record<string, string>)[apartment.id]);
  const validAptIds = new Set(master.map((apartment) => apartment.id));
  const monthsList = getMonthsBack(months).slice(recheck ? 2 : 0);
  const yearsList = [...new Set(monthsList.map((month) => month.slice(0, 4)))];
  const allEndpoints: { type: SourceType; url: string }[] = [
    { type: "매매", url: TRADE_ENDPOINT },
    { type: "전월세", url: RENT_ENDPOINT },
    { type: "입주권", url: RIGHTS_ENDPOINT },
    { type: "연립다세대매매", url: ROWHOUSE_TRADE_ENDPOINT },
    ...(rowhouseRent ? [{ type: "연립다세대전월세" as const, url: ROWHOUSE_RENT_ENDPOINT }] : []),
  ];
  const endpoints = recheck
    ? allEndpoints.filter((endpoint) => endpoint.type === "매매")
    : rightsOnly
    ? allEndpoints.filter((endpoint) => endpoint.type === "입주권")
    : rowhouseOnly
      ? allEndpoints.filter((endpoint) => isRowhouseType(endpoint.type))
      : allEndpoints;
  const matchedObjectKeys = rematchOnly && !skipHistoryScan
    ? await listR2TransactionObjectKeys("transactions/apartments/")
    : [];
  if (rematchOnly && !skipHistoryScan) console.log(`기존 연결 거래 R2 객체 ${matchedObjectKeys.length.toLocaleString()}개 중 검증된 원본 ID를 초기화합니다.`);
  if (rematchOnly && skipHistoryScan) console.log("기존 연결 이력은 이미 검증되어 재스캔을 생략하고 미연결 원장만 재검토합니다.");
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
    if (lastStorageCheckAt === 0) {
      // 첫 확인은 기다린다 (이미 한도를 넘었으면 아무것도 쓰지 않도록)
      storageCheckPromise ||= checkArchiveStorage().finally(() => { lastStorageCheckAt = Date.now(); storageCheckPromise = null; });
      return storageCheckPromise;
    }
    if (!storageCheckPromise && Date.now() - lastStorageCheckAt >= STORAGE_CHECK_INTERVAL_MS) {
      // 이후 확인은 뒤에서 돌리고 수집은 계속한다. 한도를 넘으면 다음 지역부터 멈춘다.
      storageCheckPromise = checkArchiveStorage()
        .catch((error) => { console.warn(`R2 용량 확인 실패(계속 진행): ${error?.message || error}`); return true; })
        .finally(() => { lastStorageCheckAt = Date.now(); storageCheckPromise = null; });
    }
    return !storageLimitHit;
  };

  // 연립다세대 API 한도 초과·오류가 아파트 수집을 막지 않도록, 실패하면 이번 실행에서만 연립을 끈다.
  let rowhouseDisabled = "";
  const concurrencyArg = args.find((arg) => arg.startsWith("--concurrency"));
  const concurrency = Math.min(6, Math.max(1, Number(concurrencyArg?.split("=")[1] || 1) || 1));

  const syncLawdCode = async (lawdCode: string) => {
    if (storageLimitHit || !(await checkArchiveStorageIfDue())) return;
    const lawdEntry = LAWD_CODES.find((entry) => entry.code === lawdCode);
    const candidates = master.filter((apt) =>
      apt.sgg_cd === lawdCode || String(apt.bjd_code || "").startsWith(lawdCode) || apt.region === lawdEntry?.region
    );
    console.log(`[${lawdCode}] ${monthsList.length}개월 수집 시작 · 후보 단지 ${candidates.length}개`);
    const identityRegistry = await getApartmentIdentityRegistry(lawdCode);
    if (rematchOnly) {
      const relinked = await rematchUnmatchedTransactions(lawdCode, yearsList, candidates, validAptIds, identityRegistry, matchedObjectKeys);
      totalRelinked += relinked.linked;
      if (relinked.linked) console.log(`  R2 미연결 원장 정리 ${relinked.linked}건 · 기존 단지 연결 ${relinked.linked - relinked.sourceOnlyLinked}건 · 출처 단지 ID 발급 ${relinked.sourceOnlyLinked}건 · 사이트 단지 검수 대상 ${relinked.catalogReviewPending}건 · 식별키 ${relinked.identityKeys}개`);
      else console.log(`  R2 미연결 원장 재검토 완료 · 출처 단지 ID 신규 발급 0건 · 사이트 단지 검수 대상 ${relinked.catalogReviewPending}건 · 식별키 ${relinked.identityKeys}개`);
      return;
    }

    let completed = new Set<string>();
    if (resume) {
      const coverage = await getTransactionCoverageFromR2(lawdCode);
      completed = new Set(monthsList.flatMap((month) =>
        Object.keys(coverage[month] || {}).map((tradeType) => `${month}:${tradeType}`)
      ));
    }

    // 매일 도는 최신화는 지역마다 한 번만 적는다. 이어받기(--resume)는 중간에 끊겨도 남도록 바로 적는다.
    const marks: Parameters<typeof markTransactionMonthsInR2>[1] = [];
    const flushMarks = async () => { if (marks.length) await markTransactionMonthsInR2(lawdCode, marks.splice(0)); };
    const mark = async (dealMonth: string, tradeType: string, entry: (typeof marks)[number]["entry"]) => {
      marks.push({ dealMonth, tradeType, entry });
      if (resume) await flushMarks();
    };

    try {
    for (const dealMonth of monthsList) {
      if (storageLimitHit) return;
      for (const endpoint of endpoints) {
        if (storageLimitHit) return;
        if (completed.has(`${dealMonth}:${endpoint.type}`)) continue;
        if (isRowhouseType(endpoint.type) && rowhouseDisabled) continue;
        let result: Awaited<ReturnType<typeof fetchEndpointMonth>>;
        try {
          result = await fetchEndpointMonth(endpoint.url, apiKey, lawdCode, dealMonth, endpoint.type);
        } catch (error: any) {
          if (!isRowhouseType(endpoint.type)) throw error;
          rowhouseDisabled = error?.message || String(error);
          console.warn(`  연립다세대 수집 중단(이번 실행): ${rowhouseDisabled}`);
          continue;
        }
        if (isRowhouseType(endpoint.type)) {
          const linkedRows = result.records.flatMap((row) => {
            const apartmentId = findCatalogRowhouseMatch(row, candidates, validAptIds);
            return apartmentId ? [{
              ...row,
              apartment_id: apartmentId,
              apartment_match_method: "rowhouse_name_dong_parcel",
              apartment_match_confidence: "high",
              apartment_match_at: new Date().toISOString(),
            }] : [];
          });
          const storedRowhouse = linkedRows.length ? await upsertTransactionsToR2(linkedRows, { fullMonth: true }) : 0;
          // 원본 대비 저장 건수가 다른 것이 정상이므로(일반 빌라 제외) 별도 거래유형 키로 기록한다.
          await mark(dealMonth, endpoint.type, {
            total_count: result.totalCount,
            stored_count: storedRowhouse,
            page_count: result.pageCount,
            completed_at: new Date().toISOString(),
          });
          totalUpserted += storedRowhouse;
          console.log(`  ${dealMonth} ${endpoint.type}: 원본 ${result.totalCount}, 사이트 단지 연결 ${storedRowhouse}, 페이지 ${result.pageCount}`);
          continue;
        }
        let unmatched = 0;
        const registryBefore = registryContent(identityRegistry);
        for (const row of result.records) {
          const strong = findStrongApartmentMatch(row, candidates, validAptIds);
          const uniqueParcel = strong.apartmentId ? null : findUniqueApartmentParcelMatch(row, candidates, validAptIds);
          const uniqueNameDong = strong.apartmentId || uniqueParcel?.apartmentId ? null : findUniqueApartmentNameDongMatch(row, candidates, validAptIds);
          const apartmentId = strong.apartmentId || uniqueParcel?.apartmentId || uniqueNameDong?.apartmentId;
          if (!apartmentId) continue;
          learnApartmentIdentity(identityRegistry, {
            apt_seq: row.apt_seq,
            apartment_id: apartmentId,
            source_record_id: row.source_record_id,
            apt_name_raw: row._match.aptName,
            umd_name: row._match.umdName,
            jibun_raw: row._match.jibun || null,
            build_year: row._match.buildYear || null,
            method: strong.apartmentId ? "exact_name_dong_parcel" : uniqueParcel?.apartmentId ? "unique_legal_dong_parcel" : "unique_name_dong",
            confidence: strong.apartmentId || uniqueParcel?.apartmentId ? "high" : "medium",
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

        if (registryContent(identityRegistry) !== registryBefore) await saveApartmentIdentityRegistry(identityRegistry);
        const storedCount = await upsertTransactionsToR2(result.records, { fullMonth: true });
        await mark(dealMonth, endpoint.type, {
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
    } finally {
      await flushMarks();
    }
  };

  // 최근 N개월 최신화(--resume·재연결이 아닌 일상 수집)는 마지막으로 성공한 지 오래된 지역부터 처리한다.
  const trackRefresh = !rematchOnly && !resume;
  const stateKey = recheck ? RECHECK_STATE_KEY : REFRESH_STATE_KEY;
  const refreshState: Record<string, string> = trackRefresh
    ? await getR2JsonObject<Record<string, string>>(stateKey, {}).catch(() => ({}))
    : {};
  const thisMonth = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7);
  // --stale-hours=12: 그 시간 안에 이미 최신화한 지역은 건너뛴다 (손으로 다시 돌릴 때)
  const staleHours = Number(args.find((arg) => arg.startsWith("--stale-hours="))?.split("=")[1] || 0);
  const isFresh = (code: string) => recheck ? refreshState[code] === thisMonth : staleHours > 0 && !!refreshState[code] && Date.now() - Date.parse(refreshState[code]) < staleHours * 3600_000;
  const queue = trackRefresh
    ? codes.filter((code) => !isFresh(code)).sort((a, b) => (refreshState[a] || "").localeCompare(refreshState[b] || ""))
    : [...codes];
  if (recheck) console.log(`지난 달 매매 재확인(${monthsList.at(-1)}~${monthsList[0]}): 남은 지역 ${queue.length}/${codes.length}곳`);
  else if (trackRefresh) {
    const never = queue.filter((code) => !refreshState[code]).length;
    const oldest = queue.find((code) => refreshState[code]);
    console.log(`처리 순서: 최신화 기록 없는 지역 ${never}곳 먼저, 그다음 오래된 순 (가장 오래된 기록 ${oldest ? refreshState[oldest] : "없음"})`);
  }
  let refreshStateDirty = 0;
  const saveRefreshState = async () => {
    if (!trackRefresh || refreshStateDirty === 0) return;
    refreshStateDirty = 0;
    await putR2JsonObject(stateKey, refreshState).catch((error) => console.warn(`최신화 기록 저장 실패: ${error?.message || error}`));
  };

  let refreshedCount = 0;
  let failures: string[] = [];
  let failedCodes: string[] = [];
  let consecutiveNetworkFailures = 0;
  let apiOutage = "";
  const isNetworkFailure = (message: string) => /fetch failed|network error|aborted|timeout|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|HTTP 5\d\d|PER_SECOND/i.test(message);
  const worker = async () => {
    while (!storageLimitHit && !apiOutage && queue.length > 0) {
      const lawdCode = queue.shift();
      if (!lawdCode) return;
      try {
        await syncLawdCode(lawdCode);
        consecutiveNetworkFailures = 0;
        if (trackRefresh && !storageLimitHit) {
          refreshState[lawdCode] = recheck ? thisMonth : new Date().toISOString();
          refreshedCount++;
          if (++refreshStateDirty >= 10) await saveRefreshState();
        }
        if (!storageLimitHit) await checkArchiveStorageIfDue();
      } catch (error: any) {
        const message = error?.message || String(error);
        failures.push(`${lawdCode}: ${message}`);
        failedCodes.push(lawdCode);
        console.error(`[${lawdCode}] 동기화 실패: ${message}`);
        if (isNetworkFailure(message) && ++consecutiveNetworkFailures >= MAX_CONSECUTIVE_NETWORK_FAILURES && !apiOutage) {
          apiOutage = message;
          console.error(`연속 ${consecutiveNetworkFailures}개 지역이 연결 실패로 끝나 API 장애로 보고 수집을 멈춥니다. 남은 지역 ${queue.length}곳은 다음 실행에서 먼저 처리합니다.`);
        }
      }
    }
  };
  const runWorkers = () => Promise.all(Array.from({ length: Math.min(concurrency, codes.length) }, () => worker()));
  await runWorkers();
  await saveRefreshState();
  // 국토부 API가 잠깐 끊긴 것이면 쉬었다가 남은 지역을 이어서 받는다. 예전에는 여기서 끝나 하루치가 통째로 비었다.
  for (const minutes of trackRefresh ? OUTAGE_RETRY_MINUTES : []) {
    if (!failures.some(isNetworkFailure) || storageLimitHit) break;
    console.log(`연결 실패 ${failedCodes.length}곳, 남은 지역 ${queue.length}곳 → ${minutes}분 뒤 다시 시도합니다.`);
    await new Promise((resolve) => setTimeout(resolve, minutes * 60_000));
    queue.unshift(...failedCodes);
    failures = []; failedCodes = []; apiOutage = ""; consecutiveNetworkFailures = 0;
    await runWorkers();
    await saveRefreshState();
  }
  if (process.env.GITHUB_OUTPUT && !recheck) fs.appendFileSync(process.env.GITHUB_OUTPUT, `refreshed=${refreshedCount}\n`);
  if (trackRefresh && !recheck) {
    const done = codes.filter((code) => refreshState[code] && Date.now() - Date.parse(refreshState[code]) < 24 * 3600_000).length;
    console.log(`최근 24시간 안에 최신화된 지역: ${done}/${codes.length}곳`);
  }

  if (rematchOnly) {
    console.log(`재연결 완료: ${codes.length}개 지역, ${months}개월, 새로 연결 ${totalRelinked}건`);
  } else {
    console.log(`완료: ${codes.length}개 지역, ${months}개월, R2 저장 ${totalUpserted}건, 단지 미연결 ${totalUnmatched}건`);
  }
  if (storageLimitHit) {
    console.log(`무료 저장 한도 보호를 위해 적재를 멈췄습니다. 마지막 확인 용량: ${(lastKnownArchiveBytes / 1_000_000_000).toFixed(2)} GB. --resume로 이어서 진행할 수 있습니다.`);
  }
  if (apiOutage) throw new Error(`실거래 API 연결 장애로 일찍 멈춤 (${failures.length}개 지역 실패): ${apiOutage}`);
  if (failures.length > 0) throw new Error(`${failures.length}개 지역 실패. --resume로 재실행하세요.`);
}

export { findStrongApartmentMatch, findUniqueApartmentParcelMatch, findUniqueApartmentNameDongMatch, parseSourceItem };

// SYNC_TRANSACTIONS_NO_MAIN=1 lets a test import the matchers without running the sync.
if (!process.env.SYNC_TRANSACTIONS_NO_MAIN) {
  main().catch((error) => {
    console.error("R2 거래 아카이브 동기화 실패:", error.message || error);
    process.exitCode = 1;
  });
}

