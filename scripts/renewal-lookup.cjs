const fs=require('fs');
const {query,valid}=require('./renewal-points.cjs');
const {getR2JsonObject:get}=require('../src/lib/r2TransactionArchive.ts');
async function main(){
 const m=await get('redevelopment/integrated/v1/current.json.gz',null),db=await get(m.key,null);
 const sites=Object.values(require('../.tools/renewal-busan.json')).filter(s=>!process.argv.includes('--new-parcels')||s.address!==db.busanSites?.[s.code]?.address).map(s=>({...s,province:'부산광역시',sources:['busanSite:'],boundaries:[]}));
 const points={...db.locations},todo=[...new Set([...sites,...(process.argv.includes('--new-parcels')?[]:Object.values(db.projects))].map(query).filter(q=>q&&!points[q]))];
 const save=()=>fs.writeFileSync('.tools/renewal-points.json',JSON.stringify(points));
 const stats={pending:todo.length,kakao:0,vworld:0,errors:0};
 let stop=false;
 async function worker(){
 while(todo.length&&!stop){
 const q=todo.shift();
 try{
 if(q.startsWith('부산 ')&&process.env.KAKAO_REST_API_KEY){
 const r=await fetch('https://dapi.kakao.com/v2/local/search/address.json?'+new URLSearchParams({query:q,analyze_type:'exact'}),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(9000)});
 if(r.status===429){stop=true;break}
 const d=(await r.json()).documents;
 const a=d?.length===1?d[0].address:null;
 if(a){const p={address:a.address_name,lat:+a.y,lng:+a.x,bjd:a.b_code,exactQuery:q,source:'kakao'};
 if(valid(q,p)){points[q]=p;stats.kakao++;continue}}
 }
 const res=await fetch('https://api.vworld.kr/req/address?'+new URLSearchParams({service:'address',request:'getcoord',type:'parcel',address:q,key:process.env.VWORLD_API_KEY,domain:'findnow-five.vercel.app'}),{signal:AbortSignal.timeout(9000)});
 if(res.status===429){stop=true;break}
 const {response:v}=await res.json();
 if(v?.status==='OK'){
 const s=v.refined.structure;
 const p={address:v.refined.text,bjd:s.level4LC?.slice(0,10),lng:+v.result.point.x,lat:+v.result.point.y,source:'vworld',exactQuery:q};
 if(valid(q,p)){points[q]=p;stats.vworld++}
 }
 }catch{if(++stats.errors>25)stop=true}
 finally{if(todo.length%75===0){save();console.log(todo.length,stats)}await new Promise(r=>setTimeout(r,200))}
 }}
 await Promise.all([worker(),worker(),worker(),worker()]);save();console.log(stats,stop);
}
main().catch(()=>{console.error('lookup unavailable');process.exitCode=1});
