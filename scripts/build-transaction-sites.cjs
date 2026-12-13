// Derive a separate location ledger so catalog regeneration cannot erase matches.
const fs=require('node:fs');
const sources=require('../src/lib/molit-source-apartments.json');
const aliases=require('../src/lib/apartment-id-aliases.json');
const links=require('../src/lib/verified-sale-links.json');
const master=[...require('../src/lib/apartments-master.json'),...require('../src/lib/apartment-overrides.json')]
  .filter(t=>!aliases[t.id]&&t.lat&&t.lng);
const compact=s=>String(s||'').replace(/\s/g,'');
const name=s=>compact(s).normalize('NFKC').toLowerCase().replace(/입주자대표회의$|관리사무소$/,'').replace(/아파트$/,'');
const key=(code,dong,lot)=>[code,compact(dong),lot].join('/');
const lookup=t=>key(t.sgg_cd,t.umd_nm||t.district,t.jibun);
const positions=new Map();
for(const file of ['.tools/parcel-locations.jsonl','.tools/site-retries.jsonl','.tools/site-renumbered.jsonl']){
  if(!fs.existsSync(file))continue;
  for(const line of fs.readFileSync(file,'utf8').split('\n').filter(Boolean)){
    const r=JSON.parse(line);
    if(r.point)positions.set(r.id||key(r.code,r.dong,r.lot),r);
  }
}
const parcels=new Map(),owners=new Map(),catalog=new Map(master.map(t=>[t.id,t])),titles=new Map();
const titleKey=t=>key(t.sgg_cd,t.umd_nm||t.district,name(t.name));
for(const m of master){
  if(!titles.has(titleKey(m)))titles.set(titleKey(m),[]);
  titles.get(titleKey(m)).push(m);
  if(!parcels.has(lookup(m)))parcels.set(lookup(m),[]);
  parcels.get(lookup(m)).push(m);
}
for(const [id,entries] of Object.entries(links)){
  if(!catalog.has(id))continue;
  for(const entry of entries)for(const archive of entry.archives){
    if(!owners.has(archive))owners.set(archive,new Set());
    owners.get(archive).add(id);
  }
}
const points={},matches={},labels={},missing=[];
for(const t of sources){
  if(aliases[t.id])continue;
  const r=positions.get(t.id)||positions.get(lookup(t));
  const verified=owners.get(t.id);
  const named=titles.get(titleKey(t))||[];
  const same=(parcels.get(lookup(t))||[]).filter(m=>name(m.name)===name(t.name)&&name(t.name)&&
    (!m.built_year||!t.built_year||Math.abs(m.built_year-t.built_year)<=1));
  if(verified?.size===1)matches[t.id]=[...verified][0];
  else if(!verified&&same.length===1)matches[t.id]=same[0].id;
  else if(t.sgg_cd==='41593'&&t.district==='봉담읍동화리'&&t.name==='중흥S-클래스센트럴에듀'&&t.built_year===2026)
    matches[t.id]='kapt-A10020093';
  else if(!verified&&named.length===1&&name(t.name).length>=5&&r&&
    Math.hypot((named[0].lat-r.point[0])*111000,(named[0].lng-r.point[1])*89000)<200)matches[t.id]=named[0].id;
  else if(r)points[t.id]=r.point.map(n=>Number(n.toFixed(7)));
  else missing.push(t);
}
// A repeated name alone is insufficient. Require an identical parcel and construction year.
const repeated=new Map();
for(const t of sources){
  if(!points[t.id]||!t.built_year||!t.name||!/^산?\d+(-\d+)?$/.test(t.jibun))continue;
  const identity=JSON.stringify([lookup(t),t.name,t.built_year]);
  const owner=repeated.get(identity);
  if(owner){matches[t.id]=owner;delete points[t.id]}
  else repeated.set(identity,t.id);
}
// Reviewed multi-building complexes. Keep original archive IDs for each building.
for(const [dong,lots,pattern,title] of [
  ['교문동',['809-1'],/^하나\((유원|한성)\)아파트$/,'하나아파트'],
  ['교문동',['220-16','220-15','220-1','220-14','220-2'],/^B\.J빌\(10[1-5]동\)$/,'비제이빌아파트'],
  ['수택동',['518-14','518-15'],/^동명[AB]$/,'동명아파트'],
  ['수택동',['517-3','517-18','517-1'],/^한인\(/,'한인아파트'],
  ['수택동',['552','555'],/^원일\(/,'원일아파트'],
  ['인창동',['605-36','605-30'],/^포스필아파트\(/,'포스필아파트'],
  ['인창동',['610-20','610-44'],/^대명\(/,'대명아파트'],
  ['인창동',['557-2'],/^동산$/,'동산아트빌아파트'],
]){
  const group=sources.filter(t=>t.sgg_cd==='41310'&&t.district===dong&&lots.includes(t.jibun)&&pattern.test(t.name)&&points[t.id]);
  const anchor=group.find(t=>t.jibun===lots[0]);
  if(!anchor)continue;
  labels[anchor.id]=title;
  for(const t of group)if(t!==anchor){matches[t.id]=anchor.id;delete points[t.id]}
}
for(const t of sources)if(points[t.id]&&lookup(t)==='41113/오목천동/962'&&t.name==='남광하우스토리')labels[t.id]='남광하우스토리1차아파트';
const count=o=>Object.keys(o).length;
console.log({sites:count(points),matched:count(matches),missing:missing.length});
fs.writeFileSync('.tools/site-missing.json',JSON.stringify(missing));
if(process.argv.includes('--apply')){
  const path='src/lib/transaction-sites.json';
  if(fs.existsSync(path)&&Object.keys(JSON.parse(fs.readFileSync(path)).points).some(id=>!points[id]&&!matches[id]))throw Error('Incomplete location cache');
  fs.writeFileSync(path,JSON.stringify({points,matches,labels})+'\n');
}
