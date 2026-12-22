// 도심 공공주택 복합사업: LH 사업지구경계(lt_c_lhzone)에서 받은 지구 (scripts/renewal-lhzone.py).
// 원장에 사업으로 넣고, 지구 경계를 'lhzone:<지구코드>' 행으로 게시한다.
const assert=require('node:assert/strict');
const {hash}=require('./zone-spatial.cjs');
const TYPE='도심공공주택복합사업';

// 수집 결과를 검증해 상태에 반영한다. 이번 수집에 없는 지구는 withdrawn으로 남긴다(지구 해제 등).
function importRun(state={},run,{day}){
 assert(run&&Array.isArray(run.rows)&&run.rows.length,'lhzone run');
 const next={},seen=new Set();
 for(const r of run.rows){
   assert(/^\d{5}[A-Z]{2}\d{7}$/.test(r.id),'lhzone id '+r.id);
   assert(r.name&&r.province&&r.district&&r.stage,'lhzone fields '+r.id);
   assert(['Polygon','MultiPolygon'].includes(r.geometry?.type),'lhzone geometry '+r.id);
   assert(r.point&&Number.isFinite(r.point.lat)&&Number.isFinite(r.point.lng),'lhzone point '+r.id);
   assert(/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date<=day,'lhzone date '+r.id);
   assert(r.areaM2>1000&&r.areaM2<1e6,'lhzone area '+r.id);
   assert(!seen.has(r.id));seen.add(r.id);
   const prev=state[r.id];
   next[r.id]=prev&&hash(prev.geometry)===hash(r.geometry)&&prev.stage===r.stage&&prev.name===r.name?prev:r;
 }
 for(const [id,r] of Object.entries(state))if(!seen.has(id))next[id]={...r,withdrawn:true};
 return next;
}

// 지구마다 사업 하나. 같은 사업이 다른 출처로 이미 있으면 add()의 이름·시군구 대조로 합쳐진다.
function apply({state,add}){
 const rows=Object.values(state||{}).filter(r=>!r.withdrawn);
 for(const r of rows){
   const t=add('lhzone:'+r.id,{province:r.province,district:r.district,name:r.name,type:TYPE,stage:r.stage,point:r.point});
   t.stage||=r.stage;
 }
 return rows;
}
module.exports={importRun,apply,TYPE};
