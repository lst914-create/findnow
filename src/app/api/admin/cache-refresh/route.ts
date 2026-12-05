import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Legacy Supabase cache refresh disabled. Refreshes must populate the R2 archive. */
export async function POST() {
  return NextResponse.json({ error: "Supabase cache refresh is disabled; use the R2 importer." }, { status: 410 });
}

export async function GET() {
  return NextResponse.json({ error: "Supabase transaction cache is disabled." }, { status: 410 });
}
