import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import {
  getR2JsonObject,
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
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });

  const configured = isR2TransactionArchiveConfigured();
  if (!configured) {
    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      storage: { configured: false, reachable: false, coverageObjects: null, markerIndexes: null },
      coverage: { regions: 0, completeRegionTypes: 0, expectedRegionTypes: 0, transactions: 0, latestMonth: null, windowMonths: 60 },
      redevelopment: { loaded: false, receivedCount: 0, expectedCount: null, fetchedAt: null, provinceCounts: {}, matchCounts: { matched: 0, ambiguous: 0, unmatched: 0 }, missingRequired: 0, coordinatesAvailable: false },
      localRedevelopment: { loaded: false, fetchedAt: null, totalUnique: 0, activeSourceCount: 0, failedSourceCount: 0, matchCounts: { matched: 0, ambiguous: 0, unmatched: 0 }, sourceFileMetadata: {}, sources: [], coverageUnits: [], municipalityCoverage: [], database: { projectCount: 0, observedMunicipalityCount: 0, changeEventCount: 0, monthlyHistoryEventCount: 0, boundaryReviewCount: 0, stageConflictCount: 0, databaseReadbackVerified: false, historyReadbackVerified: false, recentChanges: [] } },
      automation: { workflowUrl: "https://github.com/lst914-create/findnow/actions/workflows/sync-transactions-db.yml", schedule: "매일 03:00 (한국시간)", lastRun: null },
    });
  }

  try {
    const [coverageKeys, markerKeys, redevelopment, localRedevelopment] = await Promise.all([
      listR2TransactionObjectKeys("transactions/coverage/"),
      listR2TransactionObjectKeys("transactions/marker-index/v2/"),
      getR2JsonObject<{
        fetchedAt?: string; expectedCount?: number | null; receivedCount?: number;
        provinceCounts?: Record<string, number>; matchCounts?: { matched: number; ambiguous: number; unmatched: number };
        missingRequired?: number; coordinatesAvailable?: boolean;
      } | null>("redevelopment/national-baseline/v1/manifest.json.gz", null),
      getR2JsonObject<{
        fetchedAt?: string; totalUnique?: number; activeSourceCount?: number; failedSourceCount?: number;
        matchCounts?: { matched: number; ambiguous: number; unmatched: number };
        reviewCounts?: { likelyRedevelopment: number; needsReview: number; excludedWithoutEvidence: number };
        sourceReviewCounts?: Record<string, { likelyRedevelopment: number; needsReview: number; excludedWithoutEvidence: number }>;
        sourceFileMetadata?: Record<string, { sourceUrl: string; fileUrl: string; sourceModifiedAt: string | null; sourceDataDateMin: string | null; sourceDataDateMax: string | null; fileRowCount: number; fileSha256: string; objectKey: string; readbackVerified?: boolean }>;
        sources?: Array<{ id: string; name: string; publisher: string; scope: string; coverage: string; sourceUrl: string; updateCycle: string; status: string; fetchedAt: string | null; lastCheckedAt?: string | null; lastSuccessfulAt?: string | null; sourceModifiedAt?: string | null; sourceDataDateMin?: string | null; sourceDataDateMax?: string | null; contentChanged?: boolean | null; changeState?: string; receivedCount: number; error?: string }>;
        runHealth?: { status: string; runStartedAt: string; completedAt: string; durationSeconds: number; allRequiredSourcesChecked: boolean; r2ReadbackVerified: boolean };
        coverageUnits?: Array<{ name: string; status: string; reportedRecordCount?: number; retainedRecordCount?: number; needsReviewCount?: number; checkedSources?: string[] }>;
        municipalityCoverage?: Array<{ province: string; municipality: string; candidateCount: number; needsReviewCount: number; sourceIds: string[]; lastFetchedAt: string | null; coverageMeaning: "observed_records_only" }>;
        municipalityAuditSummary?: { expectedJurisdictions: number; fullyAuditedJurisdictions: number; needsSourceAudit: number; unverifiedProjectInventories: number; unverifiedNoticeSources: number; unverifiedBoundaries: number; jurisdictionRosterSource: string };
        projectCount?: number; observedMunicipalityCount?: number; changeEventCount?: number; monthlyHistoryEventCount?: number; boundaryReviewCount?: number; stageConflictCount?: number;
        databaseReadbackVerified?: boolean; historyReadbackVerified?: boolean;
        recentChanges?: Array<{ id: string; observedAt: string; projectId: string; sourceId: string; type: string; projectName: string; municipality: string; previousStage: string; currentStage: string }>;
      } | null>("redevelopment/local-sources/v1/manifest.json.gz", null),
    ]);
    const localRunCompletedAt = localRedevelopment?.runHealth?.completedAt || localRedevelopment?.fetchedAt;
    const localRunAgeHours = localRunCompletedAt ? (Date.now() - Date.parse(localRunCompletedAt)) / 3_600_000 : null;
    const redevelopmentScheduleMonitorStatus = !localRunCompletedAt ? "not_started"
      : localRedevelopment?.runHealth?.status !== "success"
        || !localRedevelopment.runHealth.allRequiredSourcesChecked
        || !localRedevelopment.runHealth.r2ReadbackVerified ? "failed"
        : localRunAgeHours !== null && localRunAgeHours > 36 ? "stale"
          : "healthy";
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
      redevelopment: {
        loaded: Boolean(redevelopment),
        receivedCount: redevelopment?.receivedCount || 0,
        expectedCount: redevelopment?.expectedCount ?? null,
        fetchedAt: redevelopment?.fetchedAt || null,
        provinceCounts: redevelopment?.provinceCounts || {},
        matchCounts: redevelopment?.matchCounts || { matched: 0, ambiguous: 0, unmatched: 0 },
        missingRequired: redevelopment?.missingRequired || 0,
        coordinatesAvailable: redevelopment?.coordinatesAvailable || false,
      },
      localRedevelopment: {
        loaded: Boolean(localRedevelopment),
        fetchedAt: localRedevelopment?.fetchedAt || null,
        runHealth: localRedevelopment?.runHealth || null,
        scheduleMonitorStatus: redevelopmentScheduleMonitorStatus,
        totalUnique: localRedevelopment?.totalUnique || 0,
        activeSourceCount: localRedevelopment?.activeSourceCount || 0,
        failedSourceCount: localRedevelopment?.failedSourceCount || 0,
        matchCounts: localRedevelopment?.matchCounts || { matched: 0, ambiguous: 0, unmatched: 0 },
        reviewCounts: localRedevelopment?.reviewCounts || { likelyRedevelopment: 0, needsReview: 0, excludedWithoutEvidence: 0 },
        sourceReviewCounts: localRedevelopment?.sourceReviewCounts || {},
        sourceFileMetadata: localRedevelopment?.sourceFileMetadata || {},
        sources: localRedevelopment?.sources || [],
        coverageUnits: localRedevelopment?.coverageUnits || [],
        municipalityCoverage: localRedevelopment?.municipalityCoverage || [],
        municipalityAuditSummary: localRedevelopment?.municipalityAuditSummary || null,
        database: {
          projectCount: localRedevelopment?.projectCount || 0,
          observedMunicipalityCount: localRedevelopment?.observedMunicipalityCount || 0,
          changeEventCount: localRedevelopment?.changeEventCount || 0,
          monthlyHistoryEventCount: localRedevelopment?.monthlyHistoryEventCount || 0,
          boundaryReviewCount: localRedevelopment?.boundaryReviewCount || 0,
          stageConflictCount: localRedevelopment?.stageConflictCount || 0,
          databaseReadbackVerified: localRedevelopment?.databaseReadbackVerified || false,
          historyReadbackVerified: localRedevelopment?.historyReadbackVerified || false,
          recentChanges: localRedevelopment?.recentChanges || [],
        },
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
