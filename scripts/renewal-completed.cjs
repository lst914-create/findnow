// 이미 사업이 끝나 입주한 구역 찾기.
// VWorld 정비구역은 이전고시 뒤에도 토지이용계획에 남아 있는 경우가 많아, 준공 기록이 없는
// 구역이 지도에 계속 보인다. 구역 지정 연도(dyear)보다 뒤에 사용승인된 공동주택 단지(K-apt)가
// 구역 안에 있고, 예전 건물(지정 연도 이전 단지)이 남아 있지 않으면 사업이 끝난 것으로 본다.
const {prepare}=require('./zone-spatial.cjs');
const MIN_HOUSEHOLDS=100;
const BUILD_YEARS=3;   // 구역 지정부터 준공까지 걸리는 최소 기간
// 착공 전 단계인데 날짜가 없으면 그 단계를 믿고 진행 중으로 본다.
const early=/추진|조합설립|사업시행|관리처분|구역지정|정비계획|예정|안전진단|대상지|기획|심의|주민합의/;
const core=s=>String(s||'').replace(/\s|\(.*?\)/g,'').replace(/(?:재건축|재개발|정비사업|주택|아파트|구역|지구|단지|조합|\d+차)+$/g,'');

function bounds(geometry){
 const b=[Infinity,Infinity,-Infinity,-Infinity];
 (function walk(c){if(typeof c[0]==='number'){b[0]=Math.min(b[0],c[0]);b[1]=Math.min(b[1],c[1]);b[2]=Math.max(b[2],c[0]);b[3]=Math.max(b[3],c[1])}else c.forEach(walk)})(geometry.coordinates);
 return b;
}

// complexes: [{id,name,lat,lng,built_year,approval_date,household_count}]
function completed({projects,registry,features,complexes}){
 const apts=complexes.filter(a=>a.lat&&a.lng&&a.built_year);
 const shape=new Map(features.map(f=>[f.key,f]));
 const found=[];
 for(const t of Object.values(projects)){
   const keys=t.boundaries.filter(k=>registry[k]?.uid===t.id&&shape.has(k));
   if(!keys.length)continue;
   const name=core(t.name);
   const fresh=[],old=[];
   let designated=0;
   for(const k of keys){
     const f=shape.get(k),year=Number(f.attributes?.dyear)||0;
     if(!year){designated=0;break}
     designated=Math.max(designated,year);
     const [x0,y0,x1,y1]=bounds(f.geometry),inside=prepare(f.geometry);
     for(const a of apts)if(a.lng>=x0&&a.lng<=x1&&a.lat>=y0&&a.lat<=y1&&inside({lat:a.lat,lng:a.lng}))(a.built_year>year?fresh:old).push(a);
   }
   if(!designated||(early.test(t.stage||'')&&!t.stageDate))continue;
   const since=Number(String(t.stageDate||'').slice(0,4))||0;
   const built=fresh.filter(a=>a.household_count>=MIN_HOUSEHOLDS&&a.built_year>=designated+BUILD_YEARS&&a.built_year>since&&!(name.length>=2&&core(a.name).includes(name)));
   // 예전 단지가 남아 있으면 아직 그 단지를 다시 짓는 중이다.
   if(!built.length||old.some(a=>a.household_count>=MIN_HOUSEHOLDS))continue;
   const first=built.map(a=>a.approval_date?.replace(/\./g,'-')||a.built_year+'-01-01').sort()[0];
   t.completed={date:first,designated,complexes:built.map(a=>({id:a.id,name:a.name,year:a.built_year,households:a.household_count}))};
   found.push(t.id);
 }
 return found;
}
module.exports={completed,core};
