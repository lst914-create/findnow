import {NextResponse} from "next/server";
import {ledger,reportLabels} from "@/lib/renewalLedger";
import {normalizeRenewalStage} from "@/lib/renewalStage";
import {renewalView} from "@/lib/renewalView";
import {readGeometry} from "@/lib/renewalGeometry";
import {renewalType} from "@/lib/renewalTypes";
import {REDEVELOPMENT_STAGES_ORDER,type RedevelopmentNotice,type RedevelopmentZone} from "@/lib/redevelopment";

export const dynamic="force-dynamic";

const shortProvince=(p="")=>p.replace(/특별자치시|특별자치도|특별시|광역시/,"").replace(/^(경상|전라|충청)(남|북)도$/,(_,a:string,b:string)=>a[0]+b).replace(/도$/,"");
const zoneType=(t:string):RedevelopmentZone["type"]=>{
  const k=renewalType(t);
  if(k==="재건축"||k==="소규모재건축"||k==="리모델링")return "재건축";
  if(k==="신속통합기획")return "신속통합기획";
  if(k==="모아타운")return "모아타운";
  if(/공공재개발/.test(t))return "공공재개발";
  return "재개발";
};

/** 대표 지번 좌표가 없는 사업은 공식 경계의 가운데를 쓴다 (링크로 열었을 때 지도가 그 위치로 가도록). */
async function boundaryCenter(uid:string){
  try{
    const view=await renewalView();
    if(!view?.geometryKey)return null;
    const db=await readGeometry(view.geometryKey);
    const i=db.rows.findIndex(row=>view.registry[row.key]?.uid===uid);
    if(i<0)return null;
    const [w,s,e,n]=db.boxes[i];
    return {lat:(s+n)/2,lng:(w+e)/2};
  }catch(error){
    console.error("[redevelopment/project] boundary",error);
    return null;
  }
}

/**
 * GET /api/redevelopment/project?id=project:<32hex>
 * 직접 정리한 상세 자료(REDEVELOPMENT_DATA)와 연결되지 않은 공식 경계 사업을
 * 상세 시트가 그대로 그릴 수 있는 RedevelopmentZone 형태로 돌려준다.
 * 좌표·경계는 지도가 이미 가진 폴리곤으로 클라이언트에서 채운다.
 */
export async function GET(request:Request){
  const raw=new URL(request.url).searchParams.get("id")||"";
  if(!/^project:[0-9a-f]{32}$/.test(raw))return NextResponse.json({success:false,message:"잘못된 사업 ID입니다."},{status:400});
  const db=await ledger().catch(()=>null);
  if(!db)return NextResponse.json({success:false,message:"사업 원장을 불러오지 못했습니다."},{status:503});
  const id=db.redirects?.[raw]||raw;
  const p=db.projects[id];
  if(!p)return NextResponse.json({success:false,message:"사업을 찾을 수 없습니다."},{status:404});

  const reports=(p.reports||[]).filter(r=>r.stage);
  const official=reports.find(r=>r.date)||reports[0];
  // 원장 단계보다 공식 자료가 더 최근이면 공식 자료 단계를 쓴다 (updates 페이지와 같은 기준).
  // 원장 단계가 공식 자료보다 이미 앞서 있으면(공식 목록 대조 보정 포함) 원장 단계를 그대로 쓴다.
  const rankOf=(s:string)=>{const n=normalizeRenewalStage(s);return n.closed?99:n.status?REDEVELOPMENT_STAGES_ORDER.indexOf(n.status):-1};
  const useOfficial=official&&p.stage!=="해제"&&p.stage!=="준공"&&!(p.stageDate&&official.date&&p.stageDate>official.date)&&rankOf(official.stage)>rankOf(p.stage);
  const stageLabel=useOfficial?official.stage:p.stageSource==="outline"?"정비구역지정 (이후 단계 미확인)":p.stage;
  const {status,closed}=normalizeRenewalStage(stageLabel);
  const current=status||"기본계획수립";
  const stageDate=(useOfficial?official.date:p.stageDate)||p.stageDate||"";
  const currentIdx=REDEVELOPMENT_STAGES_ORDER.indexOf(current);

  // 표준 11단계에는 "조합설립준비중"이 없어 추진위원회승인으로 맞춰진다. 승인받은 것처럼 보이지 않게 화면에는 실제 단계를 쓴다.
  // 가로주택·소규모 사업은 구역 지정·추진위 절차가 없고 관리처분은 사업시행인가에 포함되므로 그 단계를 빼고 보여 준다.
  const small=["가로주택정비","소규모재건축","소규모재개발"].includes(renewalType(p.type));
  const preparing="조합설립 준비중";
  const beforeUnion=currentIdx<REDEVELOPMENT_STAGES_ORDER.indexOf("조합설립인가");
  const displayStage=!stageLabel?"단계 미확인":(small&&beforeUnion)||(current==="추진위원회승인"&&!/추진위/.test(stageLabel))?preparing:current;
  const timeline=(small
    ?[preparing,...REDEVELOPMENT_STAGES_ORDER.filter(s=>!["기본계획수립","정비구역지정","추진위원회승인"].includes(s)&&(s!=="관리처분인가"||s===current))]
    :REDEVELOPMENT_STAGES_ORDER.map(s=>s===current?displayStage:s)) as string[];
  const timelineIdx=timeline.indexOf(displayStage);

  const notices:RedevelopmentNotice[]=p.notices.map(n=>db.notices[n]).filter(Boolean)
    .map(n=>({id:n.id,title:n.title,org:n.issuer,date:n.date,type:/공고/.test(n.title)&&!/고시/.test(n.title)?"공고" as const:"고시" as const,link:n.url}))
    .sort((a,b)=>b.date.localeCompare(a.date));
  const documents=[
    ...(p.reports||[]).map(r=>({title:[reportLabels[r.source]||"공식 자료",r.stage,r.date].filter(Boolean).join(" · "),url:r.link,type:"link" as const})),
    {title:"사업 원장 · 명칭/자료 반영 이력",url:"/redevelopment/updates?tab=projects&q="+encodeURIComponent(p.id),type:"link" as const},
  ];
  const address=[p.province,p.district,p.address].filter(Boolean).join(" ");

  const point=p.point?.lat?p.point:await boundaryCenter(p.id);

  const zone:RedevelopmentZone={
    id:p.id,name:p.name,type:zoneType(p.type),status:current,statusDate:stageDate.replaceAll("-",".")||"-",
    region:shortProvince(p.province),district:p.district,address,
    lat:point?.lat||0,lng:point?.lng||0,polygon:[],
    totalUnits:0,ownersCount:0,generalUnits:0,rentalUnits:0,generalRatio:0,builder:"-",
    zoneAreaM2:0,far:0,bcr:0,maxFloor:0,totalBuildings:0,
    recentTradePriceDisplay:"-",avgLandPricePerPyeongManwon:0,pricePerPyeongByAge:{},
    askCount:0,minPriceDisplay:"-",minInvestmentDisplay:"-",estimatedPremiumDisplay:"-",
    calcMetrics:{estimatedProportionRate:0,avgOfficialPriceRatio:0,unionPrice59Manwon:0,unionPrice84Manwon:0,generalPrice59Manwon:0,generalPrice84Manwon:0,expectedNewAptPrice84Manwon:0},
    stages:closed||!stageLabel?[]:timeline.map((name,i)=>({name,isCompleted:i<=timelineIdx,isCurrent:i===timelineIdx,date:i===timelineIdx&&stageDate?stageDate.replaceAll("-","."):undefined})),
    transactions:[],notices,documents,nearestStation:"",walkMinutes:0,
    registry:{uid:p.id,typeLabel:p.type?.replace(/^\d+\)/,"")||renewalType(p.type),stageLabel,displayStage,closed},
  };
  return NextResponse.json({success:true,zone});
}
