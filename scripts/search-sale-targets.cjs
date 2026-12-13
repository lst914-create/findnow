const fs=require('node:fs');
const [input,out]=process.argv.slice(2);
const master=new Map(require('../src/lib/apartments-master.json').map(x=>[x.id,x]));
const done=new Set(fs.existsSync(out)?fs.readFileSync(out,'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x).id):[]);
const retry=process.argv[4]?new Set(fs.readFileSync(process.argv[4],'utf8').trim().split('\n').map(JSON.parse).filter(x=>!x.docs.length).map(x=>x.id)):null;
const tasks=JSON.parse(fs.readFileSync(input)).filter(x=>!x.price&&(!retry||retry.has(x.id))&&!done.has(x.id));
let i=0,stop=false;
async function worker(){
 while(!stop&&i<tasks.length){
  const {id,name}=tasks[i++],a=master.get(id);
  const url=new URL('https://dapi.kakao.com/v2/local/search/keyword.json');
  url.searchParams.set('query',retry ? a.district+' '+name.replace(/아파트|관리사무소|입주자대표회의|\(.*?\)|\s/g,'') : a.region+' '+name.replace(/관리사무소$|입주자대표회의$/,''));
  try{
   const res=await fetch(url,{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(15000)});
   if(!res.ok){console.log(res.status);stop=true;return}
   const docs=(await res.json()).documents.filter(d=>d.category_name.includes('아파트')||d.id===id.slice(6)).map(d=>[d.id,d.place_name,d.address_name,d.x,d.y,d.category_name]);
   fs.appendFileSync(out,JSON.stringify({id,docs})+'\n');
   if(++count%500===0)console.log(count);
  }catch{console.error(id)}
 }
}
let count=0;
Promise.all(Array.from({length:3},worker)).then(()=>console.log({count,stop}));
