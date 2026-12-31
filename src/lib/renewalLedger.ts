import {getR2JsonObject as read} from "./r2TransactionArchive";
import {applyOfficialToLedger} from "./renewalOfficial";
import {applyManualToLedger,manual} from "./renewalManual";

export type LedgerNotice={id:string;date:string;issuer:string;title:string;url:string;number?:string;parcel?:string;attachments?:string[]};
export type LedgerProject={id:string;name:string;aliases:string[];province:string;district:string;address?:string;stageDate?:string;stage:string;stageSource?:string;type:string;notices:string[];boundaries:string[];point?:{lat:number;lng:number};
  sources?:string[];nameHistory?:{source:string;day:string;name:string}[];reports?:{source:string;name:string;stage:string;date?:string;link:string}[]};
export type Ledger={evidenceKey?:string;archive?:Record<string,LedgerProject>;redirects?:Record<string,string>;projects:Record<string,LedgerProject>;notices:Record<string,LedgerNotice>;events:{day:string;id:string;name:string;to:string;boundaries:string[]}[]};

export const reportLabels:Record<string,string>={seoulPlan:"서울플랜+",seoulStats:"서울시 정비사업 통계",seoulCleanup:"정비사업 정보몽땅",busanSite:"부산시 사업지",ggStreet:"경기도 가로주택",ggDistrict:"경기도청",icSmall:"인천 소규모주택","busan-maintenance-api":"부산시 정비사업","incheon-maintenance-monthly":"인천시 정비사업",national:"국토교통부",site:"찾아줘",seoul:"서울시 공간정보"};

const prefix="redevelopment/integrated/v1/";
let cache:{key:string;base:Ledger;version:string;value:Ledger}|undefined;
export async function ledger(){
  const meta=await read<{key:string}|null>(prefix+"current.json.gz",null);
  if(!meta?.key.startsWith(prefix))return null;
  const fixes=await manual();
  if(cache?.key===meta.key&&cache.version===fixes.version)return cache.value;
  // 공식 사업 목록 기준 단계·종료·누락 보정 (renewalOfficial.ts)
  let base=cache?.key===meta.key?cache.base:null;
  if(!base){
    const raw=await read<Ledger|null>(meta.key,null);
    if(!raw)return null;
    base=applyOfficialToLedger(raw);
  }
  // 운영자가 확인해 고친 값이 마지막에 온다 (renewalManual.ts)
  cache={key:meta.key,base,version:fixes.version,value:applyManualToLedger(base,fixes)};
  return cache.value;
}
