const {prepare}=require('./zone-spatial.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const {canon}=require('./renewal-consensus.cjs');
const inactive=/해제|준공|청산|해산|이전고시|취소|철회|폐지|실효|중단|보류/;
// Local tangent-plane area in square metres, subtracting holes.
function area(g){
 return (g.type==='Polygon'?[g.coordinates]:g.coordinates).reduce((sum,poly)=>sum+poly.reduce((n,r,i)=>{
   const lat=r[0][1]*Math.PI/180;
   const scale=(111132.92-559.82*Math.cos(2*lat))*(111412.84*Math.cos(lat)-93.5*Math.cos(3*lat));
   return n+(i?-1:1)*Math.abs(r.slice(1).reduce((w,[x,y],j)=>w+(x-r[j][0])*(y+r[j][1]-2*r[0][1]),0))*scale/2;
 },0),0);
}
function token(s,t){
 let n=canon(s).replace(/맨숀/g,'맨션').replace(/아파트지구특별계획구역(?=\d+$)/,'').replace(/\((\d+차)\)/,'$1').replace(/\([^()0-9]*\)$/,'');
 for(const prefix of [t.province,t.province?.slice(0,2),t.district,t.district?.replace(/시$/,'')])
   if(prefix&&n.startsWith(prefix))n=n.slice(prefix.length);
 return n.replace(/(?:구역|지구|일원)$/,'').replace(/(?:아파트|A)$/,'');
}
function footprint({projects,registry,features,plans,evidence,known,markers}){
 const index=new Map();
 for(const [id,b] of Object.entries(evidence.boundaryIndex))for(const [k,f] of Object.entries(b.features))index.set(k,{id,b,f});
 const pending=Object.values(projects).filter(t=>t.point&&!t.boundaries.length&&t.district&&!inactive.test(t.stage)&&renewalType(t.type)!=='기타');
 const choices=[],links=[];
 for(const shape of [...features,...plans]){
   const k=shape.key||shape.id,entry=registry[k],owner=projects[entry?.uid],a=shape.attributes,record=index.get(k);
   if(entry&&(!owner||inactive.test(owner.stage)))continue;
   if(!entry&&(!record||!['정비구역','재개발구역'].includes(a.uname)||/타사업|중복|불일치|유형충돌|해제/.test(known.get(k)?.verificationStatus||'')))continue;
   const inside=prepare(shape.geometry);
   for(const t of pending){
     if(!inside(t.point))continue;
     const type=renewalType(t.type),n=token(t.name,t);
     if(entry){
       const paired=[type,renewalType(entry.type)].sort().join('|');
       const planning=['신속통합기획|재건축','신속통합기획|재개발'].includes(paired)&&n.length>=3;
       if((!planning&&type!==renewalType(entry.type))||n.length<2||!/[가-힣]/.test(n)||/^(현대|주공|삼성|한신|한양|신동아)$/.test(n)||token(entry.name,t)!==n)continue;
       if(require('./renewal-gap.cjs').district(t)!==require('./renewal-gap.cjs').district(owner)||t.province?.slice(0,2)!==owner.province?.slice(0,2))continue;
       choices.push({t,k,owner:entry.uid,method:'contained-normalized-title'});
       continue;
     }
     const code=t.point.code||'';
     if(!t.point.parcel||!code||a.sigg_name!==t.district||!(code.startsWith(a.std_sggcd)||a.std_sggcd.endsWith('0')&&code.startsWith(a.std_sggcd.slice(0,4))))continue;
     if(!['재건축','재개발','주거환경개선'].includes(type)||a.uname==='재개발구역'&&type!=='재개발')continue;
     const reported=[...new Set((t.reports||[]).filter(r=>r.area>0&&!inactive.test(r.stage)).map(r=>Number(r.area)))];
     if(reported.length!==1||!Number.isFinite(reported[0]))continue;
     const measured=area(shape.geometry);
     if(!measured||Math.abs(measured/reported[0]-1)>.01)continue;
     const titles=record.b.docs.map(id=>evidence.docs[id].title.replace(/\s/g,''));
     if(titles.some(s=>/해제|취소|폐지|실효|존치|행위제한|지구단위계획/.test(s)||!['기타',type].includes(renewalType(s))))continue;
     if(a.alias&&a.alias!=='정비구역'&&token(a.alias,t)!==n)continue;
     if(record.f.status!=='unmatched'&&!(a.alias&&n&&token(a.alias,t)===n&&record.f.status==='unrelated-notice'))continue;
     choices.push({t,k,method:'parcel-inside-official-area',reported:reported[0],measured:Math.round(measured)});
   }
 }
 for(const {t,k,...row} of choices){
   if(choices.filter(c=>c.t===t).length!==1)continue;
   if(!row.owner){
     if(choices.filter(c=>c.k===k).length!==1)continue;
     const {id,b,f}=index.get(k);
     Object.assign(f,{status:'linked',project:t.id,method:row.method});
     registry[k]={uid:t.id,site:t.site,name:t.name,type:renewalType(t.type),stage:t.stage,boundaryId:id};
     for(const doc of b.docs)if(!evidence.links[doc].ids.includes(t.id))evidence.links[doc].ids.push(t.id);
   }else{
     const ids=registry[k].relatedIds??=[];
     if(!ids.includes(t.id))ids.push(t.id);
     for(const link of Object.values(evidence.links))if(link.keys.includes(k)&&!link.ids.includes(t.id))link.ids.push(t.id);
     t.locationSource=row.owner;
   }
   t.boundaries.push(k);t.spatialEvidence=row.method;
   links.push({id:t.id,shape:k,...row});
 }
 for(let i=markers.length-1;i>=0;i--)if(markers[i].boundaries.length)markers.splice(i,1);
 evidence.footprints=links;
 return links;
}
module.exports={footprint,area};
