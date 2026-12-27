"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Status = "pending" | "active" | "grace" | "expired" | "canceled" | "suspended";
type Plan = "premium" | "realtor" | "business";
type MemberRow = { id: string; name: string; email: string; plan: Plan; cycle: "monthly" | "yearly"; status: Status; daysLeft: number | null; periodEnd: string | null; createdAt: string; renewalRequested: boolean; partnerId: string | null };
type Daily = { day: string; views: number; visitors: number; newVisitors: number };
export type Overview = {
  quality?:{day:string;regions:number;differences:number;missingIndex:number;noCoordinates:number;invalid:number;errors:string[]};
  funnel?:{channels?:{channel:string;signups:number;paid:number}[];days:number;signups:number;paid:number};
  generatedAt: string;
  members: { total: number; using: number; newThisMonth: number; mrr: number; byStatus: Record<Status, number>; byPlan: Record<Plan, Record<Status, number>>; recent: MemberRow[]; expiring: MemberRow[] };
  accounts?: { total: number; last7d: number; active30d: number; byProvider: Record<"kakao" | "naver" | "email", number>; recent: { name: string; email: string; provider: "kakao" | "naver" | "email"; createdAt: string; lastLoginAt: string }[] };
  revenue: { month: string; paid: number; refunded: number; count: number }[];
  permissions: { key: string; label: string; plans: string[]; status: "live" | "planned" }[];
  plans: Record<Plan, { monthly: number; yearly: number; label: string }>;
  partners: { total: number; pending: number; approved: number; live: number; realtor: number; business: number; postsPending: number; postsLive: number; openThreads: number; staleThreads: number };
  community: { total: number; last7d: number; comments: number };
  visitors: null | { searchViews:number; since: string | null; today: Daily; yesterday: Daily | null; uniqueVisitors: { d7: number; d30: number }; views: number; memberViews: number; daily: Daily[]; topPaths: { key: string; count: number }[]; referrers: { key: string; count: number }[]; devices: Record<"mobile" | "tablet" | "desktop", number>; hours: number[] };
  todos: { key: string; label: string; count: number; href: string; tone: "rose" | "amber" | "indigo" }[];
};

export const STATUS_LABEL: Record<Status, string> = { pending: "입금 대기", active: "이용 중", grace: "유예", expired: "만료", canceled: "해지", suspended: "정지" };
const STATUS_TONE: Record<Status, string> = { pending: "bg-rose-50 text-rose-700", active: "bg-emerald-50 text-emerald-700", grace: "bg-amber-50 text-amber-800", expired: "bg-slate-100 text-slate-500", canceled: "bg-slate-100 text-slate-500", suspended: "bg-slate-900 text-white" };
const PLAN_COLUMNS: { id: string; label: string }[] = [{ id: "general", label: "무료" }, { id: "premium", label: "PRO" }, { id: "realtor", label: "중개사" }, { id: "business", label: "학원·식당" }];
const PAGE_NAMES: [RegExp, string][] = [[/^\/$/, "홈"], [/^\/search/, "아파트 찾기"], [/^\/apt\//, "아파트 상세"], [/^\/redevelopment/, "재개발"], [/^\/subscriptions?/, "분양·청약"], [/^\/regional/, "지역정보"], [/^\/community/, "커뮤니티"], [/^\/pricing|^\/membership/, "요금제"], [/^\/partners?/, "파트너"]];
const pageName = (path: string) => PAGE_NAMES.find(([r]) => r.test(path))?.[1];

const n = new Intl.NumberFormat("ko-KR");
const won = (v: number) => (v >= 10000 ? `${n.format(Math.round(v / 1000) / 10)}만원` : `${n.format(v)}원`);
const panel = "rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Delta({ now, before }: { now: number; before?: number | null }) {
  if (before == null) return null;
  const d = now - before;
  if (!d) return <span className="text-xs font-bold text-slate-400">어제와 같음</span>;
  return <span className={`text-xs font-bold ${d > 0 ? "text-emerald-600" : "text-rose-600"}`}>어제보다 {d > 0 ? "▲" : "▼"} {n.format(Math.abs(d))}</span>;
}

function Kpi({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: React.ReactNode }) {
  return (
    <article className={panel}>
      <p className="text-sm font-semibold text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-black tracking-tight tabular-nums">{value}{unit && <span className="ml-1 text-base font-bold text-slate-400">{unit}</span>}</p>
      <div className="mt-1.5 min-h-[1.25rem] text-xs text-slate-500">{sub}</div>
    </article>
  );
}

/** 한 계열 막대: 막대마다 마우스를 올리면 값이 뜬다. */
function Bars({ data, height = 140, highlightLast = true }: { data: { label: string; value: number; tip: string }[]; height?: number; highlightLast?: boolean }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-[2px]" style={{ height }} role="img" aria-label={data.map((d) => d.tip).join(", ")}>
      {data.map((d, i) => (
        <div key={d.label} className="group relative flex h-full flex-1 items-end">
          <div className={`w-full rounded-t-[4px] transition-colors ${highlightLast && i === data.length - 1 ? "bg-indigo-600" : "bg-indigo-300 group-hover:bg-indigo-500"}`} style={{ height: `${d.value ? Math.max(3, (d.value / max) * 100) : 0}%` }} />
          <span className="pointer-events-none absolute -top-8 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-bold text-white group-hover:block">{d.tip}</span>
        </div>
      ))}
    </div>
  );
}

function RankList({ rows, total, render }: { rows: { key: string; count: number }[]; total: number; render: (key: string) => React.ReactNode }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-slate-400">아직 집계된 자료가 없습니다.</p>;
  const max = rows[0].count;
  return (
    <ol className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="relative overflow-hidden rounded-xl bg-slate-50 px-3 py-2">
          <div className="absolute inset-y-0 left-0 bg-indigo-100" style={{ width: `${(r.count / max) * 100}%` }} />
          <div className="relative flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold text-slate-700">{render(r.key)}</span>
            <span className="shrink-0 font-black tabular-nums text-slate-900">{n.format(r.count)}<span className="ml-1 text-[11px] font-bold text-slate-400">{pct(r.count, total)}%</span></span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function useOverview(days: number, enabled: boolean) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/overview?days=${days}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "운영 현황을 불러오지 못했습니다.");
      setData(body); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "운영 현황을 불러오지 못했습니다."); }
    finally { setLoading(false); }
  }, [days]);
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => void load(), 0); // 렌더가 끝난 뒤 불러온다
    return () => clearTimeout(timer);
  }, [load, enabled]);
  return { data, error, loading, reload: load };
}

export function OverviewSection({ data }: { data: Overview }) {
  const v = data.visitors;
  const m = data.members;
  const thisMonth = data.revenue[data.revenue.length - 1];
  const lastMonth = data.revenue[data.revenue.length - 2];
  const {quality:q,funnel:f}=data;
  const todos = data.todos.filter((t) => t.count > 0);
  return (
    <div className="space-y-6">
      <article className={panel}>
        <h2 className="font-bold">신규 가입 → 유료 전환</h2>
        {f?<p className="mt-2">최근 {f.days}일 가입 {f.signups}명 · 순결제 {f.paid}명 · 전환율 {f.signups?(100*f.paid/f.signups).toFixed(1)+"%":"—"}</p>:<p>회원 원장 확인 불가</p>}
        {!!f?.channels?.length && <table className="mt-3 w-full text-center text-xs">
          <caption>가입 전 24시간 첫 유입 경로</caption>
          <thead><tr><th>경로</th><th>가입</th><th>순결제</th><th>전환율</th></tr></thead>
          <tbody>{f.channels.map(c=><tr key={c.channel}><td>{c.channel==="unattributed"?"미확인":c.channel==="direct"?"참조 없음":c.channel==="other"?"기타":c.channel}</td><td>{c.signups}</td><td>{c.paid}</td><td>{(100*c.paid/c.signups).toFixed(1)}%</td></tr>)}</tbody>
        </table>}
        <p className="text-xs text-slate-500">가입 이후 회원 계정과 연결된 멤버십 결제에서 환불을 차감합니다.</p>
        {v&&<p className="mt-2 text-sm">검색 도메인 유입 조회 {v.searchViews}회 · 방문자 {v.uniqueVisitors.d30}명</p>}
      </article>
      {q&&<article className={panel}>
        <h2 className="font-bold">데이터 점검 · {q.day}</h2>
        <p className="mt-2 text-sm">지역 코드 {q.regions}개 · 가격 형식 이상 {q.invalid}건 · 가격 있는 단지 좌표 확인 {q.noCoordinates}곳</p>
        <p className="text-sm">지역 색인 ID 미확인 {q.missingIndex}곳 · 청약 공급 합계 차이 {q.differences}건</p>
        {!!q.errors.length&&<p className="text-red-700">{q.errors.slice(0,5).join(" · ")}</p>}
      </article>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="오늘 방문자" value={v ? n.format(v.today.visitors) : "—"} unit="명" sub={v ? <><Delta now={v.today.visitors} before={v.yesterday?.visitors} /> · 페이지뷰 {n.format(v.today.views)}</> : "방문 집계 저장소 미설정"} />
        <Kpi label="최근 30일 방문자" value={v ? n.format(v.uniqueVisitors.d30) : "—"} unit="명" sub={v ? `7일 ${n.format(v.uniqueVisitors.d7)}명 · 페이지뷰 ${n.format(v.views)}` : ""} />
        <Kpi label="유료 회원 (이용 중)" value={n.format(m.using)} unit="명" sub={`전체 신청 ${n.format(m.total)}명 · 이번 달 신규 ${n.format(m.newThisMonth)}명`} />
        <Kpi label="이번 달 수납" value={won(thisMonth?.paid || 0)} sub={`월 환산 정기 매출 ${won(m.mrr)} · 지난달 ${won(lastMonth?.paid || 0)}`} />
      </section>

      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black">오늘 처리할 일</h2>
          <span className="text-xs text-slate-400">{new Date(data.generatedAt).toLocaleString("ko-KR")} 기준</span>
        </div>
        {todos.length ? (
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {todos.map((t) => (
              <Link key={t.key} href={t.href} className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-bold transition hover:shadow-sm ${t.tone === "rose" ? "border-rose-200 bg-rose-50 text-rose-800" : t.tone === "amber" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-indigo-200 bg-indigo-50 text-indigo-800"}`}>
                <span>{t.label}</span><span className="text-lg font-black tabular-nums">{t.count} →</span>
              </Link>
            ))}
          </div>
        ) : <p className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">✓ 지금 처리할 일이 없습니다.</p>}
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <article className={`${panel} lg:col-span-2`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-black">일별 방문자</h2>
            <span className="text-xs text-slate-400">최근 {v?.daily.length || 0}일 · 막대에 마우스를 올리면 값이 보입니다</span>
          </div>
          {v ? <>
            <div className="mt-5"><Bars data={v.daily.map((d) => ({ label: d.day, value: d.visitors, tip: `${d.day.slice(5)} · 방문자 ${n.format(d.visitors)}명 (신규 ${n.format(d.newVisitors)}) · 조회 ${n.format(d.views)}` }))} /></div>
            <div className="mt-1 flex justify-between text-[11px] text-slate-400"><span>{v.daily[0]?.day.slice(5)}</span><span>오늘</span></div>
            {v.since && <p className="mt-3 text-[11px] text-slate-400">집계 시작: {v.since} · 자체 집계(외부 분석 도구·IP 미저장) · 봇과 관리자 페이지 제외</p>}
            {!v.since && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">아직 쌓인 방문 기록이 없습니다. 이번 배포부터 집계가 시작됩니다.</p>}
          </> : <p className="mt-4 text-sm text-slate-400">R2 저장소가 설정되지 않아 방문을 집계할 수 없습니다.</p>}
        </article>
        <article className={panel}>
          <h2 className="text-lg font-black">월별 수납</h2>
          <div className="mt-5"><Bars height={120} data={data.revenue.map((r) => ({ label: r.month, value: r.paid, tip: `${r.month} · ${won(r.paid)} (${r.count}건)${r.refunded ? ` · 환불 ${won(r.refunded)}` : ""}` }))} /></div>
          <div className="mt-1 flex justify-between text-[11px] text-slate-400"><span>{data.revenue[0]?.month}</span><span>이번 달</span></div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
            <p className="rounded-xl bg-slate-50 p-3">파트너 <b className="block text-lg">{n.format(data.partners.live)}</b>노출 중 / 승인 {data.partners.approved}</p>
            <p className="rounded-xl bg-slate-50 p-3">커뮤니티 글 <b className="block text-lg">{n.format(data.community.total)}</b>최근 7일 {data.community.last7d} · 댓글 {n.format(data.community.comments)}</p>
          </div>
        </article>
      </section>
    </div>
  );
}

export function VisitorSection({ data }: { data: Overview }) {
  const v = data.visitors;
  if (!v) return <section className={panel}><p className="text-sm text-slate-500">R2 저장소가 설정되지 않아 방문을 집계할 수 없습니다.</p></section>;
  const deviceTotal = v.devices.mobile + v.devices.tablet + v.devices.desktop;
  const newTotal = v.daily.reduce((s, d) => s + d.newVisitors, 0);
  const peak = v.hours.indexOf(Math.max(...v.hours));
  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="기간 순방문자" value={n.format(v.uniqueVisitors.d30)} unit="명" sub={`최근 7일 ${n.format(v.uniqueVisitors.d7)}명`} />
        <Kpi label="페이지뷰" value={n.format(v.views)} sub={`방문자 1명당 ${v.uniqueVisitors.d30 ? (v.views / v.uniqueVisitors.d30).toFixed(1) : "0"}쪽`} />
        <Kpi label="처음 온 방문자" value={n.format(newTotal)} unit="명" sub={`순방문자의 ${pct(newTotal, v.uniqueVisitors.d30)}%`} />
        <Kpi label="유료 회원 조회" value={n.format(v.memberViews)} sub={`전체 조회의 ${pct(v.memberViews, v.views)}%`} />
      </section>
      <section className="grid gap-6 lg:grid-cols-2">
        <article className={panel}><h2 className="mb-4 text-lg font-black">많이 본 페이지</h2><RankList rows={v.topPaths} total={v.views} render={(k) => <>{pageName(k) && <span className="mr-1.5 rounded-md bg-white px-1.5 py-0.5 text-[11px] font-bold text-indigo-700">{pageName(k)}</span>}{k}</>} /></article>
        <article className={panel}><h2 className="mb-4 text-lg font-black">유입 경로</h2><RankList rows={v.referrers} total={v.views} render={(k) => k} /></article>
      </section>
      <section className="grid gap-6 lg:grid-cols-2">
        <article className={panel}>
          <h2 className="text-lg font-black">시간대별 조회</h2>
          <p className="mt-1 text-xs text-slate-500">가장 많이 보는 시간: {peak}시~{peak + 1}시 (한국시간)</p>
          <div className="mt-4"><Bars height={110} highlightLast={false} data={v.hours.map((c, h) => ({ label: String(h), value: c, tip: `${h}시 · ${n.format(c)}회` }))} /></div>
          <div className="mt-1 flex justify-between text-[11px] text-slate-400"><span>0시</span><span>12시</span><span>23시</span></div>
        </article>
        <article className={panel}>
          <h2 className="mb-4 text-lg font-black">기기</h2>
          <RankList rows={(["mobile", "desktop", "tablet"] as const).map((k) => ({ key: k, count: v.devices[k] })).filter((r) => r.count > 0)} total={deviceTotal} render={(k) => ({ mobile: "📱 모바일", desktop: "💻 데스크톱", tablet: "📲 태블릿" } as Record<string, string>)[k]} />
        </article>
      </section>
    </div>
  );
}

export function MemberSection({ data }: { data: Overview }) {
  const m = data.members;
  const plans = Object.keys(data.plans) as Plan[];
  const statuses = Object.keys(STATUS_LABEL) as Status[];
  const Row = ({ r }: { r: MemberRow }) => (
    <tr className="border-t border-slate-100">
      <td className="py-2.5 pr-3"><p className="font-bold text-slate-900">{r.name}</p><p className="text-[11px] text-slate-400">{r.email}</p></td>
      <td className="py-2.5 pr-3 text-sm">{data.plans[r.plan].label}<span className="ml-1 text-[11px] text-slate-400">{r.cycle === "yearly" ? "연간" : "월간"}</span></td>
      <td className="py-2.5 pr-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span></td>
      <td className="py-2.5 text-right text-sm tabular-nums text-slate-600">{r.daysLeft != null && (r.status === "active" || r.status === "grace") ? `${r.daysLeft}일 남음` : r.createdAt.slice(0, 10)}</td>
    </tr>
  );
  const acc = data.accounts;
  const PROVIDER_LABEL = { kakao: "카카오", naver: "네이버", email: "이메일" } as const;
  return (
    <div className="space-y-6">
      {acc && (
        <section className={panel}>
          <h2 className="text-lg font-black">가입 계정</h2>
          <p className="mt-1 text-xs text-slate-500">카카오·네이버 간편가입과 이메일 가입 계정입니다. 유료 등급은 아래 요금제별 현황에서 따로 관리합니다.</p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-6">
            {[["전체", acc.total], ["7일 신규", acc.last7d], ["30일 접속", acc.active30d], ["카카오", acc.byProvider.kakao], ["네이버", acc.byProvider.naver], ["이메일", acc.byProvider.email]].map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-slate-50 p-3"><p className="text-[11px] font-bold text-slate-500">{label}</p><p className="mt-1 text-xl font-black tabular-nums">{value}</p></div>
            ))}
          </div>
          {acc.recent.length > 0 && (
            <table className="mt-4 w-full text-sm">
              <tbody>
                {acc.recent.map((r) => (
                  <tr key={`${r.provider}-${r.createdAt}`} className="border-t border-slate-100">
                    <td className="py-2 pr-3"><p className="font-bold text-slate-900">{r.name}</p><p className="text-[11px] text-slate-400">{r.email || "이메일 미동의"}</p></td>
                    <td className="py-2 pr-3 text-xs font-bold text-slate-600">{PROVIDER_LABEL[r.provider]}</td>
                    <td className="py-2 text-right text-xs tabular-nums text-slate-500">가입 {r.createdAt.slice(0, 10)} · 최근 {r.lastLoginAt.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
      <section className={panel}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-black">요금제별 회원 현황</h2>
          <Link href="/admin/members" className="text-sm font-bold text-indigo-700">결제 확인·연장·환불은 회원·결제 관리에서 →</Link>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-center text-sm">
            <thead><tr className="text-xs text-slate-500"><th className="py-2 text-left">요금제</th>{statuses.map((s) => <th key={s} className="py-2">{STATUS_LABEL[s]}</th>)}<th className="py-2">합계</th><th className="py-2 text-right">요금 (월/연)</th></tr></thead>
            <tbody>
              {plans.map((p) => {
                const total = statuses.reduce((s, st) => s + m.byPlan[p][st], 0);
                return (
                  <tr key={p} className="border-t border-slate-100">
                    <td className="py-3 text-left font-bold">{data.plans[p].label}</td>
                    {statuses.map((s) => <td key={s} className={`py-3 tabular-nums ${m.byPlan[p][s] ? "font-black text-slate-900" : "text-slate-300"}`}>{m.byPlan[p][s]}</td>)}
                    <td className="py-3 font-black tabular-nums">{total}</td>
                    <td className="py-3 text-right text-xs text-slate-500">{n.format(data.plans[p].monthly)}원 / {n.format(data.plans[p].yearly)}원</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-slate-400">무료 회원은 소셜 간편가입이 아직 브라우저에만 저장되어 서버에서 셀 수 없습니다. 무료 이용 규모는 방문자 탭의 순방문자로 확인하세요.</p>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <article className={panel}>
          <h2 className="text-lg font-black">최근 신청 회원</h2>
          {m.recent.length ? <table className="mt-3 w-full"><tbody>{m.recent.map((r) => <Row key={r.id} r={r} />)}</tbody></table> : <p className="mt-4 text-sm text-slate-400">아직 신청한 회원이 없습니다.</p>}
        </article>
        <article className={panel}>
          <h2 className="text-lg font-black">14일 안에 만료되는 회원</h2>
          {m.expiring.length ? <table className="mt-3 w-full"><tbody>{m.expiring.map((r) => <Row key={r.id} r={r} />)}</tbody></table> : <p className="mt-4 text-sm text-slate-400">곧 만료되는 회원이 없습니다.</p>}
        </article>
      </section>

      <section className={panel}>
        <h2 className="text-lg font-black">회원 등급별 권한</h2>
        <p className="mt-1 text-xs text-slate-500">요금제 화면·기능 잠금·서버 권한이 모두 이 표(entitlements)를 따릅니다. 이용 중·유예 상태일 때만 유료 권한이 열립니다.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="text-xs text-slate-500"><th className="py-2 text-left">기능</th>{PLAN_COLUMNS.map((c) => <th key={c.id} className="w-20 py-2 text-center">{c.label}</th>)}</tr></thead>
            <tbody>
              {data.permissions.map((f) => (
                <tr key={f.key} className="border-t border-slate-100">
                  <td className="py-2 pr-3 text-slate-700">{f.label}{f.status === "planned" && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">준비 중</span>}</td>
                  {PLAN_COLUMNS.map((c) => <td key={c.id} className="py-2 text-center">{f.plans.includes(c.id) ? <span className="font-black text-emerald-600" aria-label="포함">✓</span> : <span className="text-slate-300" aria-label="미포함">—</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
