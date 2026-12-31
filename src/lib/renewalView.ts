import {getR2JsonObject,isR2TransactionArchiveConfigured} from "./r2TransactionArchive";
import type {RedevelopmentZone, RedevelopmentNotice} from "./redevelopment";
import {STAGE_PROGRESSION_ORDER as order} from "./redevelopmentStageValidator";
import {normalizeRenewalStage} from "./renewalStage";
import {applyOfficialToView} from "./renewalOfficial";
import {applyManualToView,manual} from "./renewalManual";
type News={id:string;issuer:string;date:string;title:string;url:string};
type Details={stage:string;date?:string;settled?:boolean;latest:News[]};
type View={
  geometryKey?:string;
  redirects?:Record<string,string>;
  /** 사업 ID → 직접 정리한 구역 ID (운영자 수정 전 기준) */
  siteOf?:Record<string,string>;
  catalog?:{id:string;site?:string;name:string;region:string;type:string;stage:string}[];
  sites:Record<string,Details>;
  registry:Record<string,{uid:string;name:string;type:string;stage:string;url?:string;site?:string;latest?:News}>;
  hidden:string[];
  markers:{id:string;name:string;type:string;stage:string;latest:News;point:{lat:number;lng:number}}[];
};
const prefix="redevelopment/integrated/v1/";
let cache:{expires:number;data:Promise<View|null>}|undefined;
let applied:{base:View;version:string;value:View}|undefined;
/** 사업 하나에만 연결된 구역만 담는다. 여러 사업이 걸린 구역은 어느 값인지 알 수 없어 고치지 않는다. */
function uniqueSites(catalog:NonNullable<View["catalog"]>){
  const count=new Map<string,number>();
  for(const c of catalog)if(c.site)count.set(c.site,(count.get(c.site)||0)+1);
  return Object.fromEntries(catalog.flatMap(c=>c.site&&count.get(c.site)===1?[[c.id,c.site]]:[]));
}
function baseView(){
  if(cache&&Date.now()<cache.expires)return cache.data;
  const data=getR2JsonObject<{viewKey:string}|null>(prefix+"current.json.gz",null)
    .then(m=>m?.viewKey.startsWith(prefix+"views/")?getR2JsonObject<View|null>(m.viewKey,null):null)
    .then(v=>v?applyOfficialToView({...v,siteOf:uniqueSites(v.catalog||[])}):null)
    .catch(()=>{cache=undefined;return null});
  cache={expires:Date.now()+180000,data};
  return data;
}
export async function renewalView():Promise<View|null>{
  if(!isR2TransactionArchiveConfigured())return null;
  const [base,fixes]=await Promise.all([baseView(),manual()]);
  if(!base)return null;
  // 운영자가 고친 값은 저장분(3분)을 기다리지 않고 바로 적용한다
  if(applied?.base!==base||applied.version!==fixes.version)applied={base,version:fixes.version,value:applyManualToView(base,fixes)};
  return applied.value;
}
export async function mergeRenewalView(zones:RedevelopmentZone[]){
  const [view,{fixes}]=await Promise.all([renewalView(),manual()]);
  if(!view)return zones;
  const ids=new Map<string,string | undefined>();
  for(const p of view.catalog || []){
    if(p.site)ids.set(p.site,ids.has(p.site)?undefined:p.id);
  }
  // 운영자가 "해제"·"준공"으로 고친 사업은 목록에서 빠져 ids로 찾을 수 없으므로 원래 연결로 확인한다
  const fixBySite=new Map(Object.entries(fixes).flatMap(([id,f])=>{const site=view.siteOf?.[id];return site?[[site,f] as const]:[]}));
  return zones.flatMap(original=>{
    const fix=fixBySite.get(original.id),fixed=fix?.stage?normalizeRenewalStage(fix.stage):null;
    if(fixed&&(fixed.closed||fixed.status==="준공"))return [];
    const zone=fix?{...original,...(fix.name?{name:fix.name}:{}),...(fixed?.status?{status:fixed.status,statusDate:(fix.stageDate||"").replaceAll("-",".")||"-"}:{})}:original;
    const z={...zone,permanentProjectId:ids.get(zone.id)};
    const row=view.sites[z.id];
    if(!row)return [z];
    // 근거가 있는 날짜(공식 자료로 확정했거나 그날 고시가 있는 것)만 믿는다. 옛 정리값의 날짜가 바로잡은 단계를 되돌리지 않게.
    const proven=row.settled||row.latest.some(n=>n.date===row.date);
    const newer=proven&&row.date&&row.date>=String(z.statusDate||"").replaceAll(".","-");
    if(newer&&row.stage==="해제")return [];
    // 원장 단계 표기("관리처분계획인가", "이주 및 철거" 등)를 표준 단계로 맞춘 뒤 비교한다.
    const stage=normalizeRenewalStage(row.stage).status;
    const update=Boolean((newer||row.settled)&&stage&&order[stage]>order[z.status]&&!fixed);
    const notices:RedevelopmentNotice[]=row.latest.map(n=>({
      id:n.id,title:n.title,org:n.issuer,date:n.date,type:"고시",link:n.url
    }));
    const unique=new Map([...z.notices,...notices].map(n=>[n.title,n]));
    return [{...z,...(update&&stage?{status:stage,statusDate:row.date?.replaceAll("-",".")||"-"}:{}),
      notices:[...unique.values()].sort((a,b)=>b.date.localeCompare(a.date))}];
  });
}
