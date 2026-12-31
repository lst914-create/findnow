const {canon}=require('./renewal-consensus.cjs');
const {region}=require('./renewal-coverage.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const strip=s=>String(s||'').normalize('NFKC').replace(/\s/g,'');
const city=/^(고양|수원|용인|안양|성남|안산|부천|화성|청주|전주|천안|포항|창원)시?([가-힣]+구)$/;
function district(t){
 const area=strip(t.district).replace(city,'$1시$2');
 const ward=t.address?.match(/^([가-힣]+구)\s/)?.[1];
 if(ward&&area.endsWith('시')&&city.test(area+ward))return area+ward;
 return area;
}
function norm(s){
 return canon(s).replace(/\(舊[^)]+\)$/,'').replace(/일원$/,'')
 .replace(/(?:아파트|지구)$/,'').replace(/(\d+)단지$/,'$1')
 .replace(/^광명(11|12)R$/,'광명$1').replace(/(주공|시영)A$/,'$1');
}
function variants(t,s){
 const n=norm(s),names=[n];
 const dong=String(t.address||'').match(/(?:^|\s)([가-힣]{2,}동)\s*\d/)?.[1];
 if(dong&&n.startsWith(dong)&&n.length>dong.length+1)names.push(dong.slice(0,-1)+n.slice(dong.length));
 return names;
}
const loose=s=>norm(s).replace(/(\d+)차$/,'$1');
const key=(t,n)=>[region(t.province,t.district),district(t),n].join('|');
function reconcileCatalog(d,e,v){
 const index=new Map(),parcelIndex=new Map();
 function add(table,k,id){if(!table.has(k))table.set(k,new Set());table.get(k).add(id)}
 for(const t of Object.values(d.projects)){
   const scope=district(t);
   const districts=[scope];
   if(scope.endsWith('시')){
     const ward=t.address?.match(/(?:^|\s)([가-힣]+구)\s/)?.[1];
     if(ward)districts.push(scope+ward);
   }
   for(const district of districts){
     const site={...t,district};
     for(const alias of [t.name,...t.aliases])for(const variant of variants(t,alias))
       if(variant.length>=2)add(index,key(site,variant.replace(/(\d+)차$/,'$1')),t.id);
     const parcel=(t.point?.parcel||t.address||'').match(/(?:^|\s)([가-힣]+동(?:\d가)?)\s*(\d+(?:-\d+)?)(?![\d-])/);
     if(parcel&&(!t.sources.some(s=>s.startsWith('busan-maintenance-api:'))||t.siteAddressSource))add(parcelIndex,key(site,parcel[1]+parcel[2]),t.id);
   }
 }
 for(const [ref,c] of Object.entries(e.candidates)){
   const old=[...c.matches],n=loose(c.name),address=strip(c.name).replace(/^\(가칭?\)/,'');
   const byLot=parcelIndex.get(key(c,address));
   const more=[...new Set([...(index.get(key(c,n))||[]),...(byLot||[])])];
   c.referenceId=ref;c.alternatives=more.filter(id=>!old.includes(id));
   delete c.linkMethod;
   if(old.length){
     if(old.length===1){
       const t=d.projects[old[0]];
       if(t){(t.referenceIds??=[]).push(ref);
         if(t.boundaries.length&&!t.boundaries.some(k=>v.registry[k]))c.status='inactive';
       }
     }
     continue;
   }
   if(more.length!==1){if(more.length)c.status='review';continue}
   const t=d.projects[more[0]];
   const same=[t.name,...t.aliases].some(s=>variants(t,s).includes(norm(c.name)));
   if(!same||n.length<2||!/[가-힣]/.test(n)||/해제|청산|폐지|취소/.test(t.stage)){c.status='review';continue}
   c.matches=[t.id];c.alternatives=[];c.linkMethod='district-unique-alias';
   c.status=t.boundaries.some(k=>v.registry[k])?'boundary':t.boundaries.length?'inactive':t.point?'point':'unlocated';
   if(!t.aliases.includes(c.name))t.aliases.push(c.name);
   (t.referenceIds??=[]).push(ref);
 }
}
function pairs(p,lot){
 const groups=new Map();
 for(const t of Object.values(p)){
   const k=key(t,norm(t.name));
   if(!groups.has(k))groups.set(k,[]);
   groups.get(k).push(t);
 }
 const out=[];
 for(const list of groups.values()){
   if(list.length!==2)continue;
   const [a,b]=list,types=[a,b].map(t=>renewalType(t.type));
   if(!lot(a)||lot(a)!==lot(b)||!types.includes('신속통합기획')||!types.some(t=>['재건축','재개발'].includes(t)))continue;
   out.push([a.id,b.id]);
 }
 return out;
}
function linkNotices(projects,notices,evidence){
 const scoped=new Map();
 for(const t of Object.values(projects)){
   const r=region(t.province,t.district);
   if(!t.district||!r||!t.address||(!t.siteAddressSource&&t.sources.some(s=>s.startsWith('busan-maintenance-api:'))))continue;
   const k=r+'|'+district(t);
   if(!scoped.has(k))scoped.set(k,[]);
   scoped.get(k).push(t);
 }
 for(const [k,doc] of Object.entries(evidence.docs)){
   const id='eum:gvGosiDet.jsp?seq='+k,n=notices[id],link=evidence.links[k];
   if(!n||!link||n.number!==doc.number||n.date!==doc.date||doc.lots.length!==1||/해제|취소|철회|폐지/.test(n.title))continue;
   const [province,...parts]=n.issuer.split(/\s+/);
   const list=scoped.get(region(province)+'|'+parts.join(''))||[];
   const parcel=strip(doc.lots[0]),text=strip(n.title),type=renewalType(text);
   if(!/^[가-힣0-9]+산?\d+(?:-\d+)?$/.test(parcel))continue;
   const hits=list.filter(t=>type!=='기타'&&renewalType(t.type)===type&&
     new RegExp(parcel+'(?![0-9-])').test(strip(t.address))&&
     t.aliases.some(s=>norm(s).length>=4&&text.includes(norm(s))&&!/^[0-9-]+$/.test(norm(s))));
   if(hits.length!==1)continue;
   const t=hits[0];
   if(!t.notices.includes(id))t.notices.push(id);
   if(!link.ids.includes(t.id))link.ids.push(t.id);
   t.notices.sort((a,b)=>notices[b].date.localeCompare(notices[a].date));
 }
}
function stages(projects){
 for(const t of Object.values(projects)){
   if(t.stage||t.stageDate)continue;
   const reported=[...new Set((t.reports||[]).map(r=>r.stage).filter(Boolean))];
   if(reported.length!==1)continue;
   const value=reported[0];
   t.stage=({관리처분:'관리처분인가',사업시행:'사업시행인가',조합설립:'조합설립인가',정비구역:'정비구역지정',조합해산:'해산',조합청산:'청산'})[value]||value;
   t.reportedStage=value;
 }
}
// Manually verified against the municipal SHP and earlier zone. Do not replace a newer edition.
function revisions(projects,features,registry,evidence,notices){
 const changes=new Map();
 const doc=evidence.docs['640560'],id='eum:gvGosiDet.jsp?seq=640560';
 const oldKey='lt_c_ud602:37400004111020110096UDT1000090000:f768c06f51301c90f546b1880520183b8cf1899c80762a087518110e46783e79';
 const t=projects[registry[oldKey]?.uid];
 if(!doc||!t||!notices[id]||t.district!=='수원시'||t.name!=='115-10'||!t.address?.includes('지동 349-1')||!doc.lots.includes('지동 349-1')||doc.number!=='경기도 수원시 고시 제2026-379호'||doc.date!=='2026-09-01')return changes;
 const shape=doc.parsed.find(f=>f.sha256==='7d44c1282ffa5a87677eb538de7bfd0a0bfaad27a6ba2c08dc6181dbb2868685')?.wgs84Candidates;
 if(shape?.length!==1||Math.abs(require('./renewal-footprint.cjs').area(shape[0])-81818)>5)return changes;
 const link=evidence.links['640560'];
 if(!link.ids.includes(t.id))link.ids.push(t.id);
 if(!link.keys.includes(oldKey))link.keys.push(oldKey);
 if(!t.notices.includes(id))t.notices.push(id);
 t.notices.sort((a,b)=>notices[b].date.localeCompare(notices[a].date));
 changes.set(oldKey,{geometry:shape[0],url:doc.url,edition:doc.date,source:'지자체 고시'});
 return changes;
}
function nationalPairs(p){
 const sets=new Map();
 for(const t of Object.values(p)){
   if(!city.test(district(t))||!t.province?.startsWith('경기'))continue;
   const n=strip(t.name);
   if(!/\d/.test(n)&&!(/.{5,}/.test(n)&&!/^(현대|삼성|한신|주공|한양|대우|미륭|벽산)아파트$/.test(n)))continue;
   const k=key(t,n)+'|'+renewalType(t.type);
   if(!sets.has(k))sets.set(k,[]);
   sets.get(k).push(t);
 }
 const result=[];
 for(const list of sets.values()){
   if(list.length!==2)continue;
   const a=list.find(t=>t.sources.some(s=>s.startsWith('ggDistrict:'))&&t.address?.match(/^[가-힣]+구\s/));
   const b=list.find(t=>t.sources.some(s=>s.startsWith('national:'))&&!t.address);
   if(a&&b&&a!==b)result.push([a.id,b.id]);
 }
 return result;
}
module.exports={nationalPairs,district,reconcileCatalog,pairs,stages,revisions,linkNotices,norm};
