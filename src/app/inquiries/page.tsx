"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PartnerInquiryModal from "@/components/PartnerInquiryModal";
import { forgetInquiry, refreshInquiries, useInquiries, type MyInquiry } from "@/lib/inquiryClient";

const day = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { year: "numeric", month: "numeric", day: "numeric" });

export default function InquiriesPage() {
  const { rows, loggedIn, loaded, failed } = useInquiries();
  const [open, setOpen] = useState<MyInquiry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { void refreshInquiries({ force: true }); }, []);

  const unsaved = loggedIn ? rows.filter((row) => !row.inAccount).length : 0;
  async function link() {
    setBusy(true);
    await refreshInquiries({ force: true, link: true });
    setBusy(false);
  }
  async function remove(row: MyInquiry) {
    if (!window.confirm("이 문의를 목록에서 지울까요? 지우면 대화를 다시 볼 수 없어요.")) return;
    setError("");
    try { await forgetInquiry(row); } catch (e) { setError(e instanceof Error ? e.message : "목록에서 지우지 못했습니다."); }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <Link href="/" className="text-sm text-slate-500">← 홈</Link>
        <h1 className="text-2xl font-black text-slate-900">내 문의함</h1>
        <p className="break-keep text-sm text-slate-500">
          중개사·로컬 파트너에게 보낸 문의와 답변을 이어 볼 수 있어요.
          {loaded && (loggedIn ? " 로그인하고 보낸 문의는 다른 기기에서도 보여요." : " 로그인하지 않고 보낸 문의는 보낸 브라우저에서만 보여요.")}
        </p>
        {unsaved > 0 && (
          <div className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-slate-700">
            <p className="min-w-0 flex-1 break-keep">이 브라우저에만 있는 문의가 {unsaved}건 있어요. 내가 보낸 문의라면 계정에 저장해 두세요.</p>
            <button type="button" disabled={busy} onClick={link} className="shrink-0 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busy ? "저장 중…" : "계정에 저장"}</button>
          </div>
        )}
        {(failed || error) && <p role="alert" className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-700">{error || "문의를 불러오지 못했습니다."} {failed && <button type="button" onClick={() => void refreshInquiries({ force: true })} className="font-bold underline">다시 불러오기</button>}</p>}
        {!loaded && <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">불러오는 중…</p>}
        {loaded && !failed && rows.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">아직 보낸 문의가 없습니다.</p>}
        {rows.map((row) => (
          <article key={row.threadId} className={`flex items-center justify-between gap-3 rounded-2xl border bg-white p-4 ${row.unread ? "border-blue-400" : "border-slate-200"}`}>
            <button type="button" onClick={() => setOpen(row)} className="min-w-0 flex-1 text-left">
              <p className="text-xs font-bold text-blue-600">{row.kind === "chat" ? "1:1 상담" : "주민 Q&A"} · {row.partnerName}</p>
              <p className="truncate font-bold text-slate-900">{row.subject}</p>
              <p className="text-xs text-slate-500">
                {day(row.createdAt)} · {row.unread ? <b className="text-rose-600">새 답변 {row.unread}개</b> : row.closed ? "상담 종료" : row.answered ? "답변 있음" : "답변 기다리는 중"}
              </p>
            </button>
            <button type="button" onClick={() => void remove(row)} aria-label={`${row.subject} 문의 지우기`} className="shrink-0 p-2 text-xs text-slate-400 underline">지우기</button>
          </article>
        ))}
      </div>
      {open && <PartnerInquiryModal key={open.threadId} open kind={open.kind} partnerId={open.partnerId} partnerName={open.partnerName} existing={open} onClose={() => { setOpen(null); void refreshInquiries({ force: true }); }} />}
    </div>
  );
}
