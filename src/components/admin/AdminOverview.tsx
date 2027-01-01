"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { publishTodos } from "@/components/admin/AdminShell";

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
const panel = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Delta({ now, before }: { now: number; before?: number | null }) {
  if (before == null) return null;
  const d = now - before;
  if (!d) return <span className="text-xs font-bold text-slate-400">어제와 같음</span>;
  return <span className={`text-xs font-bold ${d > 0 ? "text-emerald-600" : "text-rose-600"}`}>어제보다 {d > 0 ? "▲" : "▼"} {n.format(Math.abs(d))}</span>;
}

function Kpi({ label, value, unit, sub, href }: { label: string; value: string; unit?: string; sub?: React.ReactNode; href?: string }) {
  const body = <>
    <p className="text-sm font-semibold text-slate-600">{label}</p>
    <p className="mt-0.5 whitespace-nowrap text-2xl font-black tracking-tight tabular-nums">{value}{unit && <span className="ml-0.5 text-sm font-bold text-slate-500">{unit}</span>}</p>
    <div className="text-xs text-slate-500">{sub}</div>
  </>;
  const box = "block rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4";
  return href ? <Link data-kpi href={href} className={`${box} hover:border-slate-400`}>{body}</Link> : <article className={box}>{body}</article>;
}

/** 한 계열 막대. 누르거나 마우스를 올린 막대의 값을 위 한 줄에 적는다(휴대폰에는 마우스가 없다). */
function Bars({ data, height = 110, start }: { data: { label: string; value: number; tip: string }[]; height?: number; start?: number }) {
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const current = data.find((d) => d.label === picked) ?? data[start ?? data.length - 1];
  if (!data.some((d) => d.value)) return <p className="mt-2 text-sm text-slate-500">이 기간에는 기록이 없습니다.</p>;
  return (
    <>
      <p className="mt-1 min-h-5 text-sm font-semibold text-slate-700" aria-live="polite">{current?.tip}</p>
      <div className={`mt-2 flex items-end border-b border-slate-200 ${data.length > 45 ? "gap-px" : "gap-[2px]"}`} style={{ height }} role="img" aria-label={data.map((d) => d.tip).join(", ")}>
        {data.map((d) => (
          <div key={d.label} onClick={() => setPicked(d.label)} onMouseEnter={() => setPicked(d.label)} className="flex h-full flex-1 cursor-pointer items-end">
            <div className={`w-full rounded-t-[3px] ${d === current ? "bg-indigo-700" : "bg-indigo-300"}`} style={{ height: `${d.value ? Math.max(3, (d.value / max) * 100) : 0}%` }} />
          </div>
        ))}
      </div>
    </>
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
      setData(body); setError(""); publishTodos(body.todos);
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

/** 할 일 → 핵심 숫자 → 추이 순서. 휴대폰 첫 화면에 할 일과 숫자가 모두 들어오게 짧게 쓴다. */
export function OverviewSection({ data }: { data: Overview }) {
  const v = data.visitors;
  const m = data.members;
  const thisMonth = data.revenue[data.revenue.length - 1];
  const lastMonth = data.revenue[data.revenue.length - 2];
  const { quality: q, funnel: f } = data;
  const todos = data.todos.filter((t) => t.count > 0);
  const qIssues = q ? q.invalid + q.noCoordinates + q.missingIndex + q.differences + q.errors.length : 0;
  return (
    <div className="space-y-4">
      <section className={panel}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-black">처리할 일{todos.length > 0 && <span className="ml-1.5 text-rose-700">{n.format(todos.reduce((s, t) => s + t.count, 0))}건</span>}</h2>
          <span className="text-xs text-slate-500">{new Date(data.generatedAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 기준</span>
        </div>
        {todos.length ? (
          <ul data-flat className="mt-2 divide-y divide-slate-100 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
            {todos.map((t) => (
              <li key={t.key}><Link href={t.href} className="flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-blue-700">
                <span className={`h-2 w-2 shrink-0 rounded-full ${t.tone === "rose" ? "bg-rose-600" : t.tone === "amber" ? "bg-amber-500" : "bg-indigo-500"}`} aria-hidden />
                <span className="min-w-0 flex-1">{t.label}</span><b className="tabular-nums">{t.count}건</b><span className="text-slate-400" aria-hidden>›</span>
              </Link></li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm font-semibold text-emerald-700">✓ 지금 처리할 일이 없습니다.</p>}
      </section>

      <section className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <Kpi href="/admin?tab=visitors" label="오늘 방문자" value={v ? n.format(v.today.visitors) : "—"} unit="명" sub={v ? <Delta now={v.today.visitors} before={v.yesterday?.visitors} /> : "집계 저장소 미설정"} />
        <Kpi href="/admin?tab=visitors" label="30일 방문자" value={v ? n.format(v.uniqueVisitors.d30) : "—"} unit="명" sub={v ? `최근 7일 ${n.format(v.uniqueVisitors.d7)}명` : ""} />
        <Kpi href="/admin/members" label="유료 회원" value={n.format(m.using)} unit="명" sub={`이번 달 신청 ${n.format(m.newThisMonth)}명`} />
        <Kpi href="/admin/members" label="이번 달 수납" value={won(thisMonth?.paid || 0)} sub={`지난달 ${won(lastMonth?.paid || 0)}`} />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className={panel}>
          <h2 className="text-base font-black">일별 방문자</h2>
          {v ? <>
            <Bars data={v.daily.map((d) => ({ label: d.day, value: d.visitors, tip: `${d.day.slice(5).replace("-", "/")} · ${n.format(d.visitors)}명 (처음 ${n.format(d.newVisitors)}) · 조회 ${n.format(d.views)}` }))} />
            <div className="mt-1 flex justify-between text-xs text-slate-500"><span>{v.daily[0]?.day.slice(5).replace("-", "/")}</span><span>오늘</span></div>
          </> : <p className="mt-3 text-sm text-slate-500">저장소가 설정되지 않아 방문을 집계할 수 없습니다.</p>}
        </article>
        <article className={panel}>
          <h2 className="text-base font-black">월별 수납</h2>
          <Bars data={data.revenue.map((r) => ({ label: r.month, value: r.paid, tip: `${r.month.replace("-", "년 ")}월 · ${won(r.paid)} (${r.count}건)${r.refunded ? ` · 환불 ${won(Math.abs(r.refunded))}` : ""}` }))} />
          <div className="mt-1 flex justify-between text-xs text-slate-500"><span>{data.revenue[0]?.month.replace("-", ".")}</span><span>이번 달</span></div>
        </article>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className={panel}>
          <h2 className="text-base font-black">가입 후 결제{f && <span className="ml-1.5 text-xs font-semibold text-slate-500">최근 {f.days}일</span>}</h2>
          {f ? <>
            <dl className="mt-2 grid grid-cols-3 divide-x divide-slate-100 text-center">
              {[["가입", `${n.format(f.signups)}명`], ["결제", `${n.format(f.paid)}명`], ["전환율", f.signups ? `${(100 * f.paid / f.signups).toFixed(1)}%` : "—"]].map(([k, x]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="text-base font-black tabular-nums">{x}</dd></div>)}
            </dl>
            {!!f.channels?.length && (
              <details className="mt-3 border-t border-slate-100 pt-2 text-sm">
                <summary className="cursor-pointer font-semibold text-slate-600">어디서 들어와 가입했는지 보기</summary>
                <table className="mt-2 w-full tabular-nums">
                  <thead><tr className="text-xs text-slate-500"><th className="py-1 text-left">들어온 곳</th><th className="text-right">가입</th><th className="text-right">결제</th><th className="text-right">전환율</th></tr></thead>
                  <tbody>{f.channels.map((c) => <tr key={c.channel} className="border-t border-slate-100"><td className="py-1.5">{c.channel === "unattributed" ? "확인 안 됨" : c.channel === "direct" ? "직접 접속" : c.channel === "other" ? "기타" : c.channel}</td><td className="text-right">{c.signups}</td><td className="text-right">{c.paid}</td><td className="text-right">{(100 * c.paid / c.signups).toFixed(1)}%</td></tr>)}</tbody>
                </table>
                <p className="mt-1 text-xs text-slate-500">가입 전 24시간 안의 첫 유입 기준이며, 환불된 결제는 뺍니다.</p>
              </details>
            )}
          </> : <p className="mt-2 text-sm text-slate-500">가입 기록을 불러오지 못했습니다.</p>}
        </article>
        <article className={panel}>
          <h2 className="text-base font-black">서비스 상태</h2>
          <dl className="mt-1 divide-y divide-slate-100 text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&>div]:py-2 [&_dd]:text-right [&_dd]:font-semibold [&_dt]:shrink-0 [&_dt]:text-slate-600">
            <div><dt>파트너</dt><dd>노출 중 {n.format(data.partners.live)}곳 / 승인 {n.format(data.partners.approved)}곳</dd></div>
            <div><dt>커뮤니티</dt><dd>글 {n.format(data.community.total)}개 · 7일 새 글 {n.format(data.community.last7d)}개</dd></div>
            <div><dt>월 정기 매출</dt><dd>{won(m.mrr)}</dd></div>
            {q && <div><dt>데이터 점검 <span className="text-xs text-slate-500">{Number(q.day.slice(5, 7))}월 {Number(q.day.slice(8, 10))}일 기준</span></dt><dd className={qIssues ? "text-amber-800" : "text-emerald-700"}>{qIssues ? `확인할 항목 ${n.format(qIssues)}개` : "이상 없음"}</dd></div>}
          </dl>
          {q && qIssues > 0 && (
            <details className="border-t border-slate-100 pt-2 text-sm">
              <summary className="cursor-pointer font-semibold text-slate-600">데이터 점검 자세히 보기</summary>
              <p className="mt-1 leading-6 text-slate-600">{q.day} 점검 · 지역 {q.regions}개<br />가격 형식 이상 {q.invalid}건 · 좌표 확인 {q.noCoordinates}곳<br />지역 색인 미확인 {q.missingIndex}곳 · 청약 공급 합계 차이 {q.differences}건</p>
              {q.errors.length > 0 && <p className="mt-1 break-all text-rose-700">{q.errors.slice(0, 5).join(" · ")}</p>}
            </details>
          )}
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
    <div className="space-y-4">
      <section className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <Kpi label="기간 순방문자" value={n.format(v.uniqueVisitors.d30)} unit="명" sub={`최근 7일 ${n.format(v.uniqueVisitors.d7)}명`} />
        <Kpi label="페이지뷰" value={n.format(v.views)} sub={`방문자 1명당 ${v.uniqueVisitors.d30 ? (v.views / v.uniqueVisitors.d30).toFixed(1) : "0"}쪽`} />
        <Kpi label="처음 온 방문자" value={n.format(newTotal)} unit="명" sub={`순방문자의 ${pct(newTotal, v.uniqueVisitors.d30)}%`} />
        <Kpi label="회원 조회" value={n.format(v.memberViews)} sub={`전체 조회의 ${pct(v.memberViews, v.views)}%`} />
      </section>
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className={panel}><h2 className="mb-4 text-base font-black">많이 본 페이지</h2><RankList rows={v.topPaths} total={v.views} render={(k) => <>{pageName(k) && <span className="mr-1.5 rounded-md bg-white px-1.5 py-0.5 text-[11px] font-bold text-indigo-700">{pageName(k)}</span>}{k}</>} /></article>
        <article className={panel}><h2 className="text-base font-black">유입 경로</h2><p className="mb-3 text-xs text-slate-500">검색 사이트에서 들어온 조회 {n.format(v.searchViews)}회</p><RankList rows={v.referrers} total={v.views} render={(k) => k} /></article>
      </section>
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className={panel}>
          <h2 className="text-base font-black">시간대별 조회</h2>
          <p className="mt-1 text-xs text-slate-500">가장 많이 보는 시간은 {peak}시~{peak + 1}시입니다.</p>
          <Bars start={peak} data={v.hours.map((c, h) => ({ label: String(h), value: c, tip: `${h}시 · ${n.format(c)}회` }))} />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400"><span>0시</span><span>12시</span><span>23시</span></div>
        </article>
        <article className={panel}>
          <h2 className="mb-4 text-base font-black">기기</h2>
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
      <td className="py-2.5 pr-3"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span></td>
      <td className="whitespace-nowrap py-2.5 text-right text-sm tabular-nums text-slate-600">{r.daysLeft != null && (r.status === "active" || r.status === "grace") ? `${r.daysLeft}일 남음` : r.createdAt.slice(0, 10)}</td>
    </tr>
  );
  const acc = data.accounts;
  const PROVIDER_LABEL = { kakao: "카카오", naver: "네이버", email: "이메일" } as const;
  return (
    <div className="space-y-4">
      {acc && (
        <section className={panel}>
          <h2 className="text-base font-black">가입 계정</h2>
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {[["전체", acc.total], ["7일 신규", acc.last7d], ["30일 접속", acc.active30d], ["카카오", acc.byProvider.kakao], ["네이버", acc.byProvider.naver], ["이메일", acc.byProvider.email]].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 px-3 py-2"><p className="text-xs font-semibold text-slate-600">{label}</p><p className="text-lg font-black tabular-nums">{value}</p></div>
            ))}
          </div>
          {acc.recent.length > 0 && (
            <table className="mt-4 w-full text-sm">
              <tbody>
                {acc.recent.map((r) => (
                  <tr key={`${r.provider}-${r.createdAt}`} className="border-t border-slate-100">
                    <td className="py-2 pr-3"><p className="font-bold text-slate-900">{r.name}</p><p className="text-[11px] text-slate-400">{r.email || "이메일 미동의"}</p></td>
                    <td className="py-2 pr-3 text-xs font-bold text-slate-600">{PROVIDER_LABEL[r.provider]}</td>
                    <td className="py-2 text-right text-xs tabular-nums text-slate-500">가입 {r.createdAt.slice(2, 10)}<br />접속 {r.lastLoginAt.slice(2, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
      <section className={panel}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-black">요금제별 회원 현황</h2>
          <Link href="/admin/members" className="text-sm font-bold text-indigo-700">결제 확인·연장·환불 →</Link>
        </div>
        <ul className="mt-2 divide-y divide-slate-100">
          {plans.map((p) => {
            const used = statuses.filter((s) => m.byPlan[p][s] > 0);
            return (
              <li key={p} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
                <div><p className="font-bold">{data.plans[p].label}</p><p className="text-xs text-slate-500">월 {n.format(data.plans[p].monthly)}원 · 연 {n.format(data.plans[p].yearly)}원</p></div>
                <p className="flex flex-wrap gap-1.5">
                  {used.length ? used.map((s) => <span key={s} className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_TONE[s]}`}>{STATUS_LABEL[s]} {m.byPlan[p][s]}</span>) : <span className="text-sm text-slate-500">회원 없음</span>}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className={panel}>
          <h2 className="text-base font-black">최근 신청 회원</h2>
          {m.recent.length ? <table className="mt-3 w-full"><tbody>{m.recent.map((r) => <Row key={r.id} r={r} />)}</tbody></table> : <p className="mt-4 text-sm text-slate-400">아직 신청한 회원이 없습니다.</p>}
        </article>
        <article className={panel}>
          <h2 className="text-base font-black">14일 안에 만료되는 회원</h2>
          {m.expiring.length ? <table className="mt-3 w-full"><tbody>{m.expiring.map((r) => <Row key={r.id} r={r} />)}</tbody></table> : <p className="mt-4 text-sm text-slate-400">곧 만료되는 회원이 없습니다.</p>}
        </article>
      </section>

      <details className={panel}>
        <summary className="cursor-pointer text-base font-black">회원 등급별 권한 표</summary>
        <p className="mt-1 text-xs text-slate-500">이용 중·유예 상태일 때만 유료 권한이 열립니다.</p>
        <div className="mt-3">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-slate-500"><th className="py-2 text-left">기능</th>{PLAN_COLUMNS.map((c) => <th key={c.id} className="w-12 break-keep py-2 text-center sm:w-20">{c.label}</th>)}</tr></thead>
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
      </details>
    </div>
  );
}
