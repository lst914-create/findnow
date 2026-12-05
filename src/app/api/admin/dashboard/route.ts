import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import {
  getTransactionCoverageFromR2,
  isR2TransactionArchiveConfigured,
  listR2TransactionObjectKeys,
} from "@/lib/r2TransactionArchive";

export const dynamic = "force-dynamic";

function monthKey(date: Date): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function recentMonths(count: number): string[] {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return Array.from({ length: count }, (_, offset) => {
    const date = new Date(Date.UTC(year, month - 1 - offset, 1));
    return monthKey(date);
  });
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]);
    }
  }));
  return results;
}

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });

  const configured = isR2TransactionArchiveConfigured();
  if (!configured) {
    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      storage: { configured: false, reachable: false, coverageObjects: null, markerIndexes: null },
      coverage: { regions: 0, completeRegionTypes: 0, expectedRegionTypes: 0, transactions: 0, latestMonth: null, windowMonths: 60 },
      automation: { workflowUrl: "https://github.com/lst914-create/findnow/actions/workflows/sync-transactions-db.yml", schedule: "매일 03:00 (한국시간)", lastRun: null },
    });
  }

  try {
    const [coverageKeys, markerKeys] = await Promise.all([
      listR2TransactionObjectKeys("transactions/coverage/"),
      listR2TransactionObjectKeys("transactions/marker-index/v1/"),
    ]);
    const lawdCodes = coverageKeys
      .map((key) => key.match(/^transactions\/coverage\/(\d+)\.json\.gz$/)?.[1])
      .filter((value): value is string => Boolean(value));
    const coverageSets = await mapLimit(lawdCodes, 12, (code) => getTransactionCoverageFromR2(code));
    const months = recentMonths(60);
    const latestMonth = months.find((month) => coverageSets.some((coverage) => Object.keys(coverage).includes(month))) || null;
    let completeRegionTypes = 0;
    let transactions = 0;
    for (const coverage of coverageSets) {
      for (const tradeType of ["매매", "전월세"]) {
        const coveredMonths = months.filter((month) => {
          const entry = coverage[month]?.[tradeType];
          if (entry) transactions += Number(entry.stored_count) || 0;
          return Boolean(entry && entry.total_count === entry.stored_count);
        }).length;
        if (coveredMonths === 60) completeRegionTypes++;
      }
    }

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      storage: { configured: true, reachable: true, coverageObjects: lawdCodes.length, markerIndexes: markerKeys.length },
      coverage: {
        regions: lawdCodes.length,
        completeRegionTypes,
        expectedRegionTypes: lawdCodes.length * 2,
        transactions,
        latestMonth,
        windowMonths: 60,
      },
      automation: {
        workflowUrl: "https://github.com/lst914-create/findnow/actions/workflows/sync-transactions-db.yml",
        schedule: "매일 03:00 (한국시간)",
        lastRun: null,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      storage: { configured: true, reachable: false, coverageObjects: null, markerIndexes: null },
      error: error instanceof Error ? error.message : "R2 현황 조회에 실패했습니다.",
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
