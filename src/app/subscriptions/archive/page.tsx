import Link from "next/link";
import {notFound} from "next/navigation";
import {officialNotices} from "@/lib/subscriptionIndex";
import {pageMetadata} from "@/lib/seo";
import SearchTrail from "@/components/SearchTrail";
type Props={searchParams:Promise<{q?:string;page?:string}>};
const path="/subscriptions/archive";
function url(page:number,q=""){
 const query=new URLSearchParams();
 if(q)query.set("q",q);
 if(page>1)query.set("page",String(page));
 return path+(query.size?"?"+query:"");
}
export async function generateMetadata({searchParams}:Props){
 const {q,page}=await searchParams;
 if(q)return {title:"분양 공고 검색",alternates:{canonical:path},robots:{index:false,follow:true}};
 return pageMetadata(url(Number(page)||1),"전국 아파트 분양가·청약 공고 모음 "+(Number(page)||1),"청약홈 모집공고일 순으로 마감된 공고와 무순위 청약까지 주택형별 최고 공급금액을 확인하세요.");
}
const norm=(s:string)=>s.toLowerCase().replace(/\s/g,"");
export default async function Archive({searchParams}:Props){
 const params=await searchParams;
 const q=String(params.q||"").trim(),page=Number(params.page||1);
 const rows=(await officialNotices()).filter(n=>!q||norm([n.name,n.address,n.region,n.company,n.pblancNo].join(" ")).includes(norm(q)));
 const pages=Math.ceil(rows.length/50);
 if(!Number.isSafeInteger(page)||page<1||page>Math.max(1,pages))notFound();
 return <main className="mx-auto max-w-3xl px-5 pt-10 pb-28">
 <SearchTrail items={[["홈","/"],["분양·청약","/subscriptions"],["전체 공고",path]]}/>
 <Link className="text-blue-700" href="/subscriptions">← 청약 달력</Link>
 <h1 className="mt-8 text-2xl font-black">전국 분양가·청약 공고</h1>
 <form action={path} className="my-5 flex gap-2"><input defaultValue={q} name="q" aria-label="공고 검색" placeholder="단지명, 지역, 건설사, 공고번호" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3"/><button className="rounded-xl bg-blue-600 px-5 py-3 text-white">검색</button></form>
 <p className="mb-3 text-sm text-slate-600">마감 포함 {rows.length.toLocaleString("ko-KR")}건</p>
 {rows.slice((page-1)*50,page*50).map(n=>{
 const max=Math.max(0,...(n.models||[]).map(m=>m.topPriceManwon));
 return <Link key={n.id+n.pblancNo} prefetch={false} href={"/subscriptions/"+n.id+"-"+n.pblancNo} className="block border-t border-slate-200 py-4 hover:text-blue-700">
 <span className="text-xs text-slate-500">{n.recruitDate} · {n.region} · {n.detailType}</span>
 <strong className="block">{n.name}</strong>{max>0&&<span className="text-sm text-blue-700">최고 공급금액 {max.toLocaleString("ko-KR")}만원</span>}</Link>
 })}
 <nav className="flex justify-center flex-wrap gap-4 text-blue-700">
 {Array.from({length:pages},(_,i)=>i+1).filter(i=>i===1||i===pages||Math.abs(i-page)<=3||i%10===0).map(i=><Link prefetch={false} className={page===i?"font-black underline":""} key={i} href={url(i,q)}>{i}</Link>)}
 </nav></main>
}
