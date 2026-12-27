import {notFound} from "next/navigation";
import Link from "next/link";
import SearchTrail from "@/components/SearchTrail";
import {officialNotices} from "@/lib/subscriptionIndex";
import {pageMetadata} from "@/lib/seo";
import {computeStatusAndDDay} from "@/lib/applyhome";

export const dynamic="force-dynamic";
type Props={params:Promise<{id:string}>};
async function lookup(params:Props["params"]){
 const {id}=await params;
 const rows=await officialNotices();
 const n=rows.find(x=>x.id+"-"+x.pblancNo===id);
 if(!n) notFound();
 return {n,rows,path:"/subscriptions/"+id};
}
export async function generateMetadata({params}:Props){
 const {n,path}=await lookup(params);
 return pageMetadata(path,n.name+" "+n.detailType+" 청약 공고 · "+n.recruitDate,
   [n.address,n.totalUnits+"세대",n.receptStartDate+" ~ "+n.receptEndDate,"주택형별 공급금액과 당첨자 발표 일정"].join(" · "));
}
export default async function Page({params}:Props){
 const {n,path,rows}=await lookup(params);
 const {status}=computeStatusAndDDay(n.receptStartDate,n.receptEndDate,n.winnerAnnounceDate);
 return <main className="mx-auto max-w-3xl px-5 pt-10 pb-28 text-slate-800">
 <SearchTrail items={[["홈","/"],["분양·청약","/subscriptions"],[n.name,path]]}/>
 <Link href="/subscriptions" className="text-blue-700">← 분양·청약</Link>
 <p className="mt-10 text-sm font-bold text-indigo-700">{n.region} · {n.detailType} · {status}</p>
 <h1 className="mt-2 text-3xl font-black break-keep">{n.name}</h1>
 <p className="mt-3">{n.address}</p>
 <dl className="my-6 rounded-2xl bg-slate-50 p-5 text-sm">
 {Object.entries({"모집공고일":n.recruitDate,"공급 규모":n.totalUnits?n.totalUnits+"세대":null,"접수 기간":[n.receptStartDate,n.receptEndDate].filter(Boolean).join(" ~ "),"당첨자 발표":n.winnerAnnounceDate,"입주 예정":n.moveInMonth,"시공사":n.company,"공고번호":n.pblancNo}).map(([k,v])=>v?<div key={k} className="flex gap-3 py-2"><dt className="w-24 shrink-0 text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>:null)}
 </dl>
 {!!n.models?.length&&<table className="w-full text-right text-sm"><caption className="text-left font-bold text-lg pb-4">주택형별 공급 정보</caption><thead><tr><th className="text-left">주택형</th><th>일반</th><th>특별</th><th>최고가(만원)</th></tr></thead><tbody>
 {n.models.map((m,i)=><tr key={i} className="border-t border-slate-200"><td className="py-3 text-left">{m.houseType}</td><td>{m.supplyUnits}</td><td>{m.specialSupplyUnits}</td><td>{m.topPriceManwon?.toLocaleString("ko-KR")||"–"}</td></tr>)}
 </tbody></table>}
 {/^https?:\/\//i.test(n.pblancUrl)&&<a className="my-6 block rounded-xl bg-blue-600 py-3 text-center text-white font-bold" href={n.pblancUrl}>청약홈 원문 확인 ↗</a>}
 <h2 className="mt-10 font-bold">{n.region} 다른 청약 공고</h2>
 {rows.filter(x=>x.region===n.region&&x!==n).slice(0,6).map(x=><Link prefetch={false} className="block py-2 text-sm text-blue-700" key={x.id+x.pblancNo} href={"/subscriptions/"+x.id+"-"+x.pblancNo}>{x.recruitDate} · {x.name}</Link>)}
 </main>
}
