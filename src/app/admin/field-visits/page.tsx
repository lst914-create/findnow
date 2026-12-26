"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { VISIT_STATUS, type MyVisit } from "@/lib/fieldVisitTypes";

export default function AdminFieldVisitsPage() {
  const [visits, setVisits] = useState<MyVisit[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/admin/field-visits", { cache: "no-store" }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { visits?: MyVisit[]; error?: string } | null;
    if (response?.ok && data?.visits) { setVisits(data.visits); setError(""); } else setError(data?.error || "임장 요청을 불러오지 못했습니다.");
  }, []);
  useEffect(() => { const first = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(first); }, [load]);

  async function cancel(visit: MyVisit) {
    if (!window.confirm(`'${visit.target}' 요청을 취소할까요?`)) return;
    const response = await fetch("/api/admin/field-visits", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: visit.id }) }).catch(() => null);
    if (!response?.ok) { setError("취소하지 못했습니다."); return; }
    await load();
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex items-center justify-between gap-3"><h1 className="text-3xl font-black">임장 요청</h1><Link href="/admin" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold">← 관리자 홈</Link></header>
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}{error.includes("인증") && <Link href="/admin" className="ml-2 underline">관리자 로그인</Link>}</p>}
        {!visits && !error && <p className="text-sm text-slate-500">불러오는 중…</p>}
        {visits?.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">아직 들어온 임장 요청이 없습니다.</p>}
        {visits?.map((v) => (
          <article key={v.id} className="rounded-2xl border border-slate-200 bg-white p-5 text-sm">
            <p className="text-xs font-bold text-blue-700">{VISIT_STATUS[v.status]} · {v.kind} · {v.region} · {v.created_at.slice(0, 10)}{v.partner_name ? ` · ${v.partner_name}` : ""}</p>
            <h2 className="mt-1 text-base font-extrabold">{v.target}</h2>
            <p className="mt-1 whitespace-pre-wrap leading-6">{v.detail}</p>
            <p className="mt-2 text-xs text-slate-600">{v.name} · {v.contact}</p>
            {(v.status === "open" || v.status === "accepted") && <button type="button" onClick={() => cancel(v)} className="mt-3 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold">요청 취소</button>}
          </article>
        ))}
      </div>
    </main>
  );
}
