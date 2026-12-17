const {hash}=require('./zone-spatial.cjs');
const {region}=require('./renewal-coverage.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const compact=s=>String(s||'').normalize('NFKC').replace(/[\s·ㆍ]/g,'');
const num=s=>compact(s).replace(/[제호]/g,'');
const token=s=>compact(s).replace(/^\(가칭?\)/,'').replace(/(?:주택)?(?:재개발|재건축|가로주택정비)(?:정비)?(?:사업)?(?:조합)?$/,'').replace(/구역$/,'');
function flatten(a){return a.flatMap(f=>[f,...flatten(f.children||[])])}
function enrich({prior={},incoming,legacy,projects,features,registry,notices,ref,day,partner=[]}){
 const docs={...prior.docs},history={...prior.history};
 for(const [k,row] of Object.entries(incoming)){
   if(!/^\d+$/.test(k)||row.url!=='https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?seq='+k)continue;
   const prev=docs[k];
   if(prev&&prev.fingerprint&&!row.fingerprint)continue;
   if(prev?.detailFingerprint&&prev.detailFingerprint===row.detailFingerprint)row.parsed=mergeBatch({[k]:row},{[k]:prev})[k].parsed;
   if(prev&&prev.number===row.number&&prev.date===row.date&&row.fingerprint){
     for(const old of prev.parsed||[])if(old.sha256&&!row.parsed.some(f=>f.file===old.file)&&row.files.some(n=>n.endsWith('/'+old.file)))row.parsed.push(old);
   }
   if(prev&&hash(prev)!==hash(row))history[hash(prev)]=prev;
   docs[k]=row;
 }
 const refs={...prior.refs};
 for(const f of legacy)for(const n of f.eum||[]){
   const k=n.url.split('=').pop(),d=docs[k];
   if(d&&d.url===n.url&&d.date===n.date&&num(d.number)===num(n.number)){
     d.title??=n.title;
     const key=f.attributes.mnum;
     (refs[key]??={})[k]={date:n.date,number:n.number};
   }
 }
 const byNotice=new Map(),index=new Map();
 const add=(map,k,id)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(id)};
 const keys=(p,name)=>region(p.province,p.district)+'|'+compact(p.district)+'|'+token(name);
 for(const p of Object.values(projects)){
   for(const name of p.aliases)add(index,keys(p,name),p.id);
   for(const n of p.notices)if(n.startsWith('eum:'))add(byNotice,n.split('=').pop(),p.id);
 }
 const byNumber=new Map();
 for(const [k,d] of Object.entries(docs)){
   const m=compact(d.number).match(/^(.*?)(?:고시)제?(\d{4})-(\d+)호?$/);
   if(m&&m[1])add(byNumber,[m[1],m[2],Number(m[3])].join('|'),k);
 }
 const shapes={};
 for(const f of features){
   const a=f.attributes;
   const unique=byNumber.get([compact(a.sido_name+a.sigg_name),a.dyear,Number(a.dnum)].join('|'));
   if(unique?.size===1&&a.mnum){
     const [id]=unique,d=docs[id];
     (refs[a.mnum]??={})[id]={date:d.date,number:d.number};
   }
   for(const [k,n] of Object.entries(refs[a.mnum]||{})){
     const d=docs[k];
     if(!d||d.date!==n.date||num(d.number)!==num(n.number))continue;
     (shapes[k]??=[]).push(f.key);
     if(registry[f.key]?.uid)add(byNotice,k,registry[f.key].uid);
   }
 }
 const geo=new Map(features.map(f=>[f.key,f.attributes]));
 const local=new Map();
 for(const t of Object.values(projects))if(t.district)add(local,region(t.province,t.district)+'|'+compact(t.district),t.id);
 const links={};
 for(const [k,d] of Object.entries(docs)){
   const ids=[...(byNotice.get(k)||[])];
   const files=flatten(d.parsed||[]);
   const lots=[...new Set([...d.lots,...files.flatMap(f=>f.lots||[])])];
   links[k]={ids,lots,keys:shapes[k]||[],vector:files.reduce((n,f)=>n+(f.wgs84Candidates?.length||0),0),raster:files.reduce((n,f)=>n+(f.raster?.length||0),0)};
   const link=links[k],a=geo.get(link.keys[0]);
   const title=compact(d.title),type=renewalType(title);
   if(!ids.length&&a&&link.keys.length===1&&lots.length===1&&['재개발','재건축','가로주택정비','소규모재건축','소규모재개발'].includes(type)&&
       !/해제|취소|폐지|준공|공람|변경|예정|정정|타사업|산업단지/.test(title)&&/정비구역|지형도면/.test(title)){
     const scope=region(a.sido_name,a.sigg_name)+'|'+compact(a.sigg_name);
     const hits=[...(local.get(scope)||[])].map(id=>projects[id]).filter(t=>
       renewalType(t.type)===type&&!/취소|폐지|해제|준공/.test(t.stage)&&t.aliases.some(s=>{
         const name=token(s);
         return name.length>=3&&/[가-힣]/.test(name)&&title.startsWith(name)&&/^(구역|주택|정비|재개발|재건축)/.test(title.slice(name.length));
       }));
     link.candidates=hits.map(t=>t.id);
     if(hits.length===1&&!hits[0].address&&!hits[0].point&&!hits[0].boundaries.length&&d.lots.includes(lots[0])&&files.some(f=>f.lots?.includes(lots[0]))){
       (hits[0].parcelEvidence??=[]).push({notice:k,address:lots[0]});
       ids.push(hits[0].id);
     }
   }
   if(ids.length!==1||lots.length!==1)continue;
   const p=projects[ids[0]],n=notices['eum:gvGosiDet.jsp?seq='+k];
   if(!p||p.address||p.boundaries.length||p.point||!n||n.date!==d.date||num(n.number)!==num(d.number)||!p.district||!n.issuer.includes(p.district)||!n.issuer.startsWith(region(p.province,p.district))||/해제|폐지|취소|공람/.test(n.title))continue;
   if(!d.lots.includes(lots[0])||!files.some(f=>f.lots?.includes(lots[0])))continue;
   (p.parcelEvidence??=[]).push({notice:k,address:lots[0]});
 }
 for(const p of Object.values(projects))if(p.parcelEvidence&&new Set(p.parcelEvidence.map(x=>x.address)).size===1)p.address=p.parcelEvidence[0].address;
 const candidates={...prior.candidates};
 for(const row of ref.rows){
   const code=row.url.split('/').pop(),province={11:'서울',26:'부산',28:'인천',41:'경기'}[code.slice(0,2)];
   if(!province)continue;
   for(const name of row.names){
     const id='ref:'+hash([code,compact(name)]).slice(0,32);
     candidates[id]={...candidates[id],code,province,district:row.d,name,source:row.url,asOf:ref.date};
   }
 }
 for(const r of partner){
   if(!r.sourceId||!r.name||!r.province||!r.district||!r.license||!r.provider)throw Error('Incomplete licensed record');
   const id='partner:'+hash([r.provider,r.sourceId]).slice(0,32);
   if(candidates[id]&&hash(candidates[id].record)!==hash(r))history[hash(candidates[id])]=candidates[id];
   candidates[id]={record:r,province:r.province,district:r.district,name:r.name,asOf:r.asOf||day};
 }
 for(const c of Object.values(candidates)){
   c.matches=token(c.name).length>=2?[...(index.get(keys(c,c.name))||[])]:[];
   c.status=!c.matches.length?'missing':c.matches.length>1?'ambiguous':projects[c.matches[0]].boundaries.length?'boundary':projects[c.matches[0]].point?'point':'unlocated';
 }
 return {docs,history,refs,links,candidates};
}
module.exports={enrich};

// Merge checkpoints only within the same immutable notice revision.
function mergeBatch(current,staged){
 const merged={...current};
 for(const [k,b] of Object.entries(staged)){
   const a=current[k];
   if(!a||(!a.detailFingerprint&&!a.fingerprint)){merged[k]=b;continue}
   if(!b.detailFingerprint||a.detailFingerprint!==b.detailFingerprint||a.url!==b.url||a.fingerprint)continue;
   if(b.fingerprint){merged[k]=b;continue}
   const saved=new Set(a.parsed.map(f=>f.path));
   merged[k]={...a,parsed:[...a.parsed,...b.parsed.filter(f=>f.path&&a.files.includes(f.path)&&!saved.has(f.path))]};
 }
 return merged;
}
module.exports.mergeBatch=mergeBatch;
