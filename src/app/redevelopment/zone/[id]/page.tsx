import { cache } from "react";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ledger, reportLabels } from "@/lib/renewalLedger";
import { projectPath, resolveProject } from "@/lib/renewalUrl";
import { renewalType } from "@/lib/renewalTypes";
import { REDEVELOPMENT_DATA } from "@/lib/redevelopment";
import { pageMetadata } from "@/lib/seo";
import { isRichProject, NOINDEX } from "@/lib/indexability";
import { SITE_URL } from "@/lib/site";
import RenewalMarket from "@/components/RenewalMarket";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

const load = cache(async (slug: string) => {
  if (!/^[a-f0-9]{32}$/i.test(slug)) notFound();
  const db = await ledger();
  if (!db) throw new Error("Project data unavailable");
  const t = resolveProject(db, "project:" + slug.toLowerCase());
  if (!t) notFound();
  const path = projectPath(t.id);
  if (t.id !== "project:" + slug) permanentRedirect(path);
  const area = [t.province, t.district].filter(Boolean).join(" ");
  const kind = renewalType(t.type || t.name);
  const type = kind === "기타" ? "정비사업" : kind;
  const notices = [...new Set(t.notices)].map(id => db.notices[id]).filter(Boolean)
    .sort((a,b) => (b.date || "").localeCompare(a.date || ""));
  return { db, t, path, area, type, notices };
});

export async function generateMetadata({params}: Props) {
  const { t, area, type, notices, path } = await load((await params).id);
  const title = [area, t.name, t.name.includes(type) ? "" : type].filter(Boolean).join(" ");
  const summary = [t.stage, notices[0]?.title].filter(Boolean).join(" · ");
  return { ...pageMetadata(path, title + " 진행 현황·고시", (title + "의 사업 위치와 추진 현황, 관련 고시 원문을 확인하세요. " + summary).slice(0,160)), ...(isRichProject(t, reportLabels) ? {} : NOINDEX) };
}

export default async function Project({params}: Props) {
  const { db, t, area, type, path, notices } = await load((await params).id);
  const site = (t as typeof t & {site?:string}).site;
  const zone = site && REDEVELOPMENT_DATA.find(z => z.id === site);
  const reports = (t.reports || []).filter(r => reportLabels[r.source] && r.stage);
  const names = [...new Set([...(t.nameHistory || []).map(h => h.name), ...t.aliases])].filter(n => n && n !== t.name);
  const nearby = Object.values(db.projects).filter(p => p.id !== t.id && p.district === t.district &&
    p.province === t.province && !db.redirects?.[p.id] && p.name !== t.name)
    .sort((a,b) => a.id.localeCompare(b.id));
  const next = nearby.findIndex(p => p.id > t.id);
  const links = next < 0 ? nearby : nearby.slice(next).concat(nearby.slice(0,next));
  const trail = [["홈","/"],["정비사업","/redevelopment"],[t.name,path]];
  const schema = {"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:
    trail.map(([name,url],i)=>({"@type":"ListItem",position:i+1,name,item:SITE_URL+url}))};
  const card = "rounded-2xl border border-slate-200 bg-white p-5 sm:p-6";
  return <main className="mx-auto max-w-3xl space-y-5 px-4 pt-7 pb-32 text-slate-900 break-keep">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(schema).replace(/</g,"\\u003c")}}/>
    <nav className="flex gap-3 text-sm text-blue-700"><Link href="/">홈</Link> / <Link href="/redevelopment">정비사업 지도</Link> / <Link href="/redevelopment/updates?tab=projects">전국 사업 목록</Link></nav>
    <header className="rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
      <p className="text-sm text-blue-200">{area} · {type}</p>
      <h1 className="my-3 text-2xl sm:text-3xl font-extrabold break-words">{t.name}</h1>
      {t.address && <p className="text-sm text-slate-300">{t.address}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {t.stage && <strong className="rounded-lg bg-blue-600 px-3 py-2 text-sm">{t.stage}</strong>}
        {t.stageSource === "outline" && <span className="text-sm text-slate-300">구역 지정까지 확인됨 · 이후 단계는 공식 자료에 없음</span>}
        {t.stageDate && <span className="text-sm">{t.stageDate} 기준</span>}
        {(site || t.point || t.boundaries.length > 0) && <Link className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-blue-800" href={"/redevelopment?zone="+encodeURIComponent(site || t.id)}>지도에서 보기 →</Link>}
      </div>
    </header>
    {zone && zone.totalUnits > 0 && <section className={card}><h2 className="font-bold">공급 계획</h2>
      <p className="mt-2">총 {zone.totalUnits.toLocaleString("ko-KR")}세대 {zone.generalUnits > 0 && " · 일반분양 "+zone.generalUnits.toLocaleString("ko-KR")+"세대"}</p></section>}
    {!!reports.length && <section className={card}><h2 className="font-bold">공식 자료별 진행 단계</h2>
      {reports.map((r,i)=><p key={i} className="mt-3 text-sm">{r.date} {r.stage} · {r.link && /^https?:\/\//.test(r.link)?
        <a href={r.link} className="text-blue-700" target="_blank" rel="noopener noreferrer">{reportLabels[r.source]} ↗</a>:reportLabels[r.source]}</p>)}</section>}
    {!!notices.length && <section className={card}><h2 className="mb-2 text-lg font-bold">관련 고시·공고 {notices.length}건</h2>
      {notices.map(n=><article key={n.id} className="border-t border-slate-100 py-3">
        <p className="text-xs text-slate-500">{n.date} · {n.issuer} {n.number}</p>
        <a className="mt-1 block font-semibold text-blue-800" target="_blank" rel="noopener noreferrer" href={n.url}>{n.title} ↗</a>
        {n.attachments?.map((a,i)=><p key={i} className="mt-1 break-all text-xs text-slate-500">{a}</p>)}
      </article>)}</section>}
    {!!names.length && <p className="text-sm text-slate-600">관련 명칭 · {names.join(" · ")}</p>}
    <RenewalMarket id={t.id}/>
    {!!links.length && <section className={card}><h2 className="font-bold">{area} 다른 정비사업</h2>
      {links.slice(0,5).map(p=><Link key={p.id} prefetch={false} className="mt-3 block text-sm text-blue-800" href={projectPath(p.id)}>{p.name} {p.stage && " · "+p.stage}</Link>)}</section>}
  </main>;
}
