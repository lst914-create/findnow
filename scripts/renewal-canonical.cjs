const assert=require('node:assert/strict');
const {canon}=require('./renewal-consensus.cjs');
const {region}=require('./renewal-coverage.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const {district,pairs,reconcileCatalog}=require("./renewal-gap.cjs");
const unique=xs=>[...new Set(xs)];
const ended=/해제|취소|철회|폐지|청산|준공|해산|이전고시/;
const name=t=>canon(t.name).replace(/(?:아파트|지구)$/,'');
function lot(t){
 if(t.sources.some(s=>s.startsWith('busan-maintenance-api:'))&&!t.siteAddressSource)return '';
 return String(t.point?.parcel||t.address||'').split(t.district).pop().trim()
 .match(/(?:^|\s)([가-힣]+(?:동\d?가?|리|가))\s*(산?\d+(?:-\d+)?)(?![\d-])/)?.slice(1).join('')||'';
}
function scope(t){return [region(t.province,t.district),t.district,renewalType(t.type)].join('|')}
function canonicalize(d,v,e,prior={},sameZone=[]){
 const p=d.projects, groups=new Map(), parent=new Map(),merged=[],review=[],prefer=new Set();
 const {noticeOnly}=require('./renewal-landuse.cjs');
 for(const t of Object.values(p)){groups.set(t.id,[t]);parent.set(t.id,t.id)}
 const root=id=>parent.get(id)||id;
 function join(a,b,reason){
   if(!p[a]||!p[b]||root(a)===root(b))return;
   const members=[...groups.get(root(a)),...groups.get(root(b))];
   const distinct=fn=>unique(members.map(fn).filter(Boolean));
   const names=distinct(name),lots=distinct(lot);
   const pts=members.map(t=>t.point).filter(Boolean);
   const planning=reason==='planning-parcel'&&distinct(t=>renewalType(t.type)).length===2&&lots.length===1&&distinct(t=>district(t)).length===1;
   const ward=reason==='ward-official-code'&&distinct(t=>district(t)).length===1&&distinct(t=>renewalType(t.type)).length===1;
   // 같은 구역 근거가 이름보다 강한 경우: 토지이용계획 관리번호·공식 면적이 맞는 도형(same-zone),
   // 고시로만 만든 사업이 다른 사업의 경계를 그대로 겹쳐 가진 경우(shared-outline).
   const stubs=members.filter(noticeOnly),real=members.filter(t=>!noticeOnly(t));
   // renewal-settle.cjs가 이름·종류·지번·경계를 모두 맞춰 본 짝. 셋 이상 이어질 때 서로 다른 경계가 섞이는 것만 다시 막는다.
   if(reason==='official'){
     if(distinct(t=>t.site).length>1){review.push({a,b,reason});return}
     const id=root(a);
     groups.delete(root(b));groups.set(id,members);
     for(const t of members)parent.set(t.id,id);
     merged.push({a,b,reason});
     return;
   }
   if(reason==='settled'){
     if(distinct(t=>t.site).length>1||unique(members.flatMap(t=>t.boundaries)).length>Math.max(...members.map(t=>t.boundaries.length))||members.some(t=>t.stage==='해제')){review.push({a,b,reason});return}
     const id=root(a);
     groups.delete(root(b));groups.set(id,members);
     for(const t of members)parent.set(t.id,id);
     merged.push({a,b,reason});
     return;
   }
   const relaxed=reason==='same-zone'||(reason==='shared-outline'&&stubs.length&&real.length===1&&
    stubs.every(s=>s.boundaries.every(k=>real[0].boundaries.includes(k))));
   if(relaxed){
     const ds=distinct(t=>district(t)).sort((x,y)=>x.length-y.length);
     const bad=members.some(t=>!t.district||/미확인/.test(t.district)||!t.province||renewalType(t.type)==='기타'||ended.test(t.stage))||
      distinct(t=>t.site).length>1||distinct(t=>renewalType(t.type)).length!==1||!ds.every(x=>x.startsWith(ds[0]))||
      unique(members.flatMap(t=>t.boundaries)).length>1;
     if(bad){review.push({a,b,reason});return}
     for(const t of real)prefer.add(t.id);
     const id=root(a);
     groups.delete(root(b));groups.set(id,members);
     for(const t of members)parent.set(t.id,id);
     merged.push({a,b,reason});
     return;
   }
   const conflict=(!planning&&!ward&&distinct(scope).length!==1)||distinct(t=>t.site).length>1||
    members.some(t=>!t.district||/미확인/.test(t.district)||!t.province||renewalType(t.type)==='기타'||ended.test(t.stage))||
    names.length!==1||names[0].length<2||(!/[가-힣]/.test(names[0])&&reason!=='ward-official-code')||
    distinct(t=>t.name.match(/\d+/g)?.join('|')||'-').length!==1||
    lots.length>1||pts.some(q=>pts.some(r=>Math.hypot((q.lat-r.lat)*111000,(q.lng-r.lng)*88000)>180))||
    (!planning&&unique(members.flatMap(t=>t.boundaries)).length>1);
   if(conflict){review.push({a,b,reason});return}
   const id=root(a);
   groups.delete(root(b));groups.set(id,members);
   for(const t of members)parent.set(t.id,id);
   merged.push({a,b,reason});
 }
 for(const [a,b] of require('./renewal-settle.cjs').officialPairs(p))join(a,b,'official');
 for(const [k,r] of Object.entries(v.registry)){
   for(const id of r.relatedIds||[])if(p[id]?.boundaries.includes(k)&&p[r.uid]?.boundaries.includes(k))join(r.uid,id,'shared-outline');
 }
 const index=new Map();
 for(const t of Object.values(p)){
   const parcel=lot(t);
   if(!parcel||name(t).length<3||/일대|일원|번지|가칭/.test(t.name)||!t.district)continue;
   const k=[scope(t),name(t),parcel].join(':');
   if(!index.has(k))index.set(k,[]);
   index.get(k).push(t);
 }
 for(const list of index.values()){
   if(unique(list.flatMap(t=>t.boundaries)).length>1)continue;
   for(const t of list.slice(1))join(list[0].id,t.id,'same-parcel');
 }
 for(const [a,b] of pairs(Object.fromEntries([...groups.values()].map(g=>{const t=g.find(x=>lot(x))||g[0];return [t.id,t]})),lot))join(a,b,'planning-parcel');
 for(const [a,b] of require('./renewal-gap.cjs').nationalPairs(p))join(a,b,'ward-official-code');
 for(const {id,owner} of sameZone)join(id,owner,'same-zone');
 for(const [a,b] of require('./renewal-settle.cjs').settlePairs(p))join(a,b,'settled');
 const oldTargets=new Set(Object.values(prior));
 const owners=new Set(Object.values(v.registry).map(r=>r.uid));
 const rank=t=>Number(!!t.site)*100+Number(prefer.has(t.id))*60+Number(renewalType(t.type)!=='신속통합기획')*35+Number(oldTargets.has(t.id))*50+Number(owners.has(t.id))*20+Number(!!t.point)*2+Number(!!t.address);
 const before=Object.keys(p).length;
 for(const g of groups.values()){
   if(g.length<2)continue;
   g.sort((a,b)=>rank(b)-rank(a)||a.id.localeCompare(b.id));
   const [t,...others]=g;
   const records=g.map(x=>({type:x.type,id:x.id,name:x.name,stage:x.stage,date:x.stageDate,address:x.address,sources:x.sources,point:x.point}));
   t.sourceRecords=records;
   for(const x of others){d.redirects[x.id]=t.id;delete p[x.id]}
   for(const k of ['sources','aliases','boundaries','notices','nameHistory','reports','parcelEvidence']){
     const values=g.flatMap(x=>x[k]||[]);
     if(values.length)t[k]=[...new Map(values.map(x=>[JSON.stringify(x),x])).values()];
   }
   t.aliases=unique([...t.aliases,...g.map(x=>x.name)]);
   t.notices.sort((a,b)=>(d.notices[b]?.date||'').localeCompare(d.notices[a]?.date||''));
   if(!t.address)t.address=g.find(x=>x.address)?.address||'';
   if(!t.point)t.point=g.find(x=>x.point)?.point;
   if(t.address&&!t.siteAddressSource)t.siteAddressSource=g.find(x=>x.address===t.address&&x.siteAddressSource)?.siteAddressSource;
   const latest=g.filter(x=>x.stageDate&&x.stage).sort((a,b)=>b.stageDate.localeCompare(a.stageDate))[0];
   if(latest){t.stage=latest.stage;t.stageDate=latest.stageDate}
   else if(!t.stage)t.stage=g.find(x=>x.stage)?.stage||'';
   if(t.stage==='해제')throw Error('Inactive merge');
   if(!t.stageDate&&t.sourceRecords.some(x=>x.type==='신속통합기획')){
     const core=g.find(x=>renewalType(x.type)!=='신속통합기획'&&x.stage);
     if(core)t.stage=core.stage;
   }
   if(t.site)v.sites[t.site]={stage:t.stage,date:t.stageDate,latest:t.notices.slice(0,5).map(k=>d.notices[k])};
 }
 for(const [k,id] of Object.entries(prior))if(!p[k]&&p[id]&&!d.redirects[k])d.redirects[k]=id;
 function resolve(id){
   const seen=new Set();
   while(d.redirects[id]){assert(!seen.has(id),'ID redirect cycle');seen.add(id);id=d.redirects[id]}
   return id;
 }
 for(const id of Object.keys(d.redirects)){assert(!p[id]);d.redirects[id]=resolve(id)}
 const ids=list=>unique(list.map(resolve));
 for(const table of [d.identities,d.anchors,d.addressIds])for(const [k,id] of Object.entries(table))if(id)table[k]=resolve(id);
 for(const t of Object.values(p))if(t.locationSource){
   t.locationSource=resolve(t.locationSource);
   if(t.locationSource===t.id)delete t.locationSource;
 }
 for(const x of d.events)if(resolve(x.id)!==x.id){x.sourceId=x.id;x.id=resolve(x.id)}
 for(const [k,r] of Object.entries(v.registry)){
   r.uid=resolve(r.uid);const t=p[r.uid];assert(t?.boundaries.includes(k));
   if(t.sourceRecords){r.name=t.name;r.site=t.site;r.stage=t.stage||r.stage;r.latest=d.notices[t.notices[0]]||r.latest}
   if(r.relatedIds)r.relatedIds=ids(r.relatedIds).filter(id=>id!==r.uid);
 }
 const seen=new Set();
 v.markers=v.markers.flatMap(m=>{
   const id=resolve(m.id),t=p[id];
   if(!t||seen.has(id)||t.boundaries.length)return [];
   seen.add(id);return [{...m,id,name:t.name,stage:t.stage,point:t.point||m.point}];
 });
 for(const l of Object.values(e.links))l.ids=ids(l.ids);
 for(const c of Object.values(e.candidates)){
   c.matches=ids(c.matches);
   if(c.matches.length===1&&p[c.matches[0]]){const t=p[c.matches[0]];c.status=t.boundaries.length?'boundary':t.point?'point':'unlocated'}
 }
 for(const b of Object.values(e.boundaryIndex))for(const f of Object.values(b.features)){
   if(f.project)f.project=resolve(f.project);
   for(const k of ['inside','candidates'])if(f[k])f[k]=ids(f[k]);
 }
 for(const row of [...e.consensus,...e.footprints]){
   row.sourceId=row.id;row.id=resolve(row.id);if(row.owner)row.owner=resolve(row.owner);
 }
 e.pendingProjects=Object.fromEntries(Object.entries(e.pendingProjects).flatMap(([id,x])=>{
   const t=p[resolve(id)];return t&&!t.point&&!t.boundaries.length?[[t.id,{...x,name:t.name}]]:[];
 }));
 for(const t of Object.values(p)){
   for(const r of t.sourceRecords||[])assert.equal(resolve(r.id),t.id);
   for(const k of t.sources)if(d.identities[k])assert.equal(resolve(d.identities[k]),t.id,'source ownership '+k);
 }
 reconcileCatalog(d,e,v);
 e.consolidation={merged,review};
 d.summary.projects=Object.keys(p).length;
 d.summary.consolidated=before-d.summary.projects;
 return d.summary.consolidated;
}
module.exports={canonicalize};
