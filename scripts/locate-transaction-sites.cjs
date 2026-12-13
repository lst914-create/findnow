// node --env-file=.env.local scripts/locate-transaction-sites.cjs
const fs=require('node:fs');
const file='.tools/parcel-locations.jsonl';
fs.mkdirSync('.tools',{recursive:true});
const sources=require('../src/lib/molit-source-apartments.json');
const done=new Set(fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s).query):[]);
const priority=['41310','41113','41593','11680'];
const tasks=new Map();
for(const t of sources){
  if(t.lat&&t.lng||!/^\d+(-\d+)?$/.test(t.jibun)||!Number(t.jibun.split('-')[0]))continue;
  const region=t.region.replace(/화성시 (남양구|봉담구)/,'화성시').replace('세종 세종시','세종');
  const query=[region,t.district.replace(/([읍면])(?=.+리$)/,'$1 '),t.jibun].join(' ');
  if(!done.has(query))tasks.set(query,t);
}
const queue=[...tasks].sort((a,b)=>Number(priority.includes(b[1].sgg_cd))-Number(priority.includes(a[1].sgg_cd)));
let cursor=0,stop=false,matched=0,errors=0;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function worker(){
 while(!stop&&cursor<queue.length){
  const [query,t]=queue[cursor++];
  try{
   const res=await fetch('https://dapi.kakao.com/v2/local/search/address.json?query='+encodeURIComponent(query),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(12000)});
   if([401,403,429].includes(res.status)){console.log(res.status);stop=true;return}
   if(!res.ok)throw Error('http');
   const {documents}=await res.json();
   const hits=documents.filter(({address:a,x,y})=>a&&a.mountain_yn==='N'&&
     a.b_code.slice(0,5)===t.sgg_cd&&[a.main_address_no,a.sub_address_no].filter(Boolean).join('-')===t.jibun&&
     (a.region_3depth_name.replace(/\s/g,'')===t.district.replace(/\s/g,'')||a.region_3depth_name.split(' ').at(-1)===t.district)&&
     Number(x)>124&&Number(x)<132&&Number(y)>33&&Number(y)<39);
   const h=hits.length===1?hits[0]:null;
   if(h)matched++;
   fs.appendFileSync(file,JSON.stringify({query,code:t.sgg_cd,lot:t.jibun,dong:t.district,point:h?[+h.y,+h.x]:null,building:h?.road_address?.building_name})+'\n');
  }catch{if(++errors>30)stop=true}
  await delay(110);
 }
}
Promise.all(Array.from({length:4},worker)).then(()=>console.log({total:queue.length,cursor,matched,errors,stop}));
