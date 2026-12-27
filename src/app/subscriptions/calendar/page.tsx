import SearchTrail from "@/components/SearchTrail";
import Client from "./Client";
import {recentNotices} from "@/lib/subscriptionIndex";
import Link from "next/link";
export const dynamic="force-dynamic";
export default async function Page(){
 const initial=await recentNotices().catch(()=>[]);
 return <><SearchTrail items={[["홈","/"],["분양·청약","/subscriptions"],["청약 달력","/subscriptions/calendar"]]}/><Client initial={initial}/>{!!initial.length&&<section className="mx-auto max-w-6xl px-5 pb-28">
 <h2 className="text-lg font-bold">주요 청약 공고</h2>
 {initial.slice(0,12).map(n=><Link prefetch={false} key={n.id+n.pblancNo} className="block py-2 text-sm text-blue-700" href={"/subscriptions/"+n.id+"-"+n.pblancNo}>{n.recruitDate} · {n.name}</Link>)}
 </section>}</>;
}
