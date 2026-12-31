import {getR2JsonObject as get} from './r2TransactionArchive';
export type Auction={name:string;no:string;start:string;end:string;price:string;method:string};
type Index={at:number;byId:Record<string,Auction[]>};
export const base='redevelopment/onbid/v1/';
export function openBids(data:Index|null,id:string){
 // 일일 수집 주기 24시간에 예약 실행 지연 여유 6시간을 둔다.
 if(!data||Date.now()-data.at>=30*3600000)return null;
 const now=new Date(Date.now()+32400000).toISOString().replace(/\D/g,'').slice(0,12);
 return (Object.hasOwn(data.byId,id)?data.byId[id]:[]).filter(x=>x.end>now);
}
export const onbid=()=>get<Index|null>(base+'current.json.gz',null).catch(()=>null);
