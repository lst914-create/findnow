import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { getFieldVisit, listFieldVisits, myVisit, saveFieldVisit } from "@/lib/fieldVisitStore";
import { isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!isR2TransactionArchiveConfigured()) return NextResponse.json({ visits: [] });
  return NextResponse.json({ visits: (await listFieldVisits()).map(myVisit) }, { headers: { "Cache-Control": "no-store" } });
}

/** 장난·부적절한 요청을 운영자가 취소한다. */
export async function PATCH(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { id?: string };
  const visit = await getFieldVisit(String(body.id || ""));
  if (!visit) return NextResponse.json({ error: "요청서를 찾지 못했습니다." }, { status: 404 });
  visit.status = "canceled";
  await saveFieldVisit(visit);
  return NextResponse.json({ visit: myVisit(visit) });
}
