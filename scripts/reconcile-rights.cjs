// Compare the actual serving path against the MOLIT monthly files, including duplicate counts.
const fs=require('node:fs');
const {sites,archives,reverse,valid,label}=require('./site-census.cjs');
const {getDateWindow,matchesApartmentIdentity,resolveLawdCode}=require('../src/lib/markerPriceLogic.ts');
const {readApartmentRows}=require('../src/lib/verifiedSales.ts');
const {kind,official,hash}=require('./site-official.cjs');
const visible=require('../.tools/db-visible.json');
const ledger=require('../src/lib/site-repairs.json');
const years=getDateWindow(60).years;
const fp=r=>[label(r),r.deal_date,+r.price,+r.area_sqm,Number(r.floor||0)].join('|');
const index='.tools/rights-served.json';
async function baseline(){
 const ids=new Set(Object.values(visible).flatMap(g=>Object.entries(g.visible).filter(([,v])=>v.right).map(([id])=>id)));
 const count=new Map();
 for(const t of sites.filter(t=>ids.has(t.id))){
  const rows=await readApartmentRows(t.id,reverse.get(t.id)||[],years,archives);
  const local=new Map();
  for(const r of rows)if(kind(r.trade_type)==='right'&&valid(r)&&matchesApartmentIdentity(r,t,resolveLawdCode(t))){
   const k=fp(r);local.set(k,(local.get(k)||0)+1)
  }
  for(const [k,n] of local)count.set(k,Math.max(n,count.get(k)||0));
 }
 fs.writeFileSync(index,JSON.stringify(Object.fromEntries(count)));
 console.log('served fingerprints',count.size);
}
function reconcile(){
 const served=JSON.parse(fs.readFileSync(index)),seen=new Map(),missing=new Map();
 let total=0;
 for(const [key,row] of official('right')){
  const k=fp(row),ordinal=(seen.get(k)||0)+1;seen.set(k,ordinal);total++;
  if(ordinal<=(served[k]||0))continue;
  const id='rtms-'+hash(k+'|'+ordinal);
  if(!missing.has(key))missing.set(key,[]);
  missing.get(key).push({...row,officialOrdinal:ordinal,source_record_id:id,id,source:'MOLIT'});
 }
 fs.writeFileSync('.tools/rights-details.json',JSON.stringify([...missing.values()].flat()));const report=[],changes=new Map();
 for(const [key,rows] of missing){
  const g=visible[key]?.visible||{};
  let owners=Object.keys(g).filter(id=>g[id].right);
  if(!owners.length)owners=Object.keys(g);
  report.push({key,count:rows.length,owners});
  if(owners.length!==1)continue;
  const id=owners[0];
  if(!changes.has(id))changes.set(id,ledger.imports[id]?archives('repair:'+ledger.imports[id]):[]);
  const arr=changes.get(id),ids=new Set(arr.map(r=>r.id));
  for(const r of rows)if(!ids.has(r.id))arr.push({...r,apartment_id:id});
 }
 fs.writeFileSync('.tools/rights-gaps.json',JSON.stringify(report));
 console.log({total,distinct:seen.size,gaps:missing.size,records:report.reduce((n,g)=>n+g.count,0),owners:changes.size,unknown:report.filter(t=>t.owners.length!==1).length});
 if(process.argv.includes('--apply')){
  if(process.env.PARTIAL==='1')throw Error('Incomplete run');
  for(const [id,rows] of changes){
   const json=JSON.stringify(rows),digest=hash(json);
   fs.writeFileSync('.tools/repairs/'+digest+'.json',json);ledger.imports[id]=digest;
  }
  if(changes.size)fs.writeFileSync('src/lib/site-repairs.json',JSON.stringify(ledger));
 }
}
if(process.argv.includes('--baseline'))baseline();else reconcile();
