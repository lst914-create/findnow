import * as fs from "node:fs";
import * as path from "node:path";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import {
  assertR2TransactionArchiveConfigured,
  getTransactionCoverageFromR2,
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

async function main() {
  loadEnvLocal();
  assertR2TransactionArchiveConfigured();
  const codes = [...new Set(LAWD_CODES.map((entry) => entry.code))];
  const months = getMonthsBack(60);
  const types = ["매매", "전월세"];
  const expected = codes.length * months.length * types.length;
  const outputPath = path.resolve(process.cwd(), "nationwide-sync-status-r2.txt");
  const jsonPath = path.resolve(process.cwd(), "nationwide-sync-status-r2.json");
  const blockerPath = path.resolve(process.cwd(), "nationwide-sync-r2-blocker.txt");
  const watch = process.argv.includes("--watch");
  let previousCompleted = -1;

  do {
    let complete = 0;
    let apiRows = 0;
    let storedRows = 0;
    let mismatchCount = 0;
    let lastUpdated = "";
    const incompleteByLawd: Record<string, number> = {};

    const coverages = await Promise.all(codes.map(async (code) => ({
      code,
      coverage: await getTransactionCoverageFromR2(code),
    })));

    for (const { code, coverage } of coverages) {
      for (const month of months) {
        for (const type of types) {
          const entry = coverage[month]?.[type];
          if (!entry?.completed_at) {
            incompleteByLawd[code] = (incompleteByLawd[code] || 0) + 1;
            continue;
          }
          if (entry.total_count !== entry.stored_count) {
            mismatchCount++;
            incompleteByLawd[code] = (incompleteByLawd[code] || 0) + 1;
            continue;
          }
          complete++;
          apiRows += entry.total_count;
          storedRows += entry.stored_count;
          if (entry.completed_at > lastUpdated) lastUpdated = entry.completed_at;
        }
      }
    }

    const percent = expected ? (complete / expected) * 100 : 0;
    const finished = complete === expected && mismatchCount === 0;
    const minutesSinceUpdate = lastUpdated
      ? Math.floor((Date.now() - new Date(lastUpdated).getTime()) / 60_000)
      : null;
    const stalled = !finished && minutesSinceUpdate !== null && minutesSinceUpdate >= 15;
    const blocker = fs.existsSync(blockerPath) ? fs.readFileSync(blockerPath, "utf8").trim() : "";
    const checkedAt = new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
    const report = [
      `R2 전국 실거래가 적재 상태: ${finished ? "완료" : blocker ? "대기 — API 한도 초과" : stalled ? "정체 — 확인 필요" : "진행 중"}`,
      `확인 시각: ${checkedAt}`,
      `월별 구간: ${complete.toLocaleString()} / ${expected.toLocaleString()} (${percent.toFixed(2)}%)`,
      `시군구: ${codes.length}개 · 기간: ${months.at(-1)} ~ ${months[0]} · 유형: 매매/전월세`,
      `원본 건수 합계: ${apiRows.toLocaleString()} · 저장 확인 건수: ${storedRows.toLocaleString()}`,
      `건수 불일치 구간: ${mismatchCount}`,
      `마지막 적재 시각: ${lastUpdated || "아직 없음"}${minutesSinceUpdate === null ? "" : ` (${minutesSinceUpdate}분 전)`}`,
      ...(blocker ? [`진행을 막은 원인: ${blocker}`] : []),
      "이 파일은 R2 커버리지 manifest 기준이며, API에 실제 거래가 없던 달은 0건으로 완료 기록됩니다.",
    ].join("\n");
    const json = {
      status: finished ? "complete" : blocker ? "api_quota_blocked" : stalled ? "stalled" : "in_progress",
      checked_at: new Date().toISOString(),
      completed_segments: complete,
      expected_segments: expected,
      percent: Number(percent.toFixed(2)),
      lawd_codes: codes.length,
      months: months.length,
      from_month: months.at(-1),
      through_month: months[0],
      api_rows: apiRows,
      stored_rows: storedRows,
      mismatch_segments: mismatchCount,
      last_ingested_at: lastUpdated || null,
      minutes_since_update: minutesSinceUpdate,
      blocker: blocker || null,
      incomplete_lawd_codes: Object.entries(incompleteByLawd)
        .filter(([, count]) => count > 0)
        .sort(([left], [right]) => left.localeCompare(right)),
    };

    fs.writeFileSync(outputPath, `${report}\n`, "utf8");
    fs.writeFileSync(jsonPath, `${JSON.stringify(json, null, 2)}\n`, "utf8");
    if (complete !== previousCompleted || !watch) console.log(report);
    previousCompleted = complete;
    if (!watch || finished) break;
    await new Promise((resolve) => setTimeout(resolve, 60_000));
  } while (true);
}

main().catch((error) => {
  console.error("R2 적재 상태 확인 실패:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

