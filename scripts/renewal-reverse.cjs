const {hash,prepare}=require('./zone-spatial.cjs');
const {region}=require('./renewal-coverage.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const compact=s=>String(s||'').normalize('NFKC').replace(/[\s·ㆍ「」『』]/g,'').replace(/(?<!거)제(?=\d)/g,'');
function label(s){
 return compact(s).replace(/도시환경정비(?:사업)?(?:구역)?$/,'').replace(/(?:주택)?(?:재건축|재개발)정비구역$/,'').replace(/(?:주택)?(?:재개발|재건축|주거환경개선)(?:정비)?(?:사업)?(?:조합)?$/,'').replace(/(?:재정비촉진|정비)?구역$|\(주환\)$|\(재촉\)$|지구$/,'');
}
function reverse({projects,features,registry,known,markers,evidence}){
 const districts=new Map(),groups=new Map(),proposals=new Map(),ledger={};
 const scope=(a,b)=>region(a,b)+'|'+compact(b);
 for(const p of Object.values(projects)){
   if(!p.district)continue;
   const key=scope(p.province,p.district);
   if(!districts.has(key))districts.set(key,[]);
   districts.get(key).push(p);
 }
 for(const f of features){
   const a=f.attributes;
   if(!a.mnum)continue;
   if(!groups.has(a.mnum))groups.set(a.mnum,[]);
   groups.get(a.mnum).push(f.key);
 }
 for(const f of features){
   const a=f.attributes;
   if(!a.mnum)continue;
   const id='wfs:'+hash([f.key.split(':')[0],a.mnum]).slice(0,32);
   const docs=Object.keys(evidence.refs[a.mnum]||{}).filter(k=>evidence.links[k]?.keys.includes(f.key));
   const record=ledger[id]??={mnum:a.mnum,province:a.sido_name,district:a.sigg_name,docs,features:{}};
   const r=record.features[f.key]={status:'unmatched',alias:a.alias||'',candidates:[]};
   if(registry[f.key]){r.status='linked';r.project=registry[f.key].uid;continue}
   const check=known.get(f.key)?.verificationStatus||'';
   const titles=docs.map(k=>evidence.docs[k].title||'');
   const text=compact([a.alias,...titles].join(' '));
   if(/해제|취소|철회|폐지|실효|존치|행위제한|예정구역|산업단지|도시계획시설|도시개발사업|주거환경관리|도시재생|지구단위계획/.test(text)||/불일치|중복|타사업|유형충돌/.test(compact(check))){r.status='review';continue}
   const names=[a.alias,...titles].filter(Boolean).map(compact);
   if(titles.some(t=>/도시관리계획|도시계획변경/.test(t)&&!/(정비구역|재개발|재건축|주거환경개선)/.test(t))){r.status='unrelated-notice';continue}
   const types=new Set(names.map(renewalType).filter(t=>t!=='기타'));
   if(a.uname==='재개발구역')types.add('재개발');
   if(types.size>1){r.status='type-conflict';continue}
   const [type]=types;
   const area=districts.get(scope(a.sido_name,a.sigg_name))||[];
   const inside=prepare(f.geometry);
   const contained=area.filter(p=>p.point&&inside(p.point));
   r.inside=contained.map(p=>p.id);
   const matching=area.filter(p=>{
     if(type&&renewalType(p.type)!==type)return false;
     if(!['재개발','재건축','주거환경개선','가로주택정비','소규모재건축','소규모재개발'].includes(renewalType(p.type)))return false;
     return p.aliases.some(alias=>{
       const n=label(alias);
       if(n.length<2||!/[가-힣]/.test(n)||/^(주택|정비|재개발|재건축|도시환경)$/.test(n))return false;
       if(a.alias&&label(a.alias)===n)return true;
       if(p.point&&inside(p.point)&&titles.some(s=>compact(s).includes(n)&&!new RegExp('^[-0-9]').test(compact(s).split(n)[1]||''))&&n.length>=3&&type)return true;
       return titles.some(s=>{
         const title=compact(s).replace(new RegExp('^(?:'+a.sido_name+'|'+region(a.sido_name,a.sigg_name)+')?(?:'+a.sigg_name+')?'),'');
         return title.startsWith(n)&&/^(구역|지구|주택|정비|재개발|재건축|재정비촉진|주거환경개선)/.test(title.slice(n.length));
       });
     });
   });
   const pointHits=matching.filter(p=>p.point&&inside(p.point));
   if(!matching.length&&contained.length===1&&!docs.length&&!a.alias&&a.uname==='재개발구역'){
     const p=contained[0];
     if(renewalType(p.type)==='재개발'&&p.point.parcel&&p.point.code?.startsWith(a.std_sggcd)&&p.sources.some(s=>/^(seoulCleanup|seoulStats|ggDistrict|busanSite):/.test(s)))pointHits.push(p);
   }
   const owners=pointHits.length?pointHits:matching;
   r.candidates=matching.map(t=>t.id);
   if(owners.length===0&&docs.length===1&&['재개발','재건축','주거환경개선'].includes(type)&&!contained.length){
     const n=evidence.docs[docs[0]];
     const parts=compact(n.title).match(/^([가-힣A-Za-z0-9-]{2,25}?)(?:주택)?(?:재개발|재건축|주거환경개선)(?:정비)?(?:사업|구역|정비계획)/);
     if(parts&&/지형도면|구역지정/.test(text)&&!/기본계획|변경|정정|공람|일부|사업시행|준공/.test(text)&&
        /[가-힣]/.test(parts[1])&&!/^(도시|주택|공동|아파트|정비|주거|제주|주택개발사업의)$/.test(parts[1])&&
        (!a.alias||label(a.alias)===label(parts[1]))&&
        (evidence.links[docs[0]].keys.length===1||evidence.links[docs[0]].keys.every(k=>k.split(':')[1]===a.mnum))){
       r.designation={id:'designation:'+hash([a.std_sggcd,type,label(parts[1]),docs[0]]).slice(0,32),name:parts[1],type,notice:docs[0],date:n.date};
       r.status='historical-designation';
     }
   }
   if(owners.length!==1){if(owners.length)r.status='ambiguous';continue}
   const p=owners[0];
   if(!r.candidates.includes(p.id))r.candidates.push(p.id);
   if(p.boundaries.length||/해제|취소|폐지|준공|청산|해산|이전고시|철회/.test(p.stage)){r.status='review';continue}
   if(p.point&&!pointHits.length){r.status='point-conflict';continue}
   if(!pointHits.length&&(!type||docs.length!==1||groups.get(a.mnum).length!==1||evidence.links[docs[0]].keys.length!==1||/변경|공람|정정/.test(text))){r.status='review';continue}
   if(!proposals.has(p.id))proposals.set(p.id,[]);
   proposals.get(p.id).push({r,p,f,id,method:pointHits.length?'district-name-inside':'notice-district-type-name'});
 }
 for(const list of proposals.values()){
   if(list.length!==1){for(const {r} of list)r.status='ambiguous';continue}
   const {r,p,f,id,method}=list[0];
   r.status='linked';r.project=p.id;r.method=method;
   p.boundaries.push(f.key);p.spatialEvidence=method;
   registry[f.key]={uid:p.id,site:p.site,name:p.name,type:renewalType(p.type),stage:p.stage,boundaryId:id};
 }
 for(let i=markers.length-1;i>=0;i--)if(markers[i].boundaries.length)markers.splice(i,1);
 for(const record of Object.values(ledger))for(const f of Object.values(record.features)){
   if(f.method)for(const k of record.docs)if(!evidence.links[k].ids.includes(f.project))evidence.links[k].ids.push(f.project);
 }
 evidence.boundaryIndex=ledger;
 evidence.pendingProjects=Object.fromEntries(Object.values(projects).filter(p=>!p.point&&!p.boundaries.length).map(p=>[p.id,{province:p.province,district:p.district,name:p.name,notices:p.notices,boundaries:[]}]));
 for(const [id,b] of Object.entries(ledger))for(const f of Object.values(b.features)){
   for(const project of f.candidates)if(evidence.pendingProjects[project])evidence.pendingProjects[project].boundaries.push(id);
 }
 return ledger;
}
module.exports={reverse};
