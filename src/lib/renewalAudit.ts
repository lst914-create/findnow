// 재개발·재건축 자료에서 틀렸을 수 있는 곳을 찾아 목록으로 만든다. 고칠지는 운영자가 정한다.
import {normalizeRenewalStage} from "./renewalStage";
import {REDEVELOPMENT_STAGES_ORDER} from "./redevelopment";
import {districtKey,nameKey,shortProvince,type Decision} from "./renewalManual";
import type {Brief,Candidate,Issue,Report} from "./renewalAuditTypes";
import {reportLabels,type Ledger,type LedgerProject} from "./renewalLedger";

/** 다른 단계 이름과 엇갈려 보여도 틀린 것이 아닌 자료: 일부 준공, 절차 이름(신속통합기획)의 진행 상태,
 *  소규모 사업을 인가 전에도 "조합설립인가"로 적는 정보몽땅 표기, 더 최근 고시보다 오래된 기록 */
const settledBy=(p:LedgerProject,source:string,r:Report)=>/일부|부분/.test(r.stage)
  ||(source==="seoulPlan"&&/기획|대상지/.test(r.stage))
  ||(source==="seoulCleanup"&&r.stage==="조합설립인가"&&/가로주택|소규모|자율주택/.test(p.type+p.name));
const rank=(s:string)=>{const n=normalizeRenewalStage(s);return n.closed?99:n.status?REDEVELOPMENT_STAGES_ORDER.indexOf(n.status):-1};
/** 출처마다 다른 단계 이름을 사이트 표준 이름으로 바꿔 제안한다. "준공(일부)"는 구역이 끝난 것이 아니므로 제안하지 않는다. */
const suggestion=(r?:Report)=>{if(!r||/일부/.test(r.stage))return {};const n=normalizeRenewalStage(r.stage);return n.closed||n.status?{suggest:n.closed?"해제":n.status as string,suggestFrom:r}:{}};
const DONE=REDEVELOPMENT_STAGES_ORDER.indexOf("준공");
export const brief=(p:LedgerProject):Brief=>({id:p.id,name:p.name,type:(p.type||"").replace(/^\d+\)/,""),stage:p.stage,address:p.address||""});

export function findIssues(db:Ledger,candidates:Record<string,Candidate>):Issue[]{
  const out:Issue[]=[];
  for(const p of Object.values(db.projects)){
    const usable=(p.reports||[]).filter(r=>r.stage);
    const label=(r:NonNullable<LedgerProject["reports"]>[number])=>({label:reportLabels[r.source]||(r.source==="local-standard-national"?"전국 표준데이터":/^[\x00-\x7F]+$/.test(r.source)?"공공데이터":r.source),stage:r.stage,date:r.date||"",link:r.link||""});
    const reports=usable.map(label);
    const compared=usable.filter(r=>!settledBy(p,r.source,label(r))).map(label);
    const mine=rank(p.stage);
    const base={province:shortProvince(p.province),district:p.district,name:p.name,project:brief(p),reports};
    const sig=reports.map(r=>r.label+r.stage+r.date).join("|");
    const top=[...compared].sort((a,b)=>rank(b.stage)-rank(a.stage))[0];
    // 고시나 승인 날짜가 있는 단계는 날짜 없는(또는 더 오래된) 기록보다 믿을 수 있다
    const curated=!p.stageSource&&(p.sources||[]).some(s=>s.startsWith("site:")); // 직접 정리한 날짜는 고시 날짜가 아닐 수 있다
    const dated=Boolean(!curated&&p.stageDate&&!(top?.date&&top.date>p.stageDate));
    if(!p.stage||p.stageSource==="outline")out.push({...base,key:"nostage:"+p.id,kind:"nostage",sig,...suggestion(top)});
    else if(top&&rank(top.stage)>mine)out.push({...base,key:"behind:"+p.id,kind:"behind",sig,...suggestion(top)});
    else if(top&&rank(top.stage)<mine&&mine<DONE&&!dated)out.push({...base,key:"ahead:"+p.id,kind:"ahead",sig,...suggestion(top)});
    if(!p.point&&!p.boundaries.length&&mine<DONE)out.push({...base,key:"nolocation:"+p.id,kind:"nolocation",sig:"location"});
  }
  const live=(id:string)=>{for(let i=0;i<10&&db.redirects?.[id];i++)id=db.redirects[id];return db.projects[id]};
  for(const [id,c] of Object.entries(candidates)){
    if(!["missing","review","ambiguous"].includes(c.status))continue;
    const options=[...new Map([...c.matches,...(c.alternatives||[])].map(live).filter(Boolean).map(p=>[p.id,brief(p)])).values()];
    out.push({key:"ref:"+id,kind:options.length?"match":"missing",sig:"reference",province:shortProvince(c.province),district:c.district,name:c.name,
      reference:{url:c.source,asOf:c.asOf},options});
  }
  return out;
}

/** 이름이 다르게 적힌 같은 사업을 찾기 쉽게, 같은 시군구에서 이름이나 지번이 겹치는 사업을 고른다. */
export function suggestProjects(db:Ledger,issue:Issue,limit=4):Brief[]{
  const key=nameKey(issue.name),district=districtKey(issue.district);
  const lot=issue.name.match(/([가-힣]+\d*(?:동|가))\s*(\d+(?:-\d+)?)/);
  const stem=key.replace(/\d.*$/,"");
  return Object.values(db.projects).flatMap(p=>{
    const d=districtKey(p.district);
    if(!(d===district||d.endsWith(district)||district.endsWith(d)))return [];
    let score=0;
    for(const n of [p.name,...(p.aliases||[])].map(nameKey)){
      if(n===key)score=Math.max(score,9);
      else if(key.length>=3&&n.length>=3&&(n.includes(key)||key.includes(n)))score=Math.max(score,5);
      else if(stem.length>=3&&n.startsWith(stem))score=Math.max(score,2);
    }
    if(lot&&(p.address||"").includes(lot[1])&&new RegExp("(^|\\D)"+lot[2]+"(?![\\d-])").test(p.address||""))score=Math.max(score,8);
    return score?[{score,p}]:[];
  }).sort((a,b)=>b.score-a.score).slice(0,limit).map(x=>brief(x.p));
}

/** 처리한 뒤 원문이 바뀌면(sig 불일치) 다시 목록에 올린다. */
export function stateOf(issue:Issue,decisions:Record<string,Decision>):"open"|"hold"|"done"{
  const d=decisions[issue.key];
  if(!d||d.sig!==issue.sig)return "open";
  return d.result==="hold"?"hold":"done";
}
