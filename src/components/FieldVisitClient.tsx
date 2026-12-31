"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import FieldVisitReport from "@/components/FieldVisitReport";
import FieldVisitSample from "@/components/FieldVisitSample";
import { ApartmentPicker, RegionSelect } from "@/components/PartnerFormPickers";
import { VISIT_CHECKS, VISIT_KINDS, VISIT_PURPOSES, VISIT_STATUS, VISIT_TIERS, visitTier, type MyVisit, type VisitKind, type VisitTier } from "@/lib/fieldVisitTypes";
import { MethodPicker, startVisitCheckout, type CheckoutMethod } from "@/lib/tossCheckout";

// 로그인하지 않은 요청자는 이 브라우저에 저장된 열쇠로 자기 요청서를 연다
const STORE = "findnow_field_visits_v1";
type SavedKey = { id: string; key: string };
const savedKeys = (): SavedKey[] => { try { return JSON.parse(localStorage.getItem(STORE) || "[]"); } catch { return []; } };
const saveKeys = (rows: SavedKey[]) => { try { localStorage.setItem(STORE, JSON.stringify(rows.slice(0, 100))); } catch { /* 저장이 막힌 브라우저 */ } };
const authHeaders = (id: string): Record<string, string> => { const hit = savedKeys().find((r) => r.id === id); return hit ? { "x-visit-key": hit.key } : {}; };

type Apt = { id: string; name: string; region: string; district: string };
type Zone = { id: string; name: string; region: string };
const ICONS: Record<VisitKind, string> = { "아파트": "🏢", "빌라·연립": "🏘️", "단독·다가구": "🏠", "재개발·재건축": "🏗️", "오피스텔·상가": "🏬" };
const PLACEHOLDER: Record<VisitKind, string> = {
  "아파트": "", "빌라·연립": "예: 망원동 123-4 OO빌라", "단독·다가구": "예: 성수동 45-6 주택", "재개발·재건축": "예: 한남3구역", "오피스텔·상가": "예: 마곡 OO오피스텔",
};
const field = "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm";
const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-bold ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600"}`;
const todayKst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

export default function FieldVisitClient() {
  const [tab, setTab] = useState<"write" | "mine">("write");
  const [visits, setVisits] = useState<MyVisit[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [payError, setPayError] = useState("");
  const [accepting, setAccepting] = useState(true);
  const [busy, setBusy] = useState("");

  async function load() {
    try {
      const response = await fetch("/api/field-visits", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = (await response.json()) as { visits: MyVisit[]; accepting?: boolean };
      setAccepting(data.accepting !== false);
      const rows = data.visits;
      const missing = savedKeys().filter((k) => !rows.some((v) => v.id === k.id));
      const found = await Promise.all(missing.map(async ({ id, key }) => {
        const r = await fetch(`/api/field-visits?id=${id}`, { cache: "no-store", headers: { "x-visit-key": key } });
        if (r.status === 404) { saveKeys(savedKeys().filter((k) => k.id !== id)); return null; }
        if (!r.ok) throw new Error();
        return ((await r.json()) as { visit: MyVisit }).visit;
      }));
      setVisits([...rows, ...found.filter((v): v is MyVisit => Boolean(v))].sort((a, b) => b.created_at.localeCompare(a.created_at)));
      setLoadError("");
    } catch {
      setLoadError("요청 목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.");
    }
  }
  useEffect(() => {
    const first = setTimeout(() => {
      // 결제창에서 돌아오면 내 요청을 먼저 보여 준다
      const params = new URLSearchParams(window.location.search);
      if (params.get("tab") === "mine") setTab("mine");
      if (params.get("code")) setPayError(params.get("code") === "PAY_PROCESS_CANCELED" ? "결제를 취소했어요. 요청서는 그대로 있어요." : params.get("message") || "결제가 완료되지 않았어요.");
      void load();
    }, 0);
    return () => clearTimeout(first);
  }, []);

  async function act(visit: MyVisit, method: "PATCH" | "DELETE") {
    const question = method === "DELETE" ? "요청서와 보고서를 완전히 지울까요? 되돌릴 수 없어요."
      : !visit.payment ? "이 임장 요청을 취소할까요?"
      : visit.status === "accepted" ? "중개사가 이미 맡았어요. 취소하면 진행 정도를 확인한 뒤 환불 금액을 정해요. 취소할까요?"
      : `요청을 취소하고 ${visit.payment.amount.toLocaleString()}원을 전액 환불받을까요?`;
    if (!window.confirm(question)) return;
    setBusy(visit.id);
    const response = await fetch(`/api/field-visits?id=${visit.id}`, { method, headers: authHeaders(visit.id) }).catch(() => null);
    setBusy("");
    if (!response?.ok) { setLoadError(((await response?.json().catch(() => null)) as { error?: string } | null)?.error || "처리하지 못했어요. 잠시 뒤 다시 시도해 주세요."); return; }
    if (method === "DELETE") saveKeys(savedKeys().filter((k) => k.id !== visit.id));
    await load();
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <header>
          <Link href="/" className="text-sm font-bold text-blue-700">← 찾아줘 홈</Link>
          <h1 className="mt-4 text-2xl font-black text-slate-900 sm:text-3xl">임장 요청</h1>
          <p className="mt-2 break-keep text-sm leading-6 text-slate-600">직접 가 보기 어려운 곳을 적어 주세요. 그 지역 공인중개사가 방문해 사진과 함께 보고서를 보내 드려요.</p>
        </header>

        <div className="flex gap-2" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "write"} onClick={() => setTab("write")} className={`flex-1 rounded-xl py-3 text-sm font-extrabold ${tab === "write" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>요청서 쓰기</button>
          <button type="button" role="tab" aria-selected={tab === "mine"} onClick={() => setTab("mine")} className={`flex-1 rounded-xl py-3 text-sm font-extrabold ${tab === "mine" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>내 요청{visits?.length ? ` ${visits.length}` : ""}</button>
        </div>

        {tab === "write" ? (
          <RequestForm accepting={accepting} onSaved={(visit, error) => { setVisits((old) => [visit, ...(old || []).filter((v) => v.id !== visit.id)]); setPayError(error); setTab("mine"); window.scrollTo({ top: 0 }); }} />
        ) : (
          <section className="space-y-3">
            {payError && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{payError}</p>}
            {loadError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{loadError}</p>}
            {!visits && !loadError && <p className="p-6 text-center text-sm text-slate-500">불러오는 중…</p>}
            {visits?.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">아직 보낸 임장 요청이 없어요.</p>}
            {visits?.map((v) => (
              <article key={v.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2.5 py-1 font-bold ${v.status === "reported" ? "bg-emerald-100 text-emerald-700" : v.status === "accepted" ? "bg-blue-100 text-blue-700" : v.status === "open" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{VISIT_STATUS[v.status]}</span>
                  <span className="text-slate-500">{v.kind} · {v.created_at.slice(0, 10)}{v.payment ? ` · ${visitTier(v).label} ${v.payment.amount.toLocaleString()}원` : ""}</span>
                </div>
                <h2 className="font-extrabold text-slate-900">{v.target} <span className="text-sm font-medium text-slate-500">{v.region}</span></h2>
                <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{v.detail}</p>
                {v.status === "accepted" && <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900"><b>{v.partner_name}</b>에서 맡았어요.{v.partner_phone && <> 연락처 <a href={`tel:${v.partner_phone.replace(/[^0-9+]/g, "")}`} className="font-bold underline">{v.partner_phone}</a></>}</p>}
                {v.status === "unpaid" && accepting && <PayBox visit={v} />}
                {v.payment?.refund === "needed" && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">환불을 확인하고 있어요. 필요한 내용은 적어 주신 연락처로 안내해 드려요.</p>}
                {v.payment?.refund === "done" && <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700">{v.payment.refunded_amount.toLocaleString()}원을 환불했어요. 카드사에 따라 며칠 걸릴 수 있어요.</p>}
                {v.status === "open" && <p className="text-xs text-slate-500">중개사가 맡으면 이 화면에 사무소 이름과 연락처가 나와요.</p>}
                {v.report && <FieldVisitReport report={v.report} partnerName={v.partner_name} />}
                <div className="flex justify-end">
                  {v.status === "open" || v.status === "accepted"
                    ? <button type="button" disabled={busy === v.id} onClick={() => act(v, "PATCH")} className="text-xs font-bold text-slate-500 underline">{busy === v.id ? "취소하는 중…" : "요청 취소"}</button>
                    : <button type="button" disabled={busy === v.id} onClick={() => act(v, "DELETE")} className="text-xs font-bold text-slate-500 underline">완전히 삭제</button>}
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}

/** 아직 결제하지 않은 요청: 다시 결제하거나 발급된 가상계좌를 보여 준다. */
function PayBox({ visit }: { visit: MyVisit }) {
  const [method, setMethod] = useState<CheckoutMethod>("CARD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const account = visit.payment?.status === "waiting_deposit" ? visit.payment.virtual_account : null;
  async function pay() {
    setBusy(true); setError("");
    try { await startVisitCheckout(visit.id, method, authHeaders(visit.id)); }
    catch (e) { setError(e instanceof Error ? e.message : "결제를 진행하지 못했어요."); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
      {account ? (
        <p className="text-sm leading-6 text-slate-800">{account.bank} <b className="font-mono">{account.account_number}</b><br />{visit.payment!.amount.toLocaleString()}원 · {account.due_date.replace("T", " ").slice(0, 16)}까지 입금해 주세요. 다른 수단으로 결제하면 이 계좌는 닫혀요.</p>
      ) : <p className="break-keep text-sm text-slate-600">결제해야 중개사에게 전달돼요. 결제하지 않으면 7일 뒤 요청서를 지워요.</p>}
      <MethodPicker value={method} onChange={setMethod} />
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <button type="button" disabled={busy} onClick={pay} className="w-full rounded-xl bg-blue-600 py-3 text-sm font-extrabold text-white disabled:opacity-50">{busy ? "결제창 여는 중…" : `${visitTier(visit).price.toLocaleString()}원 결제하기`}</button>
    </div>
  );
}

function RequestForm({ accepting, onSaved }: { accepting: boolean; onSaved: (visit: MyVisit, payError: string) => void }) {
  const [tier, setTier] = useState<VisitTier>("basic");
  const [method, setMethod] = useState<CheckoutMethod>("CARD");
  const [kind, setKind] = useState<VisitKind>("아파트");
  const [region, setRegion] = useState("");
  const [apt, setApt] = useState<Apt | null>(null);
  const [target, setTarget] = useState("");
  const [zone, setZone] = useState<Zone | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [purpose, setPurpose] = useState<string>("실거주로 살 집");
  const [checks, setChecks] = useState<string[]>([]);
  const [form, setForm] = useState({ detail: "", wishDate: "", name: "", contact: "" });
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  // 재개발·재건축은 우리 구역 목록에서 찾아 고를 수 있게 한다 (목록에 없으면 적은 이름 그대로 보낸다)
  useEffect(() => {
    if (kind !== "재개발·재건축" || zone || target.trim().length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/redevelopment/market?q=${encodeURIComponent(target.trim())}`, { signal: abort.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((rows) => setZones(Array.isArray(rows) ? rows.slice(0, 6) : []))
        .catch(() => undefined);
    }, 300);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [kind, target, zone]);

  function pickKind(next: VisitKind) {
    if (next === kind) return;
    setKind(next); setChecks([]); setApt(null); setTarget(""); setZone(null); setZones([]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/field-visits", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier, kind, region, target: apt?.name || target, apartmentId: apt?.id, renewalId: zone?.id, purpose, checks, ...form, agree }),
      });
      const data = (await response.json().catch(() => ({}))) as { visit?: MyVisit; key?: string; error?: string };
      if (!response.ok || !data.visit || !data.key) throw new Error(data.error || "요청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.");
      saveKeys([{ id: data.visit.id, key: data.key }, ...savedKeys()]);
      // 요청서는 이미 저장됐으므로, 결제창을 닫거나 실패하면 내 요청에서 이어서 결제하게 한다
      try { await startVisitCheckout(data.visit.id, method, { "x-visit-key": data.key }); }
      catch (failed) { onSaved(data.visit, failed instanceof Error ? failed.message : "결제를 진행하지 못했어요."); }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "요청을 보내지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      {!accepting && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">지금은 새 임장 요청을 받지 않고 있어요.</p>}
      <fieldset>
        <legend className="mb-2 text-sm font-extrabold text-slate-900">어떤 곳인가요?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {VISIT_KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => pickKind(k)} className={`rounded-xl border px-3 py-3 text-sm font-bold ${kind === k ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>{ICONS[k]} {k}</button>
          ))}
        </div>
      </fieldset>
      <FieldVisitSample key={kind} kind={kind} />
      <fieldset>
        <legend className="mb-2 text-sm font-extrabold text-slate-900">어떤 임장이 필요한가요?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(VISIT_TIERS) as VisitTier[]).map((t) => (
            <button key={t} type="button" aria-pressed={tier === t} onClick={() => setTier(t)} className={`rounded-2xl border p-4 text-left ${tier === t ? "border-blue-600 bg-blue-50" : "border-slate-200"}`}>
              <span className="flex items-baseline justify-between gap-2"><b className="text-sm text-slate-900">{VISIT_TIERS[t].label}</b><b className="text-lg text-blue-700">{VISIT_TIERS[t].price.toLocaleString()}원</b></span>
              <span className="mt-2 block space-y-1 text-xs leading-5 text-slate-600">{VISIT_TIERS[t].points.map((p) => <span key={p} className="block">✓ {p}</span>)}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">부가세 포함, 한 번만 결제해요.</p>
      </fieldset>

      <div className="space-y-3">
        <h2 className="text-sm font-extrabold text-slate-900">어디인가요?</h2>
        <RegionSelect label="임장 지역" value={region} onChange={(next) => { setRegion(next); setApt(null); }} />
        {kind === "아파트" ? (
          <ApartmentPicker label="임장할 단지" hint="" region={region} value={apt} onPick={(next) => { setApt(next); if (next) setRegion(next.region); }} />
        ) : (
          <div>
            <input value={target} onChange={(e) => { setTarget(e.target.value); setZone(null); }} maxLength={120} placeholder={PLACEHOLDER[kind]} aria-label="주소나 구역 이름" className={field} />
            {kind === "재개발·재건축" && !zone && target.trim().length >= 2 && zones.length > 0 && (
              <ul className="mt-2 divide-y overflow-hidden rounded-xl border border-slate-200">
                {zones.map((z) => (
                  <li key={z.id}><button type="button" onClick={() => { setZone(z); setTarget(z.name); setZones([]); setRegion(z.region.replace(/^(\S+ \S+)시 (\S+구)$/, "$1$2")); }} className="flex w-full items-baseline gap-2 px-4 py-2.5 text-left hover:bg-slate-50"><span className="text-sm font-bold">{z.name}</span><span className="truncate text-xs text-slate-500">{z.region}</span></button></li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-extrabold text-slate-900">왜 알아보고 있나요?</legend>
        <div className="flex flex-wrap gap-2">{VISIT_PURPOSES.map((p) => <button key={p} type="button" aria-pressed={purpose === p} onClick={() => setPurpose(p)} className={chip(purpose === p)}>{p}</button>)}</div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-extrabold text-slate-900">꼭 봐 줬으면 하는 것 <span className="font-medium text-slate-400">(여러 개 선택)</span></legend>
        <div className="flex flex-wrap gap-2">
          {VISIT_CHECKS[kind].map((c) => <button key={c} type="button" aria-pressed={checks.includes(c)} onClick={() => setChecks(checks.includes(c) ? checks.filter((x) => x !== c) : [...checks, c])} className={chip(checks.includes(c))}>{c}</button>)}
        </div>
      </fieldset>

      <label className="block text-sm font-extrabold text-slate-900">자세한 요청 내용
        <textarea required minLength={10} maxLength={3000} rows={6} value={form.detail} onChange={set("detail")} placeholder={"예: 역에서 단지 정문까지 걸어서 몇 분인지, 언덕이 심한지 알고 싶어요.\n101동 앞이 막혀 있는지 사진으로 보여 주세요."} className={`${field} mt-2 font-normal leading-6`} />
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-bold text-slate-500">희망 날짜 (선택)<input type="date" min={todayKst()} value={form.wishDate} onChange={set("wishDate")} className={`${field} mt-1`} /></label>
        <label className="text-xs font-bold text-slate-500">이름<input required maxLength={30} autoComplete="name" value={form.name} onChange={set("name")} className={`${field} mt-1`} /></label>
        <label className="text-xs font-bold text-slate-500">연락처<input required type="tel" maxLength={30} autoComplete="tel" placeholder="010-1234-5678" value={form.contact} onChange={set("contact")} className={`${field} mt-1`} /></label>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-extrabold text-slate-900">결제 수단</h2>
        <MethodPicker value={method} onChange={setMethod} />
      </div>

      <label className="flex items-start gap-2 text-xs leading-5 text-slate-600">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="break-keep">임장 진행을 위해 이름·연락처·요청 내용을 <b>이 요청을 맡는 공인중개사 한 곳</b>에 전달하는 데 동의합니다. 직접 삭제하거나 탈퇴할 때까지 보관하며, 동의하지 않으면 요청할 수 없습니다. <Link href="/privacy" className="underline">개인정보 안내</Link></span>
      </label>

      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <button type="submit" disabled={busy || !accepting} className="w-full rounded-xl bg-blue-600 py-4 text-base font-extrabold text-white disabled:opacity-50">{!accepting ? "지금은 요청을 받지 않아요" : busy ? "결제창 여는 중…" : `${VISIT_TIERS[tier].price.toLocaleString()}원 결제하고 요청하기`}</button>
      <p className="break-keep text-xs leading-5 text-slate-500">중개사가 맡기 전에 취소하면 전액 환불해 드려요. 맡은 뒤에는 진행 정도에 따라 환불 금액이 달라져요. 맡을 중개사가 없으면 취소하고 환불받을 수 있어요. 집 안은 집주인이나 세입자가 허락한 경우에만 볼 수 있습니다.</p>
    </form>
  );
}
