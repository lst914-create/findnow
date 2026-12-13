import { hasVerifiedSales, readApartmentRows } from "@/lib/verifiedSales";
import { NextRequest, NextResponse } from "next/server";
import masterApartments from "@/lib/apartments-master.json";
import apartmentOverrides from "@/lib/apartment-overrides.json";
import { hasSiteLinks, transactionSites as sourceApartments } from "@/lib/transactionSites";
import { getApartmentIdsForCanonicalId, getCanonicalApartmentId } from "@/lib/apartments";
import {
  getR2MarkerPriceIndex,
  getTransactionCoverageFromR2,
} from "@/lib/r2TransactionArchive";
import { isRentalOnlyApt } from "@/lib/representativePrice";

export const dynamic = "force-dynamic";

import {
  getDateWindow,
  matchesApartmentIdentity,
  normalizeDong,
  normalizeJibun,
  resolveLawdCode,
  selectLatestTrade,
  type MarkerPrices,
  type TransactionRow,
} from "@/lib/markerPriceLogic";

// The map requests all currently visible apartments at once. Higher bounded
// concurrency avoids serial batches while keeping R2 traffic controlled.
const PAGE_CONCURRENCY = 16;
const MAX_APARTMENTS_PER_REQUEST = 180;

export const maxDuration = 60;

async function runLimited<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      if (current !== undefined) await task(current);
    }
  }));
}

/** Returns current R2 prices by trusted apartment ID, legal dong, parcel, and matching size. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const requested = Array.isArray(body.apartments) ? body.apartments : [];
    const includeCoverage = body.includeCoverage === true;
    const monthCount = Number(body.months || 60);
    const master = [
      ...(masterApartments as Record<string, any>[]),
      ...(apartmentOverrides as Record<string, any>[]),
      ...sourceApartments,
    ];
    const masterById = new Map(master.map((apartment) => [apartment.id, apartment]));
    const apartments: Array<{ master: Record<string, any>; requestedArea: number; requestId: string }> = requested
      .slice(0, MAX_APARTMENTS_PER_REQUEST)
      .flatMap((entry: any) => {
        const requestId = String(entry?.id || "");
        const apartment = masterById.get(getCanonicalApartmentId(requestId));
        return apartment ? [{ master: apartment, requestedArea: Number(entry?.areaSqm || 0), requestId }] : [];
      });
    const { fromDate, months, years } = getDateWindow(monthCount);
    const prices: Record<string, MarkerPrices | null> = {};
    const coverageById: Record<string, { available: boolean; complete: boolean }> = {};
    const resolvedIds: string[] = [];

    // One R2 object per legal district contains the precomputed 60-month
    // representative prices for every catalog apartment in that district.
    // This avoids scanning five per-apartment year objects on a normal map load.
    const indexesByLawd = new Map<string, Awaited<ReturnType<typeof getR2MarkerPriceIndex>>>();
    if (!includeCoverage) {
      const lawdCodes = [...new Set(apartments.map(({ master: apt }) => resolveLawdCode(apt)).filter(Boolean))];
      const loadedIndexes = await Promise.all(lawdCodes.map(async (code) => [code, await getR2MarkerPriceIndex(code)] as const));
      for (const [code, index] of loadedIndexes) indexesByLawd.set(code, index);
    }

    const rawLookups: typeof apartments = [];
    for (const item of apartments) {
      const id = String(item.master.id);
      const lawdCode = resolveLawdCode(item.master);
      const index = lawdCode ? indexesByLawd.get(lawdCode) : null;
      const indexAgeMs = index ? Date.now() - Date.parse(index.generatedAt) : Number.POSITIVE_INFINITY;
      const cached = index?.complete && indexAgeMs < 7 * 24 * 60 * 60 * 1000
        ? index.prices[id]
        : undefined;
      if (!hasVerifiedSales(id) && !includeCoverage && cached !== undefined && (!hasSiteLinks(id) || id.startsWith("site-")) && (getApartmentIdsForCanonicalId(id).length === 1 || (cached as MarkerPrices | null)?.sale)) {
        prices[item.requestId] = cached as MarkerPrices | null;
        resolvedIds.push(item.requestId);
      } else {
        rawLookups.push(item);
      }
    }

    await runLimited(rawLookups, PAGE_CONCURRENCY, async ({ master: apartment, requestedArea, requestId }) => {
      if (!apartment) return;
      const id = String(apartment.id);
      resolvedIds.push(requestId);
      const isRentalOnly = isRentalOnlyApt(apartment);
      const lawdCode = resolveLawdCode(apartment);
      const targetAreaSqm = Number(apartment.area_sqm || requestedArea || 0);
      if (!hasVerifiedSales(id) && !hasSiteLinks(id) && (!lawdCode || !normalizeDong(apartment.umd_nm || apartment.district) || !normalizeJibun(apartment.jibun))) {
        prices[requestId] = { sale: null, jeonse: null, wolse: null };
        if (includeCoverage) coverageById[requestId] = { available: false, complete: false };
        return;
      }

      const [rows, coverage] = await Promise.all([
        readApartmentRows(id, getApartmentIdsForCanonicalId(id), years) as Promise<TransactionRow[]>,
        includeCoverage ? getTransactionCoverageFromR2(lawdCode) : Promise.resolve(null),
      ]);
      const exactRows = rows.filter((row) => matchesApartmentIdentity(row, apartment, lawdCode));
      prices[requestId] = {
        sale: isRentalOnly ? null : selectLatestTrade(exactRows, "매매", targetAreaSqm, fromDate),
        jeonse: selectLatestTrade(exactRows, "전세", targetAreaSqm, fromDate),
        wolse: selectLatestTrade(exactRows, "월세", targetAreaSqm, fromDate),
      };
      if (includeCoverage && coverage) {
        const isComplete = (month: string, tradeType: string) => {
          const entry = coverage[month]?.[tradeType];
          return Boolean(entry?.completed_at && entry.total_count === entry.stored_count);
        };
        coverageById[requestId] = {
          available: months.some((month) =>
            isComplete(month, "매매") || isComplete(month, "전월세")
          ),
          complete: months.every((month) =>
            isComplete(month, "매매") && isComplete(month, "전월세")
          ),
        };
      }
    });

    return NextResponse.json({ prices, resolvedIds, coverage: coverageById }, {
      headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=120" },
    });
  } catch (error) {
    console.error("[API /api/transactions/marker-prices] R2 lookup failed:", error);
    return NextResponse.json({ error: "R2 실거래 마커 가격 조회에 실패했습니다." }, { status: 500 });
  }
}
