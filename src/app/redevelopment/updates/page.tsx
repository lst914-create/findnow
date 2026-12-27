import SearchTrail from "@/components/SearchTrail";
import {permanentRedirect} from "next/navigation";
import {projectPath,resolveProject} from "@/lib/renewalUrl";
import {pageMetadata} from "@/lib/seo";
import {onbid,openBids} from '@/lib/onbid';
import RenewalMarket from "@/components/RenewalMarket";
import Link from "next/link";
import {renewalType,renewalTypes} from "@/lib/renewalTypes";
import {ledger,reportLabels,type LedgerNotice} from "@/lib/renewalLedger";

type Notice=LedgerNotice;
const labels=reportLabels;
function News({item:n}:{item:Notice}){
  return <article className="py-4">
    <p className="text-xs text-slate-500">{n.date} · {n.issuer} {n.number} {n.parcel}</p>
    <a href={n.url} target="_blank" rel="noopener noreferrer" className="block mt-1 font-semibold text-blue-800 hover:underline">{n.title} ↗</a>
    {n.attachments?.map((a,i)=><p className="mt-1 text-xs break-all text-slate-600" key={i}>원문 첨부 · {a}</p>)}
  </article>;
}
const normalize=(v:string)=>v.replace(/\s/g,"").toLowerCase();
export async function generateMetadata({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams;
  const path="/redevelopment/updates";
  if(params.tab==="onbid")return pageMetadata(path+"?tab=onbid","전국 정비구역 온비드 공매","정비구역별 입찰 진행 및 예정 물건과 공매 일정을 확인하세요.");
  const projects=params.tab==="projects";
  const query=new URLSearchParams();
  if(projects)query.set("tab","projects");
  if(projects&&renewalTypes.some(t=>t===params.kind))query.set("kind",String(params.kind));
  const page=Number(params.page);
  if(Number.isSafeInteger(page)&&page>1)query.set("page",String(page));
  const title=(projects?"전국 정비사업 목록":"전국 정비사업 고시·공고")+(query.has("kind")?" · "+query.get("kind"):"")+(query.has("page")?" · "+page+"페이지":"");
  return {...pageMetadata(path+(query.size?"?"+query:""),title,"지역별 정비사업 현황과 지자체의 최신 고시 원문을 확인하세요."),...(params.q?{robots:{index:false,follow:true}}:{})};
}

export default async function Updates({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams;
  const db=await ledger().catch(()=>null);
  if(!db)return <p className="p-8">전국 자료를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.</p>;
  const q=String(params.q||"").slice(0,80),term=normalize(q);
  if(params.tab==='projects'&&/^project:[a-f0-9]{32}$/.test(q)){
    const target=resolveProject(db,q);
    if(target)permanentRedirect(projectPath(target.id));
  }
  if(params.tab==='onbid'){
    const data=await onbid();
    const list=Object.values(db.projects).map(t=>({t,n:new Set(openBids(data,t.id)?.map(x=>x.no)).size})).filter(x=>x.n).sort((a,b)=>b.n-a.n);
    return <main className="max-w-3xl mx-auto px-4 pt-6 pb-32">
      <Link className="text-blue-700" href="/redevelopment">← 정비사업 지도</Link>
      <SearchTrail items={[["홈","/"],["재개발 지도","/redevelopment"],["온비드 공매","/redevelopment/updates?tab=onbid"]]}/>
      <h1 className="my-4 font-bold text-xl">정비구역 내 온비드 공매</h1>
      <p className="text-sm text-slate-600">{openBids(data,'')===null?'최신 자료 조회 불가':list.length+'개 사업 · 대표 지번이 구역 안에 있는 입찰 진행·예정 물건'}</p>
      {list.map(({t,n})=><div key={t.id} className="mt-5"><Link className="font-bold text-blue-700" href={projectPath(t.id)}>{t.province} {t.district} · {t.name} ({n}건) ↗</Link>
      <RenewalMarket id={t.id}/></div>)}
    </main>;
  }
  const projects=params.tab==="projects";
  const page=Math.max(1,Math.floor(Number(params.page)||1));
  const kind=renewalTypes.find(t=>t===params.kind)||"전체";
  const link=(tab:boolean,p=1)=>"?"+new URLSearchParams({tab:tab?"projects":"news",q,kind,page:String(p)});
  const projectId=/^project:[0-9a-f]{32}$/.test(q)?db.redirects?.[q]||q:"";
  const history=projectId?db.archive?.[projectId]:undefined;
  const items=history?[history]:Object.values(db.projects).filter(t=>projectId||kind==="전체"||renewalType(t.type)===kind);
  const entries=projects?items.filter(t=>projectId?t.id===projectId:normalize([t.id,t.province,t.district,t.name,...t.aliases,t.address,t.type,t.stage].join(" ")).includes(term))
    .sort((a,b)=>(db.notices[b.notices[0]]?.date||"").localeCompare(db.notices[a.notices[0]]?.date||"")):
    Object.values(db.notices).filter(n=>normalize([n.issuer,n.title,n.number,n.parcel].join(" ")).includes(term)).sort((a,b)=>b.date.localeCompare(a.date));
  const size=25;
  return <main className="max-w-3xl mx-auto px-4 pt-6 pb-32 text-slate-900">
    <Link className="text-sm text-blue-700" href="/redevelopment">← 정비사업 지도</Link>
    <SearchTrail items={[["홈","/"],["재개발 지도","/redevelopment"],projects?["전국 정비사업","/redevelopment/updates?tab=projects"]:["고시공고","/redevelopment/updates"]]}/>
    <h1 className="my-5 text-2xl font-bold">{projects?"전국 정비사업 목록":"전국 정비사업 · 고시공고"}</h1>
    <Link className="block text-sm text-blue-700 mb-3" href="?tab=onbid">전국 정비구역 공매 보기 ↗</Link>
    <nav className="flex gap-2">{[false,true].map(t=><Link prefetch={false} key={String(t)} href={link(t)} className={"rounded-full px-4 py-2 text-sm font-semibold "+(t===projects?"bg-blue-700 text-white":"bg-slate-100")}>{t?"사업별 이력":"최근 고시·공고"}</Link>)}</nav>
    <form className="my-4 flex gap-2">
      <input type="hidden" name="tab" value={projects?"projects":"news"}/>
      {projects&&<select aria-label="사업 유형" name="kind" defaultValue={kind} className="max-w-[36%] border rounded-xl text-sm">
        <option value="전체">전체 유형</option>
        {renewalTypes.map(t=><option key={t}>{t}</option>)}
      </select>}
      <input type="search" name="q" defaultValue={q} aria-label="지역 또는 사업명" placeholder="지역, 사업명, 지번 검색" className="min-w-0 flex-1 border border-slate-300 rounded-xl px-3 py-2"/>
      <button className="bg-slate-900 text-white rounded-xl px-5">검색</button>
    </form>
    <p className="text-sm text-slate-600">{entries.length.toLocaleString("ko-KR")}건</p>
    <section className="divide-y divide-slate-200">{entries.slice((page-1)*size,page*size).map(t=>{
      if("title" in t)return <News key={t.id} item={t}/>;
      const point=t.point;
      const reports=(t.reports||[]).filter(r=>labels[r.source]&&r.stage);
      const official=reports.find(r=>r.date)||reports.find(r=>r.source!=="seoulCleanup")||reports[0];
      const names=t.nameHistory?.length?t.nameHistory:db.events.filter(e=>e.id===t.id).map(e=>({day:e.day,name:e.name,source:""}));
      return <details key={t.id} open={projectId===t.id} className="py-4">
        <summary className="cursor-pointer font-bold">{history?"이전 자료 · ":""}{t.name} <span className="text-blue-700 text-sm">{!official||t.stage==="해제"||t.stage==="준공"||(t.stageDate&&official.date&&t.stageDate>official.date)?t.stage:official.stage+" · "+labels[official.source]}</span>
          <p className="text-xs font-normal text-slate-500 mt-2">{t.province} {t.district} · {t.type?.replace(/^\d+\)/,"")} · 공고 {t.notices.length}건</p>
        </summary>
        {projectId===t.id&&!history&&<RenewalMarket id={t.id}/>}
        <p className="mt-3 text-sm">{t.address} {point?.lat&&point?.lng?<a className="text-blue-700" target="_blank" rel="noopener noreferrer" href={"https://map.kakao.com/link/map/"+encodeURIComponent(t.name)+","+point.lat+","+point.lng}>위치 보기 ↗</a>:null}</p>
        <Link prefetch={false} className="text-blue-700 text-xs" href={history?"?tab=projects&q="+encodeURIComponent(t.id):projectPath(t.id)}>사업 상세보기 →</Link>
        {t.reports?.map((r,i)=><a key={i} href={r.link} target="_blank" rel="noopener noreferrer" className="block mt-2 text-xs text-blue-800">{labels[r.source]||"공식 자료"} · {r.stage} {r.date} ↗</a>)}
        <h2 className="mt-4 text-sm font-bold">명칭 이력</h2>
        {names.map((h,i)=><p key={i} className="mt-1 text-xs">{h.day} 확인 · {h.source?labels[h.source.split(":")[0]]||"공식 자료":"이전 원장"} · {h.name}</p>)}
        <h2 className="mt-4 text-sm font-bold">자료 반영 이력</h2>
        {db.events.filter(e=>e.id===t.id).reverse().map((e,i)=><p key={i} className="mt-1 text-xs">{e.day} · {e.name} {e.to} · 연결 경계 {e.boundaries.length}개</p>)}
        {t.notices.map(id=>db.notices[id]&&<News key={id} item={db.notices[id]}/>)}
      </details>;
    })}</section>
    <nav className="flex justify-center gap-6 py-4 text-blue-700">{page>1&&<Link href={link(projects,page-1)}>이전</Link>}{page*size<entries.length&&<Link href={link(projects,page+1)}>다음</Link>}</nav>
  </main>;
}
