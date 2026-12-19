// Boundaries found from parcel land-use records (scripts/renewal-landuse.py).
// links : project -> VWorld zone polygons whose mnum equals the parcel's manageNo (exact ID join).
// shapes: project -> union of parcels that carry the zone's manageNo (no VWorld polygon exists).
const assert=require('node:assert/strict');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const inactive=/해제|준공|청산|해산|이전고시|취소|철회|폐지|실효|중단|보류/;
const resolve=(id,projects,redirects)=>{
 for(let i=0;i<10&&id&&!projects[id];i++)id=redirects?.[id];
 return projects[id]?id:null;
};

// Merge a collector run into the stored state. Rows are keyed by project; a later run replaces it.
function importRun(state,run,{projects,redirects,day}){
 assert(run&&Array.isArray(run.links)&&Array.isArray(run.shapes),'invalid landuse run');
 const next={links:{...state?.links},shapes:{...state?.shapes}};
 let skipped=0;
 for(const row of run.links){
   const id=resolve(row.id,projects,redirects);
   if(!id){skipped++;continue}
   assert(/^\d+UDT100\d+$/.test(row.manageNo)&&row.keys.length&&row.keys.every(k=>k.split(':')[1]===row.manageNo));
   assert(/^\d{4}-\d{2}-\d{2}$/.test(row.checkedAt)&&row.checkedAt<=day);
   next.links[id]={...row,id};
   delete next.shapes[id];
 }
 for(const row of run.shapes){
   const id=resolve(row.id,projects,redirects);
   if(!id){skipped++;continue}
   assert(['UDT100','UDK300'].includes(row.code)&&row.manageNo.includes(row.code));
   assert(row.lots.length&&new Set(row.lots).size===row.lots.length&&/^[0-9a-f]{64}$/.test(row.sha256));
   assert(['Polygon','MultiPolygon'].includes(row.geometry?.type)&&row.areaM2>0);
   assert(/^\d{4}-\d{2}-\d{2}$/.test(row.date)&&row.date<=day);
   // 관리번호는 고시 단위라 여러 구역을 묶을 수 있다: 공식 면적이 있으면 ±10% 안이어야 한다.
   if(row.officialAreaM2)assert(Math.abs(row.areaM2/row.officialAreaM2-1)<=.1,'landuse area mismatch '+id);
   else assert(row.code==='UDK300'&&row.areaM2>=300&&row.areaM2<=20000,'unverified landuse shape '+id);
   next.shapes[id]={...row,id};
   delete next.links[id];
 }
 return {state:next,skipped};
}

// A: link VWorld polygons by manageNo. Only when exactly one boundary-less active project claims
// the zone, no other project already owns any of its polygons, and (if an official area is known)
// the polygon's size agrees within 15% — a notice can be an amendment covering part of a zone.
const SAME_ZONE=.05;  // 같은 구역으로 볼 도형 면적 오차
const noticeOnly=t=>t.sources.length>0&&t.sources.every(s=>/^(municipal|notice):/.test(s));
function link({projects,registry,features,markers,state}){
 const present=new Set(features.map(f=>f.key));
 const shapeOf=new Map(features.map(f=>[f.key,f.geometry]));
 const {area}=require('./renewal-footprint.cjs');
 const rows=Object.values(state?.links||{}).filter(r=>projects[r.id]);
 const claims={};
 for(const r of rows)(claims[r.manageNo]??=[]).push(r.id);
 const linked=[],conflicts=[],sameZone=[],moved=[];
 for(const r of rows){
   const t=projects[r.id];
   if(t.boundaries.length||inactive.test(t.stage))continue;
   const keys=r.keys.filter(k=>present.has(k));
   const owners=new Set(keys.map(k=>registry[k]?.uid).filter(Boolean));
   const size=keys.length?Math.max(...keys.map(k=>shapeOf.get(k)?area(shapeOf.get(k)):0)):0;
   const sized=!r.officialAreaM2||Math.abs(size/r.officialAreaM2-1)<=.15;
   // 관리번호·공식 면적이 다른 사업이 이미 가진 도형 하나와 맞으면 같은 구역이다.
   // 그 사업의 경계가 이 도형뿐이면 같은 사업이 두 번 등록된 것(합칠 후보),
   // 고시로만 만든 사업이 여러 도형을 잡고 있었다면 이 도형만 넘겨받는다.
   const exact=keys.length===1&&owners.size===1&&claims[r.manageNo].length===1&&r.officialAreaM2&&Math.abs(size/r.officialAreaM2-1)<=SAME_ZONE;
   const owner=exact&&projects[[...owners][0]];
   if(owner&&owner.boundaries.length===1&&owner.boundaries[0]===keys[0]){sameZone.push({id:t.id,owner:owner.id,key:keys[0]});continue}
   if(owner&&owner.boundaries.length>1&&noticeOnly(owner)){
     owner.boundaries=owner.boundaries.filter(k=>k!==keys[0]);
     moved.push({id:t.id,from:owner.id,key:keys[0]});
   }
   else if(!keys.length||claims[r.manageNo].length>1||owners.size||!sized){conflicts.push({id:r.id,manageNo:r.manageNo,owners:[...owners],claims:claims[r.manageNo],areaM2:Math.round(size),officialAreaM2:r.officialAreaM2});continue}
   for(const k of keys){
     registry[k]={uid:t.id,site:t.site,name:t.name,type:renewalType(t.type),stage:t.stage,method:'landuse-manage-no'};
     t.boundaries.push(k);
   }
   t.spatialEvidence='landuse-manage-no';
   linked.push({id:t.id,manageNo:r.manageNo,keys});
 }
 for(let i=markers.length-1;i>=0;i--)if(markers[i].boundaries.length)markers.splice(i,1);
 return {linked,conflicts,sameZone,moved};
}

// B: shapes to publish. One project per manageNo; a zone claimed by several projects is skipped.
function shapes({projects,state}){
 const rows=Object.values(state?.shapes||{}).filter(r=>projects[r.id]);
 const count={};
 for(const r of rows)count[r.manageNo]=(count[r.manageNo]||0)+1;
 return rows.filter(r=>count[r.manageNo]===1);
}
module.exports={importRun,link,shapes,noticeOnly};
