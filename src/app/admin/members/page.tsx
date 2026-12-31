"use client";

import { AdminHeader } from "@/components/admin/AdminShell";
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
type Account = { id: string; name: string; email: string; provider: string; created_at: string; last_login_at: string; member: { id: string; test?: boolean; plan: PaidPlan; status: Member["status"]; period_end: string | null } | null };
type PartnerOption = { id: string; role: "realtor" | "business"; display_name: string; email: string; status: string };

const GRANT_PLANS: { plan: PaidPlan; label: string; tone: string }[] = [
  { plan: "premium", label: "유료 회원 (PRO)", tone: "bg-amber-50 text-amber-800 border-amber-200" },
  { plan: "realtor", label: "공인중개사 회원", tone: "bg-blue-50 text-blue-800 border-blue-200" },
  { plan: "business", label: "학원·식당 회원", tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
];
const GRANT_MONTHS: [number, string][] = [[1, "1개월"], [3, "3개월"], [6, "6개월"], [12, "1년"], [24, "2년"], [120, "기간 제한 없음(10년)"]];
const PROVIDER_LABEL: Record<string, string> = { kakao: "카카오", naver: "네이버", email: "이메일" };

const STATUS: Record<Member["status"], [string, string]> = {
  pending: ["결제 대기", "bg-amber-100 text-amber-800"], active: ["이용 중", "bg-emerald-100 text-emerald-800"],
  grace: ["유예(만료 3일 이내)", "bg-orange-100 text-orange-800"], expired: ["만료", "bg-slate-200 text-slate-700"],
  canceled: ["해지", "bg-slate-200 text-slate-700"], suspended: ["정지", "bg-rose-100 text-rose-800"],
};
const FILTERS = ["todo", "all", "pending", "active", "grace", "expired"] as const;
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "-");

export default function AdminMembersPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [partners, setPartners] = useState<PartnerOption[]>([]);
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
    return data as { members: Member[]; summary: Summary; accounts: Account[]; partners: PartnerOption[] };
  }, []);
  const apply = useCallback((data: { members: Member[]; summary: Summary; accounts: Account[]; partners: PartnerOption[] }) => {
    setMembers(data.members); setSummary(data.summary); setAccounts(data.accounts || []); setPartners(data.partners || []);
  }, []);
  const reload = useCallback(async () => { apply(await load()); }, [load, apply]);
  useEffect(() => {
    let alive = true;
    load()
      .then((data) => { if (alive) apply(data); })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : "로그인이 필요합니다."); })
      .finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [load, apply]);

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
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <AdminHeader title="회원·결제" desc="결제를 확인하면 기간이 시작되고, 기능과 파트너 노출은 그 기간을 따릅니다." />
        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}{error.includes("인증") && <Link className="ml-2 underline" href="/admin">관리자 로그인</Link>}</div>}

        {summary && (
          <section data-flat className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {([["결제 대기", summary.pending, "pending"], ["이용 중", summary.active, "active"], ["7일 안 만료", summary.expiringIn7Days, "todo"], ["유예", summary.grace, "grace"], ["연장 요청", summary.renewalRequests, "todo"]] as const).map(([label, value, to]) => (
              <button key={label} type="button" onClick={() => setFilter(to)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-slate-400"><span className="block text-xs font-semibold text-slate-600">{label}</span><span className="block text-xl font-black tabular-nums">{value}</span></button>
            ))}
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2"><p className="text-xs font-semibold text-slate-600">이번 달 수납</p><p className="whitespace-nowrap text-base font-black leading-7 tabular-nums">{summary.revenueThisMonth.toLocaleString()}원</p></div>
          </section>
        )}

        {!error && <GrantPanel accounts={accounts} partners={partners} onDone={reload} />}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div data-flat className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className={`h-9 shrink-0 rounded-full px-3 text-sm font-semibold ${filter === f ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
                {{ todo: "처리할 일", all: "전체", pending: "결제 대기", active: "이용 중", grace: "유예", expired: "만료" }[f]}
              </button>
            ))}
          </div>
          <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="회원 검색" placeholder="이름·이메일·연락처 검색" className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:ml-auto sm:w-64 sm:text-sm" />
        </div>

        <section className="space-y-3">
          {rows.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{filter === "todo" && !query ? "지금 처리할 회원이 없습니다." : "해당하는 회원이 없습니다."}</p>}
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
  const [compMonths, setCompMonths] = useState(1);
  const [label, tone] = STATUS[m.status];
  const field = "rounded-lg border px-2 py-1.5 text-sm";
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-1 text-xs font-bold ${tone}`}>{label}</span>
            <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-bold text-blue-700">{PLAN_PRICES[m.plan].label} · {m.cycle === "yearly" ? "연간" : "월간"}</span>
            {m.renewal_requested_at && <span className="rounded-full bg-violet-100 px-2 py-1 text-xs font-bold text-violet-800">연장 요청 {day(m.renewal_requested_at)}</span>}
            {!m.auto_renew && <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600">연장 안내 중지</span>}
          </div>
          <h3 className="mt-1.5 text-base font-black">{m.name}</h3>
          <p className="break-all text-sm text-slate-600">{[m.email, m.phone].filter(Boolean).join(" · ")}</p>
          <p className="text-sm text-slate-600">기간 {day(m.period_start)} ~ {day(m.period_end)}{m.days_left !== null && m.days_left >= 0 ? ` (D-${m.days_left})` : ""}
            {m.partner_id && <> · 파트너 <Link className="underline" href="/admin/partners">{m.partner_id.slice(0, 8)}</Link></>}</p>
          <p className="text-xs text-slate-500">신청 {day(m.created_at)} · 입금자명 {m.name}{m.id.slice(0, 4)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {m.status !== "suspended"
            ? <button disabled={busy} onClick={() => act(m.id, { action: "suspend", memo }, "이용을 즉시 정지할까요? (기능·파트너 노출이 닫힙니다)")} className="rounded-lg border px-3 py-1.5 text-xs font-bold text-rose-700">정지</button>
            : <button disabled={busy} onClick={() => act(m.id, { action: "reopen", memo })} className="rounded-lg border px-3 py-1.5 text-xs font-bold">정지 해제</button>}
          {(m.status === "active" || m.status === "grace") && <button disabled={busy} onClick={() => act(m.id, { action: "cancel", memo }, "해지 처리할까요? 남은 기간까지는 이용할 수 있습니다.")} className="rounded-lg border px-3 py-1.5 text-xs font-bold">해지</button>}
          {(m.status === "active" || m.status === "grace") && <button disabled={busy} onClick={() => act(m.id, { action: "end_now", memo }, "지금 바로 이용을 끝낼까요? 기능과 파트너 노출이 즉시 닫힙니다.")} className="rounded-lg border px-3 py-1.5 text-xs font-bold text-rose-700">지금 종료</button>}
        </div>
      </div>

      <details open={m.status === "pending" || Boolean(m.renewal_requested_at)} className="mt-3 border-t border-slate-100 pt-2">
      <summary className="cursor-pointer py-1 text-sm font-bold text-blue-700">결제 확인 · 기간 바꾸기</summary>
      <div className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3">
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
        <span className="mx-1 hidden h-8 w-px bg-slate-200 sm:block" />
        <label className="text-xs font-bold text-slate-500">무료 기간<br />
          <select className={field} value={compMonths} onChange={(e) => setCompMonths(Number(e.target.value))}>
            {GRANT_MONTHS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></label>
        <button disabled={busy} onClick={() => act(m.id, { action: "comp", months: compMonths, memo }, `${m.name}님에게 ${PLAN_PRICES[m.plan].label} 권한을 결제 없이 ${GRANT_MONTHS.find(([v]) => v === compMonths)?.[1]} 열어 줄까요?`)} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-black text-white">무료로 기간 부여</button>
        {m.payments.some((p) => p.kind === "payment") && (
          <button disabled={busy} onClick={() => {
            const value = window.prompt("환불 금액(원)", amount); if (!value) return;
            const endNow = window.confirm("이용 기간도 지금 종료할까요? (취소 = 금액만 기록)");
            void act(m.id, { action: "refund", amount: Number(value.replace(/\D/g, "")), method, memo, endNow });
          }} className="rounded-lg border px-3 py-2 text-xs font-bold text-rose-700">환불 기록</button>
        )}
      </div>
      </details>

      {(m.payments.length > 0 || m.memo) && (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer py-1 text-sm font-semibold text-slate-600">결제 내역 {m.payments.length}건 · 메모</summary>
          <ul className="mt-2 space-y-1 text-xs text-slate-600">
            {m.payments.map((p) => <li key={p.id}>{day(p.paid_at)} · {p.kind === "refund" ? "환불" : p.amount === 0 ? "무료 부여" : "결제"} ₩{Math.abs(p.amount).toLocaleString()} · {p.method}{p.period_end ? ` · ~${day(p.period_end)}` : ""}{p.memo ? ` · ${p.memo}` : ""}</li>)}
          </ul>
          {m.memo && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{m.memo}</pre>}
        </details>
      )}
    </article>
  );
}

/** 가입 계정(카카오·네이버·이메일)을 골라 유료·중개사·학원/식당 권한을 결제 없이 연다. */
function GrantPanel({ accounts, partners, onDone }: { accounts: Account[]; partners: PartnerOption[]; onDone: () => Promise<void> }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Account | null>(null);
  const [plan, setPlan] = useState<PaidPlan>("premium");
  const [months, setMonths] = useState(1);
  const [partnerId, setPartnerId] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return accounts.filter((a) => !term || `${a.name} ${a.email} ${a.id}`.toLowerCase().includes(term)).slice(0, 8);
  }, [accounts, q]);
  const partnerChoices = partners.filter((p) => p.role === plan);

  async function grant() {
    if (!picked) return;
    const planLabel = GRANT_PLANS.find((g) => g.plan === plan)!.label;
    const period = GRANT_MONTHS.find(([v]) => v === months)![1];
    if (!window.confirm(`${picked.name}(${picked.email || PROVIDER_LABEL[picked.provider]})님에게 ${planLabel} 권한을 결제 없이 ${period} 동안 열어 줄까요?`)) return;
    setBusy(true); setMsg(null);
    try {
      const response = await fetch("/api/admin/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "grant", accountId: picked.id, plan, months, partnerId: plan === "premium" ? "" : partnerId, memo }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "권한을 주지 못했습니다.");
      setMsg({ ok: true, text: `${picked.name}님에게 ${planLabel} 권한을 ${data.member.period_end.slice(0, 10)}까지 열었습니다. 다음 로그인(또는 새로고침)부터 바로 적용됩니다.` });
      setPicked(null); setMemo(""); setPartnerId("");
      await onDone();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "권한을 주지 못했습니다." }); }
    finally { setBusy(false); }
  }

  async function toggleTest() {
    if (!picked) return;
    const on = !picked.member?.test;
    if (!window.confirm(on
      ? `${picked.name}(${picked.email || PROVIDER_LABEL[picked.provider]}) 계정을 테스트 계정으로 지정할까요? 마이페이지에서 유료회원·공인중개사·소상공인으로 바꿔 가며 쓸 수 있습니다.`
      : `${picked.name} 계정의 테스트를 해제할까요? 지정하기 전 등급으로 돌아가고, 테스트로 올린 내용은 멈춥니다.`)) return;
    setBusy(true); setMsg(null);
    try {
      const response = await fetch("/api/admin/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: on ? "test_on" : "test_off", accountId: picked.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "바꾸지 못했습니다.");
      setMsg({ ok: true, text: on ? `${picked.name}님을 테스트 계정으로 지정했습니다. 그 계정으로 로그인해 마이페이지에서 역할을 바꿔 보세요.` : `${picked.name}님의 테스트를 해제했습니다.` });
      setPicked(null);
      await onDone();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "바꾸지 못했습니다." }); }
    finally { setBusy(false); }
  }

  const field = "rounded-lg border px-2 py-1.5 text-sm";
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer text-base font-black">무료 권한 · 테스트 계정 <span className="text-sm font-semibold text-slate-500">가입 {accounts.length.toLocaleString()}명</span></summary>
      <p className="mt-1 text-sm text-slate-600">결제 없이 유료 기능을 열어 주거나 테스트 계정으로 지정합니다.</p>

      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-bold text-slate-500">① 회원 선택</p>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름·이메일로 가입 계정 검색" className="w-full rounded-xl border px-3 py-2 text-sm" />
          <ul className="mt-2 max-h-72 divide-y overflow-auto rounded-xl border">
            {list.length === 0 && <li className="p-3 text-sm text-slate-500">해당하는 가입 계정이 없습니다.</li>}
            {list.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setPicked(a)} className={`flex w-full items-center gap-3 px-3 py-2 text-left transition active:scale-[0.99] ${picked?.id === a.id ? "bg-violet-50" : "hover:bg-slate-50"}`}>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">{PROVIDER_LABEL[a.provider] || a.provider}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{a.name}</span>
                    <span className="block truncate text-xs text-slate-500">{a.email || "이메일 없음"} · 가입 {day(a.created_at)}</span>
                  </span>
                  {a.member?.test && <span className="shrink-0 rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white">테스트</span>}
                  {a.member && (a.member.status === "active" || a.member.status === "grace")
                    ? <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">{PLAN_PRICES[a.member.plan].label} ~{day(a.member.period_end)}</span>
                    : <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">일반</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-bold text-slate-500">② 권한과 기간</p>
          {picked ? <p className="rounded-xl bg-violet-50 px-3 py-2 text-sm"><b>{picked.name}</b> <span className="text-slate-500">{picked.email}</span></p>
            : <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">왼쪽에서 회원을 먼저 선택하세요.</p>}
          <div className="grid grid-cols-3 gap-2">
            {GRANT_PLANS.map((g) => (
              <button key={g.plan} type="button" onClick={() => { setPlan(g.plan); setPartnerId(""); }} className={`rounded-xl border px-2 py-2 text-xs font-black transition active:scale-95 ${plan === g.plan ? `${g.tone} ring-2 ring-violet-400` : "bg-white text-slate-600"}`}>{g.label}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="text-xs font-bold text-slate-500">기간<br />
              <select className={field} value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                {GRANT_MONTHS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></label>
            {plan !== "premium" && (
              <label className="min-w-48 flex-1 text-xs font-bold text-slate-500">연결할 파트너 신청 (선택)<br />
                <select className={`${field} w-full`} value={partnerId} onChange={(e) => setPartnerId(e.target.value)}>
                  <option value="">연결 안 함</option>
                  {partnerChoices.map((p) => <option key={p.id} value={p.id}>{p.display_name} · {p.email} ({p.status === "approved" ? "승인" : p.status === "pending" ? "검수 대기" : p.status})</option>)}
                </select></label>
            )}
          </div>
          {plan !== "premium" && <p className="text-xs leading-relaxed text-slate-500">파트너 신청과 연결하면 사무소·가게 노출도 이 기간 동안 켜집니다. 노출은 파트너 검수(승인) 뒤에 시작돼요. 연결하지 않으면 회원 등급과 기능만 열립니다.</p>}
          <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="메모 (예: 초기 협력 중개사 6개월 무료)" className="w-full rounded-xl border px-3 py-2 text-sm" />
          <button type="button" disabled={!picked || busy} onClick={() => void grant()} className="w-full rounded-xl bg-violet-600 py-2.5 text-sm font-black text-white transition active:scale-[0.98] disabled:opacity-40">
            {busy ? "저장 중…" : "무료로 권한 열기"}
          </button>
          <button type="button" disabled={!picked || busy} onClick={() => void toggleTest()} className="w-full rounded-xl border border-violet-300 py-2.5 text-sm font-black text-violet-700 transition active:scale-[0.98] disabled:opacity-40">
            {picked?.member?.test ? "테스트 계정 해제" : "테스트 계정으로 지정"}
          </button>
          {msg && <p role="status" className={`rounded-xl px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>{msg.text}</p>}
        </div>
      </div>
    </details>
  );
}
