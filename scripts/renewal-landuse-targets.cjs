// Export boundary-less active projects and their representative parcel number (PNU) for
// scripts/renewal-landuse.py. The collector reads each parcel's land-use plan (토지이용계획):
// parcels inside a designated zone carry a zone code plus a management number (manageNo),
// and for 정비구역 (UDT100) that number equals the VWorld zone polygon's mnum.
//   node scripts/renewal-landuse-targets.cjs [--all]   (default: 경기·부산·인천)
const fs=require('node:fs'),assert=require('node:assert/strict');
const {getR2JsonObject:get}=require('../src/lib/r2TransactionArchive.ts');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const root='redevelopment/integrated/v1/';
const inactive=/해제|준공|청산|해산|이전고시|취소|철회|폐지|실효|중단|보류|착공|분양/;
const small=t=>['가로주택정비','소규모재건축','소규모재개발','자율주택정비'].includes(renewalType(t||''));

// PNU = 법정동코드(10) + 필지구분(1 일반, 2 산) + 본번(4) + 부번(4)
function pnu(code,text=''){
 if(!/^\d{10}$/.test(code||''))return null;
 const m=String(text).match(/(?:^|[\s가-힣])(산\s*)?(\d{1,4})(?:-(\d{1,4}))?(?:\s|번지|$|외|일)/);
 return m?code+(m[1]?'2':'1')+m[2].padStart(4,'0')+(m[3]||'0').padStart(4,'0'):null;
}

(async()=>{
 const meta=await get(root+'current.json.gz',null);
 const db=await get(meta.key,null),view=await get(meta.viewKey,null);
 const features=await get(db.geometry,null);
 // 공식 구역 면적: 경기도 정비구역 현황(reports[].area), 부산·인천·지방행정 표준데이터(areaM2).
 // 필지 합집합은 이 면적과 맞을 때만 게시한다 (관리번호는 구역이 아니라 고시 단위라 여러 구역을 묶기도 한다).
 const local=await get('redevelopment/local-sources/v1/current.json.gz',null);
 const areas=new Map((local?.records||[]).filter(r=>r.areaM2>0).map(r=>[r.sourceId+':'+r.id,r.areaM2]));
 const official=p=>(p.reports||[]).find(r=>r.area>0)?.area||p.sources.map(s=>areas.get(s)).find(Boolean)||null;
 assert(Array.isArray(features)&&features.length,'missing VWorld snapshot');
 const zones={};
 for(const f of features){
   const mnum=f.key.split(':')[1];
   if(!mnum)continue;
   (zones[mnum]??={keys:[],owners:[]}).keys.push(f.key);
   if(view.registry[f.key])zones[mnum].owners.push(view.registry[f.key].uid);
 }
 const all=process.argv.includes('--all');
 const targets=[];
 for(const p of Object.values(db.projects)){
   if(p.boundaries?.length||inactive.test(p.stage)||!p.point?.code)continue;
   if(!all&&!/경기|부산|인천/.test(p.province))continue;
   const seed=pnu(p.point.code,p.point.parcel)||pnu(p.point.code,p.address);
   if(!seed)continue;
   // 소규모 사업은 사업시행구역(UDK300), 그 밖의 정비사업은 정비구역(UDT100)만 본다.
   targets.push({id:p.id,name:p.name,type:p.type,stage:p.stage,province:p.province,district:p.district,
     point:{lng:p.point.lng,lat:p.point.lat},pnu:seed,code:small(p.type)?'UDK300':'UDT100',officialAreaM2:official(p)});
 }
 fs.writeFileSync('.tools/landuse-targets.json',JSON.stringify({ledger:meta.key,createdAt:new Date().toISOString(),zones,targets}));
 const byCode=targets.reduce((c,t)=>(c[t.code]=(c[t.code]||0)+1,c),{});
 console.log('targets',targets.length,byCode,'with official area',targets.filter(t=>t.officialAreaM2).length,'vworld zones',Object.keys(zones).length);
})();
