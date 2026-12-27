import { getR2JsonObject } from "./r2TransactionArchive";
import { computeStatusAndDDay, type SubscriptionNotice } from "./applyhome";

let cache: {at:number;rows:SubscriptionNotice[]} | undefined;
export async function officialNotices(){
  if (cache && Date.now()-cache.at < 600000) return cache.rows;
  let rows=await getR2JsonObject<SubscriptionNotice[]>("subscriptions/official/v1/notices.json.gz",[]).catch(()=>[]);
  if(!rows.length)rows=await getR2JsonObject<SubscriptionNotice[]>("subscriptions/official/v1/previous.json.gz",[]).catch(()=>cache?.rows||[]);
  if(!rows.length) throw Error("Missing official subscription archive");
  cache={at:Date.now(),rows};
  return rows;
}
let current:{rows:SubscriptionNotice[];day:number;data:SubscriptionNotice[]}|undefined;
export async function getAllSubscriptionNotices(){
 const today=Math.floor((Date.now()+32400000)/86400000);
 const rows=await officialNotices();
 if(current?.rows===rows&&current.day===today)return current.data;
 const data=rows.map(({models:_,...n})=>({...n,...computeStatusAndDDay(n.receptStartDate,n.receptEndDate,n.winnerAnnounceDate)}))
 .sort((a,b)=>Number(b.status==="청약접수중")-Number(a.status==="청약접수중")||Number(b.status==="접수예정")-Number(a.status==="접수예정")||b.recruitDate.localeCompare(a.recruitDate));
 current={rows,day:today,data};
 return data;
}
export async function recentNotices(){
  const rows=await officialNotices();
  const counts=new Map<string,number>();
  return rows.filter(n=>{
    const count=counts.get(n.type)||0;
    counts.set(n.type,count+1);
    return count<(n.type==="APT"?600:300);
  }).map(({models:_,...n})=>({...n,...computeStatusAndDDay(n.receptStartDate,n.receptEndDate,n.winnerAnnounceDate)}))
    .sort((a,b)=>Number(b.status==="청약접수중")-Number(a.status==="청약접수중")||Number(b.status==="접수예정")-Number(a.status==="접수예정")||b.recruitDate.localeCompare(a.recruitDate));
}
