import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Legacy Supabase transaction sync disabled; transaction data is read from R2 only. */
export async function GET() {
  return NextResponse.json({ success: false, disabled: true, source: "r2-only" }, { status: 410 });
}
