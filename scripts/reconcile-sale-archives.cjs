const fs=require('node:fs'),crypto=require('node:crypto');
const {normalizeJibun:lot}=require('../src/lib/markerPriceLogic.ts');
const {equivalentTransactionDong:eq}=require('../src/lib/transactionDong.ts');
const [audit,factsPath,places,index,output]=process.argv.slice(2);
const read=p=>fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));
const byId=a=>new Map(a.map(x=>[x.id,x]));
const master=byId(require('../src/lib/apartments-master.json')),facts=byId(read(factsPath)),poi=byId(read(places));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,24);
for(const option of process.argv.filter(x=>x.startsWith('--places='))){
 for(const row of read(option.slice(9)))if(row.docs.length)poi.set(row.id,row);
}
const regions=new Map(),seen=new Set();
const inputs=read(index);
for(const opt of process.argv.filter(x=>x.startsWith('--unmatched='))){
 for(const {code,rows} of read(opt.slice(12))){
  const groups=rows.map(r=>[r.lawd_code,r.umd_name,r.jibun_raw,r.apt_name_raw,r.build_year,r.apt_seq,1]);
  inputs.push(['transactions/unmatched/unmatched:'+code+'/all',null,groups]);
 }
}
inputs.push(['transactions/verified/verified:kapt-A10020489/all',null,[['41360','와부읍 덕소리','619','덕소강변신일해피트리',2026,null,2]]]);
for(const [key,date,groups] of inputs){
 if(seen.has(key))continue;
 seen.add(key);
 for(const g of groups){
  const n=g.pop(),code=String(g[0]),s=JSON.stringify(g);
  if(!regions.has(code))regions.set(code,new Map());
  const r=regions.get(code);
  if(!r.has(s))r.set(s,{uid:'sale-'+hash(s),tuple:g,archives:[],count:0});
  const item=r.get(s),id=key.split('/')[2];
  if(!item.archives.includes(id))item.archives.push(id);
  item.count+=n;
 }
}
function parcels(addr){
 return Array.from(String(addr).matchAll(/(?:^|\s)((?:\S+[읍면]\s+)?\S+[동리가읍면])\s+(산?\d+(?:-\d+)?)-?(?=[\s,번]|$)/g),m=>[m[1],lot(m[2])]);
}
function norm(s){
 return String(s||'').normalize('NFKC').toLowerCase().replace(/[\s()·.,_-]/g,'').replace(/입주자대표회의|관리사무소|아파트|주상복합|도시형생활주택|apt$/g,'').replace(/에스클래스/g,"s클래스").replace(/분양$/,"").replace(/상떼빌/g,"샹떼빌").replace(/아이파크/g,'ipark').replace(/에스케이/g,'sk').replace(/엘에이치/g,'lh').replace(/이편한세상/g,'e편한세상').replace(/(\d+)(차|단지)/g,'$1');
}
const {LAWD_CODES}=require('../src/lib/publicDataApi.ts');
const codes=code=>{
 const values=new Set([code]);
 for(const r of LAWD_CODES){
  const ids=[r.code,...(r.aliases||[]).filter(s=>/^\d{5}$/.test(s))];
  if(ids.includes(code))ids.forEach(c=>values.add(c));
 }
 if(/^4119[0246]$/.test(code))['41190','41192','41194','41196'].forEach(c=>values.add(c));
 if(/^4159[0-57]$/.test(code))['41590','41591','41592','41593','41594','41595','41597'].forEach(c=>values.add(c));
 return values;
};
const renamed={
 'kapt-A35603005':'sale-618dc053a55bc4959a93d8c9',
 'kapt-A43107007':'sale-a86794b837f52336e64a129e',
 'kapt-A44347026':'sale-cddd0f372406ad27ba3affdf'
};
const reviewed=require('./reviewed-sale-phases.json');
const phases={
 'kapt-A13511004':/^신현대(9|11|12)차/,
 'kapt-A13511101':/^현대(10|13|14)차/,
 'kapt-A13589802':/^현대[1-7]차/,
 'kapt-A13590204':/^한양[346]$/,
 'kapt-A13590602':/^한양[57]$/
};
const registry=new Map(),byParcel=new Map();
const parcelKey=(city,d,l)=>JSON.stringify([city,d.replace(/\s/g,''),l]);
for(const opt of process.argv.filter(x=>x.startsWith('--official='))){
 for(const row of read(opt.slice(11))){
  registry.set(row.id,row);
  for(const [dong,l] of parcels(row.addr)){
   const key=parcelKey(row.city,dong,l);
   if(!byParcel.has(key))byParcel.set(key,new Set());
   byParcel.get(key).add(row.id);
  }
 }
}
const owners=new Map(),report=[];
for(const {id,name,code} of JSON.parse(fs.readFileSync(audit)).filter(x=>!x.price)){
 const a=master.get(id),f=facts.get(id),ps=parcels(f?.addr);
 if(!ps.length)ps.push([a.umd_nm||a.district,lot(a.jibun)]);
 const year=f?.year||a.built_year;
 const same=(d,l)=>l&&ps.some(([dong,num])=>num===lot(l)&&eq(dong,d));
 const names=[name,f?.name].filter(Boolean);
 const docs=(poi.get(id)?.docs||[]).filter(d=>d[5].endsWith('> 아파트'));
 for(const d of docs){
  const p=parcels(d[2])[0];
  if(!p)continue;
  const building=norm(d[1]),target=norm(name);
  const city=a.region.trim().split(/\s+/).at(-1);
  if('kakao-'+d[0]===id ||
    (building===target&&target.length>=5&&d[2].split(' ').includes(city))||
    (id==='kapt-A11005401'&&['10874623','10879916'].includes(d[0])))ps.unshift(p);
  if(same(...p)&&(id==='kakao-'+d[0]||norm(d[1])===norm(name)||docs.length===1))names.push(d[1]);
 }
 const candidates=[];
 for(const region of codes(code))for(const item of regions.get(region)?.values()||[]){
  const [,d,l,n,y]=item.tuple;
  const exact=same(d,l),sameYear=!!year&&Number(year)===Number(y);
  const sameName=names.some(v=>norm(n).length>=2&&norm(n)===norm(v));
  if(!exact&&!(sameName&&ps.some(([dong])=>eq(d,dong))))continue;
  const verified=false;

  candidates.push({...item,exact:!!exact,sameYear,sameName,verified});
 }

 for(const c of candidates){
  const n=norm(c.tuple[3]);
  const uniqueName=new Set(candidates.filter(v=>v.sameName).map(v=>v.tuple[2])).size===1;
  const uniqueParcel=new Set(candidates.filter(v=>v.exact&&v.sameYear).map(v=>v.tuple[3])).size===1;
  const related=names.some(v=>{
   const s=norm(v);
   if(!s||!n||Math.min(s.length,n.length)<2)return false;
   const digits=x=>(x.match(/\d+/g)||[]).join(',');
   if(digits(s)!==digits(n))return false;
   return s.includes(n)||n.includes(s);
  });
  const shared=names.some(v=>{
   const s=norm(v);
   const parts=x=>x.match(/\d+/g)||[];
   const digits=parts(n);
   if(!digits.every(d=>parts(s).includes(d)))return false;
   const base=s.replace(/[0-9]/g,'');
   const other=n.replace(/[0-9]/g,'');
   for(let i=0;i+4<=base.length;i++)if(other.includes(base.slice(i,i+4)))return true;
   return false;
  });
  if(id==='kapt-A11005401'&&c.exact&&c.sameYear&&n.startsWith('광화문스페이스본'))c.reason='place-building';
  else if(c.exact&&phases[id]?.test(c.tuple[3]))c.reason='official-parcel-phase';
  else if(c.exact&&shared&&f?.year&&c.sameYear&&uniqueParcel)c.reason='parcel-year-shared-name';
  else if(c.exact&&c.sameYear&&renamed[id]===c.uid)c.reason="verified-rename";
  else if(c.exact&&c.sameName&&(c.sameYear||id.startsWith('kakao-')||!f?.year))c.reason='parcel-name';
  else if(c.sameName&&c.sameYear&&uniqueName&&n.length>=6)c.reason='distinct-name-year-dong';
  else if(c.exact&&c.sameYear&&related&&uniqueParcel&&f?.year)c.reason='parcel-year-brand';
  const official=registry.get(id);
  if(!c.reason&&official&&Number(official.owned)>0&&Number(official.year)===Number(c.tuple[4])&&c.sameYear&&c.exact&&uniqueParcel){
   const valid=parcels(official.addr).some(([d,l])=>{
    const ids=byParcel.get(parcelKey(official.city,d,l));
    return ids?.size===1&&ids.has(id)&&l!=='0'&&l===lot(c.tuple[2])&&eq(d,c.tuple[1]);
   });
   const other=candidates.some(v=>v.exact&&v.tuple[2]===c.tuple[2]&&v.tuple[3]!==c.tuple[3]);
   if(valid&&!other)c.reason='unique-kapt-parcel-year';
  }
  if(!c.reason&&c.exact&&!/예정|재건축/.test(name)){
   const raw=c.tuple[3].replace(/\(\d+(-\d+)?\)$/,'').replace(/\d{3,4}동$/,'');
   const base=x=>norm(x).replace(/愛/g,'애').replace(/\d+/g,'');
   const target=base(name),source=base(raw);
   const digits=x=>String(x).match(/\d+/g)||[];
   const phasesOk=digits(raw).every(v=>digits(name).includes(v));
   const common=source.length>=2&&target.length>=2&&(source.includes(target)||target.includes(source));
   if(id.startsWith('kakao-')&&common&&phasesOk&&candidates.length===1&&
      docs.some(d=>'kakao-'+d[0]===id&&parcels(d[2]).some(([d,l])=>eq(d,c.tuple[1])&&l===lot(c.tuple[2]))))c.reason='kakao-id-parcel-brand';
   if(official&&Number(official.owned)>0&&common&&phasesOk&&
      Math.abs(Number(official.year)-Number(c.tuple[4]))<=2&&
      parcels(official.addr).some(([d,l])=>byParcel.get(parcelKey(official.city,d,l))?.size===1&&l===lot(c.tuple[2])&&eq(d,c.tuple[1]))&&
      (digits(raw).length||source.length>=3||candidates.length===1))c.reason='kapt-parcel-phase';
  }
  if(c.sameYear&&c.exact&&reviewed[id]?.includes(c.uid))c.reason='reviewed-phase';
  c.verified=!!c.reason;
  if(c.verified)owners.set(c.uid,(owners.get(c.uid)||0)+1);
 }
 report.push({id,siteUid:'site-'+hash(id),name,code,year,ps,names,official:f?.saleType,candidates});
}
const ledger={};
for(const t of report){
 for(const c of t.candidates){
  if(c.verified&&owners.get(c.uid)===1)(ledger[t.id]??=[]).push({uid:c.uid,reason:c.reason,tuple:c.tuple,archives:c.archives.sort()});
 }
 t.status=ledger[t.id]?'linked':t.candidates.length?'review':'no_candidate';
}
fs.writeFileSync(output,JSON.stringify(report));
console.log({files:[...seen].filter(k=>k.startsWith("transactions/apartments/")).length,targets:report.length,linked:Object.keys(ledger).length,review:report.filter(t=>t.status==='review').length});
if(process.argv.includes('--apply')){
 const expected=JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--apply')+1]));
 if(!report.length||report.some(t=>!poi.has(t.id))||!expected.length||expected.some(k=>!seen.has(k))||poi.size<report.length)throw Error('incomplete');
 const prior=require('../src/lib/verified-sale-links.json');
 for(const t of report)delete prior[t.id];
 fs.writeFileSync('src/lib/verified-sale-links.json',JSON.stringify({...prior,...ledger},null,2)+'\n');
}
