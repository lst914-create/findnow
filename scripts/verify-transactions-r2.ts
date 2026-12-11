import * as fs from "node:fs";
import * as path from "node:path";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import {
  assertR2TransactionArchiveConfigured,
  getTransactionCoverageFromR2,
  getUnmatchedTransactionsFromR2,
} from "../src/lib/r2TransactionArchive";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim();
  }
}

function getMonthsBack(months: number) {
  const now = new Date();
  return Array.from({ length: months }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
}

async function mapConcurrent<T, R>(items: T[], concurrency: number, callback: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await callback(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

async function main() {
  loadEnvLocal();
  assertR2TransactionArchiveConfigured();
  const codes = [...new Set(LAWD_CODES.map((entry) => entry.code))];
  const months = getMonthsBack(60);
  const types = ["매매", "전월세"];
  const expected = codes.length * months.length * types.length;
  let complete = 0;
  let apiRows = 0;
  let storedRows = 0;
  let unmatchedRows = 0;
  const missing: string[] = [];

  const coverages = await mapConcurrent(codes, 8, (code) => getTransactionCoverageFromR2(code));
  for (let index = 0; index < codes.length; index++) {
    const code = codes[index];
    const coverage = coverages[index];
    for (const month of months) {
      for (const type of types) {
        const entry = coverage[month]?.[type];
        if (!entry || !entry.completed_at || entry.total_count !== entry.stored_count) {
          missing.push(`${code}/${month}/${type}${entry ? ` (${entry.stored_count}/${entry.total_count})` : ""}`);
          continue;
        }
        complete++;
        apiRows += entry.total_count;
        storedRows += entry.stored_count;
      }
    }
  }

  const years = [...new Set(months.map((month) => month.slice(0, 4)))];
  const unmatchedCounts = await mapConcurrent(codes.flatMap((code) => years.map((year) => ({ code, year }))), 8,
    async ({ code, year }) => (await getUnmatchedTransactionsFromR2(code, year)).length);
  unmatchedRows = unmatchedCounts.reduce((sum, count) => sum + count, 0);

  const percentage = expected ? (complete / expected) * 100 : 0;
  console.log(`범위: ${codes.length}개 시군구 × ${months.length}개월 × ${types.length}종류`);
  console.log(`완료: ${complete}/${expected} 구간 (${percentage.toFixed(2)}%)`);
  console.log(`원본 건수 합계: ${apiRows.toLocaleString()}건 · 저장 확인 건수: ${storedRows.toLocaleString()}건`);
  console.log(`단지 미연결 보관 거래: ${unmatchedRows.toLocaleString()}건 (미연결 거래는 아파트 상세 이력에 표시되지 않음)`);
  console.log(`누락/불일치 구간: ${missing.length}개`);
  for (const item of missing.slice(0, 100)) console.log(`  ${item}`);
  if (missing.length > 100) console.log(`  ... 외 ${missing.length - 100}개`);
  if (missing.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error("R2 거래 데이터 검증 실패:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
