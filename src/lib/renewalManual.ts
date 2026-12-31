// 운영자가 대조 화면(/admin/redevelopment/audit)에서 확인해 고친 값.
// 매일 다시 만들어지는 원장(redevelopment/integrated)은 건드리지 않고 읽을 때 덧씌우므로, 자동 수집이 돌아도 수정이 남고 되돌리기도 쉽다.
import {getR2JsonObject,putR2JsonObject} from "./r2TransactionArchive";
import {normalizeRenewalStage} from "./renewalStage";
import type {Ledger,LedgerProject} from "./renewalLedger";

type Point={lat:number;lng:number};
export type ManualFix={name?:string;type?:string;stage?:string;/** 공식 자료에 적힌 날짜. 없으면 비운다(고친 날을 인가일처럼 보이지 않게). */stageDate?:string;address?:string;point?:Point;aliases?:string[];basis:string;at:string};
export type AddedProject={id:string;name:string;province:string;district:string;type:string;stage:string;address:string;point:Point;basis:string;at:string};
/** ok=우리 값이 맞음, fixed=고침, linked=기존 사업과 연결, added=새로 추가, none=사업 아님, hold=나중에 */
export type DecisionResult="ok"|"fixed"|"linked"|"added"|"none"|"hold";
export type Decision={result:DecisionResult;title:string;note:string;at:string;sig:string;target?:string;
  /** 고치기 전 값. 되돌릴 때 이번에 바꾼 항목만 돌려놓는다. */
  before?:Partial<Record<keyof ManualFix,unknown>>;changed?:(keyof ManualFix)[]};
export type Manual={version:string;fixes:Record<string,ManualFix>;added:Record<string,AddedProject>;decisions:Record<string,Decision>};

const KEY="redevelopment/review/v1/manual.json.gz";
const EMPTY:Manual={version:"",fixes:{},added:{},decisions:{}};
let cache:{expires:number;value:Manual}|undefined;

/** 저장 직전에 쓰는 원본. 읽기에 실패하면 던져서, 빈 값으로 덮어쓰는 일을 막는다. */
export const readManual=()=>getR2JsonObject<Manual>(KEY,EMPTY);
export async function writeManual(next:Manual){
  const value={...next,version:new Date().toISOString()};
  await putR2JsonObject(KEY,value);
  cache={expires:Date.now()+60_000,value};
}
/** 방문자 화면용. 저장소가 잠깐 안 되면 마지막으로 읽은 값을 쓴다. */
export async function manual(){
  if(cache&&Date.now()<cache.expires)return cache.value;
  const value=await readManual().catch(()=>cache?.value||EMPTY);
  cache={expires:Date.now()+60_000,value};
  return value;
}

export const shortProvince=(p="")=>p.replace(/특별자치시|특별자치도|특별시|광역시/,"").replace(/^(경상|전라|충청)(남|북)도$/,(_,a:string,b:string)=>a[0]+b).replace(/도$/,"");
/** "성남시 중원구"·"성남중원구"처럼 출처마다 다른 시군구 표기를 맞춘다. */
export const districtKey=(d="")=>d.replace(/\s/g,"").replace(/시(?=.+구$)/,"");
export const nameKey=(s="")=>s.normalize("NFKC").replace(/^\((가|가칭)\)/,"").replace(/\s|[·ㆍ‧.,()]/g,"").replace(/(?<!거)제(?=\d)/g,"")
  .replace(/(?:주택정비형|도시정비형|주택)?(?:재개발|재건축|가로주택정비|소규모재건축|모아타운|신속통합기획)(?:정비)?(?:사업)?(?:구역)?$/,"").replace(/(?:재정비촉진|정비)?구역$/,"").replace(/아파트$|번지일대$|일대$/,"").toUpperCase();

const closedStage=(s:string)=>{const n=normalizeRenewalStage(s);return n.closed||n.status==="준공"};
const resolve=(redirects:Record<string,string>|undefined,id:string)=>{for(let i=0;i<10&&redirects?.[id];i++)id=redirects[id];return id};
const without=(fix:ManualFix)=>({...(fix.name?{name:fix.name}:{}),...(fix.type?{type:fix.type}:{}),...(fix.stage?{stage:fix.stage}:{})});

export function applyManualToLedger(db:Ledger,m:Manual):Ledger{
  const projects:Record<string,LedgerProject>={...db.projects};
  for(const [raw,fix] of Object.entries(m.fixes)){
    const id=resolve(db.redirects,raw),p=projects[id];
    if(!p)continue;
    projects[id]={...p,...without(fix),
      ...(fix.stage?{stageDate:fix.stageDate}:{}),
      ...(fix.address?{address:fix.address}:{}),...(fix.point?{point:fix.point}:{}),
      aliases:[...new Set([...(p.aliases||[]),...(fix.name?[p.name]:[]),...(fix.aliases||[])])]};
  }
  // 직접 추가한 사업이 나중에 공식 자료로 들어오면 공식 쪽만 남긴다
  const official=new Set(Object.values(db.projects).flatMap(p=>[p.name,...(p.aliases||[])].map(n=>districtKey(p.district)+nameKey(n))));
  for(const a of Object.values(m.added)){
    if(official.has(districtKey(a.district)+nameKey(a.name)))continue;
    projects[a.id]={id:a.id,name:a.name,aliases:[a.name],province:a.province,district:a.district,address:a.address,type:a.type,stage:a.stage,
      point:a.point,notices:[],boundaries:[],sources:["manual:"+a.id],reports:[]};
  }
  return {...db,projects};
}

type Marker={id:string;name:string;type:string;stage:string;latest:{id:string;issuer:string;date:string;title:string;url:string};point:Point};
type ViewLike={
  redirects?:Record<string,string>;
  catalog?:{id:string;site?:string;name:string;region:string;type:string;stage:string}[];
  registry:Record<string,{uid:string;name:string;type:string;stage:string}>;
  hidden:string[];markers:Marker[];
};
export function applyManualToView<T extends ViewLike>(view:T,m:Manual):T{
  const fixes=new Map(Object.entries(m.fixes).map(([id,f])=>[resolve(view.redirects,id),f]));
  if(!fixes.size&&!Object.keys(m.added).length)return view;
  const patch=<R extends object>(id:string,row:R):R=>{const f=fixes.get(id);return f?{...row,...without(f)}:row};
  const ended=(id:string)=>{const s=fixes.get(id)?.stage;return Boolean(s&&closedStage(s))};
  const hidden=new Set(view.hidden);
  const registry:ViewLike["registry"]={};
  const drawn=new Set<string>();
  for(const [key,row] of Object.entries(view.registry)){
    if(ended(row.uid))hidden.add(key);
    registry[key]=patch(row.uid,row);
    drawn.add(row.uid);
  }
  const markers=view.markers.filter(x=>!ended(x.id)).map(x=>({...patch(x.id,x),point:fixes.get(x.id)?.point||x.point}));
  for(const x of markers)drawn.add(x.id);
  const pin=(id:string,name:string,type:string,stage:string,point:Point,at:string):Marker=>({id,name,type,stage,point,latest:{id:"manual:"+id,issuer:"찾아줘",date:at.slice(0,10),title:name,url:""}});
  const catalog=(view.catalog||[]).filter(c=>!ended(c.id)).map(c=>patch(c.id,c));
  for(const c of catalog){
    const f=fixes.get(c.id);
    if(f?.point&&!drawn.has(c.id))markers.push(pin(c.id,c.name,c.type,c.stage,f.point,f.at));
  }
  const known=new Set(catalog.map(c=>districtKey(c.region.split(" ").slice(1).join(" "))+nameKey(c.name)));
  for(const a of Object.values(m.added)){
    if(known.has(districtKey(a.district)+nameKey(a.name))||closedStage(a.stage))continue;
    markers.push(pin(a.id,a.name,a.type,a.stage,a.point,a.at));
    catalog.push({id:a.id,name:a.name,region:shortProvince(a.province)+" "+a.district,type:a.type,stage:a.stage});
  }
  return {...view,registry:registry as T["registry"],hidden:[...hidden],markers,catalog};
}
