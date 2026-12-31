"use client";

import { AdminHeader, publishTodoCount } from "@/components/admin/AdminShell";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { listingSpecLabel, type ListingDetail } from "@/lib/partnerListing";

type Row = Record<string, unknown> & { id: string; status: string; role?: string; display_name?: string; title?: string; created_at?: string };
type Change = { status?: string; verified?: boolean; membershipStatus?: string };
type Action = { key: string; label: string; change: Change; tone: "green" | "blue" | "dark" | "outline" | "danger"; done: string; confirm?: string; askReason?: boolean };

const dateFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const fmt = (value: unknown) => (typeof value === "string" && value ? dateFormat.format(new Date(value)) : "-");

const REVIEW: Record<string, { label: string; cls: string }> = {
  pending: { label: "검수 대기", cls: "bg-amber-100 text-amber-800 ring-amber-200" },
  approved: { label: "승인됨", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  rejected: { label: "반려됨", cls: "bg-rose-100 text-rose-700 ring-rose-200" },
  suspended: { label: "이용 정지", cls: "bg-slate-200 text-slate-700 ring-slate-300" },
  archived: { label: "노출 중지", cls: "bg-slate-200 text-slate-700 ring-slate-300" },
};
const MEMBERSHIP: Record<string, { label: string; cls: string }> = {
  active: { label: "이용 중", cls: "bg-indigo-100 text-indigo-800 ring-indigo-200" },
  inactive: { label: "결제 전", cls: "bg-slate-100 text-slate-600 ring-slate-200" },
  expired: { label: "이용 만료", cls: "bg-slate-100 text-slate-600 ring-slate-200" },
};
// 아래쪽 그림자가 버튼의 '두께' 역할을 하고, 누르면 그만큼 내려앉으며 그림자가 사라진다
const TONE: Record<Action["tone"], { idle: string; pressed: string }> = {
  green: { idle: "bg-emerald-600 text-white shadow-[0_4px_0_0_#047857] hover:bg-emerald-500", pressed: "bg-emerald-700 text-white" },
  blue: { idle: "bg-blue-600 text-white shadow-[0_4px_0_0_#1d4ed8] hover:bg-blue-500", pressed: "bg-blue-700 text-white" },
  dark: { idle: "bg-slate-800 text-white shadow-[0_4px_0_0_#020617] hover:bg-slate-700", pressed: "bg-slate-950 text-white" },
  outline: { idle: "border border-slate-300 bg-white text-slate-800 shadow-[0_4px_0_0_#cbd5e1] hover:bg-slate-50", pressed: "border border-slate-300 bg-slate-100 text-slate-800" },
  danger: { idle: "border border-rose-300 bg-white text-rose-700 shadow-[0_4px_0_0_#fda4af] hover:bg-rose-50", pressed: "border border-rose-300 bg-rose-100 text-rose-800" },
};

function Badge({ map, value, prefix }: { map: Record<string, { label: string; cls: string }>; value: string; prefix?: string }) {
  const item = map[value] || { label: value, cls: "bg-slate-100 text-slate-600 ring-slate-200" };
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${item.cls}`}>{prefix}{item.label}</span>;
}

/** 지금 상태에서 할 수 있는 일만 보여 준다. */
function profileActions(row: Row): Action[] {
  const name = String(row.display_name || "신청");
  const active = row.membership_status === "active";
  if (row.status === "pending") return [
    { key: "approve-verify", label: "승인 + 인증 배지", change: { status: "approved", verified: true }, tone: "green", done: `'${name}' 신청을 승인하고 인증 배지를 붙였습니다.` },
    { key: "approve", label: "승인만", change: { status: "approved", verified: false }, tone: "blue", done: `'${name}' 신청을 승인했습니다.` },
    { key: "reject", label: "반려", change: { status: "rejected", verified: false }, tone: "danger", done: `'${name}' 신청을 반려했습니다.`, askReason: true },
  ];
  const linked = Boolean(row.member);
  if (row.status === "approved") {
    const payment: Action[] = linked ? [] : [active
      ? { key: "deactivate", label: "이용 중지", change: { membershipStatus: "inactive" }, tone: "outline", done: `'${name}' 이용을 중지했습니다. 노출과 게시가 멈춥니다.`, confirm: `'${name}' 이용을 중지할까요? 프로필과 게시물 노출이 바로 멈춥니다.` }
      : { key: "activate", label: "이용 시작", change: { membershipStatus: "active" }, tone: "dark", done: `'${name}' 이용을 시작했습니다.` }];
    return [
    ...payment,
    row.verified
      ? { key: "unverify", label: "인증 배지 해제", change: { verified: false }, tone: "outline", done: `'${name}'의 인증 배지를 해제했습니다.`, confirm: `'${name}'의 인증 배지를 해제할까요?` }
      : { key: "verify", label: "인증 배지 붙이기", change: { verified: true }, tone: "green", done: `'${name}'에 인증 배지를 붙였습니다.` },
    { key: "reject", label: "승인 취소(반려)", change: { status: "rejected", verified: false, membershipStatus: "inactive" }, tone: "danger", done: `'${name}' 승인을 취소하고 반려했습니다.`, confirm: `'${name}' 승인을 취소하고 반려할까요? 이용과 노출이 모두 멈춥니다.`, askReason: true },
  ];
  }
  return [
    { key: "reopen", label: "다시 검수 대기로", change: { status: "pending" }, tone: "outline", done: `'${name}' 신청을 다시 검수 대기로 돌렸습니다.` },
  ];
}

function postActions(row: Row): Action[] {
  const name = String(row.title || "게시물");
  if (row.status === "pending") return [
    { key: "approve", label: "공개 승인", change: { status: "approved" }, tone: "green", done: `'${name}'을(를) 공개했습니다.` },
    { key: "reject", label: "반려", change: { status: "rejected" }, tone: "danger", done: `'${name}'을(를) 반려했습니다.`, askReason: true },
  ];
  if (row.status === "approved") return [
    { key: "archive", label: "노출 중지", change: { status: "archived" }, tone: "outline", done: `'${name}' 노출을 중지했습니다.`, confirm: `'${name}' 노출을 중지할까요?` },
  ];
  return [{ key: "reopen", label: "다시 검수 대기로", change: { status: "pending" }, tone: "outline", done: `'${name}'을(를) 다시 검수 대기로 돌렸습니다.` }];
}

type View = "pending" | "approved" | "posts";

export default function AdminPartnersPage() {
  const [view, setView] = useState<View | null>(null);
  const [search, setSearch] = useState("");
  const [partners, setPartners] = useState<Row[]>([]);
  const [posts, setPosts] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<{ id: string; key: string } | null>(null);
  const [toast, setToast] = useState("");
  const [flash, setFlash] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchAll = useCallback(async () => {
    const response = await fetch("/api/admin/partners", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "파트너 자료를 불러오지 못했습니다.");
    return { partners: (data.partners || []) as Row[], posts: (data.posts || []) as Row[] };
  }, []);

  useEffect(() => {
    fetchAll()
      .then((data) => { setPartners(data.partners); setPosts(data.posts); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "로그인이 필요합니다."))
      .finally(() => setReady(true));
  }, [fetchAll]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  async function run(kind: "profile" | "post", row: Row, action: Action) {
    if (action.confirm && !window.confirm(action.confirm)) return;
    let reason = "";
    if (action.askReason) {
      const typed = window.prompt(`'${row.display_name || row.title}' 반려 사유를 적어 주세요. 신청한 분의 파트너 센터에 그대로 보입니다. (비워 두면 사유 없이 반려)`, "");
      if (typed === null) return;
      reason = typed;
    }
    setBusy({ id: row.id, key: action.key }); setError("");
    try {
      const response = await fetch("/api/admin/partners", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id: row.id, ...action.change, reason }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "저장하지 못했습니다.");
      const fresh = await fetchAll();
      setPartners(fresh.partners); setPosts(fresh.posts);
      setToast(action.done); setFlash(row.id);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => { setToast(""); setFlash(""); }, 3500);
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setBusy(null);
    }
  }

  const waiting = partners.filter((p) => p.status === "pending").length + posts.filter((p) => p.status === "pending").length;
  useEffect(() => { if (ready && !error) publishTodoCount("/admin/partners", waiting); }, [ready, error, waiting]);

  if (!ready) return <main className="p-8 text-slate-600">관리자 인증 확인 중…</main>;

  const pendingPartners = partners.filter((p) => p.status === "pending");
  // 승인된 파트너: 결제 확인이 남은 곳을 위로
  const approvedPartners = partners.filter((p) => p.status === "approved" || p.status === "suspended")
    .sort((a, b) => Number(a.membership_status === "active") - Number(b.membership_status === "active"));
  const awaitingPayment = approvedPartners.filter((p) => p.status === "approved" && p.membership_status !== "active").length;
  const rejectedPartners = partners.filter((p) => p.status === "rejected");
  const pendingPosts = posts.filter((p) => p.status === "pending");
  const openPosts = [...pendingPosts, ...posts.filter((p) => p.status !== "pending" && p.status !== "rejected" && p.status !== "archived")];
  // 고르지 않았으면 할 일이 있는 화면을 먼저 연다
  const current: View = view ?? (pendingPartners.length ? "pending" : pendingPosts.length ? "posts" : "approved");
  const nameOf = (id: unknown) => String(partners.find((p) => p.id === id)?.display_name || "알 수 없는 파트너");
  const term = search.trim().toLowerCase();
  const hit = (...values: unknown[]) => !term || values.join(" ").toLowerCase().includes(term);
  const shownPartners = approvedPartners.filter((p) => hit(p.display_name, p.owner_name, p.region, p.phone, p.email));
  const shownPosts = openPosts.filter((p) => hit(p.title, p.region, p.target_name, nameOf(p.partner_id)));
  const closedPosts = posts.filter((p) => p.status === "rejected" || p.status === "archived");

  const actionButtons = (kind: "profile" | "post", row: Row, actions: Action[]) => (
    <div className="flex flex-wrap justify-end gap-2">
      {actions.map((action) => {
        const running = busy?.id === row.id && busy.key === action.key;
        return (
          <button key={action.key} type="button" disabled={Boolean(busy)} aria-busy={running} onClick={() => void run(kind, row, action)}
            className={`mb-1 inline-flex select-none items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-bold transition-all duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 ${
              running
                ? `translate-y-1 shadow-[inset_0_2px_4px_rgba(0,0,0,0.25)] ${TONE[action.tone].pressed}`
                : `${TONE[action.tone].idle} hover:-translate-y-px active:translate-y-1 active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.25)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0`
            }`}>
            {running && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
            {running ? "처리 중…" : action.label}
          </button>
        );
      })}
    </div>
  );

  const partnerCard = (row: Row) => (
    <article key={row.id} className={`rounded-2xl border border-slate-200 bg-white p-4 transition ${flash === row.id ? "ring-2 ring-emerald-400" : ""} ${row.status === "rejected" ? "opacity-70" : ""} ${busy?.id === row.id ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700">{row.role === "realtor" ? "공인중개사" : "로컬 파트너"}</span>
            {row.is_test ? <span className="rounded-full bg-violet-600 px-2.5 py-1 text-xs font-bold text-white">테스트</span> : null}
            <Badge map={REVIEW} value={row.status} />
            {row.status === "approved" && <span className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${row.verified ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-slate-50 text-slate-500 ring-slate-200"}`}>{row.verified ? "✓ 인증 배지" : "인증 배지 없음"}</span>}
            {row.status === "approved" && <Badge map={MEMBERSHIP} value={String(row.membership_status || "inactive")} />}
          </div>
          <h3 className="mt-1.5 text-base font-black">{row.display_name}</h3>
          <p className="break-words text-sm text-slate-600">담당 {String(row.owner_name)} · {String(row.region)} · {String(row.phone)} · {String(row.email)}</p>
          {row.address ? <p className="text-sm text-slate-500">주소 {String(row.address)}</p> : null}
          <p className="mt-1 text-sm">{String(row.tagline)}</p>
          {row.review_note ? <p className="mt-1 text-xs font-bold text-rose-700">반려 사유: {String(row.review_note)}</p> : null}
          {Array.isArray(row.replaces) && row.replaces.length > 0 && row.status !== "rejected" && (() => {
            const olds = (row.replaces as string[]).map((id) => partners.find((p) => p.id === id)).filter(Boolean) as Row[];
            return (
              <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                <p className="font-black">⚠️ 예전 신청 대체 요청 {row.replaces.length}건 — 본인 확인 후 승인하세요</p>
                <p className="mt-0.5">이메일·등록번호가 같은 비밀번호 없는 예전 신청을 대신하겠다는 신청입니다. 이메일 인증이 없어 <b>다른 사람이 낸 신청일 수 있습니다.</b> 연락처로 본인 여부를 확인한 뒤 승인하면, 예전 신청은 반려되고 연결된 멤버십이 이 신청으로 옮겨집니다.</p>
                {olds.map((o) => <p key={o.id} className="mt-1 text-amber-800">· {String(o.display_name)} ({String(o.owner_name)} · {String(o.phone)} · {String(o.email)}) · {o.status === "approved" ? "현재 노출 중" : "검수 대기"}</p>)}
              </div>
            );
          })()}
          {row.member ? (() => {
            const m = row.member as { cycle: string; status: string; period_end: string | null; depositor: string };
            const label = ({ pending: "입금 대기", active: "이용 중", grace: "유예 기간", expired: "만료", canceled: "해지", suspended: "정지" } as Record<string, string>)[m.status] || m.status;
            return <p className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
              <span>💳 요금제 {m.cycle === "yearly" ? "연간" : "월간"} · <b>{label}</b>{m.period_end ? ` · ~${fmt(m.period_end)}` : ""} · 입금자명 {m.depositor}</span>
              <Link href="/admin/members" className="font-bold text-blue-700 underline">결제 확인 →</Link>
            </p>;
          })() : row.status !== "rejected" ? <p className="mt-2 text-xs text-slate-500">결제 없이 접수된 신청 · 승인한 뒤 이용 시작을 누르면 매물을 등록할 수 있어요</p> : null}
          <p className="mt-2 text-xs text-slate-500">
            {row.role === "realtor" ? "중개사무소 등록번호" : "사업자등록번호"} {String(row.license_number || row.business_number || "미입력")} · 신청 {fmt(row.created_at)}
            {row.reviewed_at ? ` · 마지막 처리 ${fmt(row.reviewed_at)}` : ""}
            {row.membership_expires_at ? ` · 이용 만료 ${fmt(row.membership_expires_at)}` : ""}
          </p>
        </div>
        {actionButtons("profile", row, profileActions(row))}
      </div>
    </article>
  );

  /** 접힌 한 줄. 손볼 것이 없는 항목은 이름과 상태만 보이고, 누르면 전체가 열린다. */
  const folded = (row: Row, title: string, sub: string, badge: React.ReactNode, card: React.ReactNode) => (
    <details key={row.id} className="group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 hover:border-slate-400 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{title}</span><span className="block truncate text-xs text-slate-600">{sub}</span></span>
        {badge}<span className="text-slate-400 group-open:rotate-90" aria-hidden>›</span>
      </summary>
      <div className="mt-1">{card}</div>
    </details>
  );

  const postCard = (row: Row) => (
    <article key={row.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition ${flash === row.id ? "ring-2 ring-emerald-400" : ""} ${busy?.id === row.id ? "opacity-60" : ""}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-blue-700">{({ listing: "매물", coupon: "쿠폰", event: "이벤트", banner: "오픈 배너" } as Record<string, string>)[String(row.kind)] || String(row.kind)}{row.target_name || row.apartment_id ? ` · ${String(row.target_name || row.apartment_id)}` : ""}{row.ends_at ? ` · ~${String(row.ends_at).slice(0, 10)}` : ""}</span>
          <Badge map={REVIEW} value={row.status} />
        </div>
        <h3 className="mt-1 font-black">{row.title}</h3>
        {row.price_text ? <p className="font-black text-blue-700">{String(row.price_text)}{row.listing && listingSpecLabel(row.listing as ListingDetail) ? <span className="ml-2 text-sm font-normal text-slate-600">{listingSpecLabel(row.listing as ListingDetail)}</span> : null}</p> : null}
        <p className="text-sm text-slate-600">{nameOf(row.partner_id)} · {String(row.region)} · 등록 {fmt(row.created_at)}{row.updated_at !== row.created_at ? ` · 변경 ${fmt(row.updated_at)}` : ""}</p>
        <p className="mt-1 whitespace-pre-wrap text-sm">{String(row.body)}</p>
        {row.contact_url ? <p className="mt-1 break-all text-xs text-slate-500">문의 링크 {String(row.contact_url)}</p> : null}
        {row.review_note ? <p className="mt-1 text-xs font-bold text-rose-700">반려 사유: {String(row.review_note)}</p> : null}
        {Array.isArray(row.photos) && row.photos.length > 0 && <div className="mt-2 flex gap-1.5 overflow-x-auto">{(row.photos as string[]).map((ref, i) => <a key={ref} href={`/api/partner-photos?p=${encodeURIComponent(ref)}`} target="_blank" rel="noreferrer" className="shrink-0">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/api/partner-photos?p=${encodeURIComponent(ref)}`} alt={`첨부 사진 ${i + 1}`} className="h-20 w-20 rounded-lg border object-cover" /></a>)}</div>}
      </div>
      {actionButtons("post", row, postActions(row))}
    </article>
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <AdminHeader title="파트너 검수" desc="자격과 사업자 정보를 확인한 뒤 승인하세요. 결과는 신청자 화면에 바로 보입니다." />

        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}{error.includes("인증") && <Link className="ml-2 underline" href="/admin">관리자 로그인</Link>}</div>}

        <nav data-flat aria-label="검수 종류" className="grid grid-cols-3 rounded-xl bg-slate-200/70 p-1 text-sm">
          {([["pending", "신청", pendingPartners.length], ["approved", "파트너", awaitingPayment], ["posts", "매물·쿠폰", pendingPosts.length]] as [View, string, number][]).map(([key, label, todo]) => (
            <button key={key} type="button" onClick={() => setView(key)} aria-pressed={current === key} className={`min-h-11 rounded-lg font-bold ${current === key ? "bg-white text-slate-900" : "text-slate-600"}`}>
              {label}{todo > 0 && <span className="ml-1.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-xs text-white">{todo}</span>}
            </button>
          ))}
        </nav>

        {current !== "pending" && <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="검색" placeholder={current === "approved" ? "상호·담당자·지역·연락처 검색" : "제목·단지·중개사 검색"} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-sm" />}

        {current === "pending" && (
          <section className="space-y-3">
            {pendingPartners.length ? pendingPartners.map(partnerCard) : <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">새로 검수할 신청이 없습니다.</p>}
            {rejectedPartners.length > 0 && (
              <details className="rounded-2xl border border-slate-200 bg-white p-4">
                <summary className="cursor-pointer text-sm font-semibold text-slate-600">반려한 신청 {rejectedPartners.length}건</summary>
                <div className="mt-3 space-y-3">{rejectedPartners.map(partnerCard)}</div>
              </details>
            )}
          </section>
        )}

        {current === "approved" && (
          <section className="space-y-2">
            <p className="text-sm text-slate-600">이용 중 {approvedPartners.filter((p) => p.status === "approved" && p.membership_status === "active").length}곳 · 이용 시작 대기 {awaitingPayment}곳. <b>이용 시작</b>을 눌러야 매물 등록과 노출이 열립니다.</p>
            {shownPartners.map((p) => p.status === "approved" && p.membership_status !== "active" ? partnerCard(p)
              : folded(p, String(p.display_name), `${p.role === "realtor" ? "공인중개사" : "학원·식당"} · ${String(p.region)} · ${String(p.owner_name)}`, <Badge map={p.status === "approved" ? MEMBERSHIP : REVIEW} value={String(p.status === "approved" ? p.membership_status : p.status)} />, partnerCard(p)))}
            {!shownPartners.length && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{term ? "검색 결과가 없습니다." : "아직 승인된 파트너가 없습니다."}</p>}
          </section>
        )}

        {current === "posts" && (
          <section className="space-y-2">
            {shownPosts.map((p) => p.status === "pending" ? postCard(p)
              : folded(p, String(p.title), `${nameOf(p.partner_id)} · ${String(p.target_name || p.region)}${p.price_text ? ` · ${String(p.price_text)}` : ""}`, <Badge map={REVIEW} value={p.status} />, postCard(p)))}
            {!shownPosts.length && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{term ? "검색 결과가 없습니다." : "등록된 매물·쿠폰이 없습니다."}</p>}
            {closedPosts.length > 0 && (
              <details className="rounded-2xl border border-slate-200 bg-white p-4">
                <summary className="cursor-pointer text-sm font-semibold text-slate-600">반려·노출 중지 {closedPosts.length}건</summary>
                <div className="mt-3 space-y-3">{closedPosts.map(postCard)}</div>
              </details>
            )}
          </section>
        )}
      </div>

      {toast && (
        <div role="status" className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-bold text-white shadow-xl">
          ✅ {toast}
        </div>
      )}
    </main>
  );
}
