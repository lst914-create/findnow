const fs=require('node:fs'),assert=require('node:assert/strict');
const {getR2JsonObject:get,putR2JsonObject:put}=require('../src/lib/r2TransactionArchive.ts');
const {hash}=require('./zone-spatial.cjs');
const {clean}=require('./renewal-daily.cjs');
const root='redevelopment/integrated/v1/';
const date=new Date(Date.now()+32400000).toISOString().slice(0,10);
const comparable=s=>clean(s.normalize('NFKC').replace(/^\(가\)/,'').replace(/\s|[·ㆍ‧]/g,'').replace(/(?:주택정비형|도시정비형|주택)?(?:재개발|재건축|가로주택정비|소규모재건축|모아타운|신속통합기획)(?:정비)?(?:사업)?(?:구역)?$/,'')).replace(/아파트$|번지일대$|일대$/,'').toUpperCase();
// 경계에 시군구 코드가 없으면 사업에 적힌 시도·시군구로 본다. 시군구는 '수원시 팔달구'·'수원팔달구'·'수원시'처럼 표기가 섞여 있다.
// '수원시'까지만 적힌 사업은 수원의 모든 구와 맞는 것으로 보고, 비교 목록이 구 이름만 적은 화성시는 구 이름으로 맞춘다.
const compact=s=>String(s||'').trim().replace(/시(?=\s|$)/,'').replace(/\s/g,'');
const inRegion=(t,province,name)=>{
 if(!t?.district||!String(t.province).startsWith(province))return false;
 const a=compact(t.district),b=compact(name);
 return a===b||(/시$/.test(t.district.trim())&&b.startsWith(a))||(province==='경기'&&a==='화성'+b);
};
async function save(path,data){
 await put(root+path+'.json.gz',data);
 assert.equal(hash(await get(root+path+'.json.gz',null)),hash(data));
}
(async()=>{
 const meta=await get(root+'current.json.gz',null);
 const db=await get(meta.key,null),view=await get(meta.viewKey,null);
 assert(meta.viewKey.includes(hash(view))&&meta.key.includes(hash(db)));
 const polygons=await get(db.geometry,[]),plans=await get(db.plan,[]);
 const geometry=new Map([...polygons.map(b=>[b.key,b]),...plans.map(b=>[b.id,b])]);
 const published=await get(db.geometryKey,null);
 assert(published&&db.geometryKey.endsWith(hash(published)+'.json.gz'));
 for(const row of published.rows)if(row.key.startsWith('municipal:')){
   const source=db.municipal[row.key.slice('municipal:'.length)];
   assert(source&&!source.withdrawn&&hash(source.geometry)===hash(row.geometry));
   geometry.set(row.key,row);
 }
 for(const row of published.rows)if(row.key.startsWith('lhzone:')){
   const source=db.lhzone?.[row.key.slice('lhzone:'.length)];
   assert(source&&!source.withdrawn&&hash(source.geometry)===hash(row.geometry),'lhzone source '+row.key);
   geometry.set(row.key,row);
 }
 for(const row of published.rows)if(row.key.startsWith('landuse:')){
   const source=db.landuse?.shapes?.[row.key.slice('landuse:'.length)];
   assert(source&&hash(source.geometry)===hash(row.geometry),'landuse source '+row.key);
   geometry.set(row.key,row);
 }
 const orphan=[],unlinked=[],unmapped=[],byArea={};
 for(const [key,t] of Object.entries(view.registry)){
   const p=db.projects[t.uid];
   if(!geometry.has(key)||!p?.boundaries.includes(key))orphan.push(key);
   if(p)byArea[p.province]=(byArea[p.province]||0)+1;
 }
 for(const key of geometry.keys())if(!view.registry[key]&&!view.hidden.includes(key))unlinked.push(key);
 for(const p of Object.values(db.projects))if(!p.boundaries.length&&!p.point)unmapped.push(p.id);
 const types=require('./renewal-coverage.cjs').coverage(db.projects,view.registry,geometry);
 fs.mkdirSync('.tools/renewal-latest',{recursive:true});
 fs.writeFileSync('.tools/renewal-latest/type-coverage-'+date+'.csv','\uFEFF시도,사업유형,사업ID,경계보유ID,좌표만보유ID,위치미확정ID,연결구획\n'+types.map(r=>Object.values(r).join(',')).join('\n'));
 const quote=s=>'"'+String(s??'').replace(/^[=+\-@]/,"'$&").replaceAll('"','""')+'"';
 const missing=unmapped.map(id=>{
   const t=db.projects[id];
   const reason=(!t.siteAddressSource&&t.sources.some(s=>s.startsWith('busan-maintenance-api:')))?'사업지와 사무실 구분 필요':!t.address?'원문 사업지 주소 없음':require('./renewal-points.cjs').query(t)?'지번 좌표 미확정':'상세 주소 확인 필요';
   return [id,t.province,t.district,t.name,t.type,t.stage,reason,(!t.siteAddressSource&&t.sources.some(s=>s.startsWith('busan-maintenance-api:')))?'':t.address].map(quote).join(',');
 });
 fs.writeFileSync('.tools/renewal-latest/missing-'+date+'.csv','\uFEFF사업ID,시도,시군구,사업명,유형,단계,미확보 사유,사업지\n'+missing.join('\n'));
 if(db.evidenceKey){
   const {docs,links,candidates,footprints=[],consensus=[],boundaryIndex={}}=await get(db.evidenceKey,null);
   function csv(prefix,header,rows){
     fs.writeFileSync('.tools/renewal-latest/'+prefix+'-'+date+'.csv','\uFEFF'+header+'\n'+rows.map(row=>row.map(quote).join(',')).join('\n'));
   }
   csv('id-redirects','기존 사업ID,대표 사업ID,대표 사업명,기존 명칭',Object.entries(db.redirects).map(([id,uid])=>[id,uid,db.projects[uid]?.name,db.projects[uid]?.sourceRecords?.find(t=>t.id===id)?.name]));
   csv('footprint','사업ID,사업명,경계ID,구분,공시면적㎡,도형면적㎡',footprints.map(x=>[x.id,db.projects[x.id].name,x.shape,x.owner?'기존 경계 공유':'추가 구획',x.reported,x.measured]));
   csv('consensus','사업ID,사업명,근거사업ID,근거사업명,경계ID,연결근거',consensus.map(x=>[x.id,db.projects[x.id].name,x.owner,db.projects[x.owner].name,x.shape,x.method]));
   csv('no-boundary','사업ID,시도,시군구,사업명,유형,단계,위치상태,위도,경도',Object.values(db.projects).filter(t=>!t.boundaries.length).map(t=>[t.id,t.province,t.district,t.name,t.type,t.stage,t.point?'좌표만 확보':'위치 미확보',t.point?.lat,t.point?.lng]));
   const labels={linked:'연결',unmatched:'일치 사업 미확인',ambiguous:'후보 중복',review:'추가 검토','type-conflict':'유형 불일치','point-conflict':'위치 불일치','unrelated-notice':'고시 불일치','historical-designation':'과거 지정 고시 확인'};
   csv('boundary-index','구획ID,시도,시군구,공간정보 관리번호,상태,연결사업ID,후보사업ID,고시ID,이력ID,지정 당시 명칭,근거',Object.entries(boundaryIndex).flatMap(([id,t])=>Object.values(t.features).map(f=>[id,t.province,t.district,t.mnum,labels[f.status],f.project,f.candidates.join('|'),t.docs.join('|'),f.designation?.id,f.designation?.name,f.method])));
   const status={inactive:'종료 등 비표시',review:'추가 검토',missing:'명칭 미일치',ambiguous:'복수 후보',unlocated:'위치 미확인',point:'좌표 보유',boundary:'경계 보유'};
   csv('reference-match','대조ID,시도,시군구,기준일,사업명,대조상태,후보 사업ID,추가 검토ID,비교 출처',Object.entries(candidates).map(([id,c])=>[id,c.province,c.district,c.asOf,c.name,status[c.status],c.matches.join('|'),(c.alternatives||[]).join('|'),c.source]));
   csv('notice-links','고시ID,고시번호,날짜,고시 원문,지번 후보,사업ID,공간정보 경계 수,도면 벡터 후보,도면 픽셀 후보',Object.entries(links).map(([id,t])=>[id,docs[id].number,docs[id].date,docs[id].url,t.lots.join('|'),t.ids.join('|'),t.keys.length,t.vector,t.raster]));
 }
 const weekly={types,date,key:meta.key,orphan,unlinked,unmapped,byArea,conflicts:db.conflicts};
 if(process.argv.includes('--weekly')){
   await save('weekly/'+date,weekly);
   console.log('weekly',{orphan:orphan.length,unlinked:unlinked.length,unmapped:unmapped.length,conflicts:db.conflicts.length});
   assert.equal(orphan.length,0);
 }
 if(process.argv.includes('--monthly')){
   const fresh=false;
   const ref=await get(root+'reference.json.gz',null);
   assert(ref);
   const missing=[];
   let total=0;
   for(const region of ref.rows){
     const code=region.url.split('/').pop(),province={11:'서울',26:'부산',28:'인천',41:'경기'}[code.slice(0,2)];
     const keys=new Set();
     for(const [key,p] of Object.entries(view.registry)){
       const b=geometry.get(key),t=db.projects[p.uid];
       if((b?.sgg||b?.attributes?.std_sggcd)===code||inRegion(t,province,region.d))keys.add(comparable(p.name));
     }
     for(const name of region.names){
       total++;
       if(!keys.has(comparable(name)))missing.push([region.d,name]);
     }
   }
   await save('monthly/'+date.slice(0,7),{date,key:meta.key,total,referenceDate:ref.date,fresh,missing});
   console.log('monthly',{total,missing:missing.length,referenceDate:ref.date,fresh});
   console.log('기존 비교 목록 기준일 '+ref.date);
 }
})().catch(e=>{console.error(e.message);process.exitCode=1});
