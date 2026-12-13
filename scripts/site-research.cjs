const fs=require('node:fs');
const {LAWD_CODES}=require('../src/lib/publicDataApi.ts');
const {sites}=require('./site-census.cjs');
const {compact,identity}=require('./site-official.cjs');
const catalog=new Map(sites.map(t=>[t.id,t]));
const db=require('../.tools/db-visible.json');
const missing=new Map();
for(const source of ['sale','right']){
 if(!fs.existsSync('.tools/official-'+source+'.json'))continue;
 for(const r of require('../.tools/official-'+source+'.json')){
  if(Object.entries(db[r.key]?.visible||{}).some(([id,n])=>n[source]&&catalog.get(id)?.lat))continue;
  const t=missing.get(r.key)||{...r,sale:0,right:0};
  t[source]=r[source];missing.set(r.key,t);
 }
}
for(const [key,g] of Object.entries(db)){
 const [code,dong,lot,name]=key.split('|');
 for(const type of ['sale','right']){
  if(!g[type]||Object.entries(g.visible).some(([id,n])=>n[type]&&catalog.get(id)?.lat))continue;
  const t=missing.get(key)||{key,code,dong,lot,name,year:null,sale:0,right:0};
  t[type] ||= g[type];missing.set(key,t);
 }
}
for(const t of sites.filter(t=>!t.lat)){
 const key=identity(t.sgg_cd,t.district,t.jibun,t.name);
 if(!missing.has(key))missing.set(key,{key,code:t.sgg_cd,dong:t.district,lot:t.jibun,name:t.name,year:t.built_year,sale:0,right:0});
}
fs.writeFileSync('.tools/site-targets.json',JSON.stringify([...missing.values()]));
const out='.tools/site-search.jsonl',done=new Set(fs.existsSync(out)?fs.readFileSync(out,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s).key):[]);
const queue=[...missing.values()].filter(t=>!done.has(t.key));
let i=0,stop=false;
async function search(type,q){
 const r=await fetch('https://dapi.kakao.com/v2/local/search/'+type+'.json?query='+encodeURIComponent(q),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(15000)});
 if(!r.ok){stop=true;throw Error('HTTP '+r.status)}
 return (await r.json()).documents;
}
async function worker(){
 while(i<queue.length&&!stop){
  const t=queue[i++];
  const region=LAWD_CODES.find(r=>r.code===t.code)?.region?.replace(/화성시 .+구/,'화성시').replace('세종 세종시','세종')||'';
  const dong=t.dong.replace(/([읍면])(?=.+리$)/,'$1 ');
  const alias=t.name.replace(/\([^)]*(BL|블록|\d+-\d+)[^)]*\)|[A-Z]\d+(-\d+)?BL/gi,'').trim();
  try{
   const addresses=/^산?\d+(-\d+)?$/.test(t.lot)?await search('address',[region,dong,t.lot].join(' ')):[];
   const lots=addresses.filter(d=>d.address&&d.address.b_code).map(d=>[d.address.b_code.slice(0,5),d.address.region_3depth_name,d.address_name,d.road_address?.building_name,+d.y,+d.x]);
   const places=[];
   for(const q of new Set([[region,dong,alias].join(' '),[region,alias].join(' ')])){
    if(compact(alias).length<2)break;
    const docs=await search('keyword',q);
    places.push(...docs.filter(d=>d.category_name.endsWith('아파트')||d.category_name.endsWith('빌라,연립주택')).map(d=>[d.place_name,d.address_name,+d.y,+d.x,d.id]));
    if(places.length)break;
   }
   fs.appendFileSync(out,JSON.stringify({key:t.key,lots,places:places.slice(0,6)})+'\n');
  }catch(e){console.log(t.key,e.message)}
  await new Promise(resolve=>setTimeout(resolve,120));
 }
}
Promise.all(Array.from({length:3},worker)).then(()=>console.log({tasks:queue.length,i,stop}));
