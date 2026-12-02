/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { createClient } from "@supabase/supabase-js";
import masterApartments from "../src/lib/apartments-master.json";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import { normalizeAptName } from "../src/lib/normalizeAptName";
import { normalizeJibun } from "../src/lib/fetchTransactionsServer";

const PAGE_SIZE = 1000;
const DB_BATCH_SIZE = 400;
const THROTTLE_MS = 300;
const TRADE_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade";
const RENT_ENDPOINT = "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent";

type SourceType = "매매" | "전월세";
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

function normalizeDong(value: string) {
  return value.replace(/[\s0-9]/g, "").replace(/(동|읍|면|리)$/, "");
}

function canonicalName(value: string) {
  return normalizeAptName(value).replace(/(아파트|apt)$/i, "");
}

function matchNameIdentity(value: string) {
  return canonicalName(value).replace(/(임대|주상복합|주거복합)$/g, "");
}

function compatibleDong(masterDong: string, transactionDong: string) {
  if (!masterDong || !transactionDong) return false;
  const left = normalizeDong(masterDong);
  const right = normalizeDong(transactionDong);
  return left === right || left.startsWith(right) || right.startsWith(left);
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
  const amountText = itemValue(item, type === "매매" ? "dealAmount" : "deposit").replace(/,/g, "");
  const price = Number(amountText);
  const monthlyRent = type === "매매" ? 0 : Number(itemValue(item, "monthlyRent").replace(/,/g, "")) || 0;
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
  const tradeType = type === "매매" ? "매매" : monthlyRent > 0 ? "월세" : "전세";

  const hasValidPrice = type === "매매" ? price > 0 : price >= 0 && monthlyRent >= 0 && (price > 0 || monthlyRent > 0);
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
    raw_payload: Object.fromEntries(
      [...item.matchAll(/<([A-Za-z0-9]+)>([\s\S]*?)<\/\1>/g)].map((match) => [match[1], xmlTag(match[0], match[1])])
    ),
    _match: { aptName, umdName, jibun, buildYear },
  };
}

function matchApartment(transaction: any, candidates: MasterApartment[], validDbIds: Set<string>): string | null {
  const txName = canonicalName(transaction._match.aptName);
  const txMatchName = matchNameIdentity(transaction._match.aptName);
  const txJibun = normalizeJibun(transaction._match.jibun);
  const sameDong = candidates.filter((apt) => compatibleDong(apt.umd_nm || apt.district || "", transaction._match.umdName));
  if (sameDong.length === 0) return null;

  let sameLot = sameDong;
  if (txJibun) {
    sameLot = sameDong.filter((apt) => normalizeJibun(apt.jibun || "") === txJibun);
    // When both sides have a lot number, a different lot must never be overridden by name similarity.
    if (sameLot.length === 0) {
      // RTMS occasionally retains an old parcel number after a lot merge/reorganization.
      // Only bridge that mismatch when normalized complex name + legal dong + build year
      // identify exactly one current catalog entry; never use this for fuzzy name matches.
      const txYear = Number(transaction._match.buildYear || 0);
      const renamedLotCandidates = sameDong.filter((apt) => {
        if (!validDbIds.has(apt.id) || matchNameIdentity(apt.name) !== txMatchName) return false;
        const aptYear = Number(apt.built_year || 0);
        return !txYear || !aptYear || Math.abs(txYear - aptYear) <= 4;
      });
      if (renamedLotCandidates.length === 1) return renamedLotCandidates[0].id;
      return null;
    }
  }

  let scored = sameLot.map((apt) => {
    const aptName = canonicalName(apt.name);
    let score = aptName === txName ? 100 : 0;
    if (aptName && txName && (aptName.includes(txName) || txName.includes(aptName))) score = Math.max(score, 75);
    if (txJibun && normalizeJibun(apt.jibun || "") === txJibun) score += 20;
    const txYear = Number(transaction._match.buildYear || 0);
    const aptYear = Number(apt.built_year || 0);
    if (txYear && aptYear) {
      if (Math.abs(txYear - aptYear) > 4) score = 0;
      else score += 5;
    }
    if (apt.kapt_code || apt.id.startsWith("kapt-")) score += 1;
    return { apt, score };
  }).filter(({ apt, score }) => score > 0 && validDbIds.has(apt.id));

  scored.sort((a, b) => b.score - a.score || a.apt.id.localeCompare(b.apt.id));
  if (scored.length === 0 && txJibun) {
    // A renamed or historically recorded complex can still be linked when the
    // exact legal dong + parcel + build year point to one catalog apartment.
    const txYear = Number(transaction._match.buildYear || 0);
    const uniqueParcelMatch = sameLot.filter((apt) =>
      validDbIds.has(apt.id) && txYear > 0 && Number(apt.built_year || 0) === txYear
    );
    if (uniqueParcelMatch.length === 1) return uniqueParcelMatch[0].id;
  }
  if (scored.length === 0) return null;
  if (scored.length > 1 && scored[0].score === scored[1].score) return null;
  return scored[0].apt.id;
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
          lastError = `HTTP ${response.status}`;
          xml = "";
          await new Promise((resolve) => setTimeout(resolve, THROTTLE_MS * attempt * 2));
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

async function upsertRows(client: any, rows: any[]) {
  let saved = 0;
  for (let i = 0; i < rows.length; i += DB_BATCH_SIZE) {
    const batch = rows.slice(i, i + DB_BATCH_SIZE).map(({ _match, ...row }) => row);
    const { error } = await client.from("transactions").upsert(batch, { onConflict: "source_record_id" });
    if (error) throw new Error(`transactions 적재 실패: ${error.message}`);
    saved += batch.length;
  }
  return saved;
}

async function markMonthComplete(client: any, lawdCode: string, dealMonth: string, type: SourceType, totalCount: number, storedCount: number, pageCount: number) {
  const { error } = await client.from("transaction_sync_months").upsert({
    lawd_code: lawdCode,
    deal_month: dealMonth,
    trade_type: type,
    total_count: totalCount,
    stored_count: storedCount,
    page_count: pageCount,
    completed_at: new Date().toISOString(),
  }, { onConflict: "lawd_code,deal_month,trade_type" });
  if (error) throw new Error(`수집 완료표시 실패: ${error.message}`);
}

async function relinkUnmatchedRows(client: any, lawdCode: string, candidates: MasterApartment[], validDbIds: Set<string>) {
  const byApartment = new Map<string, string[]>();
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await client.from("transactions")
      .select("id,apt_name_raw,umd_name,jibun_raw,build_year")
      .eq("lawd_code", lawdCode)
      .is("apartment_id", null)
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`[${lawdCode}] 미연결 거래 조회 실패: ${error.message}`);
    for (const row of data || []) {
      const apartmentId = matchApartment({ _match: {
        aptName: row.apt_name_raw,
        umdName: row.umd_name,
        jibun: row.jibun_raw,
        buildYear: row.build_year,
      } }, candidates, validDbIds);
      if (apartmentId) {
        const ids = byApartment.get(apartmentId) || [];
        ids.push(row.id);
        byApartment.set(apartmentId, ids);
      }
    }
    if (!data || data.length < PAGE_SIZE) break;
  }

  let linked = 0;
  for (const [apartmentId, ids] of byApartment) {
    for (let i = 0; i < ids.length; i += DB_BATCH_SIZE) {
      const { error } = await client.from("transactions")
        .update({ apartment_id: apartmentId })
        .in("id", ids.slice(i, i + DB_BATCH_SIZE));
      if (error) throw new Error(`[${lawdCode}] 단지 재연결 실패: ${error.message}`);
      linked += Math.min(DB_BATCH_SIZE, ids.length - i);
    }
  }
  return linked;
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
  if (codes.length === 0) throw new Error("실행 범위를 지정하세요: --all 또는 5자리 시군구 코드");

  const apiKeyRaw = process.env.DATA_GO_KR_API_KEY || process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!apiKeyRaw || !supabaseUrl || !serviceKey) {
    throw new Error("DATA_GO_KR_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 설정이 필요합니다.");
  }
  let apiKey = apiKeyRaw.trim();
  try { apiKey = decodeURIComponent(apiKey); } catch {}
  const client = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const { error: tableError } = await client.from("transaction_sync_months").select("lawd_code").limit(1);
  if (tableError) throw new Error(`먼저 supabase/migrations/20261202_transaction_history.sql 을 적용하세요: ${tableError.message}`);

  const validDbIds = new Set<string>();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from("apartments").select("id").range(offset, offset + 999);
    if (error) throw new Error(`apartments 단지 ID 조회 실패: ${error.message}`);
    for (const row of data || []) validDbIds.add(row.id);
    if (!data || data.length < 1000) break;
  }
  if (validDbIds.size === 0) throw new Error("Supabase apartments 테이블에 단지가 없습니다. 먼저 단지 ID를 적재하세요.");

  const master = masterApartments as MasterApartment[];
  const monthsList = getMonthsBack(months);
  const endpoints: { type: SourceType; url: string }[] = [
    { type: "매매", url: TRADE_ENDPOINT },
    { type: "전월세", url: RENT_ENDPOINT },
  ];
  let totalUpserted = 0;
  let totalUnmatched = 0;

  const concurrencyArg = args.find((arg) => arg.startsWith("--concurrency"));
  const concurrency = Math.min(4, Math.max(1, Number(concurrencyArg?.split("=")[1] || 1) || 1));

  const syncLawdCode = async (lawdCode: string) => {
    const lawdEntry = LAWD_CODES.find((entry) => entry.code === lawdCode);
    const candidates = master.filter((apt) =>
      apt.sgg_cd === lawdCode || String(apt.bjd_code || "").startsWith(lawdCode) || apt.region === lawdEntry?.region
    );
    console.log(`[${lawdCode}] ${months}개월 수집 시작 · 후보 단지 ${candidates.length}개`);
    if (rematchOnly) {
      const relinked = await relinkUnmatchedRows(client, lawdCode, candidates, validDbIds);
      if (relinked) console.log(`  기존 미연결 거래 ${relinked}건을 단지에 재연결`);
      return;
    }

    let completed = new Set<string>();
    if (resume) {
      const { data, error } = await client.from("transaction_sync_months")
        .select("deal_month,trade_type")
        .eq("lawd_code", lawdCode)
        .in("deal_month", monthsList);
      if (error) throw new Error(`[${lawdCode}] 완료 이력 조회 실패: ${error.message}`);
      completed = new Set((data || []).map((row: any) => `${row.deal_month}:${row.trade_type}`));
    }

    for (const dealMonth of monthsList) {
      for (const endpoint of endpoints) {
        if (completed.has(`${dealMonth}:${endpoint.type}`)) continue;
        const result = await fetchEndpointMonth(endpoint.url, apiKey, lawdCode, dealMonth, endpoint.type);
        let unmatched = 0;
        for (const row of result.records) {
          const apartmentId = matchApartment(row, candidates, validDbIds);
          row.apartment_id = apartmentId;
          if (!apartmentId) unmatched++;
        }

        const storedCount = await upsertRows(client, result.records);
        await markMonthComplete(client, lawdCode, dealMonth, endpoint.type, result.totalCount, storedCount, result.pageCount);
        totalUpserted += storedCount;
        totalUnmatched += unmatched;
        console.log(`  ${dealMonth} ${endpoint.type}: 원본 ${result.totalCount}, 저장 ${storedCount}, 미연결 ${unmatched}, 페이지 ${result.pageCount}`);
      }
    }
  };

  const queue = [...codes];
  const failures: string[] = [];
  const worker = async () => {
    while (queue.length > 0) {
      const lawdCode = queue.shift();
      if (!lawdCode) return;
      try {
        await syncLawdCode(lawdCode);
      } catch (error: any) {
        const message = error?.message || String(error);
        failures.push(`${lawdCode}: ${message}`);
        console.error(`[${lawdCode}] 동기화 실패: ${message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, codes.length) }, () => worker()));

  console.log(`완료: ${codes.length}개 지역, ${months}개월, upsert ${totalUpserted}건, 단지 미연결 ${totalUnmatched}건`);
  if (failures.length > 0) throw new Error(`${failures.length}개 지역 실패. --resume로 재실행하세요.`);
}

main().catch((error) => {
  console.error("거래 DB 동기화 실패:", error.message || error);
  process.exitCode = 1;
});
