import {getR2JsonObject,isR2TransactionArchiveConfigured} from "./r2TransactionArchive";
import type {RedevelopmentZone, RedevelopmentNotice} from "./redevelopment";
import {STAGE_PROGRESSION_ORDER as order} from "./redevelopmentStageValidator";
import {normalizeRenewalStage} from "./renewalStage";
import {applyOfficialToView} from "./renewalOfficial";
type News={id:string;issuer:string;date:string;title:string;url:string};
type Details={stage:string;date?:string;latest:News[]};
type View={
  geometryKey?:string;
  redirects?:Record<string,string>;
  catalog?:{id:string;site?:string;name:string;region:string;type:string;stage:string}[];
  sites:Record<string,Details>;
  registry:Record<string,{uid:string;name:string;type:string;stage:string;url?:string;site?:string;latest?:News}>;
  hidden:string[];
  markers:{id:string;name:string;type:string;stage:string;latest:News;point:{lat:number;lng:number}}[];
};
const prefix="redevelopment/integrated/v1/";
let cache:{expires:number;data:Promise<View|null>}|undefined;
export function renewalView(){
  if(!isR2TransactionArchiveConfigured())return Promise.resolve(null);
  if(cache&&Date.now()<cache.expires)return cache.data;
  const data=getR2JsonObject<{viewKey:string}|null>(prefix+"current.json.gz",null)
    .then(m=>m?.viewKey.startsWith(prefix+"views/")?getR2JsonObject<View|null>(m.viewKey,null):null)
    .then(v=>v?applyOfficialToView(v):null)
    .catch(()=>{cache=undefined;return null});
  cache={expires:Date.now()+180000,data};
  return data;
}
export async function mergeRenewalView(zones:RedevelopmentZone[]){
  const view=await renewalView();
  if(!view)return zones;
  const ids=new Map<string,string | undefined>();
  for(const p of view.catalog || []){
    if(p.site)ids.set(p.site,ids.has(p.site)?undefined:p.id);
  }
  return zones.flatMap(zone=>{
    const z={...zone,permanentProjectId:ids.get(zone.id)};
    const row=view.sites[z.id];
    if(!row)return [z];
    const newer=row.date&&row.date>=String(z.statusDate||"").replaceAll(".","-");
    if(newer&&row.stage==="해제")return [];
    // 원장 단계 표기("관리처분계획인가", "이주 및 철거" 등)를 표준 단계로 맞춘 뒤 비교한다.
    const stage=normalizeRenewalStage(row.stage).status;
    const update=Boolean(newer&&stage&&order[stage]>order[z.status]);
    const notices:RedevelopmentNotice[]=row.latest.map(n=>({
      id:n.id,title:n.title,org:n.issuer,date:n.date,type:"고시",link:n.url
    }));
    const unique=new Map([...z.notices,...notices].map(n=>[n.title,n]));
    return [{...z,...(update&&stage?{status:stage,statusDate:row.date!.replaceAll("-",".")}:{}),
      notices:[...unique.values()].sort((a,b)=>b.date.localeCompare(a.date))}];
  });
}
