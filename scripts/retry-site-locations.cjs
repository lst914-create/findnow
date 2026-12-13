// Run after build-transaction-sites. Never substitute a nearby building.
const fs=require('node:fs');
const recheck=process.argv.includes('--renumbered');
const path=recheck?'.tools/site-renumbered.jsonl':'.tools/site-retries.jsonl';
const rows=require('../.tools/site-missing.json');
const done=new Set(fs.existsSync(path)?fs.readFileSync(path,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s).id):[]);
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s.·()_-]/g,'').replace(/아파트$/,'').replace(/아이파크/g,'ipark');
async function search(type,query){
 const res=await fetch('https://dapi.kakao.com/v2/local/search/'+type+'.json?query='+encodeURIComponent(query),{
  headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error('HTTP '+res.status);
 return (await res.json()).documents;
}
async function main(){
 let matched=0,checked=0;
 for(const t of rows){
  if(done.has(t.id))continue;
  const region=t.region.replace(/화성시 (봉담구|남양구)/,'화성시').replace('세종 세종시','세종');
  const dong=t.district.replace(/([읍면])(?=.+리$)/,'$1 ');
  const lot=t.jibun;
  const mountain=!recheck&&/^산\d/.test(lot);
  const title=recheck?t.name.replace(/\(?[A-Z]?\d+(?:-\d+)?BL\)?$/i,'').trim():t.name;
  if(recheck&&norm(title).length<5)continue;
  const query=[region,dong,mountain?lot:title].join(' ');
  let address,place;
  if(mountain)address=query;
  else if(norm(t.name).length>=3){
   const docs=await search('keyword',query);
   const hits=docs.filter(d=>norm(d.place_name)===norm(title)&&d.category_name.includes('아파트'));
   if(hits.length===1){place=hits[0];address=place.address_name}
  }
  let point=null;
  if(address){
   const hits=(await search('address',address)).filter(d=>{
    const a=d.address;
    if(!a||a.b_code.slice(0,5)!==t.sgg_cd||a.region_3depth_name.replace(/\s/g,'')!==t.district.replace(/\s/g,''))return false;
    const actual=(a.mountain_yn==='Y'?'산':'')+[a.main_address_no,a.sub_address_no].filter(Boolean).join('-');
    return actual===lot||(!/^(산)?\d+(-\d+)?$/.test(lot)&&place&&norm(t.name).length>=5)
      || (recheck&&place&&norm(d.road_address?.building_name||'')===norm(title));
   });
   if(hits.length===1){
    const p=place||hits[0];
    if(+p.y>33&&+p.y<39&&+p.x>124&&+p.x<132){point=[+p.y,+p.x];matched++}
   }
  }
  fs.appendFileSync(path,JSON.stringify({id:t.id,code:t.sgg_cd,dong:t.district,lot,point,query,address})+'\n');
  checked++;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 console.log({checked,matched});
}
main().catch(e=>{console.log(e.message);process.exitCode=1});
