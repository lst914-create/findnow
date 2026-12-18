"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PLAN_PRICES, type PaidPlan } from "@/lib/entitlements";

type Payment = { id: string; kind: "payment" | "refund"; amount: number; method: string; paid_at: string; period_end: string | null; memo: string };
type Member = {
  id: string; plan: PaidPlan; cycle: "monthly" | "yearly"; name: string; email: string; phone: string; partner_id: string | null;
  status: "pending" | "active" | "grace" | "expired" | "canceled" | "suspended"; period_start: string | null; period_end: string | null;
  days_left: number | null; auto_renew: boolean; renewal_requested_at: string | null; amount_due: number; payments: Payment[]; memo: string; created_at: string;
};
type Summary = { pending: number; active: number; grace: number; expiringIn7Days: number; renewalRequests: number; revenueThisMonth: number };

const STATUS: Record<Member["status"], [string, string]> = {
  pending: ["결제 대기", "bg-amber-100 text-amber-800"], active: ["이용 중", "bg-emerald-100 text-emerald-800"],
  grace: ["유예(만료 3일 이내)", "bg-orange-100 text-orange-800"], expired: ["만료", "bg-slate-200 text-slate-700"],
  canceled: ["해지", "bg-slate-200 text-slate-700"], suspended: ["정지", "bg-rose-100 text-rose-800"],
};
const FILTERS = ["todo", "all", "pending", "active", "grace", "expired"] as const;
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "-");

export default function AdminMembersPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("todo");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/members", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "회원 목록을 불러오지 못했습니다.");
    return data as { members: Member[]; summary: Summary };
  }, []);
  const reload = useCallback(async () => { const data = await load(); setMembers(data.members); setSummary(data.summary); }, [load]);
  useEffect(() => {
    let alive = true;
    load()
      .then((data) => { if (alive) { setMembers(data.members); setSummary(data.summary); } })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : "로그인이 필요합니다."); })
      .finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [load]);

  async function act(id: string, body: Record<string, unknown>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(id); setError("");
    try {
      let response = await fetch("/api/admin/members", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) });
      let data = await response.json();
      if (response.status === 409 && window.confirm(`${data.error}\n그래도 기록할까요?`)) {
        response = await fetch("/api/admin/members", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body, allowAmountMismatch: true }) });
        data = await response.json();
      }
      if (!response.ok) throw new Error(data.error || "저장하지 못했습니다.");
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "저장하지 못했습니다."); }
    finally { setBusy(""); }
  }

  const rows = useMemo(() => members.filter((m) => {
    if (query && !`${m.name} ${m.email} ${m.phone} ${m.id}`.toLowerCase().includes(query.toLowerCase())) return false;
    if (filter === "all") return true;
    if (filter === "todo") return m.status === "pending" || m.status === "grace" || Boolean(m.renewal_requested_at) || (m.status === "active" && (m.days_left ?? 99) <= 7);
    return m.status === filter;
  }), [members, filter, query]);

  if (!ready) return <main className="p-8 text-slate-600">관리자 인증 확인 중…</main>;
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-blue-700">유료 회원 관리</p>
            <h1 className="text-3xl font-black">멤버십 결제·기간 관리</h1>
            <p className="mt-2 text-sm text-slate-600">입금(결제)을 확인하면 &lsquo;결제 확인&rsquo;을 눌러 기간을 시작·연장하세요. 기능 권한과 파트너 노출은 이 기간을 그대로 따릅니다.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/admin/partners" className="rounded-xl border bg-white px-4 py-2 font-bold">파트너 검수</Link>
            <Link href="/admin" className="rounded-xl border bg-white px-4 py-2 font-bold">운영 현황</Link>
          </div>
        </header>
        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}{error.includes("인증") && <Link className="ml-2 underline" href="/admin">관리자 로그인</Link>}</div>}

        {summary && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            {[["결제 대기", summary.pending], ["이용 중", summary.active], ["만료 7일 이내", summary.expiringIn7Days], ["유예", summary.grace], ["연장 요청", summary.renewalRequests], ["이번 달 수납", `₩${summary.revenueThisMonth.toLocaleString()}`]].map(([label, value]) => (
              <div key={String(label)} className="rounded-2xl border bg-white p-4"><p className="text-xs font-bold text-slate-500">{label}</p><p className="mt-1 text-2xl font-black">{value}</p></div>
            ))}
          </section>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1.5 text-sm font-bold ${filter === f ? "bg-slate-900 text-white" : "border bg-white"}`}>
              {{ todo: "처리할 일", all: "전체", pending: "결제 대기", active: "이용 중", grace: "유예", expired: "만료" }[f]}
            </button>
          ))}
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름·이메일·연락처·ID 검색" className="ml-auto rounded-xl border px-3 py-2 text-sm" />
        </div>

        <section className="space-y-3">
          {rows.length === 0 && <p className="rounded-2xl border bg-white p-6 text-sm text-slate-500">해당하는 회원이 없습니다.</p>}
          {rows.map((m) => <MemberRow key={m.id} member={m} busy={busy === m.id} act={act} />)}
        </section>
      </div>
    </main>
  );
}

function MemberRow({ member: m, busy, act }: { member: Member; busy: boolean; act: (id: string, body: Record<string, unknown>, confirmText?: string) => Promise<void> }) {
  const [cycle, setCycle] = useState(m.cycle);
  const [amount, setAmount] = useState(String(PLAN_PRICES[m.plan][m.cycle]));
  const [method, setMethod] = useState("계좌이체");
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [memo, setMemo] = useState("");
  const [label, tone] = STATUS[m.status];
  const field = "rounded-lg border px-2 py-1.5 text-sm";
  return (
    <article className="rounded-2xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-1 text-xs font-bold ${tone}`}>{label}</span>
            <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-bold text-blue-700">{PLAN_PRICES[m.plan].label} · {m.cycle === "yearly" ? "연간" : "월간"}</span>
            {m.renewal_requested_at && <span className="rounded-full bg-violet-100 px-2 py-1 text-xs font-bold text-violet-800">연장 요청 {day(m.renewal_requested_at)}</span>}
            {!m.auto_renew && <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600">연장 안내 중지</span>}
          </div>
          <h3 className="mt-2 text-lg font-black">{m.name}</h3>
          <p className="text-sm text-slate-600">{m.email} · {m.phone} · 신청 {day(m.created_at)}</p>
          <p className="text-sm text-slate-600">기간 {day(m.period_start)} ~ {day(m.period_end)}{m.days_left !== null && m.days_left >= 0 ? ` (D-${m.days_left})` : ""}
            {m.partner_id && <> · 파트너 <Link className="underline" href="/admin/partners">{m.partner_id.slice(0, 8)}</Link></>}</p>
          <p className="break-all text-xs text-slate-400">입금자명 확인용: {m.name}{m.id.slice(0, 4)} · ID {m.id}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {m.status !== "suspended"
            ? <button disabled={busy} onClick={() => act(m.id, { action: "suspend", memo }, "이용을 즉시 정지할까요? (기능·파트너 노출이 닫힙니다)")} className="rounded-lg border px-3 py-1.5 text-xs font-bold text-rose-700">정지</button>
            : <button disabled={busy} onClick={() => act(m.id, { action: "reopen", memo })} className="rounded-lg border px-3 py-1.5 text-xs font-bold">정지 해제</button>}
          {(m.status === "active" || m.status === "grace") && <button disabled={busy} onClick={() => act(m.id, { action: "cancel", memo }, "해지 처리할까요? 남은 기간까지는 이용할 수 있습니다.")} className="rounded-lg border px-3 py-1.5 text-xs font-bold">해지</button>}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3">
        <label className="text-xs font-bold text-slate-500">주기<br />
          <select className={field} value={cycle} onChange={(e) => { const c = e.target.value as Member["cycle"]; setCycle(c); setAmount(String(PLAN_PRICES[m.plan][c])); }}>
            <option value="yearly">연간</option><option value="monthly">월간</option>
          </select></label>
        <label className="text-xs font-bold text-slate-500">금액<br /><input className={`${field} w-28`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} /></label>
        <label className="text-xs font-bold text-slate-500">방법<br />
          <select className={field} value={method} onChange={(e) => setMethod(e.target.value)}>
            {["계좌이체", "카드(수기)", "현금", "기타"].map((v) => <option key={v}>{v}</option>)}
          </select></label>
        <label className="text-xs font-bold text-slate-500">결제일<br /><input type="date" className={field} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></label>
        <label className="min-w-40 flex-1 text-xs font-bold text-slate-500">메모<br /><input className={`${field} w-full`} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="입금자명, 영수증 번호 등" /></label>
        <button disabled={busy} onClick={() => act(m.id, { action: "record_payment", cycle, amount: Number(amount), method, paidAt, memo })} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-black text-white">
          {m.period_end ? "결제 확인 · 기간 연장" : "결제 확인 · 이용 시작"}
        </button>
        {m.payments.some((p) => p.kind === "payment") && (
          <button disabled={busy} onClick={() => {
            const value = window.prompt("환불 금액(원)", amount); if (!value) return;
            const endNow = window.confirm("이용 기간도 지금 종료할까요? (취소 = 금액만 기록)");
            void act(m.id, { action: "refund", amount: Number(value.replace(/\D/g, "")), method, memo, endNow });
          }} className="rounded-lg border px-3 py-2 text-xs font-bold text-rose-700">환불 기록</button>
        )}
      </div>

      {(m.payments.length > 0 || m.memo) && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs font-bold text-slate-500">결제 내역 {m.payments.length}건 · 메모</summary>
          <ul className="mt-2 space-y-1 text-xs text-slate-600">
            {m.payments.map((p) => <li key={p.id}>{day(p.paid_at)} · {p.kind === "refund" ? "환불" : "결제"} ₩{Math.abs(p.amount).toLocaleString()} · {p.method}{p.period_end ? ` · ~${day(p.period_end)}` : ""}{p.memo ? ` · ${p.memo}` : ""}</li>)}
          </ul>
          {m.memo && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{m.memo}</pre>}
        </details>
      )}
    </article>
  );
}
