import Link from "next/link";
import {getR2JsonObject as read} from "@/lib/r2TransactionArchive";

type Notice={id:string;date:string;issuer:string;title:string;url:string;number?:string;parcel?:string;attachments?:string[]};
type Project={id:string;name:string;aliases:string[];province:string;district:string;address?:string;stage:string;type:string;notices:string[];boundaries:string[];point?:{lat:number;lng:number}};
type Ledger={projects:Record<string,Project>;notices:Record<string,Notice>;events:{day:string;id:string;name:string;to:string;boundaries:string[]}[]};
const prefix="redevelopment/integrated/v1/";
let cache:{key:string;value:Ledger}|undefined;
async function ledger(){
  const meta=await read<{key:string}|null>(prefix+"current.json.gz",null);
  if(!meta?.key.startsWith(prefix))return null;
  if(cache?.key===meta.key)return cache.value;
  const value=await read<Ledger|null>(meta.key,null);
  if(value)cache={key:meta.key,value};
  return value;
}
function News({item:n}:{item:Notice}){
  return <article className="py-4">
    <p className="text-xs text-slate-500">{n.date} · {n.issuer} {n.number} {n.parcel}</p>
    <a href={n.url} target="_blank" rel="noopener noreferrer" className="block mt-1 font-semibold text-blue-800 hover:underline">{n.title} ↗</a>
    {n.attachments?.map((a,i)=><p className="mt-1 text-xs break-all text-slate-600" key={i}>원문 첨부 · {a}</p>)}
  </article>;
}
const normalize=(v:string)=>v.replace(/\s/g,"").toLowerCase();
export default async function Updates({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams;
  const db=await ledger().catch(()=>null);
  if(!db)return <p className="p-8">전국 자료를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.</p>;
  const q=String(params.q||"").slice(0,80),term=normalize(q);
  const projects=params.tab==="projects";
  const page=Math.max(1,Math.floor(Number(params.page)||1));
  const link=(tab:boolean,p=1)=>"?"+new URLSearchParams({tab:tab?"projects":"news",q,page:String(p)});
  const entries=projects?Object.values(db.projects).filter(t=>normalize([t.province,t.district,t.name,...t.aliases,t.address,t.type,t.stage].join(" ")).includes(term))
    .sort((a,b)=>(db.notices[b.notices[0]]?.date||"").localeCompare(db.notices[a.notices[0]]?.date||"")):
    Object.values(db.notices).filter(n=>normalize([n.issuer,n.title,n.number,n.parcel].join(" ")).includes(term)).sort((a,b)=>b.date.localeCompare(a.date));
  const size=25;
  return <main className="max-w-3xl mx-auto px-4 pt-6 pb-32 text-slate-900">
    <Link className="text-sm text-blue-700" href="/redevelopment">← 정비사업 지도</Link>
    <h1 className="my-5 text-2xl font-bold">전국 정비사업 · 고시공고</h1>
    <nav className="flex gap-2">{[false,true].map(t=><Link prefetch={false} key={String(t)} href={link(t)} className={"rounded-full px-4 py-2 text-sm font-semibold "+(t===projects?"bg-blue-700 text-white":"bg-slate-100")}>{t?"사업별 이력":"최근 고시·공고"}</Link>)}</nav>
    <form className="my-4 flex gap-2">
      <input type="hidden" name="tab" value={projects?"projects":"news"}/>
      <input type="search" name="q" defaultValue={q} aria-label="지역 또는 사업명" placeholder="지역, 사업명, 지번 검색" className="min-w-0 flex-1 border border-slate-300 rounded-xl px-3 py-2"/>
      <button className="bg-slate-900 text-white rounded-xl px-5">검색</button>
    </form>
    <p className="text-sm text-slate-600">{entries.length.toLocaleString("ko-KR")}건</p>
    <section className="divide-y divide-slate-200">{entries.slice((page-1)*size,page*size).map(t=>{
      if("title" in t)return <News key={t.id} item={t}/>;
      const point=t.point;
      return <details key={t.id} className="py-4">
        <summary className="cursor-pointer font-bold">{t.name} <span className="text-blue-700 text-sm">{t.stage}</span>
          <p className="text-xs font-normal text-slate-500 mt-2">{t.province} {t.district} · {t.type} · 공고 {t.notices.length}건</p>
        </summary>
        <p className="mt-3 text-sm">{t.address} {point?.lat&&point?.lng?<a className="text-blue-700" target="_blank" rel="noopener noreferrer" href={"https://map.kakao.com/link/map/"+encodeURIComponent(t.name)+","+point.lat+","+point.lng}>위치 보기 ↗</a>:null}</p>
        {t.aliases.length>1&&<p className="text-xs mt-2">관련 명칭 · {t.aliases.join(" / ")}</p>}
        <h2 className="mt-4 text-sm font-bold">자료 반영 이력</h2>
        {db.events.filter(e=>e.id===t.id).reverse().map((e,i)=><p key={i} className="mt-1 text-xs">{e.day} · {e.name} {e.to} · 연결 경계 {e.boundaries.length}개</p>)}
        {t.notices.map(id=>db.notices[id]&&<News key={id} item={db.notices[id]}/>)}
      </details>;
    })}</section>
    <nav className="flex justify-center gap-6 py-4 text-blue-700">{page>1&&<Link href={link(projects,page-1)}>이전</Link>}{page*size<entries.length&&<Link href={link(projects,page+1)}>다음</Link>}</nav>
  </main>;
}
