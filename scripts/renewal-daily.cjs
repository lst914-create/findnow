// One immutable R2 version per change; only publish the pointer after readback.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {getR2JsonObject:get,putR2JsonObject:put,getR2GzippedSourceFile}=require('../src/lib/r2TransactionArchive.ts');
const {hash}=require('./zone-spatial.cjs');
const {integrate,track,restoreIds}=require('./renewal-identity.cjs');
const {query,valid}=require('./renewal-points.cjs');
const {connect}=require('./renewal-spatial.cjs');
const {REDEVELOPMENT_DATA}=require('../src/lib/redevelopment.ts');
const {extractStatusFromNotice}=require('../src/lib/redevelopmentSync.ts');
const {STAGE_PROGRESSION_ORDER:order}=require('../src/lib/redevelopmentStageValidator.ts');
const root='redevelopment/',dir=root+'integrated/v1/',spatial=root+'spatial/v1/',survey=root+'survey/v1/';
const write=(name,value)=>fs.writeFileSync('.tools/'+name+'.json',JSON.stringify(value));
const load=(name,def=null)=>fs.existsSync('.tools/'+name+'.json')?JSON.parse(fs.readFileSync('.tools/'+name+'.json')):def;
const now=new Date().toISOString(),day=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const publish=process.argv.includes('--publish');
async function verified(key,data){
 await put(key,data);assert.equal(hash(await get(key,null)),hash(data));
}
async function required(key){
 const data=await get(key,null);assert(data,'missing '+key);return data;
}
function clean(s=''){
 return s.normalize('NFKC').replace(/\s+/g,'').replace(/제(?=\d)/g,'').replace(/(?:도시정비형|주택)?(?:재개발|재건축)(?:정비)?(?:사업)?$/,'').replace(/(?:재정비촉진|정비)?구역$/,'');
}
const {renewalType,renewalTypes}=require('../src/lib/renewalTypes.ts');
function kind(s=''){const k=renewalType(s||'');return renewalTypes.slice(0,8).includes(k)?k:undefined}
// 인천 월간 정비사업 현황은 사업유형 칸에 '후보지1차'·'재정비촉진'을 적는다: 둘 다 재개발 사업이다.
function localType(s=''){return /^후보지\d+차$/.test(s)?'재개발':/^재정비촉진$/.test(s)?'재개발(재정비촉진)':s}
function jurisdiction(n){
 return n.issuer.split(/\s+/).slice(1).filter(s=>/[시군구]$/.test(s)).at(-1)||'';
}
function address(n){
 const m=(n.parcel?n.parcel+'번지':n.title).match(/([가-힣]+(?:동\d가|동|리))\s*(산?\d+(?:-\d+)?)번지/);
 if(!m||!jurisdiction(n))return;
 return n.issuer.split(' ')[0]+' '+jurisdiction(n)+' '+m[1]+' '+m[2];
}
function status(title){
 if(/요청|열람|공람|모집|신청|예정|변경|정정|의견|취소|취하|효력상실|부분|일부/.test(title))return null;
 if(/정비구역\s*(?:지정\s*)?해제\s*(?:고시|및|결정|$)/.test(title))return '해제';
 return extractStatusFromNotice(title);
}
function nameHit(title,name){
 const n=clean(name);
 if(n.length<3||!/[가-힣]/.test(n))return false;
 return new RegExp('(?:^|[\\s(·])'+n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=구역|재정비촉진|재개발|재건축|정비구역|주택재|\\s|$)').test(title.replace(/제(?=\d)/g,''));
}
function anchor(p){
 const area=[p.id.split(':')[0],p.province,p.district,kind(p.type)];
 if(!area.every(Boolean))return;
 if(p.number&&/^[A-Za-z0-9-]{4,}$/.test(p.number))return [...area,'number',p.number].join('|');
 const parcel=String(p.address||'').trim().replace(/\s+/g,' ');
 if(/(?:^| )[가-힣]+(?:동|리|동\d가) 산?\d+(?:-\d+)?(?:번지)?$/.test(parcel))return [...area,'parcel',parcel].join('|');
}
async function main(){
 fs.mkdirSync('.tools',{recursive:true});
 const active=await required(spatial+'current.json.gz');
 const base=await required(active.key);
 const plan=await required(spatial+'plans/current.json.gz');
 const batchKey=dir+'notice-batch/current.json.gz';
 if(process.argv.includes('--stage-notices')){
   const rows=Object.fromEntries(Object.entries(load('notice-evidence',{})).filter(([id,d])=>/^\d+$/.test(id)&&d.detailFingerprint&&d.url==='https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?seq='+id));
   const count=Object.keys(rows).length;
   assert(count>0);
   const key=dir+'notice-batch/'+hash(rows)+'.json.gz';
   await verified(key,rows);
   await verified(batchKey,{key,count,updatedAt:now});
   console.log('Verified notice batch',count);return;
 }
 const batch=await get(batchKey,null);
 const staged=batch?await required(batch.key):{};
 if(process.argv.includes('--prepare')){
   const meta=await get(dir+'current.json.gz',null);
   const previous=meta?await required(meta.key):{};
   const docs=previous.evidenceKey?(await required(previous.evidenceKey)).docs:{};
   write('prior-evidence',require('./renewal-evidence.cjs').mergeBatch(docs,staged));
   write('reconciled',base);write('active-zones',active);write('previous-plan',plan);return;
 }
 const checks=load('daily-checks',{});
 const direct=['cleanup','gwanak','seocho','dongnae','busanjin','yeonje'].flatMap(s=>checks[s]?.ok?load('daily-'+s,[]):[]);
 const prior=await get(dir+'current.json.gz',null);
 const published=prior?await required(prior.key):{identities:{},projects:{},notices:{},events:[]};
 const old=published.sourceKey?await required(published.sourceKey):published;
 const archive={...old.archive},redirects={...old.redirects};
 if(!old.archive&&old.previous&&publish){
   const earlier=await required(old.previous);
   for(const t of Object.values(earlier.projects))if(!old.projects[t.id])archive[t.id]=t;
 }
 const points=await get(survey+'points.json.gz',{});
 const locations={...old.locations,...load('renewal-points',{})};
 for(const [q,p] of Object.entries(points))if(valid(q,p))locations[q]=p;
 if(process.argv.includes('--survey')){
   const feed=await required((await required(root+'municipal/v1/latest.json.gz')).key);
   const addresses=[...new Set([...direct,...Object.values(feed.items)].filter(n=>kind(n.title)&&!/취소|해제|폐지|변경/.test(n.title)).map(address).filter(q=>q&&!points[q]))].slice(0,30);
   const queue=[...new Set(Object.values(old.projects).map(query).filter(q=>q&&!locations[q]&&!points[q]))];
   const start=(Math.floor(Date.now()/86400000)*23)%Math.max(1,queue.length);
   addresses.push(...queue.slice(start).concat(queue.slice(0,start)).slice(0,30-addresses.length));
   const token=crypto.randomBytes(32).toString('hex');
   await put(survey+'job.json.gz',{expires:Date.now()+300000,digest:crypto.createHash('sha256').update(token).digest('hex'),addresses});
   const r=await fetch('https://findnow-five.vercel.app/api/redevelopment/survey',{method:'POST',redirect:'error',headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(125000)});
   if(!r.ok){
     const result=await r.json().catch(()=>null);
     throw Error('Survey HTTP '+r.status+' '+(result?.errors||[]).join(', '));
   }
   return;
 }
 const [national,local,eumMeta]=await Promise.all(['national-baseline/v1/current','local-sources/v1/current','municipal/v1/latest'].map(k=>required(root+k+'.json.gz')));
 const eum=await required(eumMeta.key);
 let features,snapshot;
 try{
   snapshot=await required(root+'survey/v1/current.json.gz');
   features=await required(snapshot.key);
   assert(features.length===snapshot.count&&features.length>=base.boundaries.length*.9);
 }catch(err){
   if(!old.geometryKey)throw err;
   const db=await required(old.geometryKey);
   features=db.rows.filter(r=>r.source==='VWorld');
   snapshot={key:old.geometry,count:features.length,checkedAt:old.summary.survey};
   console.warn('::warning::Restored previous spatial database');
 }
 assert(features.length===snapshot.count&&features.length>=base.boundaries.length*.9);
 const next=checks.plans?.ok&&checks.plans.result>plan.edition;
 const plans=next?load('plan-supplement'):await required(plan.key);
 assert(plans.length>=plan.count*.9);
 if(next){
   assert.equal(load('next-edition'),checks.plans.result);
   Object.assign(plan,{edition:checks.plans.result,digest:hash(plans),key:spatial+'plans/'+hash(plans)+'.json.gz',count:plans.length,base:active.key});
 }
 const projects={},ids={...old.identities},index=new Map(),events=[...old.events],registry={},conflicts=[];
 const identity=(p)=>[p.province?.slice(0,2),p.district,kind(p.type),clean(p.name)].join('|');
 const add=(source,p,existing)=>{
   const key=identity(p);
   const id=ids[source]||existing||'project:'+hash(source).slice(0,32);
   ids[source]=id;
   const t=projects[id]??={id,province:p.province,district:p.district,name:p.name,type:p.type,aliases:[...(old.projects[id]?.aliases||[])],sources:[],boundaries:[],notices:[],stage:p.stage||'',address:p.address||'',point:p.point};
   if(!t.aliases.includes(p.name))t.aliases.push(p.name);
   if(!t.sources.includes(source))t.sources.push(source);
   const past=old.projects[id]||archive[id];
   if(past)for(const alias of past.aliases)if(!t.aliases.includes(alias))t.aliases.push(alias);
   track(t,source,p.name,day,past?.nameHistory);
   if(!t.address&&p.address)t.address=p.address;
   if(p.point&&!t.point)t.point=p.point;
   if(p.district&&p.district!=='관할 구 미확인'&&kind(p.type)&&clean(p.name).length>=3){
     if(!index.has(key))index.set(key,new Set());
     index.get(key).add(id);
   }
   return t;
 };
 const unique=p=>{const hits=index.get(identity(p));return hits?.size===1?[...hits][0]:undefined};
 for(const z of REDEVELOPMENT_DATA){
   const t=add('site:'+z.id,{...z,province:z.region,point:{lat:z.lat,lng:z.lng},stage:z.status});
   t.site=z.id;t.stageDate=z.statusDate?.replaceAll('.','-');
 }
 const known=new Map(base.boundaries.map(b=>[b.key,b]));
 const original=new Map(base.projects.map(p=>[p.id,p]));
 const publicRows=[
   ...national.records.map(n=>({id:'national:'+n.id,province:n.province,district:n.municipality,name:n.zoneName,type:n.projectType,stage:n.stage.replace(/^\d+\)/,''),address:n.sourceRow?.소재지||n.sourceRow?.위치||n.sourceRow?.사업위치})),
   ...local.records.filter(n=>n.sourceId!=='seoul-upis-notices'&&n.projectName).map(n=>({id:n.sourceId+':'+n.id,province:n.province,district:n.municipality,name:n.projectName,type:localType(n.projectType),stage:n.stage,address:n.location}))
 ];
 const numbers=new Map(national.records.map(n=>['national:'+n.id,n.sourceRow?.사업관리번호]));
 restoreIds(publicRows,old,ids,archive,redirects);
 const anchors={...old.anchors};
 for(const p of publicRows)p.number=numbers.get(p.id);
 const groups=Object.groupBy(publicRows,anchor);
 for(const p of publicRows){
   const key=anchor(p);
   const previous=key&&groups[key].length===1?anchors[key]:null;
   const byName=unique(p);
   const t=add(p.id,p,byName||previous);
   const feed=local.sourceFileMetadata[p.id.split(':')[0]];
   if(feed?.sourceUrl)(t.reports??=[]).push({source:p.id.split(':')[0],name:p.name,stage:p.stage,link:feed.sourceUrl});
   if(key)anchors[key]=groups[key].length>1||(key in anchors&&anchors[key]!==t.id)?null:t.id;
   if(p.stage){
     t.reportedStage=p.stage;
     if(order[p.stage]>(order[t.stage]??0)&&p.stage!=='준공')t.stage=p.stage;
   }
 }
 const busanSites=require('./renewal-busan.cjs').applyBusan({projects,ids,add,old,rows:load('renewal-busan',{}),day});
 // 도심 공공주택 복합지구 (scripts/renewal-lhzone.py → --import-lhzone)
 let lhzone=old.lhzone||{};
 if(process.argv.includes('--import-lhzone'))lhzone=require('./renewal-lhzone.cjs').importRun(lhzone,load('lhzone-geometry'),{day});
 const lhzoneRows=require('./renewal-lhzone.cjs').apply({state:lhzone,add}).map(r=>({...r,projectId:ids['lhzone:'+r.id]}));
 const currentKeys=new Set(features.map(f=>f.key));
 const byNumber=new Map();
 for(const b of base.boundaries)if(active.registry[b.key]){
   const num=b.attributes.mnum;
   if(!byNumber.has(num))byNumber.set(num,[]);
   byNumber.get(num).push(b);
 }
 const attach=(t,key,p)=>{
   t.boundaries.push(key);
   registry[key]={...p,uid:t.id,site:t.site,stage:t.stage};
 };
 for(const f of features){
   const a=f.attributes, alias=a.alias||'';
   let b=known.get(f.key);
   if(!b){
     const same=byNumber.get(a.mnum);
     if(same?.length===1&&!currentKeys.has(same[0].key)&&same[0].attributes.std_sggcd===a.std_sggcd&&alias&&alias===same[0].attributes.alias)b=same[0];
   }
   const entry=b&&active.registry[b.key];
   if(entry){
     const p=original.get(b.confirmed[0]);
     const site=active.lookup[b.key];
     const data={...p,province:a.sido_name,district:a.sigg_name,name:entry.name,type:entry.type};
     const t=add(p?.id||'boundary:'+b.key,data,site?ids['site:'+site]:unique(data));
     attach(t,f.key,entry);
   }else if(!b&&alias&&/재개발|재건축/.test(alias)&&!/해제|폐지|변경|존치|예정|취소/.test(alias)){
     const u=unique({province:a.sido_name,district:a.sigg_name,type:kind(alias),name:alias});
     if(u&&projects[u].sources.some(s=>s.startsWith('national:')))attach(projects[u],f.key,{name:projects[u].name,type:kind(alias)});
   }
 }
 const districts=Object.fromEntries(base.boundaries.map(b=>[b.attributes.std_sggcd,b.attributes.sigg_name]));
 for(const p of plans){
   const data={name:p.name,type:p.type,province:'서울특별시',district:districts[p.sgg]||p.sgg,stage:p.stage};
   const t=add(p.id,data,unique(data));
   if(!t.site)t.stage=p.stage;
   attach(t,p.id,{name:p.name,type:p.type,url:plan.source,early:p.early});
 }
 const {inventory,coverage,addressIds}=integrate({old,projects,add,ids,day,incoming:load('renewal-regions',{})});
 for(const [source,s] of Object.entries(coverage))if(s.retained||s.missing)console.log('::warning::regional source not refreshed',source);
 require('./renewal-gap.cjs').stages(projects);
 const notices={...old.notices};
 for(const [id,n] of Object.entries(eum.items))notices['eum:'+id]={...n,id:'eum:'+id};
 for(const n of direct)notices[n.id]=notices[n.id]?.title===n.title?{...notices[n.id],...n}:n;
 const source=local.sourceFileMetadata['seoul-upis-notices']?.objectKey;
 if(source){
   const raw=JSON.parse((await getR2GzippedSourceFile(source)).toString());
   for(const n of raw)if(n.ANCMNT_MNG_CD&&/재개발|재건축|모아타운|정비구역|신속통합/.test(n.TTL)){
     const id='upis:'+n.ANCMNT_MNG_CD;
     notices[id]={id,issuer:'서울특별시 '+(n.ANCMNT_INST||''),title:n.TTL,date:String(n.ANCMNT_YMD).slice(0,10).replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3'),url:'https://data.seoul.go.kr/dataList/OA-20283/A/1/datasetView.do'};
   }
 }
 const grouped=Object.groupBy(Object.values(projects).filter(t=>t.district&&t.name),t=>t.province.slice(0,2));
 const markers=[];
 const priorLinks=new Map();
 for(const p of Object.values(old.projects))for(const n of p.notices)priorLinks.set(n,p.id);
 for(const n of Object.values(notices).sort((a,b)=>a.date.localeCompare(b.date))){
   const district=jurisdiction(n);
   if(!district)continue;
   const target=(grouped[n.issuer.slice(0,2)]||[]).filter(t=>t.district===district&&t.aliases.some(a=>a&&nameHit(n.title,a))&&(!kind(n.title)||kind(n.title)===kind(t.type)));
   const q=address(n);
   let t=target.length===1?target[0]:null;
   const priorId=priorLinks.get(n.id);
   if(t&&q&&t.siteAddressSource&&priorId&&priorId!==t.id&&old.projects[priorId]?.sources[0]==='parcel:'+q+'|'+kind(n.title)&&old.notices[n.id]?.title===n.title){
     const before=old.projects[priorId];
     if(before.point&&before.notices.length===1){
       t.point??=before.point;
       redirects[priorId]=t.id;
     }
   }
   if(target.length>1){
     t=target.find(p=>p.id===priorLinks.get(n.id)&&old.notices[n.id]?.title===n.title&&old.notices[n.id]?.issuer===n.issuer);
     if(!t)conflicts.push(n.id);
   }
   if(!t&&q&&kind(n.title)&&!target.length&&/^(gwanak|seocho|eum|dongnae|busanjin|yeonje):/.test(n.id)&&!/준공|해제|취소|변경|철회|폐지|효력상실|도로|공원/.test(n.title)){
     t=add('parcel:'+q+'|'+kind(n.title),{name:q.split(' ').slice(2).join(' ')+' 일대',province:n.issuer.split(' ')[0],district,type:kind(n.title),stage:'공고',point:points[q],address:q});
     if(/번호\s*부여\s*요청/.test(n.title))t.stage='번호부여 요청';
     if(t.point&&!markers.some(p=>p.id===t.id))markers.push(t);
   }
   if(!t&&!target.length&&n.id.startsWith('eum:')&&status(n.title)==='정비구역지정'){
     const m=n.title.match(/^([가-힣A-Z0-9·-]{3,24})\s+(?:주택정비형\s+|도시정비형\s+)?(재개발|재건축)사업/);
     if(m){
       const p={name:m[1],province:n.issuer.split(' ')[0],district,type:m[2],stage:'정비구역지정'};
       t=add('designation:'+identity(p),p,unique(p));
     }
   }
   if(!t)continue;
   t.notices.unshift(n.id);
   const stage=status(n.title);
   if(!stage||!/^\d{4}-\d\d-\d\d$/.test(n.date)||n.date<(t.stageDate||'')||n.date>day||n.date<plan.edition.slice(0,4)+'-'+plan.edition.slice(4)+'-01')continue;
   if(stage==='해제'||(t.stage!=='해제'&&order[stage]>(order[t.stage]??0))){
     t.stage=stage;t.stageDate=n.date;
   }
 }
 const sites={},hidden=[],completedKeys=new Set();
 for(const t of Object.values(projects)){
   const prev=old.projects[t.id];
   // 직접 정리한 구역은 고시로 확인된 단계만 이어받는다. 바로잡은 단계가 옛 정리값으로 되돌아가지 않게.
   if(t.site&&!t.notices.some(k=>notices[k]?.date===prev?.stageDate))continue;
   if(prev?.stageDate&&(!t.stageDate||prev.stageDate>t.stageDate)&&
      (prev.stage==='해제'||order[prev.stage]>(order[t.stage]??0))){
     t.stage=prev.stage;t.stageDate=prev.stageDate;
   }
 }
 const previousEvidence=published.evidenceKey?await required(published.evidenceKey):{};
 const evidence=require('./renewal-evidence.cjs').enrich({
   prior:previousEvidence,incoming:require('./renewal-evidence.cjs').mergeBatch(load('notice-evidence',{}),staged),
   legacy:load('zone-eum-ledger',{boundaries:base.boundaries}).boundaries,
   projects,features,registry,notices,ref:await required(dir+'reference.json.gz'),day,
   partner:load('licensed-renewal',[])
 });
 require('./renewal-gap.cjs').linkNotices(projects,notices,evidence);
 const revisions=require('./renewal-gap.cjs').revisions(projects,features,registry,evidence,notices);
 const geo=connect({projects,registry,features,plans,known,locations,markers});
 require('./renewal-reverse.cjs').reverse({projects,features,registry,known,markers,evidence});
 const consensus=require('./renewal-consensus.cjs').reconcile({projects,features,plans,registry,markers,evidence});
 const footprints=require('./renewal-footprint.cjs').footprint({projects,registry,features,plans,evidence,known,markers});
 // 필지 토지이용계획의 관리번호로 찾은 구역 (scripts/renewal-landuse.py → --import-landuse)
 let landuse=old.landuse||{links:{},shapes:{}};
 if(process.argv.includes('--import-landuse')){
   const imported=require('./renewal-landuse.cjs').importRun(landuse,load('landuse-geometry'),{projects,redirects,day});
   landuse=imported.state;
   console.log('landuse import',Object.keys(landuse.links).length,'links',Object.keys(landuse.shapes).length,'shapes','skipped',imported.skipped);
 }
 const landuseLinks=require('./renewal-landuse.cjs').link({projects,registry,features,markers,state:landuse});
 const landuseShapes=require('./renewal-landuse.cjs').shapes({projects,state:landuse});
 // 구역 지정 뒤 사용승인된 단지가 들어선 구역(이미 입주) — 지도에서 숨긴다 (scripts/renewal-completed.cjs)
 const completedIds=require('./renewal-completed.cjs').completed({projects,registry,features,
   complexes:require('../src/lib/apartments-master.json').filter(a=>a.id.startsWith('kapt-'))});
 for(const c of Object.values(evidence.candidates))if(c.matches.length===1){
   const t=projects[c.matches[0]];
   c.status=t.boundaries.length?'boundary':t.point?'point':'unlocated';
 }
 let evidenceKey=dir+'evidence/'+hash(evidence)+'.json.gz';
 console.log('evidence',Object.keys(evidence.docs).length,Object.keys(evidence.candidates).length);
 write('renewal-spatial-links',geo);
 for(const t of Object.values(projects)){
   const prev=old.projects[t.id];
   if(!prev||prev.stage!==t.stage||prev.name!==t.name||hash(prev.boundaries)!==hash(t.boundaries))
     events.push({day,id:t.id,from:prev?.stage,to:t.stage,name:t.name,previousName:prev?.name,boundaries:t.boundaries,geometry:snapshot.key,plan:plan.key});
   const latest=t.notices.slice(0,5).map(id=>notices[id]);
   if(t.site)sites[t.site]={stage:t.stage,date:t.stageDate,latest};
   for(const k of t.boundaries){
     if(registry[k]?.uid!==t.id)continue;
     if(['해제','준공','청산','해산','이전고시'].includes(t.stage)&&(t.stageDate||t.reportedStage)){hidden.push(k);delete registry[k];continue}
     // 입주가 끝난 구역은 중복 사업 합치기(같은 경계 공유)가 끝난 뒤에 숨긴다.
     if(t.completed)completedKeys.add(k);
     Object.assign(registry[k],{stage:t.spatialEvidence==='planned-parcel-area'?'예정구역':t.stage||registry[k].stage,latest:latest[0]});
   }
 }
 const summary={day,coverage,footprintLinks:footprints.length,consensusLinks:consensus.length,spatialLinks:geo.linked,added:geo.added,located:geo.located,projects:Object.keys(projects).length,notices:Object.keys(notices).length,boundaries:Object.keys(registry).length,
   unlinked:features.filter(f=>!registry[f.key]&&!hidden.includes(f.key)).length,conflicts:conflicts.length,survey:snapshot.checkedAt,eum:eum.through,checks};
 const view={sites,registry,hidden,markers:markers.filter(t=>!['해제','준공','청산','해산','이전고시'].includes(t.stage)).map(t=>({id:t.id,name:t.name,type:t.type,stage:t.stage,point:t.point,latest:notices[t.notices[0]]}))};
 for(const t of Object.values(old.projects))if(!projects[t.id]&&!redirects[t.id])archive[t.id]=t;
 for(const id of Object.keys(projects))delete archive[id];
 const municipal={...old.municipal};
 if(process.argv.includes('--import-municipal')){
   const incoming=load('municipal-geometry');
   assert(Array.isArray(incoming)&&incoming.length);
   for(const row of incoming){
     assert(Object.hasOwn(projects,row.id)&&/^https:\/\/([a-z0-9-]+\.)+go\.kr\//i.test(row.url));
     assert(/^\d{4}-\d{2}-\d{2}$/.test(row.date)&&row.date<=day);
     if(municipal[row.id])assert(row.date>municipal[row.id].date||hash(row)===hash(municipal[row.id]));
     assert(row.withdrawn===true||row.geometry);
     municipal[row.id]=row;
   }
 }
 await require('./renewal-geometry.cjs').materialize({view,features,revisions,plans,edition:plan.edition,verified,publish,projects,municipal:Object.values(municipal).filter(r=>!r.withdrawn&&projects[r.id]),landuse:landuseShapes,lhzone:lhzoneRows});
 summary.boundaries=Object.keys(view.registry).length;
 summary.completed=completedIds.length;
 summary.lhzone=lhzoneRows.length;
 summary.landuse={links:landuseLinks.linked.length,moved:landuseLinks.moved.length,sameZone:landuseLinks.sameZone.length,conflicts:landuseLinks.conflicts.length,shapes:landuseShapes.length};
 const data={municipal,landuse,lhzone,geometryKey:view.geometryKey,evidenceKey,busanSites,identities:ids,archive,redirects,anchors,addressIds,locations,inventory,projects,notices,events,conflicts,summary,spatial:active.key,geometry:snapshot.key,plan:plan.key,previous:prior?.key};
 // Retain source rows for deterministic re-import and rollback, separate from the public ID index.
 const raw=structuredClone(data);
 delete raw.evidenceKey;
 data.sourceKey=dir+'sources/'+hash(raw)+'.json.gz';
 require('./renewal-canonical.cjs').canonicalize(data,view,evidence,published.redirects,landuseLinks.sameZone);
 // 출처마다 따로 온 단계 가운데 공식 자료가 말하는 가장 앞선 단계로 맞춘다 (scripts/renewal-settle.cjs)
 const settle=require('./renewal-settle.cjs');
 const placed=require('./renewal-places.cjs').apply(projects,view,notices);
 const settled=settle.settleStages(projects,notices);
 summary.settled={stages:settled.length,outlines:settle.settleOutlines(projects,notices),placed,covered:settle.settleCandidates(evidence.candidates,projects)};
 view.settled=Object.fromEntries(Object.values(projects).filter(t=>t.stageSource).map(t=>[t.id,t.stage]));
 for(const [k,r] of Object.entries(view.registry)){
   const t=projects[r.uid];
   if(!t?.stageSource)continue;
   if(settle.ended(t.stage)){hidden.push(k);delete view.registry[k]}
   else if(t.spatialEvidence!=='planned-parcel-area')r.stage=t.stage;
 }
 view.markers=view.markers.filter(m=>!settle.ended(projects[m.id]?.stage||'')).map(m=>({...m,stage:projects[m.id]?.stage||m.stage}));
 for(const t of Object.values(projects))if(t.site&&t.stageSource)view.sites[t.site]={...view.sites[t.site],stage:t.stage,date:t.stageDate,settled:true};
 for(const k of completedKeys)if(view.registry[k]){hidden.push(k);delete view.registry[k]}
 summary.boundaries=Object.keys(view.registry).length;
 view.catalog=Object.values(projects).map(t=>({id:t.id,site:t.site,name:t.name,region:[t.province,t.district].join(' '),type:t.type,stage:t.stage}));
 view.redirects=redirects;
 data.evidenceKey=evidenceKey=dir+'evidence/'+hash(evidence)+'.json.gz';
 const key=dir+hash(data)+'.json.gz',viewKey=dir+'views/'+hash(view)+'.json.gz';
 console.log(summary,'markers',view.markers.length);
 write('renewal-view',view);
 if(!publish){write('renewal-preview',projects);write('evidence-preview',evidence)}
 assert(summary.boundaries>active.stats.map*.9&&Object.keys(sites).length===REDEVELOPMENT_DATA.length);
 if(publish){
   if(next){await verified(plan.key,plans);await verified(spatial+'plans/current.json.gz',plan)}
   await verified(data.sourceKey,raw);await verified(evidenceKey,evidence);await verified(key,data);await verified(viewKey,view);
   assert.equal((await get(dir+'current.json.gz',null))?.key,prior?.key);
   await verified(dir+'current.json.gz',{key,viewKey,summary,updatedAt:now});
   if(!snapshot.checkedAt||Date.parse(now)-Date.parse(snapshot.checkedAt)>36*3600000||eum.through<day)
     console.log('::warning::사용한 원천 중 갱신 지연이 있습니다.');
   for(const [source,check] of Object.entries(checks))if(!check.ok)console.log('::warning::수집 실패 '+source);
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={nameHit,status,address,clean,anchor};
