"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SUPPORT_FAQ } from "@/data/supportFaq";
import type { SupportTicket } from "@/lib/supportStore";

const FAQ_QUESTION = new Map(SUPPORT_FAQ.map((f) => [f.id, f.question]));
const dateFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

type Filter = "open" | "done" | "all";

function contactHref(contact: string) {
  if (contact.includes("@")) return `mailto:${contact}`;
  const digits = contact.replace(/[^0-9+]/g, "");
  return digits.length >= 9 ? `tel:${digits}` : null;
}

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [filter, setFilter] = useState<Filter>("open");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("");

  const fetchTickets = useCallback(async (): Promise<SupportTicket[]> => {
    const response = await fetch("/api/admin/support", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "고객센터 문의를 불러오지 못했습니다.");
    return data.tickets || [];
  }, []);
  const load = useCallback(async () => setTickets(await fetchTickets()), [fetchTickets]);

  useEffect(() => {
    fetchTickets()
      .then((rows) => setTickets(rows))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "로그인이 필요합니다."))
      .finally(() => setReady(true));
  }, [fetchTickets]);

  async function update(ticket: SupportTicket, status: "open" | "done") {
    setBusy(ticket.id); setError("");
    try {
      const adminNote = notes[ticket.id] ?? ticket.adminNote ?? "";
      const response = await fetch("/api/admin/support", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: ticket.id, status, adminNote }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "저장하지 못했습니다.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setBusy("");
    }
  }

  const counts = useMemo(() => ({ open: tickets.filter((t) => t.status === "open").length, done: tickets.filter((t) => t.status === "done").length, all: tickets.length }), [tickets]);
  const visible = tickets.filter((t) => filter === "all" || t.status === filter);

  // 챗봇 답을 보고도 운영자 문의로 넘어온 질문 — 답변을 보강할 후보
  const weakAnswers = useMemo(() => {
    const tally = new Map<string, number>();
    tickets.forEach((t) => t.faqShown.forEach((id) => tally.set(id, (tally.get(id) || 0) + 1)));
    return [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [tickets]);

  if (!ready) return <main className="p-8 text-slate-600">관리자 인증 확인 중…</main>;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-blue-700">고객센터</p>
            <h1 className="text-3xl font-black">챗봇이 넘긴 문의</h1>
            <p className="mt-1 text-sm text-slate-500">자동 안내로 해결되지 않아 운영자에게 남긴 문의입니다.</p>
          </div>
          <Link href="/admin" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold">← 관리자 홈</Link>
        </header>

        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}{error.includes("인증") && <Link className="ml-2 underline" href="/admin">관리자 로그인</Link>}</div>}

        <div className="flex flex-wrap gap-2">
          {([["open", "답변 대기"], ["done", "처리 완료"], ["all", "전체"]] as [Filter, string][]).map(([key, label]) => (
            <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key}
              className={`rounded-xl px-4 py-2 text-sm font-bold ${filter === key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
              {label} {counts[key]}
            </button>
          ))}
        </div>

        {weakAnswers.length > 0 && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="text-sm font-black text-amber-900">답을 보고도 문의로 넘어온 질문</h2>
            <p className="mt-0.5 text-xs text-amber-800">자주 나오는 항목은 src/data/supportFaq.ts의 답변을 보강하면 문의가 줄어듭니다.</p>
            <ul className="mt-2 space-y-1 text-sm text-amber-950">
              {weakAnswers.map(([id, n]) => <li key={id}>• {FAQ_QUESTION.get(id) || id} <b>{n}건</b></li>)}
            </ul>
          </section>
        )}

        <section className="space-y-3">
          {visible.length ? visible.map((t) => {
            const href = t.contact ? contactHref(t.contact) : null;
            return (
              <article key={t.id} className={`rounded-2xl border bg-white p-5 ${t.status === "open" ? "border-rose-200" : "border-slate-200 opacity-80"}`}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2.5 py-1 font-bold ${t.status === "open" ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>{t.status === "open" ? "답변 대기" : "처리 완료"}</span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700">{t.topic}</span>
                  <span className="text-slate-500">{dateFormat.format(new Date(t.createdAt))}</span>
                  <span className="font-mono text-slate-400">{t.id}</span>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{t.message}</p>
                <dl className="mt-3 grid gap-1 text-xs text-slate-600 sm:grid-cols-2">
                  <div><dt className="inline font-semibold">회신 연락처: </dt><dd className="inline">{t.contact ? (href ? <a className="text-blue-700 underline" href={href}>{t.contact}</a> : t.contact) : <span className="text-slate-400">없음 (회신 불가)</span>}</dd></div>
                  <div><dt className="inline font-semibold">남긴 페이지: </dt><dd className="inline">{t.page ? <a className="text-blue-700 underline" href={t.page} target="_blank" rel="noreferrer">{t.page}</a> : "-"}</dd></div>
                  {t.faqShown.length > 0 && <div className="sm:col-span-2"><dt className="inline font-semibold">챗봇이 먼저 보여준 답: </dt><dd className="inline">{t.faqShown.map((id) => FAQ_QUESTION.get(id) || id).join(" / ")}</dd></div>}
                  {t.doneAt && <div><dt className="inline font-semibold">처리 시각: </dt><dd className="inline">{dateFormat.format(new Date(t.doneAt))}</dd></div>}
                </dl>
                <label className="mt-3 block text-xs font-semibold text-slate-600">운영 메모 (방문자에게 보이지 않음)
                  <textarea rows={2} maxLength={1000} value={notes[t.id] ?? t.adminNote ?? ""} onChange={(e) => setNotes({ ...notes, [t.id]: e.target.value })}
                    className="mt-1 w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="예: 3/2 이메일로 회신, 입금 확인 처리" />
                </label>
                <div className="mt-3 flex justify-end gap-2">
                  {t.status === "open"
                    ? <button disabled={busy === t.id} onClick={() => update(t, "done")} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">처리 완료</button>
                    : <button disabled={busy === t.id} onClick={() => update(t, "open")} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold disabled:opacity-50">다시 열기</button>}
                </div>
              </article>
            );
          }) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">{filter === "open" ? "답변을 기다리는 문의가 없습니다." : "문의가 없습니다."}</p>}
        </section>
      </div>
    </main>
  );
}
