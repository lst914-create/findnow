const {prepare}=require('./zone-spatial.cjs');
const {query,valid}=require('./renewal-points.cjs');
function title(s){
 return s.normalize('NFKC').replace(/\s/g,'').replace(/^\(가칭\)/,'').replace(/제(?=\d)/g,'')
  .replace(/(?:도시정비형|주택정비형|주택)?(?:재건축|재개발)(?:정비)?(?:구역|사업)?(?:조합)?$/,'').replace(/(?:정비구역|구역|아파트)$/,'');
}
const inactive=t=>/준공|청산|해산|이전고시|해제|취소|철회|폐지|실효|사업중단|추진보류/.test([t.stage,...(t.reports||[]).map(r=>r.stage)].join(' '));
const kind=t=>t.match(/소규모재건축|소규모재개발|재개발|재건축|가로주택|자율주택|모아타운|신속통합/)?.[0];
function connect({projects,registry,features,plans,known,locations,markers}){
 const pending=Object.values(projects).filter(t=>!t.boundaries.length&&!t.point);
 const lookup=new Map(),links=[],unique=new Map();
 for(const t of pending){
   const q=query(t),p=locations[q];
   if(q&&valid(q,p))t.point={lng:p.lng,lat:p.lat,code:p.bjd,parcel:q};
   if(inactive(t)||!kind(t.type))continue;
   for(const name of t.aliases){
     const key=title(name);
     if(key.length<2||!/[가-힣]/.test(key))continue;
     if(!lookup.has(key))lookup.set(key,new Set());
     lookup.get(key).add(t);
   }
 }
 for(const b of [...features,...plans]){
   const key=b.key||b.id,a=b.attributes,entry=registry[key],owner=projects[entry?.uid];
   if(owner&&inactive(owner))continue;
   const evidence=known.get(key),area=evidence?.verification?.area;
   if(!entry&&a?.alias==='정비예정구역'&&a.sido_cd==='41'&&area>0&&evidence.verificationStatus==='경기 사업단계 검토'){
     const inside=prepare(b.geometry);
     const hits=pending.filter(t=>t.point&&(t.point.code.startsWith(a.std_sggcd)||(a.std_sggcd.endsWith("0")&&t.point.code.startsWith(a.std_sggcd.slice(0,4))&&a.sigg_name===t.district))&&inside(t.point)&&!inactive(t)&&
       t.reports?.some(r=>r.source==='ggDistrict'&&r.stage==='예정구역'&&r.area>0&&Math.abs(area-r.area)/r.area<.01));
     if(hits.length===1&&['재건축','재개발'].includes(kind(hits[0].type))){
       const t=hits[0];
       if(!unique.has(t))unique.set(t,[]);
       unique.get(t).push({key,category:kind(t.type),early:true});
     }
     continue;
   }
   if(!entry&&(!a?.alias||!/재개발|재건축/.test(a.alias)||/해제|취소|변경|예정|폐지|존치|타사업|불일치|중복/.test(a.alias+(known.get(key)?.verificationStatus||''))))continue;
   const name=entry?.name||a.alias,category=kind(entry?.type||a.alias);
   if(!category)continue;
   const candidates=lookup.get(title(name));
   if(!candidates)continue;
   const inside=prepare(b.geometry);
   const matches=[...candidates].filter(t=>{
     if(kind(t.type)!==category)return false;
     const province=a?.sido_name||owner?.province,dist=a?.sigg_name||owner?.district;
     if(!province||!dist||province.slice(0,2)!==t.province?.slice(0,2))return false;
     if(t.point)return inside(t.point)&&(!a||t.point.code.startsWith(a.std_sggcd));
     return !!entry&&dist===t.district&&title(name).length>=3&&t.sources.some(s=>s.startsWith('national:'));
   });
   if(!entry&&matches.length!==1)continue;
   for(const t of matches){
     if(!unique.has(t))unique.set(t,[]);
     unique.get(t).push({key,entry,category});
   }
 }
 for(const [t,found] of unique){
   if(found.length!==1)continue;
   const {key,entry,category,early}=found[0];
   if(!entry)registry[key]={uid:t.id,type:category,name:t.name,stage:early?'예정구역':t.stage,early};
   else (entry.relatedIds??=[]).push(t.id);
   t.boundaries.push(key);
   t.spatialEvidence=early?'planned-parcel-area':t.point?'name-type-parcel-inside':'district-type-name';
   links.push({id:t.id,name:t.name,key,shared:!!entry,method:t.spatialEvidence});
 }
 const recovered=require('./renewal-locations.cjs').resolveLocations(projects,registry,require('../public/data/master_apartments.json'));
 const seen=new Set(markers.map(m=>m.point?.lat+'|'+m.point?.lng));
 for(const t of pending){
   if(!t.point||t.boundaries.length||inactive(t)||!kind(t.type))continue;
   const k=t.point.lat+'|'+t.point.lng;
   if(seen.has(k))continue;
   seen.add(k);markers.push(t);
 }
 return {recovered,linked:links.length,added:links.filter(l=>!l.shared).length,located:pending.filter(t=>t.point).length,links};
}
module.exports={connect};
