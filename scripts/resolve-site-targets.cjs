const fs=require('node:fs');
const {sites}=require('./site-census.cjs');
const {LAWD_CODES}=require('../src/lib/publicDataApi.ts');
const {compact,identity,hash}=require('./site-official.cjs');
const visible=require('../.tools/db-visible.json');
const raw=require('../.tools/site-targets.json');
const searches=new Map(fs.readFileSync('.tools/site-search.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s)).map(t=>[t.key,t]));
if(fs.existsSync('.tools/site-followup.jsonl'))for(const line of fs.readFileSync('.tools/site-followup.jsonl','utf8').trim().split('\n')){
 const t=JSON.parse(line);searches.get(t.key)?.places.push(...t.places);
}
const norm=s=>compact(s).toLowerCase().replace(/입주자대표회의$|관리사무소$/,'').replace(/아파트$/,'').replace(/[·.()_-]/g,'').replace(/이편한세상/g,'e편한세상').replace(/아이파크/g,'ipark');
const parcel=(c,d,l)=>[c,compact(d),l].join('|');
const addr=a=>parcel(a.sgg_cd,a.umd_nm||a.district,a.jibun);
const exact=new Map(),blocks=new Map(),names=new Map(),byId=new Map();
const put=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)};
for(const a of sites){
 byId.set(a.id,a);
 put(exact,identity(a.sgg_cd,a.umd_nm||a.district,a.jibun,a.name),a);
 if(!a.lat||!a.lng)continue;
 put(blocks,addr(a),a);
 put(names,parcel(a.sgg_cd,a.umd_nm||a.district,norm(a.name)),a);
}
const reviewed=require('./site-reviewed.json'),owners=require('./site-reviewed-owners.json');
const placeOwner=new Map();
const output=[],newSites=[],coords={},redirects={};
for(const t of raw){
 const {places=[],lots=[]}=searches.get(t.key)||{};
 const code=t.code,dong=compact(t.dong),lot=t.lot,n=norm(t.name);
 const region=LAWD_CODES.find(x=>x.code===code)?.region||'';
 const same=exact.get(t.key)||[];
 const hidden=same.find(a=>!a.lat);
 const at=blocks.get(parcel(code,dong,lot))||[];
 const sameTitle=names.get(parcel(code,dong,n))||[];
 const verified=lots.filter(([c,d,address])=>code===c&&compact(d)===dong&&address.replace('산 ','산').endsWith(' '+lot));
 const building=verified.length===1?norm(verified[0][3]):'';
 const local=places.filter(([name,address])=>compact(address).includes(dong)&&address.startsWith(region.split(' ')[0])&&
  address.includes(region.split(' ').at(-1))&&norm(name)===n);
 const nearby=local.length===1?local[0]:null;
 let point=verified.length===1?verified[0].slice(4,6):null;
 if(!point&&nearby&&(nearby[1].endsWith(' '+lot)||n.length>=5))point=nearby.slice(2,4);
 const place=places.find(p=>p[4]===reviewed[t.key]);
 if(place)point=place.slice(2,4);
 const v=visible[t.key],prior=Object.keys(v?.visible||{}).map(id=>byId.get(id)).filter(a=>a?.lat);
 let target=prior.length===1?prior[0]:same.find(a=>a.lat);
 let reason=target?'existing':'';
 if(!target&&at.length===1&&building&&
    (building===norm(at[0].name)||building===n&&norm(at[0].name).includes(n))&&
    (!t.year||!at[0].built_year||Number(t.year)===Number(at[0].built_year)||n===building)){
   target=at[0];reason='parcel-building';
 }
 if(!target&&sameTitle.length===1&&n.length>=5&&
    ((point&&Math.hypot((sameTitle[0].lat-point[0])*111000,(sameTitle[0].lng-point[1])*88000)<180)||
      (t.year&&sameTitle[0].built_year===t.year))){
   target=sameTitle[0];reason='unique-title';
 }
 if(owners[t.key]){
  target=byId.get(owners[t.key]);if(!target?.lat)throw Error(t.key);
  reason='reviewed-owner';
 }
 if(!target&&place){
  const title=norm(place[0].split(' (')[0]);
  const candidates=sites.filter(s=>s.lat&&Math.hypot((s.lat-point[0])*111000,(s.lng-point[1])*88000)<220&&
   (norm(s.name)===title||norm(s.name)===n|| (title.length>=5&&norm(s.name).length>=5&&place[1].endsWith(' '+s.jibun)&&
   (norm(s.name).includes(title)||title.includes(norm(s.name))))));
  target=placeOwner.get(place[4])||(candidates.length===1?candidates[0]:undefined);
  if(target)reason='place-owner';
 }
 if(target&&hidden&&target.id!==hidden.id)redirects[hidden.id]=target.id;
 if(!target&&(point||t.sale||t.right)){
  if(hidden){target=hidden;if(point)coords[target.id]=point;reason=point?'coordinate':'unlocated'}
  else{
   const id='rtms-'+code+'-'+hash(t.key).slice(0,24);
   target={id,name:t.name,district:t.dong,sgg_cd:code,region,jibun:lot,built_year:t.year,lat:point?.[0]||null,lng:point?.[1]||null,area_pyeong:0,is_real_price:true,isRealPrice:true,catalog_source:"molit_transaction",tags:["국토교통부 실거래 기반"]};
   newSites.push(target);reason=point?'new':'unlocated';
  }
 }
 if(place&&target)placeOwner.set(place[4],target);
 const add=['sale','right'].filter(k=>t[k]&&!v?.visible?.[target?.id]?.[k]);
 output.push({...t,id:target?.id,title:target?.name,reason,add,point});
}
fs.writeFileSync('.tools/site-plan.json',JSON.stringify({output,newSites,coords,redirects}));
for(const k of ['sale','right','all']){
 const a=output.filter(t=>k==='all'||t[k]);
 console.log(k,a.length,a.filter(t=>!t.id).length,Object.fromEntries([...new Set(a.map(t=>t.reason))].map(r=>[r,a.filter(t=>t.reason===r).length])));
}
