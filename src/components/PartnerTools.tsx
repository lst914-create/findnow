"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import type { WeeklyReport } from "@/lib/partnerWeeklyReport";
import LandRegister from "@/components/LandRegister";
import FieldVisitDesk from "@/components/FieldVisitDesk";
import { pickFromRegion, regionQuery, ReportBody, ReportRegionPicker, type RegionPick } from "@/components/PartnerReportView";

type Credentials = { id: string; secret: string };
type Message = { id: string; from: "visitor" | "partner"; body: string; at: string };
type Thread = {
  id: string; kind: "chat" | "qna"; visitor_name: string; visitor_contact: string | null; subject: string; status: string; public: boolean;
  context: { label?: string | null; apartment_id?: string | null; renewal_id?: string | null }; messages: Message[]; partner_unread: number; created_at: string; updated_at: string;
};
type Customer = { id: string; name: string; contact: string; source: string; thread_id: string | null; interest: string; stage: string; memo: string; next_action_at: string | null; created_at: string; updated_at: string };
type Profile = Record<string, unknown>;

const time = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const card = "rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7";
const input = "w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm";

async function call<T>(url: string, credentials: Credentials, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store", headers: { "Content-Type": "application/json", "x-partner-secret": credentials.secret, ...(init?.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "요청을 처리하지 못했습니다.");
  return data as T;
}

const TOOLS = {
  inbox: { label: "상담함", desc: "손님이 보낸 1:1 상담에 답변해요.", icon: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" },
  visits: { label: "임장 요청", desc: "우리 지역의 임장 요청을 맡고 보고서를 보내요.", icon: "M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" },
  customers: { label: "고객 관리", desc: "상담 단계와 다음 연락일을 한곳에서 챙겨요.", icon: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.3M18 14.5a6.5 6.5 0 0 1 3.5 5.5" },
  register: { label: "대장 조회", desc: "주소 하나로 대장 5종을 보고, 확인설명서에 옮길 내용을 복사해요.", icon: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7M9 8h3" },
  report: { label: "주간 리포트", desc: "지역 실거래를 모아 보고, 인쇄해 손님에게 건네세요.", icon: "M5 20V11M11 20V4M17 20v-6M3 20h18" },
  office: { label: "사무소 정보", desc: "매물과 함께 공개되는 연락처와 소개예요.", icon: "M5 21V4h10v17M15 9h4v12M3 21h18M8.5 8h3M8.5 12h3M8.5 16h3" },
  pin: { label: "가게 정보", desc: "지도와 단지 화면에 보이는 연락처·위치·소개예요.", icon: "M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" },
  community: { label: "커뮤니티", desc: "글을 쓰면 상호와 배지가 함께 표시돼요.", icon: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3ZM9 12l2 2 4-4" },
} as const;
type ToolKey = keyof typeof TOOLS;

/** 유료 파트너 운영 도구: 문의함, 고객 DB·주간 리포트(중개사), 지도 핀(로컬), 커뮤니티 인증 뱃지 안내. */
export default function PartnerTools({ role, credentials, profile, live, onProfile, onUnread }: { role: "realtor" | "business"; credentials: Credentials; profile: Profile; live: boolean; onProfile: (profile: Profile) => void; onUnread?: (count: number) => void }) {
  const tabs = role === "realtor" ? ["inbox", "visits", "customers", "register", "report", "office", "community"] as const : ["inbox", "pin", "community"] as const;
  const [tab, setTab] = useState<ToolKey>("inbox");
  const [unread, setUnread] = useState(0);
  useEffect(() => { onUnread?.(unread); }, [unread, onUnread]);
  const label = (key: ToolKey) => (key === "inbox" && role === "business" ? "주민 Q&A" : TOOLS[key].label);
  return (
    <section id="partner-tools" className={`${card} scroll-mt-6`} data-flat>
      <h2 className="text-xl font-black">{role === "realtor" ? "사무소 운영" : "가게 운영"}</h2>
      {!live && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">유료 이용 기간이 아니어서 조회만 할 수 있습니다. 답변·수정·노출은 결제 확인 후 다시 열립니다.</p>}
      <nav aria-label="운영 메뉴" className={`mt-4 grid gap-2 ${role === "realtor" ? "grid-cols-4 sm:grid-cols-7" : "grid-cols-3"}`}>
        {tabs.map((key) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)}
            className={`relative flex flex-col items-center gap-1.5 whitespace-nowrap rounded-2xl border px-0.5 py-3 text-[11px] font-bold tracking-tight transition sm:text-xs ${tab === key ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d={TOOLS[key].icon} /></svg>
            {label(key)}
            {key === "inbox" && unread > 0 && <span className="absolute right-2 top-2 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[11px] text-white" aria-label={`새 문의 ${unread}건`}>{unread}</span>}
          </button>
        ))}
      </nav>
      <div className="mt-6 border-t border-slate-100 pt-5">
        <h3 className="text-lg font-black text-slate-900">{label(tab)}</h3>
        <p className="mb-4 mt-0.5 break-keep text-sm text-slate-500">{tab === "inbox" && role === "business" ? "주민이 남긴 질문에 답변해요." : TOOLS[tab].desc}</p>
        {tab === "inbox" && <Inbox role={role} credentials={credentials} onUnread={setUnread} />}
        {tab === "office" && <OfficeEditor credentials={credentials} profile={profile} onSaved={onProfile} />}
        {tab === "visits" && <FieldVisitDesk credentials={credentials} live={live} />}
        {tab === "customers" && <Customers credentials={credentials} />}
        {tab === "register" && <LandRegister agent={live} />}
        {tab === "report" && <Report credentials={credentials} region={String(profile.region || "")} />}
        {tab === "pin" && <PinEditor credentials={credentials} profile={profile} onSaved={onProfile} />}
        {tab === "community" && (
          <div className="space-y-2 text-sm text-slate-700">
            <p className="break-keep">단지·정비구역 커뮤니티에 글을 쓰면 상호와 <strong>{role === "business" ? (profile.verified ? "동네 인증 상점" : "로컬 파트너") : (profile.verified ? "인증 중개사" : "중개 파트너")}</strong> 배지가 자동으로 붙어요.{profile.verified ? "" : " '인증' 표시는 운영자가 사업자 정보를 확인하면 붙어요."}</p>
            <Link href="/search" className="inline-block rounded-xl bg-slate-900 px-4 py-2 font-bold text-white">단지 찾아 글쓰기</Link>
          </div>
        )}
      </div>
    </section>
  );
}

function Inbox({ role, credentials, onUnread }: { role: string; credentials: Credentials; onUnread: (n: number) => void }) {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => call<{ threads: Thread[]; unread: number }>(`/api/partner-threads/manage?partnerId=${credentials.id}`, credentials)
    .then((data) => { setThreads(data.threads); onUnread(data.unread); })
    .catch((e: unknown) => setError(e instanceof Error ? e.message : "문의를 불러오지 못했습니다.")), [credentials, onUnread]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 30000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [load]);
  const thread = threads?.find((t) => t.id === selected) || null;

  async function act(action: string, body?: string) {
    if (!thread) return;
    setBusy(true); setError("");
    try {
      const data = await call<{ thread: Thread }>("/api/partner-threads/manage", credentials, { method: "POST", body: JSON.stringify({ partnerId: credentials.id, threadId: thread.id, action, body }) });
      setThreads((old) => old?.map((t) => (t.id === thread.id ? data.thread : t)) || null);
      if (action === "reply") setReply("");
      void load();
    } catch (e) { setError(e instanceof Error ? e.message : "처리하지 못했습니다."); }
    finally { setBusy(false); }
  }

  if (!threads) return <p className="text-sm text-slate-500">{error || "불러오는 중…"}</p>;
  if (!threads.length) return <p className="break-keep rounded-2xl bg-slate-50 px-5 py-8 text-center text-sm leading-6 text-slate-500">아직 받은 {role === "realtor" ? "상담" : "질문"}이 없습니다. {role === "realtor" ? "단지·정비구역 상세의 매물 카드에서 '1:1 안심 채팅'으로 들어옵니다." : "로컬 파트너 페이지와 단지 상세의 '질문하기'로 들어옵니다."}</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
      <ul className={`max-h-[28rem] space-y-2 overflow-y-auto ${thread ? "hidden lg:block" : ""}`}>
        {threads.map((t) => (
          <li key={t.id}>
            <button type="button" onClick={() => { setSelected(t.id); if (t.partner_unread) void call("/api/partner-threads/manage", credentials, { method: "POST", body: JSON.stringify({ partnerId: credentials.id, threadId: t.id, action: "read" }) }).then(load); }}
              className={`w-full rounded-2xl border p-3 text-left ${selected === t.id ? "border-blue-500 bg-blue-50" : "border-slate-200"}`}>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-500">{t.visitor_name} · {time(t.updated_at)}</span>
                {t.partner_unread > 0 ? <span className="rounded-full bg-rose-500 px-2 text-white">{t.partner_unread}</span> : <span className="text-slate-400">{t.status === "answered" ? "답변함" : t.status === "closed" ? "종료" : "대기"}</span>}
              </div>
              <p className="mt-1 truncate text-sm font-bold">{role === "realtor" ? t.context.label || t.subject : t.messages[t.messages.length - 1]?.body}</p>
              <p className="truncate text-xs text-slate-500">{role === "realtor" ? t.messages[t.messages.length - 1]?.body : t.context.label || t.subject}</p>
            </button>
          </li>
        ))}
      </ul>
      {thread ? (
        <div className="flex flex-col rounded-2xl border border-slate-200">
          <div className="border-b border-slate-200 p-3 text-sm">
            <button type="button" onClick={() => setSelected(null)} className="mb-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 lg:hidden">‹ 목록으로</button>
            <p className="font-black">{thread.visitor_name}{thread.visitor_contact ? ` · ${thread.visitor_contact}` : ""}</p>
            <p className="text-xs text-slate-500">{thread.context.label || thread.subject}</p>
          </div>
          <div className="max-h-80 flex-1 space-y-2 overflow-y-auto bg-slate-50 p-3">
            {thread.messages.map((m) => (
              <div key={m.id} className={`flex ${m.from === "partner" ? "justify-end" : "justify-start"}`}>
                <p className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${m.from === "partner" ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>{m.body}<span className="mt-1 block text-[10px] opacity-60">{time(m.at)}</span></p>
              </div>
            ))}
          </div>
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void act("reply", reply); }} className="flex gap-2 border-t border-slate-200 p-3">
            <textarea className={`${input} min-h-12`} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="답변 입력" maxLength={2000} />
            <button disabled={busy || !reply.trim()} className="shrink-0 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-50">답변</button>
          </form>
          <div className="flex flex-wrap gap-2 border-t border-slate-200 p-3 text-xs">
            {thread.status === "closed" ? <button type="button" onClick={() => void act("reopen")} className="rounded-lg border border-slate-300 px-3 py-1.5">다시 열기</button> : <button type="button" onClick={() => void act("close")} className="rounded-lg border border-slate-300 px-3 py-1.5">상담 종료</button>}
            {thread.kind === "qna" && (thread.public
              ? <button type="button" onClick={() => void act("hide")} className="rounded-lg border border-slate-300 px-3 py-1.5">Q&A 비공개</button>
              : <button type="button" onClick={() => void act("publish")} className="rounded-lg border border-slate-300 px-3 py-1.5">Q&A 공개</button>)}
            {thread.kind === "qna" && <span className="self-center text-slate-400">{thread.public ? "답변하면 로컬 파트너 페이지에 공개됩니다 (질문자 이름 가림)" : "비공개 질문"}</span>}
          </div>
          {error && <p className="px-3 pb-3 text-xs text-rose-600">{error}</p>}
        </div>
      ) : <p className="hidden self-center text-center text-sm text-slate-400 lg:block">목록에서 문의를 선택하세요.</p>}
    </div>
  );
}

function Customers({ credentials }: { credentials: Credentials }) {
  const [rows, setRows] = useState<Customer[] | null>(null);
  const [stages, setStages] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", contact: "", interest: "" });
  const [error, setError] = useState("");
  useEffect(() => {
    call<{ customers: Customer[]; stages: string[] }>(`/api/partner-customers?partnerId=${credentials.id}`, credentials)
      .then((data) => { setRows(data.customers); setStages(data.stages); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "고객을 불러오지 못했습니다."));
  }, [credentials]);
  async function save(body: Record<string, unknown>) {
    setError("");
    try {
      const data = await call<{ customers: Customer[] }>("/api/partner-customers", credentials, { method: "POST", body: JSON.stringify({ partnerId: credentials.id, ...body }) });
      setRows(data.customers);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "저장하지 못했습니다."); return false; }
  }
  if (!rows) return <p className="text-sm text-slate-500">{error || "불러오는 중…"}</p>;
  const due = rows.filter((c) => c.next_action_at && c.next_action_at <= today() && !["계약", "종료"].includes(c.stage));
  const word = query.trim().toLowerCase();
  const shown = rows.filter((c) => (!filter || c.stage === filter) && (!word || `${c.name} ${c.contact} ${c.interest} ${c.memo}`.toLowerCase().includes(word)));
  const count = (stage: string) => rows.filter((c) => c.stage === stage).length;
  const csv = () => {
    const escape = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = ["이름,연락처,관심,단계,다음 연락일,메모,등록일", ...rows.map((c) => [c.name, c.contact, c.interest, c.stage, c.next_action_at || "", c.memo, c.created_at.slice(0, 10)].map(escape).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `고객DB_${today()}.csv` }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4 text-sm">
      {rows.length > 0 && <>
        <div className="grid grid-cols-4 divide-x divide-slate-200 overflow-hidden rounded-2xl border border-slate-200">
          {["신규", "상담중", "방문예약", "계약"].map((stage) => (
            <button key={stage} type="button" aria-pressed={filter === stage} onClick={() => setFilter(filter === stage ? "" : stage)} className={`py-3 text-center ${filter === stage ? "bg-blue-50" : "hover:bg-slate-50"}`}>
              <span className="block text-xl font-black text-slate-900">{count(stage)}</span>
              <span className={`text-xs font-bold ${filter === stage ? "text-blue-700" : "text-slate-500"}`}>{stage}</span>
            </button>
          ))}
        </div>
        {due.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-amber-900"><b>오늘까지 연락할 고객 {due.length}명</b> · {due.slice(0, 5).map((c) => c.name).join(", ")}{due.length > 5 ? " 외" : ""}</p>}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <input type="search" aria-label="고객 검색" className={input} placeholder="이름·연락처·조건 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select aria-label="상담 단계" className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">전체 {rows.length}</option>
            {stages.map((stage) => <option key={stage} value={stage}>{stage} {count(stage)}</option>)}
          </select>
        </div>
      </>}

      {adding ? (
        <form onSubmit={async (e) => { e.preventDefault(); if (await save(draft)) { setDraft({ name: "", contact: "", interest: "" }); setAdding(false); setFilter(""); setQuery(""); } }} className="space-y-3 rounded-2xl bg-slate-50 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Labeled label="고객 이름"><input autoFocus className={input} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={30} required /></Labeled>
            <Labeled label="연락처"><input type="tel" className={input} value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} maxLength={60} /></Labeled>
            <Labeled label="관심 단지·조건"><input className={input} placeholder="예: 전세 6억, 84㎡" value={draft.interest} onChange={(e) => setDraft({ ...draft, interest: e.target.value })} maxLength={120} /></Labeled>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setAdding(false)} className="rounded-xl border border-slate-200 bg-white py-3 font-bold text-slate-600">취소</button>
            <button className="rounded-xl bg-blue-600 py-3 font-bold text-white">저장</button>
          </div>
        </form>
      ) : rows.length > 0 && <button type="button" onClick={() => setAdding(true)} className="w-full rounded-xl bg-blue-600 py-3 font-bold text-white">고객 추가</button>}
      {error && <p role="alert" className="text-rose-600">{error}</p>}

      {rows.length === 0 ? !adding && (
        <div className="rounded-2xl bg-slate-50 px-5 py-8 text-center">
          <p className="font-bold text-slate-800">아직 등록된 고객이 없어요</p>
          <p className="mt-1 break-keep leading-6 text-slate-500">1:1 상담이 들어오면 자동으로 등록돼요. 기존 고객은 직접 추가하세요.</p>
          <button type="button" onClick={() => setAdding(true)} className="mt-4 rounded-xl bg-blue-600 px-6 py-3 font-bold text-white">첫 고객 추가</button>
        </div>
      ) : shown.length === 0 ? <p className="py-6 text-center text-slate-500">조건에 맞는 고객이 없어요.</p> : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
          {shown.map((c) => (
            <li key={c.id}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><strong className="truncate text-base">{c.name}</strong><span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold ${STAGE_TONE[c.stage] || "bg-slate-100 text-slate-600"}`}>{c.stage}</span></span>
                    <span className="mt-0.5 block truncate text-slate-500">{[c.contact, c.interest].filter(Boolean).join(" · ") || "연락처 없음"}</span>
                    {(c.next_action_at || c.source === "chat") && <span className="mt-0.5 block text-xs text-slate-400">
                      {c.next_action_at && <span className={c.next_action_at <= today() && !["계약", "종료"].includes(c.stage) ? "font-bold text-rose-600" : ""}>다음 연락 {c.next_action_at.replaceAll("-", ".")}</span>}
                      {c.next_action_at && c.source === "chat" && " · "}{c.source === "chat" && "상담함에서 등록"}
                    </span>}
                  </span>
                  <span aria-hidden="true" className="text-slate-400 transition group-open:rotate-180">⌄</span>
                </summary>
                <div className="px-4 pb-4"><CustomerEditor customer={c} stages={stages} onSave={save} /></div>
              </details>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && <p className="text-right"><button type="button" onClick={csv} className="py-1 text-xs font-bold text-slate-500 underline underline-offset-2">전체 고객 엑셀용 파일(CSV)로 받기</button></p>}
    </div>
  );
}

const STAGE_TONE: Record<string, string> = { 신규: "bg-blue-50 text-blue-700", 상담중: "bg-amber-50 text-amber-800", 방문예약: "bg-violet-50 text-violet-700", 계약: "bg-emerald-50 text-emerald-700" };

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-xs font-bold text-slate-500">{label}<span className="mt-1 block font-normal text-slate-900">{children}</span></label>;
}

function CustomerEditor({ customer, stages, onSave }: { customer: Customer; stages: string[]; onSave: (body: Record<string, unknown>) => Promise<boolean> }) {
  const [value, setValue] = useState({ stage: customer.stage, memo: customer.memo, nextActionAt: customer.next_action_at || "", interest: customer.interest, contact: customer.contact });
  const [saved, setSaved] = useState(false);
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <div className="grid grid-cols-2 gap-3">
        <Labeled label="상담 단계"><select className={`${input} bg-white`} value={value.stage} onChange={(e) => setValue({ ...value, stage: e.target.value })}>{stages.map((s) => <option key={s}>{s}</option>)}</select></Labeled>
        <Labeled label="다음 연락일"><input type="date" className={`${input} min-w-0 bg-white`} value={value.nextActionAt} onChange={(e) => setValue({ ...value, nextActionAt: e.target.value })} /></Labeled>
      </div>
      <Labeled label="연락처"><input className={`${input} bg-white`} value={value.contact} onChange={(e) => setValue({ ...value, contact: e.target.value })} /></Labeled>
      <Labeled label="관심 단지·조건"><input className={`${input} bg-white`} value={value.interest} onChange={(e) => setValue({ ...value, interest: e.target.value })} /></Labeled>
      <Labeled label="상담 메모"><textarea className={`${input} min-h-20 bg-white`} value={value.memo} onChange={(e) => setValue({ ...value, memo: e.target.value })} /></Labeled>
      <div className="flex gap-2">
        <button type="button" onClick={async () => setSaved(await onSave({ id: customer.id, ...value }))} className="flex-1 rounded-xl bg-blue-600 py-3 font-bold text-white">저장</button>
        <button type="button" onClick={() => { if (window.confirm(`${customer.name} 고객을 삭제할까요? 되돌릴 수 없습니다.`)) void onSave({ id: customer.id, action: "delete" }); }} className="rounded-xl border border-slate-200 bg-white px-4 py-3 font-bold text-rose-600">삭제</button>
      </div>
      {saved && <p role="status" className="text-center text-xs font-bold text-emerald-700">저장했어요.</p>}
    </div>
  );
}

function Report({ credentials, region: initialRegion }: { credentials: Credentials; region: string }) {
  const [pick, setPick] = useState<RegionPick>(() => pickFromRegion(initialRegion, null));
  const [report, setReport] = useState<WeeklyReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const load = useCallback((target: string) => {
    setLoading(true); setError("");
    call<{ report: WeeklyReport }>(`/api/partner-report?partnerId=${credentials.id}&region=${encodeURIComponent(target)}`, credentials)
      .then((data) => { setReport(data.report); setPick(pickFromRegion(data.report.region, data.report.dong)); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "리포트를 만들지 못했습니다."))
      .finally(() => setLoading(false));
  }, [credentials]);
  useEffect(() => { const t = window.setTimeout(() => load(initialRegion), 0); return () => window.clearTimeout(t); }, [load, initialRegion]);
  return (
    <div className="space-y-4 text-sm" data-pro-report-print-root="true">
      <form onSubmit={(e) => { e.preventDefault(); if (pick.sido && pick.sigungu) load(regionQuery(pick)); }} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 print:hidden">
        <p className="font-black text-slate-900">📍 리포트 지역</p>
        <p className="mt-0.5 text-xs text-slate-500">처음에는 내 활동 지역({initialRegion || "미등록"})으로 열립니다. 다른 시·군·구나 동을 골라 <strong>어느 지역이든</strong> 조회할 수 있어요. 동을 비우면 시·군·구 전체입니다.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <ReportRegionPicker value={pick} onChange={setPick} />
          <button disabled={loading || !pick.sido || !pick.sigungu} className="rounded-xl bg-slate-900 px-5 py-2.5 font-bold text-white transition active:scale-95 disabled:opacity-40">조회</button>
          {report && <button type="button" onClick={() => window.print()} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-bold transition active:scale-95">인쇄·PDF</button>}
        </div>
      </form>
      {loading && <div className="space-y-3"><div className="h-24 animate-pulse rounded-2xl bg-slate-100" /><div className="h-52 animate-pulse rounded-3xl bg-slate-100" /><p className="text-slate-500">실거래를 모으는 중입니다. 처음 여는 지역은 30초쯤 걸릴 수 있습니다.</p></div>}
      {error && <p className="rounded-xl bg-rose-50 p-3 text-rose-700">{error}</p>}
      {report && !loading && <ReportBody report={report} />}
    </div>
  );
}

/** 공개되는 사무소 정보 수정 (사무소명·등록번호는 검수한 값이라 운영자만 바꾼다) */
function OfficeEditor({ credentials, profile, onSaved }: { credentials: Credentials; profile: Profile; onSaved: (profile: Profile) => void }) {
  const [value, setValue] = useState({ phone: String(profile.phone || ""), region: String(profile.region || ""), tagline: String(profile.tagline || "") });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      const data = await call<{ profile: Profile }>("/api/partners", credentials, { method: "PATCH", body: JSON.stringify({ partnerId: credentials.id, ...value }) });
      onSaved(data.profile);
      setMessage("저장했습니다. 공개 화면에는 몇 분 안에 반영됩니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={save} className="space-y-3 text-sm">
      <label className="block"><span className="text-xs font-bold text-slate-500">연락처 (매물의 전화 문의로 연결)</span><input required type="tel" className={input} value={value.phone} onChange={(e) => setValue({ ...value, phone: e.target.value })} maxLength={40} /></label>
      <label className="block"><span className="text-xs font-bold text-slate-500">활동 지역</span><input required className={input} value={value.region} onChange={(e) => setValue({ ...value, region: e.target.value })} maxLength={120} placeholder="예: 서울 강남구 대치동" /></label>
      <label className="block"><span className="text-xs font-bold text-slate-500">사무소 소개</span><textarea required className={`${input} min-h-24`} value={value.tagline} onChange={(e) => setValue({ ...value, tagline: e.target.value })} maxLength={500} /></label>
      <button disabled={busy} className="rounded-xl bg-blue-600 px-5 py-2.5 font-bold text-white disabled:opacity-50">저장</button>
      {message && <p role="status" className="text-slate-600">{message}</p>}
      <p className="text-xs text-slate-400">사무소명과 등록번호는 검수한 정보라 바꾸려면 고객센터로 문의해 주세요.</p>
    </form>
  );
}

function PinEditor({ credentials, profile, onSaved }: { credentials: Credentials; profile: Profile; onSaved: (profile: Profile) => void }) {
  const [value, setValue] = useState({ phone: String(profile.phone || ""), address: String(profile.address || ""), pinTitle: String(profile.pin_title || ""), pinDetails: String(profile.pin_details || ""), tagline: String(profile.tagline || "") });
  const [coords, setCoords] = useState<string>(profile.lat ? `${profile.lat}, ${profile.lng}` : "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      const data = await call<{ profile: Profile }>("/api/partners", credentials, { method: "PATCH", body: JSON.stringify({ partnerId: credentials.id, ...value }) });
      onSaved(data.profile);
      setCoords(data.profile.lat ? `${data.profile.lat}, ${data.profile.lng}` : "");
      setMessage(data.profile.lat ? "저장했습니다. 로컬 파트너 지도와 인근 단지 상세에 핀이 표시됩니다." : "저장했습니다. 주소가 없으면 지도 핀이 표시되지 않습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={save} className="space-y-3 text-sm">
      <label className="block"><span className="text-xs font-bold text-slate-500">연락처 (전화 문의로 연결)</span><input required type="tel" className={input} value={value.phone} onChange={(e) => setValue({ ...value, phone: e.target.value })} maxLength={40} /></label>
      <label className="block"><span className="text-xs font-bold text-slate-500">사업장 주소 (지도 핀 위치)</span><input className={input} value={value.address} onChange={(e) => setValue({ ...value, address: e.target.value })} placeholder="도로명 주소" /></label>
      {coords && <p className="text-xs text-slate-400">현재 좌표 {coords}</p>}
      <label className="block"><span className="text-xs font-bold text-slate-500">한 줄 소개</span><input className={input} value={value.tagline} onChange={(e) => setValue({ ...value, tagline: e.target.value })} maxLength={500} /></label>
      <label className="block"><span className="text-xs font-bold text-slate-500">상세 소개 제목 (예: 강사 약력, 대표 메뉴)</span><input className={input} value={value.pinTitle} onChange={(e) => setValue({ ...value, pinTitle: e.target.value })} maxLength={60} /></label>
      <label className="block"><span className="text-xs font-bold text-slate-500">상세 소개 내용</span><textarea className={`${input} min-h-28`} value={value.pinDetails} onChange={(e) => setValue({ ...value, pinDetails: e.target.value })} maxLength={3000} placeholder={"예)\n· 원장 약력: …\n· 초등 수학 심화반 (주 2회)\n· 대표 메뉴: 한우 국밥 11,000원"} /></label>
      <button disabled={busy} className="rounded-xl bg-blue-600 px-5 py-2.5 font-bold text-white disabled:opacity-50">저장</button>
      {message && <p className="text-slate-600">{message}</p>}
      <p className="text-xs text-slate-400">핀은 승인된 이용 기간에만 지도에 표시됩니다.</p>
    </form>
  );
}
