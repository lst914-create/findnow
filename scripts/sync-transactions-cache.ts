/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * 시군구(LAWD_CD) 단위 국토부 실거래(매매/연립/전월세) 일괄 수집 -> Supabase Storage(transactions-cache) 적재 스크립트
 *
 * 사용법:
 *   npx tsx scripts/sync-transactions-cache.ts 41310 41360
 *   npx tsx scripts/sync-transactions-cache.ts --capital   (수도권 핵심 20개 시군구)
 */
import * as fs from "fs";
import * as path from "path";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import { isTransactionMatch } from "../src/lib/fetchTransactionsServer";
import { saveTransactionsToStore, mergeTransactionsToStore } from "../src/lib/transactionStore";
import masterApartments from "../src/lib/apartments-master.json";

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchXmlWithRetry(url: string, retries = 4): Promise<string> {
  for (let i = 1; i <= retries; i++) {
    try {
      const res = await fetch(url);
      if (res.status === 429) {
        await sleep(300 * i);
        continue;
      }
      if (!res.ok) return "";
      const text = await res.text();
      if (text.includes("LIMITED_NUMBER_OF_SERVICE_REQUESTS_PER_SECOND_EXCEEDS_ERROR")) {
        await sleep(350 * i);
        continue;
      }
      return text;
    } catch {
      if (i === retries) return "";
      await sleep(200);
    }
  }
  return "";
}

function parseTradeItems(xml: string, isRh = false) {
  const items: any[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const item = match[1];
    const aptNm = (
      item.match(/<aptNm>([^<]*)<\/aptNm>/)?.[1] ||
      item.match(/<mhouseNm>([^<]*)<\/mhouseNm>/)?.[1] ||
      ""
    ).trim();
    const umdNm = item.match(/<umdNm>([^<]*)<\/umdNm>/)?.[1]?.trim() || "";
    const jibun = item.match(/<jibun>([^<]*)<\/jibun>/)?.[1]?.trim() || "";
    const buildYear = parseInt(item.match(/<buildYear>([^<]*)<\/buildYear>/)?.[1] || "0", 10);
    const excluUseAr = parseFloat(item.match(/<excluUseAr>([^<]*)<\/excluUseAr>/)?.[1] || "0");
    const floor = parseInt(item.match(/<floor>([^<]*)<\/floor>/)?.[1] || "1", 10);
    const dealYear = parseInt(item.match(/<dealYear>([^<]*)<\/dealYear>/)?.[1] || "0", 10);
    const dealMonth = parseInt(item.match(/<dealMonth>([^<]*)<\/dealMonth>/)?.[1] || "0", 10);
    const dealDay = parseInt(item.match(/<dealDay>([^<]*)<\/dealDay>/)?.[1] || "1", 10);
    const amountStr = item.match(/<dealAmount>([^<]*)<\/dealAmount>/)?.[1]?.replace(/,/g, "").trim() || "";
    const dealAmount = parseInt(amountStr, 10);

    // 실거래 취소(해제) 여부 및 일자 파싱
    const cdealType = item.match(/<cdealType>([^<]*)<\/cdealType>/)?.[1]?.trim() || "";
    const cdealDay = item.match(/<cdealDay>([^<]*)<\/cdealDay>/)?.[1]?.trim() || "";
    const isCanceled = cdealType === "O" || !!cdealDay;

    if (aptNm && dealAmount > 0 && excluUseAr > 0) {
      items.push({
        aptNm,
        umdNm,
        jibun,
        buildYear,
        dealAmount,
        excluUseAr,
        floor,
        dealYear,
        dealMonth,
        dealDay,
        cdealType,
        cdealDay,
        isCanceled,
        isRight: false,
        isRh,
      });
    }
  }
  return items;
}

function parseSilvItems(xml: string) {
  const items: any[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const item = match[1];
    const aptNm = (item.match(/<aptNm>([^<]*)<\/aptNm>/)?.[1] || "").trim();
    const umdNm = item.match(/<umdNm>([^<]*)<\/umdNm>/)?.[1]?.trim() || "";
    const jibun = item.match(/<jibun>([^<]*)<\/jibun>/)?.[1]?.trim() || "";
    const excluUseAr = parseFloat(item.match(/<excluUseAr>([^<]*)<\/excluUseAr>/)?.[1] || "0");
    const floor = parseInt(item.match(/<floor>([^<]*)<\/floor>/)?.[1] || "1", 10);
    const dealYear = parseInt(item.match(/<dealYear>([^<]*)<\/dealYear>/)?.[1] || "0", 10);
    const dealMonth = parseInt(item.match(/<dealMonth>([^<]*)<\/dealMonth>/)?.[1] || "0", 10);
    const dealDay = parseInt(item.match(/<dealDay>([^<]*)<\/dealDay>/)?.[1] || "1", 10);
    const amountStr = item.match(/<dealAmount>([^<]*)<\/dealAmount>/)?.[1]?.replace(/,/g, "").trim() || "";
    const dealAmount = parseInt(amountStr, 10);

    const cdealType = item.match(/<cdealType>([^<]*)<\/cdealType>/)?.[1]?.trim() || "";
    const cdealDay = item.match(/<cdealDay>([^<]*)<\/cdealDay>/)?.[1]?.trim() || "";
    const isCanceled = cdealType === "O" || !!cdealDay;

    if (aptNm && dealAmount > 0 && excluUseAr > 0) {
      items.push({
        aptNm,
        umdNm,
        jibun,
        buildYear: 0,
        dealAmount,
        excluUseAr,
        floor,
        dealYear,
        dealMonth,
        dealDay,
        cdealType,
        cdealDay,
        isCanceled,
        isRight: true,
        isRh: false,
      });
    }
  }
  return items;
}

function parseRentItems(xml: string) {
  const items: any[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const item = match[1];
    const aptNm = (
      item.match(/<aptNm>([^<]*)<\/aptNm>/)?.[1] ||
      item.match(/<mhouseNm>([^<]*)<\/mhouseNm>/)?.[1] ||
      ""
    ).trim();
    const umdNm = item.match(/<umdNm>([^<]*)<\/umdNm>/)?.[1]?.trim() || "";
    const jibun = item.match(/<jibun>([^<]*)<\/jibun>/)?.[1]?.trim() || "";
    const buildYear = parseInt(item.match(/<buildYear>([^<]*)<\/buildYear>/)?.[1] || "0", 10);
    const excluUseAr = parseFloat(item.match(/<excluUseAr>([^<]*)<\/excluUseAr>/)?.[1] || "0");
    const floor = parseInt(item.match(/<floor>([^<]*)<\/floor>/)?.[1] || "1", 10);
    const dealYear = parseInt(item.match(/<dealYear>([^<]*)<\/dealYear>/)?.[1] || "0", 10);
    const dealMonth = parseInt(item.match(/<dealMonth>([^<]*)<\/dealMonth>/)?.[1] || "0", 10);
    const dealDay = parseInt(item.match(/<dealDay>([^<]*)<\/dealDay>/)?.[1] || "1", 10);
    const depositStr = item.match(/<deposit>([^<]*)<\/deposit>/)?.[1]?.replace(/,/g, "").trim() || "";
    const rentStr = item.match(/<monthlyRent>([^<]*)<\/monthlyRent>/)?.[1]?.replace(/,/g, "").trim() || "";
    const depositAmount = parseInt(depositStr, 10);
    const monthlyRent = parseInt(rentStr, 10) || 0;

    if (aptNm && depositAmount > 0 && excluUseAr > 0) {
      items.push({
        aptNm,
        umdNm,
        jibun,
        buildYear,
        depositAmount,
        monthlyRent,
        excluUseAr,
        floor,
        dealYear,
        dealMonth,
        dealDay,
      });
    }
  }
  return items;
}

async function syncLawdCode(lawdCode: string, encodedKey: string, months = 60, mergeMode = false) {
  const lawdEntry = LAWD_CODES.find((l) => l.code === lawdCode);
  const regionLabel = lawdEntry?.region || lawdCode;

  // 해당 시군구의 마스터 단지 필터링
  const apts = (masterApartments as any[]).filter(
    (a) => a.sgg_cd === lawdCode || (lawdEntry && a.region === lawdEntry.region)
  );
  if (apts.length === 0) {
    console.log(`[${regionLabel} (${lawdCode})] 마스터 단지 0건 스킵`);
    return;
  }

  const now = new Date();
  const ymdList: string[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    ymdList.push(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`);
  }

  const allTrades: any[] = [];
  const allRents: any[] = [];

  const CONCURRENCY = 6;
  for (let i = 0; i < ymdList.length; i += CONCURRENCY) {
    const batch = ymdList.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (ymd) => {
        const tradeUrl = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=${encodedKey}&LAWD_CD=${lawdCode}&DEAL_YMD=${ymd}&numOfRows=2000`;
        const silvUrl = `https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade?serviceKey=${encodedKey}&LAWD_CD=${lawdCode}&DEAL_YMD=${ymd}&numOfRows=2000`;
        const rentUrl = `https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent?serviceKey=${encodedKey}&LAWD_CD=${lawdCode}&DEAL_YMD=${ymd}&numOfRows=2000`;
        const [tXml, sXml, rXml] = await Promise.all([
          fetchXmlWithRetry(tradeUrl),
          fetchXmlWithRetry(silvUrl),
          fetchXmlWithRetry(rentUrl),
        ]);
        const trades = tXml ? parseTradeItems(tXml, false) : [];
        const silvs = sXml ? parseSilvItems(sXml) : [];
        return {
          trades: [...trades, ...silvs],
          rents: rXml ? parseRentItems(rXml) : [],
        };
      })
    );
    for (const r of results) {
      allTrades.push(...r.trades);
      allRents.push(...r.rents);
    }
    await sleep(60);
  }

  console.log(
    `[${regionLabel} (${lawdCode})] 수집 완료: 매매 ${allTrades.length}건, 전월세 ${allRents.length}건 -> ${apts.length}개 단지 매칭 중...`
  );

  // 거래 및 전월세를 (단지명 + 지번) 고유 그룹으로 압축하여 중복 정규식 대조 병목(O(N*M)) 제거
  const tradeGroups = new Map<string, { candidate: any; items: any[] }>();
  for (const t of allTrades) {
    const key = `${t.umdNm}::${t.aptNm}::${t.jibun || ""}`;
    if (!tradeGroups.has(key)) {
      tradeGroups.set(key, {
        candidate: { aptNm: t.aptNm, umdNm: t.umdNm, jibun: t.jibun, buildYear: t.buildYear },
        items: [],
      });
    }
    tradeGroups.get(key)!.items.push({
      dealAmount: t.dealAmount,
      excluUseAr: t.excluUseAr,
      floor: t.floor,
      dealYear: t.dealYear,
      dealMonth: t.dealMonth,
      dealDay: t.dealDay,
      buildYear: t.buildYear,
      aptName: t.aptNm,
      umdNm: t.umdNm,
      isRight: t.isRight,
    });
  }

  const rentGroups = new Map<string, { candidate: any; items: any[] }>();
  for (const r of allRents) {
    const key = `${r.umdNm}::${r.aptNm}::${r.jibun || ""}`;
    if (!rentGroups.has(key)) {
      rentGroups.set(key, {
        candidate: { aptNm: r.aptNm, umdNm: r.umdNm, jibun: r.jibun, buildYear: r.buildYear },
        items: [],
      });
    }
    rentGroups.get(key)!.items.push({
      depositAmount: r.depositAmount,
      monthlyRent: r.monthlyRent,
      excluUseAr: r.excluUseAr,
      floor: r.floor,
      dealYear: r.dealYear,
      dealMonth: r.dealMonth,
      dealDay: r.dealDay,
      buildYear: r.buildYear,
      aptName: r.aptNm,
      umdNm: r.umdNm,
    });
  }

  // 단지별 매칭 및 저장
  const matchedPayloads: { aptId: string; name: string; trades: any[]; rents: any[] }[] = [];

  for (const apt of apts) {
    const target = {
      name: apt.name,
      region: apt.region,
      district: apt.district,
      umd_nm: apt.umd_nm,
      jibun: apt.jibun,
      built_year: apt.built_year,
    };

    const aptTrades: any[] = [];
    for (const { candidate, items } of tradeGroups.values()) {
      if (isTransactionMatch(target, candidate)) {
        aptTrades.push(...items);
      }
    }
    aptTrades.sort((a, b) => b.dealYear - a.dealYear || b.dealMonth - a.dealMonth || b.dealDay - a.dealDay);

    const aptRents: any[] = [];
    for (const { candidate, items } of rentGroups.values()) {
      if (isTransactionMatch(target, candidate)) {
        aptRents.push(...items);
      }
    }
    aptRents.sort((a, b) => b.dealYear - a.dealYear || b.dealMonth - a.dealMonth || b.dealDay - a.dealDay);

    if (aptTrades.length > 0 || aptRents.length > 0) {
      matchedPayloads.push({ aptId: apt.id, name: apt.name, trades: aptTrades, rents: aptRents });
    }
  }

  // Supabase Storage 병렬 업로드 (증분 병합 모드 시 기존 60개월 보존하며 최신 월만 머지)
  let uploaded = 0;
  const UPLOAD_CONCURRENCY = 12;
  for (let i = 0; i < matchedPayloads.length; i += UPLOAD_CONCURRENCY) {
    const batch = matchedPayloads.slice(i, i + UPLOAD_CONCURRENCY);
    const res = await Promise.all(
      batch.map((p) =>
        mergeMode
          ? mergeTransactionsToStore(p.aptId, p.trades, p.rents, ymdList, 60)
          : saveTransactionsToStore(p.aptId, p.trades, p.rents, months)
      )
    );
    uploaded += res.filter(Boolean).length;
  }

  console.log(
    `[${regionLabel} (${lawdCode})] 업로드 완료: ${uploaded}/${matchedPayloads.length}개 단지 캐시 저장됨`
  );
}

async function main() {
  loadEnvLocal();

  const apiKey =
    process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY ||
    process.env.DATA_GO_KR_API_KEY ||
    "w9iCzz0a9bHCdvlFLmOvVtA78NPktsoY3YIcAeQSSMbh%2FKpkxYz0AOokaJxZaO%2BMICURNdUrUpFznmKtumOvOA%3D%3D";

  let cleanKey = apiKey.trim();
  try {
    cleanKey = decodeURIComponent(cleanKey);
  } catch {}
  const encodedKey = encodeURIComponent(cleanKey);

  const args = process.argv.slice(2);
  let codes: string[] = [];

  if (args.includes("--all")) {
    codes = Array.from(new Set(LAWD_CODES.map((l) => l.code).filter(Boolean)));
  } else if (args.includes("--capital")) {
    codes = [
      "41310", // 구리시
      "41360", // 남양주시
      "11680", // 강남구
      "11650", // 서초구
      "11710", // 송파구
      "11440", // 마포구
      "11200", // 성동구
      "11170", // 용산구
      "11560", // 영등포구
      "11350", // 노원구
      "11320", // 도봉구
      "41450", // 하남시
      "41135", // 성남시 분당구
      "41590", // 화성시
      "41465", // 용인시 수지구
    ];
  } else {
    codes = args.filter((a) => /^\d{5}$/.test(a));
  }

  if (codes.length === 0) {
    codes = ["41310", "41360"];
  }

  const monthsArgIdx = args.indexOf("--months");
  const months = monthsArgIdx !== -1 && args[monthsArgIdx + 1] ? parseInt(args[monthsArgIdx + 1], 10) : 60;
  const mergeMode = args.includes("--merge") || months < 60;

  console.log(`=== 전국 실거래 수집 시작 (${codes.length}개 시군구, 최근 ${months}개월, ${mergeMode ? "증분 병합" : "전체 덮어쓰기"}) ===`);
  const statusLogPath = path.resolve(
    process.cwd(),
    mergeMode ? "nationwide-sync-status-merge.log" : months === 60 ? "nationwide-sync-status-60m.log" : "nationwide-sync-status.log"
  );
  
  // 기완료된 시군구 색인 (중단 시 이어받기 지원)
  const completedCodes = new Set<string>();
  if (fs.existsSync(statusLogPath)) {
    const lines = fs.readFileSync(statusLogPath, "utf8").split("\n");
    for (const l of lines) {
      const m = l.match(/시군구\s*(\d{5})\s*완료/);
      if (m) completedCodes.add(m[1]);
    }
  }

  const resumeMsg = `[${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}] 적재 실행 (기완료: ${completedCodes.size}개, 잔여: ${codes.length - completedCodes.size}개, ${months}개월 기준)\n`;
  console.log(resumeMsg.trim());
  fs.appendFileSync(statusLogPath, resumeMsg);

  let successCount = completedCodes.size;
  let failCount = 0;
  for (let idx = 0; idx < codes.length; idx++) {
    const code = codes[idx];
    if (completedCodes.has(code)) {
      console.log(`[${idx + 1}/${codes.length}] 시군구(${code}) 이미 적재 완료됨 (스킵)`);
      continue;
    }
    try {
      console.log(`\n[${idx + 1}/${codes.length}] 시군구(${code}) 처리 시작...`);
      await syncLawdCode(code, encodedKey, months, mergeMode);
      successCount++;
      completedCodes.add(code);
    } catch (err: any) {
      failCount++;
      console.error(`[${code}] 에러 발생 (스킵 후 다음 시군구 진행):`, err?.message || err);
    }
    const logLine = `[${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}] [진행 ${idx + 1}/${codes.length}] 시군구 ${code} 완료 (성공: ${successCount}, 실패: ${failCount})\n`;
    fs.appendFileSync(statusLogPath, logLine);
  }
  const endLine = `[${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}] === 전체 완료: 성공 ${successCount}개 / 실패 ${failCount}개 ===\n`;
  console.log(`\n${endLine}`);
  fs.appendFileSync(statusLogPath, endLine);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
