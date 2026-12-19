import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { getSupportTicket, listSupportTickets, saveSupportTicket, supportStoreConfigured } from "@/lib/supportStore";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!supportStoreConfigured()) return NextResponse.json({ tickets: [], configured: false });
  const tickets = await listSupportTickets();
  return NextResponse.json({ tickets, configured: true }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  const body = await request.json().catch(() => ({})) as { id?: string; status?: string; adminNote?: string };
  const ticket = body.id ? await getSupportTicket(body.id) : null;
  if (!ticket) return NextResponse.json({ error: "문의를 찾지 못했습니다." }, { status: 404 });
  if (body.status !== "open" && body.status !== "done") return NextResponse.json({ error: "상태 값이 올바르지 않습니다." }, { status: 400 });
  ticket.status = body.status;
  ticket.doneAt = body.status === "done" ? new Date().toISOString() : null;
  if (typeof body.adminNote === "string") ticket.adminNote = body.adminNote.trim().slice(0, 1000) || null;
  await saveSupportTicket(ticket);
  return NextResponse.json({ ticket });
}
