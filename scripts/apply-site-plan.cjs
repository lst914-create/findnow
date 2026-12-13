// Materialize immutable per-owner supplements. Never overwrite the source archives.
const fs=require('fs');
const {official,kind,hash}=require('./site-official.cjs');
const {output,newSites,coords,redirects}=require('../.tools/site-plan.json');
const {archives,valid,label}=require('./site-census.cjs');
const db=require('../.tools/db-visible.json');
const entries=new Map(output.filter(t=>t.id&&t.add.length).map(t=>[t.key,t]));
const records=new Map(),imports={};
function include(t,row){
 const id=t.id;
 if(!records.has(id))records.set(id,[]);
 records.get(id).push({...row,apartment_id:id});
}
const wanted=new Set();
for(const [key,t] of entries)for(const id of Object.keys(db[key]?.archives||{})){
 if(!['verified-sales','unmatched'].includes(id))wanted.add(id);
}
for(const id of wanted)for(const row of archives(id)){
 if(!valid(row))continue;
 const t=entries.get(label(row));
 if(t?.add.includes(kind(row.trade_type)))include(t,row);
}
const seen=new Set();
for(const [id,rows] of records)records.set(id,rows.filter(r=>{
 const key=id+'|'+(r.source_record_id||r.id);
 if(seen.has(key))return false;
 seen.add(key);return true;
}));
const fp=r=>[label(r),kind(r.trade_type),r.deal_date,r.price,r.area_sqm,r.floor].join('|');
const counts=new Map(),seq=new Map();
for(const rows of records.values())for(const row of rows)counts.set(fp(row),(counts.get(fp(row))||0)+1);
for(const [key,r] of official()){
 const t=entries.get(key);
 if(!t?.add.includes(kind(r.trade_type)))continue;
 const k=fp(r),i=(seq.get(k)||0)+1;seq.set(k,i);
 if(i<=(counts.get(k)||0))continue;
 const uid='rtms-'+hash(k+'|'+i);
 include(t,{...r,source_record_id:uid,id:uid,source:'MOLIT'});
}
fs.mkdirSync('.tools/repairs',{recursive:true});
for(const [id,rows] of records){
 const data=JSON.stringify(rows),digest=hash(data);
 fs.writeFileSync('.tools/repairs/'+digest+'.json',data);
 imports[id]=digest;
}
console.log('owners',records.size,'rows',[...records.values()].reduce((n,r)=>n+r.length,0));
fs.writeFileSync('src/lib/site-repairs.json',JSON.stringify({newSites,coords,redirects,imports}));
