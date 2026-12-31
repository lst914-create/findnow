import { listFieldVisits } from "@/lib/fieldVisitStore";
import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { FEATURES, PLAN_PRICES, type PaidPlan } from "@/lib/entitlements";
import { listAccounts } from "@/lib/accountStore";
import { listMembers, memberStatus, memberStoreConfigured, type MemberStatus } from "@/lib/memberStore";
import { autoRejectDuplicatePartners, listPartnerPosts, listPartnerProfiles, listPartnerThreads, partnerMembershipLive } from "@/lib/partnerStore";
import { getR2JsonObject } from "@/lib/r2TransactionArchive";
import { analyticsConfigured, kstDay, readDay } from "@/lib/siteAnalytics";
import { listSupportTickets } from "@/lib/supportStore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PLANS: PaidPlan[] = ["premium", "realtor", "business"];
const STATUSES: MemberStatus[] = ["pending", "active", "grace", "expired", "canceled", "suspended"];
const top = (map: Record<string, number>, n: number) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n).map(([key, count]) => ({ key, count }));

// 방문 집계는 날짜 조각을 모두 읽어야 해서, 1분 동안은 같은 결과를 다시 쓴다 (오늘 날짜는 매번 새로 읽음).
const dayCache = new Map<string, { at: number; value: Awaited<ReturnType<typeof readDay>> }>();
async function cachedDay(day: string, today: string) {
  const hit = dayCache.get(day);
  if (hit && (day !== today ? Date.now() - hit.at < 600000 : Date.now() - hit.at < 30000)) return hit.value;
  const value = await readDay(day);
  dayCache.set(day, { at: Date.now(), value });
  return value;
}

async function visitorStats(rangeDays: number) {
  if (!analyticsConfigured()) return null;
  const now = Date.now();
  const today = kstDay(now);
  const days = Array.from({ length: rangeDays }, (_, i) => kstDay(now - (rangeDays - 1 - i) * 86400000));
  const rows = await Promise.all(days.map((day) => cachedDay(day, today).catch(() => null)));
  const unique = (from: number) => { const set = new Set<string>(); rows.slice(from).forEach((r) => r?.visitorIds.forEach((v) => set.add(v))); return set.size; };
  const paths: Record<string, number> = {}, referrers: Record<string, number> = {};
  const devices = { mobile: 0, tablet: 0, desktop: 0 };
  const hours = Array(24).fill(0) as number[];
  let memberViews = 0, views = 0;
  rows.forEach((r) => {
    if (!r) return;
    views += r.views; memberViews += r.memberViews;
    for (const [k, v] of Object.entries(r.paths)) paths[k] = (paths[k] || 0) + v;
    for (const [k, v] of Object.entries(r.referrers)) referrers[k] = (referrers[k] || 0) + v;
    (Object.keys(devices) as (keyof typeof devices)[]).forEach((k) => { devices[k] += r.devices[k]; });
    r.hours.forEach((v, i) => { hours[i] += v; });
  });
  const daily = rows.map((r, i) => ({ day: days[i], views: r?.views || 0, visitors: r?.visitorIds.size || 0, newVisitors: r?.newVisitors.length || 0 }));
  const firstDay = daily.find((d) => d.views > 0)?.day || null;
  return {
    since: firstDay,
    today: daily[daily.length - 1],
    yesterday: daily[daily.length - 2] || null,
    uniqueVisitors: { d7: unique(Math.max(0, rangeDays - 7)), d30: unique(0) },
    views, memberViews,
    searchViews: top(referrers,Infinity).filter(r=>/^(www\.|m\.)?(google\.(com|co\.kr)|search\.naver\.com|search\.daum\.net|bing\.com)$/.test(r.key)).reduce((sum,r)=>sum+r.count,0), daily, topPaths: top(paths, 12), referrers: top(referrers, 8), devices, hours,
  };
}

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!memberStoreConfigured()) return NextResponse.json({ error: "R2 저장소가 설정되지 않았습니다." }, { status: 503 });
  const now = Date.now();
  const rangeDays = Math.min(90, Math.max(7, Number(request.nextUrl.searchParams.get("days")) || 30));

  let accountsOk=true;
  const [members, partners, posts, community, visitors, supportTickets, accounts, visits] = await Promise.all([
    listMembers().catch(() => {accountsOk=false;return []}),
    listPartnerProfiles().then(autoRejectDuplicatePartners).catch(() => []),
    listPartnerPosts().catch(() => []),
    getR2JsonObject<{ posts: { createdAt: string; comments: unknown[]; partnerId?: string }[] } | null>("customer-data/community/v1/posts.json.gz", null).catch(() => null),
    visitorStats(rangeDays).catch(() => null),
    listSupportTickets().catch(() => []),
    listAccounts().catch(() => {accountsOk=false;return []}),
    listFieldVisits().catch(() => []),
  ]);
  const threads = (await Promise.all(partners.filter((p) => p.status === "approved").map((p) => listPartnerThreads(p.id).catch(() => [])))).flat();

  // ── 회원·권한 ──
  const rows = members.map((m) => {
    const status = memberStatus(m, now);
    const daysLeft = m.period_end ? Math.ceil((Date.parse(m.period_end) - now) / 86400000) : null;
    return { id: m.id, name: m.name, email: m.email, plan: m.plan, cycle: m.cycle, status, daysLeft, periodEnd: m.period_end, createdAt: m.created_at, renewalRequested: Boolean(m.renewal_requested_at), partnerId: m.partner_id, payments: m.payments };
  });
  const byPlan = Object.fromEntries(PLANS.map((plan) => [plan, Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.plan === plan && r.status === s).length]))])) as Record<PaidPlan, Record<MemberStatus, number>>;
  const using = rows.filter((r) => r.status === "active" || r.status === "grace");
  const monthKey = (iso: string) => kstDay(Date.parse(iso)).slice(0, 7);
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(now + 9 * 3600000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - (11 - i)); return d.toISOString().slice(0, 7); });
  const revenue = months.map((month) => {
    const pays = rows.flatMap((r) => r.payments).filter((p) => monthKey(p.paid_at) === month);
    return { month, paid: pays.filter((p) => p.kind === "payment").reduce((s, p) => s + p.amount, 0), refunded: pays.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amount, 0), count: pays.filter((p) => p.kind === "payment").length };
  });
  const mrr = using.reduce((s, r) => s + (r.cycle === "yearly" ? Math.round(PLAN_PRICES[r.plan].yearly / 12) : PLAN_PRICES[r.plan].monthly), 0);
  const newThisMonth = rows.filter((r) => monthKey(r.createdAt) === months[11]).length;

  const permissions = FEATURES.map((f) => ({ key: f.key, label: f.label, plans: f.plans, status: f.status }));

  // ── 파트너·커뮤니티 ──
  const partnerSummary = {
    total: partners.length,
    pending: partners.filter((p) => p.status === "pending").length,
    approved: partners.filter((p) => p.status === "approved").length,
    live: partners.filter((p) => p.status === "approved" && partnerMembershipLive(p, now)).length,
    realtor: partners.filter((p) => p.role === "realtor").length,
    business: partners.filter((p) => p.role === "business").length,
    postsPending: posts.filter((p) => p.status === "pending").length,
    postsLive: posts.filter((p) => p.status === "approved" && (!p.ends_at || Date.parse(p.ends_at) > now)).length,
    openThreads: threads.filter((t) => t.status === "open").length,
    staleThreads: threads.filter((t) => t.status === "open" && now - Date.parse(t.updated_at) > 2 * 86400000).length,
  };
  const communityPosts = community?.posts || [];
  const communitySummary = {
    total: communityPosts.length,
    last7d: communityPosts.filter((p) => now - Date.parse(p.createdAt) < 7 * 86400000).length,
    comments: communityPosts.reduce((s, p) => s + (p.comments?.length || 0), 0),
  };

  // ── 처리할 일 (우선순위 순) ──
  const todos = [
    { key: "pending_payment", label: "입금 확인 대기", count: rows.filter((r) => r.status === "pending").length, href: "/admin/members", tone: "rose" },
    { key: "partner_review", label: "파트너 자격 검수 대기", count: partnerSummary.pending, href: "/admin/partners", tone: "rose" },
    { key: "post_review", label: "매물·쿠폰·배너 검수 대기", count: partnerSummary.postsPending, href: "/admin/partners", tone: "amber" },
    { key: "grace", label: "유예 기간 회원 (3일 안에 기능 닫힘)", count: rows.filter((r) => r.status === "grace").length, href: "/admin/members", tone: "amber" },
    { key: "expiring", label: "7일 안에 만료되는 회원", count: rows.filter((r) => r.status === "active" && (r.daysLeft ?? 99) <= 7).length, href: "/admin/members", tone: "amber" },
    { key: "renewal", label: "연장 요청", count: rows.filter((r) => r.renewalRequested).length, href: "/admin/members", tone: "indigo" },
    { key: "support", label: "답변 대기 고객센터 문의", count: supportTickets.filter((t) => t.status === "open").length, href: "/admin/support", tone: "rose" },
    { key: "visit_refund", label: "환불을 정해야 하는 임장 요청", count: visits.filter((v) => v.payment?.refund === "needed").length, href: "/admin/field-visits", tone: "rose" },
    { key: "visit_open", label: "맡을 중개사를 기다리는 임장 요청", count: visits.filter((v) => v.status === "open").length, href: "/admin/field-visits", tone: "amber" },
    { key: "stale_threads", label: "2일 넘게 답이 없는 파트너 문의", count: partnerSummary.staleThreads, href: "/admin/partners", tone: "indigo" },
  ];

  const since=kstDay(now-(rangeDays-1)*86400000);
  const cohort=new Map(accounts.filter(a=>kstDay(Date.parse(a.created_at))>=since).map(a=>[a.id,Date.parse(a.created_at)]));
  const net=new Map<string,number>();
  for(const m of members){
    if(!m.account_id||!cohort.has(m.account_id))continue;
    for(const p of m.payments)if(Date.parse(p.paid_at)>=cohort.get(m.account_id)!)
      net.set(m.account_id,(net.get(m.account_id)||0)+p.amount);
  }
  const channels = new Map<string,{channel:string;signups:number;paid:number}>();
  for (const a of accounts) {
    if (!cohort.has(a.id)) continue;
    const channel = a.acquisition || "unattributed";
    const row = channels.get(channel) ?? {channel, signups:0, paid:0};
    row.signups++;
    if ((net.get(a.id) ?? 0) > 0) row.paid++;
    channels.set(channel,row);
  }
  const quality=await getR2JsonObject("quality/status.json.gz",null).catch(()=>null);
  return NextResponse.json({
    quality,
    funnel:accountsOk?{channels:[...channels.values()],days:rangeDays,signups:cohort.size,paid:[...net.values()].filter(v=>v>0).length}:null,
    generatedAt: new Date(now).toISOString(),
    members: {
      total: rows.length, using: using.length, newThisMonth, mrr,
      byStatus: Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length])),
      byPlan,
      recent: rows.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8).map(({ payments: _p, ...r }) => { void _p; return r; }),
      expiring: rows.filter((r) => (r.status === "active" || r.status === "grace") && (r.daysLeft ?? 99) <= 14).sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0)).slice(0, 8).map(({ payments: _p, ...r }) => { void _p; return r; }),
    },
    accounts: {
      total: accounts.length,
      last7d: accounts.filter((a) => now - Date.parse(a.created_at) < 7 * 86400000).length,
      active30d: accounts.filter((a) => now - Date.parse(a.last_login_at) < 30 * 86400000).length,
      byProvider: { kakao: accounts.filter((a) => a.provider === "kakao").length, naver: accounts.filter((a) => a.provider === "naver").length, email: accounts.filter((a) => a.provider === "email").length },
      recent: accounts.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8)
        .map((a) => ({ name: a.name, email: a.email, provider: a.provider, createdAt: a.created_at, lastLoginAt: a.last_login_at })),
    },
    revenue,
    permissions,
    plans: PLAN_PRICES,
    partners: partnerSummary,
    community: communitySummary,
    visitors,
    todos,
  }, { headers: { "Cache-Control": "no-store" } });
}
