import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { refundVisit, syncVisitPayment } from "@/lib/fieldVisitPayment";
import { getFieldVisit, listFieldVisits, myVisit, saveFieldVisit } from "@/lib/fieldVisitStore";
import type { AdminVisit, FieldVisit } from "@/lib/fieldVisitTypes";
import { isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";

export const dynamic = "force-dynamic";
const adminVisit = (visit: FieldVisit): AdminVisit => ({ ...myVisit(visit), refund_note: visit.payment?.refund_note ?? null });

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!isR2TransactionArchiveConfigured()) return NextResponse.json({ visits: [] });
  return NextResponse.json({ visits: (await listFieldVisits()).map(adminVisit) }, { headers: { "Cache-Control": "no-store" } });
}

/** cancel: 취소하고 전액 환불 · refund: 환불 다시 시도 · sync: 토스 관리자에서 직접 환불한 결과 반영 · close: 환불 없이 마무리 */
export async function PATCH(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { id?: string; action?: string };
  const visit = await getFieldVisit(String(body.id || ""));
  if (!visit) return NextResponse.json({ error: "요청서를 찾지 못했습니다." }, { status: 404 });
  try {
    if (body.action === "sync") await syncVisitPayment(visit);
    else if (body.action === "close" && visit.payment?.refund === "needed") { visit.payment.refund = "none"; await saveFieldVisit(visit); }
    else if (body.action === "refund" && visit.payment?.refund === "needed") await refundVisit(visit, "운영자 환불");
    else if (body.action === "cancel" && (visit.status === "open" || visit.status === "accepted")) {
      visit.status = "canceled";
      await saveFieldVisit(visit);
      await refundVisit(visit, "운영자 취소");
    } else return NextResponse.json({ error: "지금은 할 수 없는 처리입니다. 화면을 새로 고쳐 주세요." }, { status: 409 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "처리하지 못했습니다." }, { status: 502 });
  }
  return NextResponse.json({ visit: adminVisit(visit) });
}
