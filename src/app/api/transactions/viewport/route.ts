import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Legacy endpoint disabled. Transaction prices are served only from the R2 archive
 * through /api/transactions and /api/transactions/marker-prices.
 */
export async function POST() {
  return NextResponse.json({ priceMap: {}, detailsMap: {}, source: "r2-only" });
}
