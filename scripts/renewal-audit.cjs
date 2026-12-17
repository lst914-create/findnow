const fs=require('node:fs'),assert=require('node:assert/strict');
const {getR2JsonObject:get,putR2JsonObject:put}=require('../src/lib/r2TransactionArchive.ts');
const {hash}=require('./zone-spatial.cjs');
const {clean}=require('./renewal-daily.cjs');
const root='redevelopment/integrated/v1/';
const date=new Date(Date.now()+32400000).toISOString().slice(0,10);
const comparable=s=>clean(s.normalize('NFKC').replace(/^\(가\)/,'').replace(/\s|[·ㆍ‧]/g,'').replace(/(?:주택정비형|도시정비형|주택)?(?:재개발|재건축|가로주택정비|소규모재건축|모아타운|신속통합기획)(?:정비)?(?:사업)?(?:구역)?$/,'')).replace(/아파트$|번지일대$|일대$/,'').toUpperCase();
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
 const weekly={types,date,key:meta.key,orphan,unlinked,unmapped,byArea,conflicts:db.conflicts};
 if(process.argv.includes('--weekly')){
   await save('weekly/'+date,weekly);
   console.log('weekly',{orphan:orphan.length,unlinked:unlinked.length,unmapped:unmapped.length,conflicts:db.conflicts.length});
   assert.equal(orphan.length,0);
 }
 if(process.argv.includes('--monthly')){
   const fresh=fs.existsSync('.tools/directory-new.json')&&require('../.tools/daily-checks.json').directory?.ok;
   const seed=process.argv.includes('--seed');
   if(seed)await save('districts',Object.fromEntries(Object.entries(require('../.tools/catalog-centers.json')).map(([k,v])=>[k,v.code?.slice(0,5)||null])));
   const districts=await get(root+'districts.json.gz',{});
   if(fresh||seed){
     const rows=fresh?require('../.tools/directory-new.json'):require('../.tools/reference-regions.json');
     assert(rows.length>=85&&rows.every(r=>r.names?.length&&/^https:\/\/jaegebal.com\/regions\/\d+$/.test(r.url)));
     await save('reference',{date:fresh?date:'2026-12-16',rows});
   }
   const ref=await get(root+'reference.json.gz',null);
   assert(ref);
   const missing=[];
   let total=0;
   for(const region of ref.rows){
     const code=region.url.split('/').pop(),province={11:'서울',26:'부산',28:'인천',41:'경기'}[code.slice(0,2)];
     const keys=new Set();
     for(const [key,p] of Object.entries(view.registry)){
       const b=geometry.get(key),t=db.projects[p.uid];
       if((districts[key]||b?.sgg||b?.attributes?.std_sggcd)===code)keys.add(comparable(p.name));
     }
     for(const name of region.names){
       total++;
       if(!keys.has(comparable(name)))missing.push([region.d,name]);
     }
   }
   await save('monthly/'+date.slice(0,7),{date,key:meta.key,total,referenceDate:ref.date,fresh,missing});
   console.log('monthly',{total,missing:missing.length,referenceDate:ref.date,fresh});
   if(!fresh)console.log('::warning::공개 목록 갱신 실패. 저장된 비교 기준일 '+ref.date);
 }
})().catch(e=>{console.error(e.message);process.exitCode=1});
