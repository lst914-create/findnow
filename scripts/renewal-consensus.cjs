const {prepare}=require('./zone-spatial.cjs');
const {region}=require('./renewal-coverage.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const compact=s=>String(s||'').normalize('NFKC').replace(/[\s·ㆍ]/g,'');
function canon(s){
 return compact(s)
 .replace(/^\(가칭?\)/,'')
 .replace(/\((?:LH|SH|재촉|주환|도시환경|재건축|재개발|뉴타운)\)$/,'')
 .replace(/(?:조합설립추진위원회|추진위원회|사업조합|조합)$/,'')
 .replace(/(?:주택정비형|도시정비형)?(?:공공|주택)?(?:소규모재건축|소규모재개발|재건축|재개발|가로주택정비|도시환경정비|주거환경개선)(?:정비)?(?:사업)?$/,'')
 .replace(/재정비촉진(?:지구|구역)?/g,'')
 .replace(/(?<!거)제(?=\d)/g,'')
 .replace(/(\d+)구역(\d+(?:-\d+)?)지구$/,'$1-$2')
 .replace(/(?:정비)?구역$/,'')
 .replace(/동(?=\d+$)/,'')
 .replace(/번지(?:일대|일원)?$/,'');
}
function parcel(t){
 if(t.sources.some(s=>s.startsWith('busan-maintenance-api:'))&&!t.siteAddressSource)return '';
 return compact(t.address||t.point?.parcel).split(compact(t.district)).pop().match(/([가-힣]+동(?:\d가)?산?\d+(?:-\d+)?)/)?.[1]||'';
}
function reconcile({projects,features,plans,registry,markers,evidence}){
 const geo=new Map([...features.map(b=>[b.key,b.geometry]),...plans.map(b=>[b.id,b.geometry])]);
 const index=new Map(),matches=[],pending=[],inside=new Map();
 const contains=(k,p)=>{
   if(!geo.has(k))return false;
   if(!inside.has(k))inside.set(k,prepare(geo.get(k)));
   return inside.get(k)(p);
 };
 const key=(t,s)=>[region(t.province,t.district),compact(t.district),renewalType(t.type),canon(s)].join('|');
 const allowed=t=>t.district&&!t.district.includes('미확인')&&renewalType(t.type)!=='기타'&&!/해제|취소|청산|해산|철회|폐지|준공|이전고시/.test(t.stage);
 for(const t of Object.values(projects)){
   if(!allowed(t))continue;
   if(!t.boundaries.length)pending.push(t);
   if(t.locationSource||(!t.point&&!t.boundaries.length))continue;
   for(const name of [t.name,...t.aliases]){
     const k=key(t,name);
     if(!index.has(k))index.set(k,new Set());
     index.get(k).add(t);
   }
 }
 // Only original evidence can seed a link; never cascade inferred links.
 const decisions=[];
 for(const t of pending){
   const name=canon(t.name);
   if(name.length<3||!/[가-힣]/.test(name)||/^(?:주공|현대|삼성|한신|한양|신동아)\d*(?:아파트|단지)?$/.test(name))continue;
   const lot=parcel(t);
   const candidates=[...(index.get(key(t,name))||[])].filter(u=>u!==t);
   if(!candidates.length)continue;
   const exact=candidates.filter(u=>lot&&parcel(u)===lot);
   const numbered=/\d/.test(name);
   const owners=exact.length?exact:candidates;
   const lots=new Set(owners.map(parcel).filter(Boolean));
   if(!exact.length&&lot&&lots.size&&!t.point)continue;
   if(!exact.length&&!t.point&&(!numbered||lots.size>1||t.address))continue;
   const shapes=new Set(owners.flatMap(u=>u.boundaries.filter(k=>registry[k]&&(!t.point||contains(k,t.point)))));
   if(shapes.size>1)continue;
   const [shape]=shapes;
   if(shape){
     const owner=projects[registry[shape].uid];
     if(!owner||canon(owner.name).match(/\d+/g)?.join('-')!==name.match(/\d+/g)?.join('-')||!allowed(owner)||renewalType(owner.type)!==renewalType(t.type))continue;
     if(!t.point&&!exact.length&&owners.some(u=>u.point&&!u.boundaries.length&&!contains(shape,u.point)))continue;
     decisions.push({t,owner,shape,method:t.point?'same-name-contained':exact.length?'same-name-parcel':'same-number-one-shape'});
   }else if(!t.point&&!owners.some(u=>u.boundaries.length)){
     const points=owners.filter(u=>u.point&&u.point.parcel&&Number.isFinite(u.point.lat)&&Number.isFinite(u.point.lng));
     if(points.length&&new Set(points.map(u=>u.point.lat+'|'+u.point.lng)).size===1&&(exact.length||lots.size===1&&numbered)){
       decisions.push({t,owner:points[0],method:'same-number-one-parcel'});
     }
   }
 }
 for(const {t,owner,shape,method} of decisions){
   if(shape){
     t.boundaries.push(shape);
     const ids=registry[shape].relatedIds??=[];
     if(!ids.includes(t.id))ids.push(t.id);
   }else t.point={...owner.point};
   t.locationSource=owner.id;t.spatialEvidence=method;
   matches.push({id:t.id,owner:owner.id,shape,method});
   delete evidence.pendingProjects[t.id];
 }
 for(let i=markers.length-1;i>=0;i--)if(markers[i].boundaries.length&&!markers[i].site)markers.splice(i,1);
 const related=new Map();
 for(const row of matches)if(row.shape){
   if(!related.has(row.shape))related.set(row.shape,[]);
   related.get(row.shape).push(row.id);
 }
 for(const link of Object.values(evidence.links||{}))for(const k of link.keys||[])
   for(const id of related.get(k)||[])if(!link.ids.includes(id))link.ids.push(id);
 evidence.consensus=matches;
 return matches;
}
module.exports={reconcile,canon};
