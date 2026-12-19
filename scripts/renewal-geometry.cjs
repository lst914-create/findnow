const {buildGeometry,prefix}=require('../src/lib/renewalGeometry.ts');
const {hash}=require('./zone-spatial.cjs');
const assert=require('node:assert/strict');
async function materialize({view,features,plans,edition,verified,publish,projects,municipal=[],landuse=[],revisions=new Map()}){
 const rows=features.map(({key,geometry,attributes,featureId})=>({key,geometry,attributes,featureId,source:'VWorld',edition:attributes.dyear,...revisions.get(key)}));
 for(const {id,geometry,early} of plans)rows.push({key:id,geometry,early,source:'서울플랜+',edition,url:'https://data.seoul.go.kr/dataList/OA-22712/F/1/datasetView.do'});
 for(const {id,geometry,url,date} of municipal){
   const p=projects[id];
   assert(p&&/^https:\/\/([a-z0-9-]+\.)+go\.kr\//i.test(url)&&/^\d{4}-\d{2}-\d{2}$/.test(date));
   if(/해제|취소|폐지|철회|준공|해산|청산/.test(p.stage))continue;
   const key='municipal:'+id;
   assert(!view.registry[key]);
   if(p.point)assert(require('./zone-spatial.cjs').prepare(geometry)(p.point),'Parcel outside boundary '+id);
   if(p.boundaries.length)continue;
   rows.push({key,geometry,source:'지자체 고시',edition:date,url});
   p.boundaries.push(key);
   view.registry[key]={uid:id,name:p.name,type:p.type,stage:p.stage,site:p.site,url};
   view.markers=view.markers.filter(t=>t.id!==id);
 }
 // 토지이용계획에 같은 관리번호로 지정된 필지를 합친 경계 (scripts/renewal-landuse.py).
 for(const {id,geometry,manageNo,code,lots,sha256,date} of landuse){
   const p=projects[id];
   assert(p&&lots?.length&&/^[0-9a-f]{64}$/.test(sha256)&&/^\d{4}-\d{2}-\d{2}$/.test(date));
   if(/해제|취소|폐지|철회|준공|해산|청산/.test(p.stage)||p.boundaries.length)continue;
   const key='landuse:'+id;
   assert(!view.registry[key]);
   if(p.point)assert(require('./zone-spatial.cjs').prepare(geometry)(p.point),'Parcel outside boundary '+id);
   rows.push({key,geometry,source:'토지이용계획 필지',edition:date,attributes:{manageNo,code,lots:String(lots.length)}});
   p.boundaries.push(key);
   view.registry[key]={uid:id,name:p.name,type:p.type,stage:p.stage,site:p.site};
   view.markers=view.markers.filter(t=>t.id!==id);
 }
 const db=buildGeometry(rows),keys=new Set(rows.map(r=>r.key));
 for(const k of Object.keys(view.registry))assert(keys.has(k),'Missing geometry '+k);
 view.geometryKey=prefix+hash(db)+'.json.gz';
 if(publish)await verified(view.geometryKey,db);
 return db;
}
module.exports={materialize};
