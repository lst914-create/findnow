/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * 전국 미적재 시군구 실거래 사전 수집 -> Supabase Storage 적재 스크립트
 * 
 * [운영계정 자동 활성화 감지 모드]
 * 1. 국토부 게이트웨이에 30초 간격으로 핑을 보내 운영계정 쿼터 동기화 여부 확인
 * 2. 동기화 완료 즉시 감지 -> 11350(노원구)부터 전국 267개 미적재 시군구 한 번에 전수 적재
 * 3. scripts/sync-progress.json 에 실시간 진행 상황 영구 저장
 */
import * as fs from "fs";
import * as path from "path";
import { isTransactionMatch } from "../src/lib/fetchTransactionsServer";
import { saveTransactionsToStore } from "../src/lib/transactionStore";
import masterApartments from "../src/lib/apartments-master.json";

const PROGRESS_FILE = path.resolve(process.cwd(), "scripts/sync-progress.json");
const LOG_FILE = path.resolve(process.cwd(), "scripts/nationwide-sync-result.log");

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.trim().match(/^([^#=]+)=(.*)$/);
    if (m && !process.env[m[1].trim()]) {
      process.env[m[1].trim()] = m[2].trim();
    }
  }
}

function loadProgress(): Set<string> {
  const completed = new Set<string>([
    "11110", "11140", "11170", "11200", "11215",
    "11230", "11260", "11290", "11305", "11320",
    "41310", "41360"
  ]);

  if (fs.existsSync(PROGRESS_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(PROGRESS_FILE, "utf8"));
      if (Array.isArray(data.completedCodes)) {
        data.completedCodes.forEach((c: string) => completed.add(c));
      }
    } catch {}
  }
  return completed;
}

function saveProgress(completed: Set<string>, lastCode: string) {
  const obj = {
    updatedAt: new Date().toISOString(),
    lastProcessedCode: lastCode,
    completedCount: completed.size,
    completedCodes: Array.from(completed).sort(),
  };
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(obj, null, 2), "utf8");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function checkApiActive(encodedKey: string): Promise<boolean> {
  const testUrl = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=${encodedKey}&LAWD_CD=11350&DEAL_YMD=202408&numOfRows=1`;
  try {
    const res = await fetch(testUrl);
    const text = await res.text();
    return text.includes("<totalCount>");
  } catch {
    return false;
  }
}

interface FetchResult {
  text: string;
  isError: boolean;
  errorCode?: string;
}

async function fetchXml(url: string, retries = 3): Promise<FetchResult> {
  for (let i = 1; i <= retries; i++) {
    try {
      const res = await fetch(url);
      if (res.status === 429) {
        await sleep(350 * i);
        continue;
      }
      if (!res.ok) return { text: "", isError: true };
      const text = await res.text();
      
      if (text.includes("returnReasonCode")) {
        const m = text.match(/<returnReasonCode>([^<]*)<\/returnReasonCode>/);
        const code = m ? m[1] : "";
        return { text: "", isError: true, errorCode: code };
      }
      if (text.includes("LIMITED_NUMBER_OF_SERVICE_REQUESTS_PER_SECOND_EXCEEDS_ERROR")) {
        await sleep(400 * i);
        continue;
      }
      return { text, isError: false };
    } catch {
      if (i === retries) return { text: "", isError: true };
      await sleep(200);
    }
  }
  return { text: "", isError: true };
}

function parseItems(xml: string, type: "trade" | "rent") {
  const items: any[] = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const s = m[1];
    const aptNm = (s.match(/<aptNm>([^<]*)<\/aptNm>/)?.[1] || s.match(/<mhouseNm>([^<]*)<\/mhouseNm>/)?.[1] || "").trim();
    const umdNm = s.match(/<umdNm>([^<]*)<\/umdNm>/)?.[1]?.trim() || "";
    const jibun = s.match(/<jibun>([^<]*)<\/jibun>/)?.[1]?.trim() || "";
    const buildYear = parseInt(s.match(/<buildYear>([^<]*)<\/buildYear>/)?.[1] || "0", 10);
    const excluUseAr = parseFloat(s.match(/<excluUseAr>([^<]*)<\/excluUseAr>/)?.[1] || "0");
    const floor = parseInt(s.match(/<floor>([^<]*)<\/floor>/)?.[1] || "1", 10);
    const dealYear = parseInt(s.match(/<dealYear>([^<]*)<\/dealYear>/)?.[1] || "0", 10);
    const dealMonth = parseInt(s.match(/<dealMonth>([^<]*)<\/dealMonth>/)?.[1] || "0", 10);
    const dealDay = parseInt(s.match(/<dealDay>([^<]*)<\/dealDay>/)?.[1] || "1", 10);
    if (!aptNm || excluUseAr <= 0) continue;
    if (type === "trade") {
      const dealAmount = parseInt((s.match(/<dealAmount>([^<]*)<\/dealAmount>/)?.[1] || "").replace(/,/g, ""), 10);
      if (dealAmount > 0) items.push({ aptNm, umdNm, jibun, buildYear, dealAmount, excluUseAr, floor, dealYear, dealMonth, dealDay });
    } else {
      const depositAmount = parseInt((s.match(/<deposit>([^<]*)<\/deposit>/)?.[1] || "").replace(/,/g, ""), 10);
      const monthlyRent = parseInt((s.match(/<monthlyRent>([^<]*)<\/monthlyRent>/)?.[1] || "").replace(/,/g, ""), 10) || 0;
      if (depositAmount > 0) items.push({ aptNm, umdNm, jibun, buildYear, depositAmount, monthlyRent, excluUseAr, floor, dealYear, dealMonth, dealDay });
    }
  }
  return items;
}

async function syncRegion(
  sggCd: string,
  encodedKey: string,
  months = 36
): Promise<{ success: boolean; quotaExceeded: boolean; uploadedCount: number }> {
  const apts = (masterApartments as any[]).filter((a) => a.sgg_cd === sggCd);
  if (apts.length === 0) {
    return { success: true, quotaExceeded: false, uploadedCount: 0 };
  }

  const now = new Date();
  const baseYear = Math.min(now.getFullYear(), 2024);
  const baseMonth = now.getFullYear() > 2024 ? 9 : now.getMonth();
  
  const ymdList: string[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(baseYear, baseMonth - i, 1);
    ymdList.push(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`);
  }

  const allTrades: any[] = [];
  const allRents: any[] = [];
  let errorCount = 0;

  const CONCURRENCY = 4;
  for (let i = 0; i < ymdList.length; i += CONCURRENCY) {
    const batch = ymdList.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (ymd) => {
        const tUrl = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=${encodedKey}&LAWD_CD=${sggCd}&DEAL_YMD=${ymd}&numOfRows=1000`;
        const rUrl = `https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent?serviceKey=${encodedKey}&LAWD_CD=${sggCd}&DEAL_YMD=${ymd}&numOfRows=1000`;
        const [tRes, rRes] = await Promise.all([fetchXml(tUrl), fetchXml(rUrl)]);
        
        if (tRes.isError || rRes.isError) {
          if (tRes.errorCode === "04" || rRes.errorCode === "04") {
            errorCount++;
          }
        }
        return {
          trades: tRes.text ? parseItems(tRes.text, "trade") : [],
          rents: rRes.text ? parseItems(rRes.text, "rent") : [],
        };
      })
    );

    if (errorCount >= 4) {
      return { success: false, quotaExceeded: true, uploadedCount: 0 };
    }

    for (const r of results) {
      allTrades.push(...r.trades);
      allRents.push(...r.rents);
    }
    await sleep(60);
  }

  // 매칭 및 Supabase Storage 적재
  const tradesByUmd = new Map<string, any[]>();
  for (const t of allTrades) {
    const k = (t.umdNm || "").trim();
    if (!tradesByUmd.has(k)) tradesByUmd.set(k, []);
    tradesByUmd.get(k)!.push(t);
  }
  const rentsByUmd = new Map<string, any[]>();
  for (const r of allRents) {
    const k = (r.umdNm || "").trim();
    if (!rentsByUmd.has(k)) rentsByUmd.set(k, []);
    rentsByUmd.get(k)!.push(r);
  }

  const payloads: { aptId: string; name: string; trades: any[]; rents: any[] }[] = [];
  for (const apt of apts) {
    const target = {
      name: apt.name,
      region: apt.region,
      district: apt.district,
      umd_nm: apt.umd_nm,
      jibun: apt.jibun,
      built_year: apt.built_year,
    };
    const targetDist = (apt.umd_nm || apt.district || "").replace(/[\s0-9]/g, "").replace(/(동|읍|면|리)$/, "");
    let cTrades: any[] = [], cRents: any[] = [];
    if (targetDist) {
      for (const [umd, list] of tradesByUmd.entries()) {
        if (umd.includes(targetDist) || targetDist.includes(umd.replace(/[\s0-9]/g, "").replace(/(동|읍|면|리)$/, ""))) cTrades.push(...list);
      }
      for (const [umd, list] of rentsByUmd.entries()) {
        if (umd.includes(targetDist) || targetDist.includes(umd.replace(/[\s0-9]/g, "").replace(/(동|읍|면|리)$/, ""))) cRents.push(...list);
      }
    } else {
      cTrades = allTrades;
      cRents = allRents;
    }

    const aptTrades = cTrades
      .filter((t) => isTransactionMatch(target, { aptNm: t.aptNm, umdNm: t.umdNm, jibun: t.jibun, buildYear: t.buildYear }))
      .map((t) => ({ dealAmount: t.dealAmount, excluUseAr: t.excluUseAr, floor: t.floor, dealYear: t.dealYear, dealMonth: t.dealMonth, dealDay: t.dealDay, buildYear: t.buildYear, aptName: t.aptNm, umdNm: t.umdNm }))
      .sort((a, b) => b.dealYear - a.dealYear || b.dealMonth - a.dealMonth || b.dealDay - a.dealDay);
    const aptRents = cRents
      .filter((r) => isTransactionMatch(target, { aptNm: r.aptNm, umdNm: r.umdNm, jibun: r.jibun, buildYear: r.buildYear }))
      .map((r) => ({ depositAmount: r.depositAmount, monthlyRent: r.monthlyRent, excluUseAr: r.excluUseAr, floor: r.floor, dealYear: r.dealYear, dealMonth: r.dealMonth, dealDay: r.dealDay, buildYear: r.buildYear, aptName: r.aptNm, umdNm: r.umdNm }))
      .sort((a, b) => b.dealYear - a.dealYear || b.dealMonth - a.dealMonth || b.dealDay - a.dealDay);

    if (aptTrades.length > 0 || aptRents.length > 0) {
      payloads.push({ aptId: apt.id, name: apt.name, trades: aptTrades, rents: aptRents });
    }
  }

  let uploaded = 0;
  const UP_CONC = 12;
  for (let i = 0; i < payloads.length; i += UP_CONC) {
    const batch = payloads.slice(i, i + UP_CONC);
    const res = await Promise.all(batch.map((p) => saveTransactionsToStore(p.aptId, p.trades, p.rents, months)));
    uploaded += res.filter(Boolean).length;
  }

  return { success: true, quotaExceeded: false, uploadedCount: uploaded };
}

async function main() {
  loadEnvLocal();

  const apiKey = process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY || process.env.DATA_GO_KR_API_KEY || "";
  if (!apiKey) {
    console.error("API 키가 없습니다.");
    process.exit(1);
  }
  let cleanKey = apiKey.trim();
  try { cleanKey = decodeURIComponent(cleanKey); } catch {}
  const encodedKey = encodeURIComponent(cleanKey);

  console.log(`=======================================================`);
  console.log(`[운영계정 자동 감지 & 전국 실거래 일괄 적재 시스템]`);
  console.log(`=======================================================`);

  // [단계 1] 국토부 게이트웨이 운영계정 동기화 완료 대기 루프
  console.log(`>> 국토부 API 게이트웨이 운영계정 권한 동기화 대기 중... (30초 간격 자동 핑)`);
  let attempt = 0;
  while (true) {
    attempt++;
    const isActive = await checkApiActive(encodedKey);
    if (isActive) {
      console.log(`\n🎉 [축하] 국토부 운영계정 동기화 활성화 감지 완료! (시도: ${attempt}회)`);
      console.log(`>> 지금부터 전국 267개 미적재 시군구 일괄 적재를 즉시 시작합니다!\n`);
      break;
    }
    const nowStr = new Date().toLocaleTimeString("ko-KR");
    process.stdout.write(`\r[${nowStr}] [대기 중 ${attempt}회] 국토부 서버 동기화 반영 대기 중... (30초 후 재시도)`);
    await sleep(30000);
  }

  // [단계 2] 전국 미적재 시군구 일괄 전수 수집
  const completed = loadProgress();
  const allMaster = masterApartments as any[];
  const allCodes = [...new Set(allMaster.map((a: any) => a.sgg_cd).filter(Boolean))].sort() as string[];
  const remainingCodes = allCodes.filter((c) => !completed.has(c));

  console.log(`- 전체 시군구: ${allCodes.length}개`);
  console.log(`- 기 완료: ${completed.size}개`);
  console.log(`- 수집 대상: ${remainingCodes.length}개 (시작: ${remainingCodes[0]})`);
  console.log(`=======================================================\n`);

  const logStream = fs.createWriteStream(LOG_FILE, { flags: "a" });
  logStream.write(`\n=== 운영계정 활성화 감지 후 전국 일괄 적재 시작: ${new Date().toISOString()} ===\n`);

  let processedCount = 0;
  for (let i = 0; i < remainingCodes.length; i++) {
    const code = remainingCodes[i];
    const targetApts = allMaster.filter((a) => a.sgg_cd === code);
    const regionName = targetApts[0]?.region || targetApts[0]?.district || code;

    console.log(`[${i + 1}/${remainingCodes.length}] ${code} (${regionName}, 단지 ${targetApts.length}개) 수집 중...`);

    const res = await syncRegion(code, encodedKey, 36);

    if (res.quotaExceeded) {
      const stopMsg = `\n[알림] 시군구 ${code}에서 일일 쿼터 초과가 감지되어 안전 종료합니다.`;
      console.log(stopMsg);
      logStream.write(stopMsg + "\n");
      break;
    }

    if (res.success) {
      completed.add(code);
      saveProgress(completed, code);
      processedCount++;
      const okMsg = `  -> [${code} ${regionName}] 완료: ${res.uploadedCount}개 단지 캐시 저장 성공`;
      console.log(okMsg);
      logStream.write(okMsg + "\n");
    }

    await sleep(250);
  }

  logStream.end();
  console.log(`\n=======================================================`);
  console.log(`전체 작업 완료: 오늘 ${processedCount}개 시군구 추가 적재 완료 (총 누적 ${completed.size}/${allCodes.length})`);
  console.log(`=======================================================`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
