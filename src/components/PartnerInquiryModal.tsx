"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { getStoredUser, isRealAccount } from "@/lib/authStore";
import { findOngoing, markInquiryRead, refreshInquiries, rememberInquiry, savedInquiries, type SavedInquiry } from "@/lib/inquiryClient";

type Message = { id: string; from: "visitor" | "partner"; body: string; at: string };
type Thread = { id: string; partner_id: string; kind: "chat" | "qna"; subject: string; status: string; messages: Message[] };
type Props = {
  open: boolean; onClose: () => void; kind: "chat" | "qna"; partnerId: string; partnerName: string;
  context?: { apartmentId?: string; renewalId?: string; postId?: string; label?: string };
  existing?: SavedInquiry | null;
};

const time = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** 중개사 1:1 안심 채팅 / 로컬 파트너 주민 Q&A. 연락처는 해당 파트너에게만 전달된다. */
export default function PartnerInquiryModal({ open, onClose, kind, partnerId, partnerName, context, existing }: Props) {
  const [session, setSession] = useState<SavedInquiry | null>(existing || null);
  const [looking, setLooking] = useState(!existing); // 이 파트너와 하던 대화를 찾는 중
  const [thread, setThread] = useState<Thread | null>(null);
  const [form, setForm] = useState({ name: "", contact: "", body: "", isPublic: true });
  const [agree, setAgree] = useState(false);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async (s: SavedInquiry) => {
    const response = await fetch(`/api/partner-threads?partnerId=${s.partnerId}&threadId=${s.threadId}`, { headers: { "x-visitor-key": s.key }, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "대화를 불러오지 못했습니다.");
    setThread(data.thread); setError(""); markInquiryRead(s.threadId);
  }, []);

  // 전에 상담하던 파트너면 새 신청서 대신 그 대화를 연다 (끝난 상담은 빼고).
  useEffect(() => {
    if (!open || !looking) return;
    let alive = true;
    const known = savedInquiries().some((row) => row.partnerId === partnerId) || isRealAccount(getStoredUser());
    void (known ? refreshInquiries({ force: true }) : Promise.resolve(null)).then((result) => {
      if (!alive) return;
      if (result && !result.failed) setSession(findOngoing(result.rows, partnerId, kind, context?.label));
      setLooking(false);
    });
    return () => { alive = false; };
  }, [open, looking, partnerId, kind, context?.label]);

  useEffect(() => {
    if (!open || !session) return;
    let alive = true;
    const tick = () => load(session).catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : "대화를 불러오지 못했습니다."); });
    void tick();
    const timer = window.setInterval(tick, 15000); // 답변 확인 (창이 열려 있는 동안)
    return () => { alive = false; window.clearInterval(timer); };
  }, [open, session, load]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [thread?.messages.length]);
  if (!open) return null;

  async function start(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/partner-threads", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, partnerId, name: form.name, contact: form.contact, body: form.body, subject: context?.label, context, agree, public: form.isPublic }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "문의를 보내지 못했습니다.");
      const saved: SavedInquiry = { partnerId, threadId: data.thread.id, key: data.visitorKey, partnerName, subject: data.thread.subject, kind, createdAt: data.thread.created_at };
      rememberInquiry(saved); setSession(saved); setThread(data.thread); void refreshInquiries({ force: true });
    } catch (e) { setError(e instanceof Error ? e.message : "문의를 보내지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function send(event: FormEvent) {
    event.preventDefault(); if (!session || !reply.trim()) return; setBusy(true); setError("");
    try {
      const response = await fetch("/api/partner-threads", { method: "PATCH", headers: { "Content-Type": "application/json", "x-visitor-key": session.key },
        body: JSON.stringify({ partnerId: session.partnerId, threadId: session.threadId, body: reply }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "보내지 못했습니다.");
      setThread(data.thread); setReply("");
    } catch (e) { setError(e instanceof Error ? e.message : "보내지 못했습니다."); }
    finally { setBusy(false); }
  }

  const startNew = () => { setSession(null); setThread(null); setError(""); setReply(""); };
  const otherSubject = !existing && thread && context?.label && thread.subject !== context.label ? thread.subject : "";
  const input = "w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm";
  const title = kind === "chat" ? "1:1 안심 채팅 상담" : "주민 Q&A";
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <p className="text-xs font-bold text-blue-600">{title}</p>
            <h2 className="text-lg font-black text-slate-900">{partnerName}</h2>
            {(thread?.subject || context?.label) && <p className="text-xs text-slate-500">{thread?.subject || context?.label}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm" aria-label="닫기">✕</button>
        </div>

        {session && thread ? (
          <>
            {otherSubject && (
              <div className="flex items-center gap-2 border-b border-blue-100 bg-blue-50 px-4 py-2 text-xs text-slate-700">
                <span className="min-w-0 flex-1 break-keep">전에 나눈 대화예요. 지금 보는 <b>{context?.label}</b>은(는) 새로 문의할 수도 있어요.</span>
                <button type="button" onClick={startNew} className="shrink-0 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 font-bold text-blue-700">새 문의</button>
              </div>
            )}
            <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50 p-4">
              {thread.messages.map((m) => (
                <div key={m.id} className={`flex ${m.from === "visitor" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.from === "visitor" ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-800"}`}>
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    <p className={`mt-1 text-[10px] ${m.from === "visitor" ? "text-blue-100" : "text-slate-400"}`}>{m.from === "partner" ? `${partnerName} · ` : ""}{time(m.at)}</p>
                  </div>
                </div>
              ))}
              {!thread.messages.some((m) => m.from === "partner") && <p className="text-center text-xs text-slate-400">답변이 늦어도 괜찮아요. 홈 메뉴의 <Link href="/inquiries" className="font-bold underline">내 문의함</Link>에서 언제든 이어 볼 수 있고, 답변이 오면 사이트에 들어왔을 때 알려 드려요.</p>}
              <div ref={bottom} />
            </div>
            {thread.status === "closed" ? <div className="p-4 text-center text-sm text-slate-500">상담이 종료됐습니다.<button type="button" onClick={startNew} className="ml-2 font-bold text-blue-700 underline">새로 문의하기</button></div> : (
              <form onSubmit={send} className="flex gap-2 border-t border-slate-200 p-3">
                <input className={input} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="메시지 입력" maxLength={2000} />
                <button disabled={busy || !reply.trim()} className="shrink-0 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-50">보내기</button>
              </form>
            )}
          </>
        ) : session || looking ? (error ? null : <p className="p-6 text-sm text-slate-500">대화를 불러오는 중…</p>) : (
          <form onSubmit={start} className="space-y-3 overflow-y-auto p-5 text-sm">
            <input className={input} placeholder="이름 또는 닉네임" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={30} required />
            <input className={input} placeholder={kind === "chat" ? "연락처 (전화 또는 이메일, 중개사에게만 전달)" : "연락처 (선택)"} value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} maxLength={60} required={kind === "chat"} />
            <textarea className={`${input} min-h-28`} placeholder={kind === "chat" ? "궁금한 매물·조건을 적어 주세요" : "동네 주민으로서 궁금한 점을 질문해 주세요"} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={2000} required />
            {kind === "qna" && (
              <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={form.isPublic} onChange={(e) => setForm({ ...form, isPublic: e.target.checked })} /> 답변이 달리면 다른 주민도 볼 수 있게 공개 (이름은 가려집니다)</label>
            )}
            <label className="flex items-start gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
              <span>입력한 이름·연락처·내용을 상담 목적으로 {partnerName}에 전달하는 데 동의합니다. 연락처는 사이트에 공개되지 않습니다.</span>
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-rose-700">{error}</p>}
            <button disabled={busy || !agree} className="w-full rounded-xl bg-blue-600 py-3 font-black text-white disabled:opacity-50">{busy ? "보내는 중…" : "문의 보내기"}</button>
          </form>
        )}
        {error && session && <p role="alert" className="px-4 pb-3 text-xs text-rose-600">{error}</p>}
      </div>
    </div>
  );
}
