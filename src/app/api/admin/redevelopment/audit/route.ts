import {createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {isAdminRequest} from "@/lib/adminAuth";
import {getR2JsonObject,isR2TransactionArchiveConfigured} from "@/lib/r2TransactionArchive";
import {ledger} from "@/lib/renewalLedger";
import {readManual,writeManual,type DecisionResult,type ManualFix} from "@/lib/renewalManual";
import {brief,findIssues,stateOf,suggestProjects} from "@/lib/renewalAudit";
import {ISSUE_KINDS,type Candidate,type IssueKind} from "@/lib/renewalAuditTypes";
import {renewalTypes} from "@/lib/renewalTypes";
import {REDEVELOPMENT_STAGES_ORDER} from "@/lib/redevelopment";

export const dynamic="force-dynamic";
export const maxDuration=60;

const PAGE=20;
const text=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
const fail=(error:string,status=400)=>NextResponse.json({error},{status});

let evidence:{key:string;value:Record<string,Candidate>}|undefined;
async function candidates(key?:string){
  if(!key)return {};
  if(evidence?.key!==key){
    const raw=await getR2JsonObject<{candidates?:Record<string,Candidate>}|null>(key,null);
    evidence={key,value:raw?.candidates||{}};
  }
  return evidence.value;
}
async function load(){
  const db=await ledger();
  if(!db)throw Error("사업 원장을 불러오지 못했습니다.");
  const [refs,manual]=await Promise.all([candidates(db.evidenceKey),readManual()]);
  return {db,manual,issues:findIssues(db,refs)};
}

export async function GET(request:NextRequest){
  if(!await isAdminRequest(request))return fail("인증이 필요합니다.",401);
  if(!isR2TransactionArchiveConfigured())return fail("저장소가 설정되지 않았습니다.",503);
  try{
    const params=request.nextUrl.searchParams;
    const {db,manual,issues}=await load();
    const find=text(params.get("find"),40).replace(/\s/g,"");
    if(find)return NextResponse.json({projects:Object.values(db.projects).filter(p=>[p.district,p.name,...(p.aliases||[]),p.address].join(" ").replace(/\s/g,"").includes(find)).slice(0,8).map(p=>({...brief(p),district:p.district}))});

    const kind=(text(params.get("kind"),20) in ISSUE_KINDS?params.get("kind"):"behind") as IssueKind;
    const province=text(params.get("province"),10),q=text(params.get("q"),40).replace(/\s/g,"");
    const state=params.get("state")==="hold"?"hold":"open";
    const page=Math.max(1,Number(params.get("page"))||1);
    const summary=Object.fromEntries(Object.keys(ISSUE_KINDS).map(k=>[k,{open:0,hold:0}])) as Record<IssueKind,{open:number;hold:number}>;
    const provinces:Record<string,number>={};
    const rows=issues.filter(i=>{
      const s=stateOf(i,manual.decisions);
      if(s==="done")return false;
      summary[i.kind][s]++;
      if(s!==state||i.kind!==kind)return false;
      provinces[i.province]=(provinces[i.province]||0)+1;
      return (!province||i.province===province)&&(!q||(i.district+i.name+(i.project?.address||"")).replace(/\s/g,"").includes(q));
    }).sort((a,b)=>a.province.localeCompare(b.province,"ko")||a.district.localeCompare(b.district,"ko")||a.name.localeCompare(b.name,"ko"));
    const decisions=Object.entries(manual.decisions).filter(([,d])=>d.result!=="hold");
    return NextResponse.json({
      summary,provinces,total:rows.length,page,pages:Math.max(1,Math.ceil(rows.length/PAGE)),
      projects:Object.keys(db.projects).length,done:decisions.length,
      rows:rows.slice((page-1)*PAGE,page*PAGE).map(i=>i.kind==="missing"?{...i,options:suggestProjects(db,i)}:i),
      history:decisions.sort((a,b)=>b[1].at.localeCompare(a[1].at)).slice(0,30).map(([key,d])=>({key,...d})),
    },{headers:{"Cache-Control":"no-store"}});
  }catch(error){
    console.error("[redevelopment audit]",error);
    return fail(error instanceof Error?error.message:"불러오지 못했습니다.",503);
  }
}

async function geocode(query:string){
  const key=process.env.KAKAO_REST_API_KEY;
  if(!key)return null;
  const response=await fetch("https://dapi.kakao.com/v2/local/search/address.json?"+new URLSearchParams({query,size:"1"}),{headers:{Authorization:"KakaoAK "+key},cache:"no-store",signal:AbortSignal.timeout(8000)}).catch(()=>null);
  const doc=response?.ok?((await response.json()) as {documents?:{x:string;y:string;address_name:string}[]}).documents?.[0]:undefined;
  return doc?{point:{lat:Number(doc.y),lng:Number(doc.x)},address:doc.address_name}:null;
}

/**
 * action: ok | none | hold(+note) | fix(name·stage·type·address, basis) | link(target) | add(name·stage·type·address, basis) | undo
 * 값을 바꾸는 fix·add는 근거(basis)를 반드시 받는다.
 */
export async function POST(request:NextRequest){
  if(!await isAdminRequest(request))return fail("인증이 필요합니다.",401);
  const body=(await request.json().catch(()=>({}))) as Record<string,unknown>;
  const key=text(body.key,120),action=text(body.action,10),note=text(body.note,300),basis=text(body.basis,300);
  try{
    const {db,manual,issues}=await load();
    const next={...manual,fixes:{...manual.fixes},added:{...manual.added},decisions:{...manual.decisions}};
    const at=new Date().toISOString();

    if(action==="undo"){
      const d=next.decisions[key];
      if(!d)return fail("되돌릴 기록이 없습니다.",404);
      if(d.result==="added"&&d.target)delete next.added[d.target];
      if((d.result==="fixed"||d.result==="linked")&&d.target){
        const fix:Record<string,unknown>={...next.fixes[d.target]};
        for(const field of d.changed||[]){
          const old=d.before?.[field];
          if(old===undefined)delete fix[field];else fix[field]=old;
        }
        if(Object.keys(fix).some(k=>k!=="basis"&&k!=="at"))next.fixes[d.target]=fix as ManualFix;else delete next.fixes[d.target];
      }
      delete next.decisions[key];
      await writeManual(next);
      return NextResponse.json({ok:true});
    }

    const issue=issues.find(i=>i.key===key);
    if(!issue)return fail("이미 처리됐거나 바뀐 항목입니다. 새로고침해 주세요.",409);
    const decide=(result:DecisionResult,extra:{target?:string;before?:ManualFix;changed?:(keyof ManualFix)[]}={})=>{
      next.decisions[key]={result,title:[issue.province,issue.district,issue.name].join(" "),note:note||basis,at,sig:issue.sig,...extra};
    };
    const stage=text(body.stage,30),type=text(body.type,20),name=text(body.name,60),address=text(body.address,120);
    if(stage&&stage!==issue.suggest&&stage!=="해제"&&!(REDEVELOPMENT_STAGES_ORDER as readonly string[]).includes(stage))return fail("단계를 목록에서 골라 주세요.");
    if(type&&!(renewalTypes as readonly string[]).includes(type))return fail("사업 종류를 목록에서 골라 주세요.");

    if(action==="ok"||action==="none"||action==="hold")decide(action);
    else if(action==="fix"){
      const p=issue.project;
      if(!p)return fail("고칠 사업이 없습니다.");
      if(!basis)return fail("근거를 적어 주세요. (고시 번호나 공식 자료 주소)");
      const change:Partial<ManualFix>={};
      if(name&&name!==p.name)change.name=name;
      if(stage&&stage!==p.stage){change.stage=stage;change.stageDate=stage===issue.suggest?issue.suggestFrom?.date||undefined:undefined;}
      if(type)change.type=type;
      if(address&&(address!==p.address||issue.kind==="nolocation")){
        const found=await geocode([issue.province,issue.district,address].filter((x,i)=>i===2||!address.includes(x)).join(" "));
        if(!found)return fail("주소를 지도에서 찾지 못했습니다. 없어진 지번이면 바로 옆 지번을 넣어 주세요.");
        change.address=address;change.point=found.point;
      }
      if(!Object.keys(change).length)return fail("바뀐 내용이 없습니다.");
      const before=next.fixes[p.id];
      next.fixes[p.id]={...before,...change,basis,at};
      decide("fixed",{target:p.id,before,changed:Object.keys(change) as (keyof ManualFix)[]});
    }else if(action==="link"){
      const target=text(body.target,60),p=db.projects[target];
      if(!p||issue.project)return fail("연결할 사업을 골라 주세요.");
      const before=next.fixes[target];
      next.fixes[target]={...before,aliases:[...new Set([...(before?.aliases||[]),issue.name])],basis:before?.basis||"비교 목록 이름 연결",at};
      decide("linked",{target,before,changed:["aliases"]});
      next.decisions[key].note=note||p.name;
    }else if(action==="add"){
      if(issue.project)return fail("이미 있는 사업입니다.");
      if(!name||!stage||!type||!address)return fail("이름·종류·단계·주소를 모두 적어 주세요.");
      if(!basis)return fail("근거를 적어 주세요. (고시 번호나 공식 자료 주소)");
      const found=await geocode([issue.province,issue.district,address].filter((x,i)=>i===2||!address.includes(x)).join(" "));
      if(!found)return fail("주소를 지도에서 찾지 못했습니다. 없어진 지번이면 바로 옆 지번을 넣어 주세요.");
      const id="project:"+createHash("md5").update("manual:"+key).digest("hex");
      next.added[id]={id,name,province:issue.province,district:issue.district,type,stage,address,point:found.point,basis,at};
      decide("added",{target:id});
    }else return fail("알 수 없는 요청입니다.");
    await writeManual(next);
    return NextResponse.json({ok:true});
  }catch(error){
    console.error("[redevelopment audit] save",error);
    return fail("저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",503);
  }
}
