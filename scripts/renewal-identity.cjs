const {hash}=require('./zone-spatial.cjs');
const regions={seoulPlan:'서울특별시',seoulStats:'서울특별시',seoulCleanup:'서울특별시',ggDistrict:'경기도',ggStreet:'경기도',icSmall:'인천광역시'};
function parcel(p){
 const a=String(p.address||'').replace(/\s*외\s*\d+\s*필지\s*$/,'').replace(/\s|번지|일대|일원/g,'');
 return a.match(/(?:^|[구시])([가-힣]+(?:동\d가|동|리)산?\d+(?:-\d+)?)$/)?.[1]||'';
}
function category(s=''){
 return s.match(/소규모재건축|소규모재개발|가로주택|자율주택|신속통합|재개발|재건축|주거환경개선|리모델링|지역주택/)?.[0]||s;
}
function simple(s){
 return String(s).normalize('NFKC').replace(/\s/g,'').replace(/^(?:\(가칭\)|\(가\))/,'').replace(/(?:주택)?(?:재개발|재건축)(?:정비)?사업(?:조합|구역)?$/,'').replace(/(?:정비구역|구역|아파트)$/,'');
}
function track(t,source,name,day,prior=[]){
 t.nameHistory??=[...prior];
 const last=t.nameHistory.findLast(h=>h.source===source);
 if(!last||last.name!==name)t.nameHistory.push({source,name,day});
}
function integrate({old,projects,add,ids,day,incoming}){
 const inventory={},coverage={},addressIds={...old.addressIds};
 const index=new Map();
 function key(p){
   return [p.province?.slice(0,2),p.district,category(p.type),simple(p.name)].join('|');
 }
 function remember(t){
   const k=key(t);
   if(!index.has(k))index.set(k,new Set());
   index.get(k).add(t.id);
 }
 Object.values(projects).forEach(remember);
 for(const [source,province] of Object.entries(regions)){
   const before=old.inventory?.[source],fresh=incoming[source];
   const valid=fresh?.rows?.length>0&&fresh.rows.length>=(before?.rows.length||0)*.9&&fresh.rows.every(p=>p.district&&p.name);
   const file=valid?{...fresh,day}:before;
   if(!file){coverage[source]={missing:true};continue}
   inventory[source]=file;
   const rows=file.rows.map(p=>({...p,province}));
   const keyOf=p=>parcel(p)?[source,p.district,category(p.type),parcel(p)].join('|'):'';
   const parcels=Object.groupBy(rows,keyOf),codes=Object.groupBy(rows,p=>p.code);
   let joined=0;
   for(const p of rows){
     const locator=keyOf(p);
     const code=p.code&&codes[p.code].length===1?p.code.replace(/\.0$/,''):'';
     const id=source+':'+(code||hash([p.district,p.name,p.address,p.type]));
     const hits=[...(index.get(key(p))||[])].filter(i=>!parcel(p)||!parcel(projects[i])||parcel(p)===parcel(projects[i]));
     const exact=hits.filter(i=>parcel(p)&&parcel(p)===parcel(projects[i]));
     const candidate=exact.length===1?exact[0]:hits.length===1?hits[0]:undefined;
     const prior=!code&&locator&&parcels[locator].length===1?addressIds[locator]:undefined;
     const t=add(id,p,candidate||prior||undefined);
     if(locator)addressIds[locator]=parcels[locator].length!==1||(locator in addressIds&&addressIds[locator]!==t.id)?null:t.id;
     if(t.sources.length>1)joined++;
     remember(t);
     if(!(t.reports??=[]).some(r=>r.source===source&&r.name===p.name&&r.stage===p.stage&&r.date===p.date&&r.area===p.area))t.reports.push({source,name:p.name,stage:p.stage,date:p.date,link:file.link,area:p.area});
   }
   coverage[source]={rows:rows.length,joined,day:file.day,retained:!valid};
 }
 return {inventory,coverage,addressIds};
}
// Old monthly releases changed district codes. Never use names alone for a transfer.
function restoreIds(rows,old,ids,archive,redirects){
 const origin='incheon-maintenance-monthly:';
 const key=p=>[p.name,p.type,String(p.address||'').replace(/\s/g,'')].join('|');
 const prior=Object.groupBy(Object.values(archive).filter(t=>t.sources.some(s=>s.startsWith(origin))&&t.address),key);
 const current=Object.groupBy(rows.filter(p=>p.id.startsWith(origin)&&p.address),key);
 const inUse=new Set(rows.map(r=>ids[r.id]));
 for(const [k,list] of Object.entries(current)){
   if(list.length!==1||prior[k]?.length!==1)continue;
   const p=list[0],t=prior[k][0],recent=ids[p.id];
   if(inUse.has(t.id)||t.site||t.boundaries.length||t.province!==p.province)continue;
   if(recent){
     const v=old.projects[recent];
     if(!v||v.sources.length!==1||v.boundaries.length||v.site)continue;
     redirects[recent]=t.id;
   }
   ids[p.id]=t.id;
 }
}
module.exports={integrate,track,restoreIds};
