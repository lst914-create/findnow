"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PartnerInquiryModal from "@/components/PartnerInquiryModal";
import { forgetInquiry, savedInquiries, type SavedInquiry } from "@/lib/inquiryClient";

type Status = { status: string; answered: boolean; unread: number };

export default function InquiriesPage() {
  const [rows, setRows] = useState<SavedInquiry[]>([]);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [open, setOpen] = useState<SavedInquiry | null>(null);
  useEffect(() => {
    const list = savedInquiries();
    const timer = window.setTimeout(() => setRows(list), 0);
    for (const row of list) {
      fetch(`/api/partner-threads?partnerId=${row.partnerId}&threadId=${row.threadId}`, { headers: { "x-visitor-key": row.key }, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => { if (data?.thread) setStatus((old) => ({ ...old, [row.threadId]: { status: data.thread.status, answered: data.thread.messages.some((m: { from: string }) => m.from === "partner"), unread: data.thread.visitor_unread } })); })
        .catch(() => undefined);
    }
    return () => window.clearTimeout(timer);
  }, [open]);
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <Link href="/" className="text-sm text-slate-500">← 홈</Link>
        <h1 className="text-2xl font-black text-slate-900">내 문의함</h1>
        <p className="text-sm text-slate-500">중개사 1:1 상담과 로컬 파트너 Q&A를 이 브라우저에서 이어 볼 수 있습니다.</p>
        {rows.length === 0 && <p className="rounded-2xl border bg-white p-6 text-sm text-slate-500">아직 보낸 문의가 없습니다.</p>}
        {rows.map((row) => {
          const s = status[row.threadId];
          return (
            <article key={row.threadId} className="flex items-center justify-between gap-3 rounded-2xl border bg-white p-4">
              <button type="button" onClick={() => setOpen(row)} className="min-w-0 flex-1 text-left">
                <p className="text-xs font-bold text-blue-600">{row.kind === "chat" ? "1:1 상담" : "주민 Q&A"} · {row.partnerName}</p>
                <p className="truncate font-bold text-slate-900">{row.subject}</p>
                <p className="text-xs text-slate-500">{row.createdAt.slice(0, 10)} · {s ? (s.status === "closed" ? "종료" : s.answered ? "답변 있음" : "답변 대기") : "확인 중"}{s?.unread ? ` · 새 답변 ${s.unread}` : ""}</p>
              </button>
              <button type="button" onClick={() => { forgetInquiry(row.threadId); setRows(savedInquiries()); }} className="text-xs text-slate-400 underline">목록에서 삭제</button>
            </article>
          );
        })}
      </div>
      {open && <PartnerInquiryModal open kind={open.kind} partnerId={open.partnerId} partnerName={open.partnerName} existing={open} onClose={() => setOpen(null)} />}
    </main>
  );
}
