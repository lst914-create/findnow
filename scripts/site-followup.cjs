const fs=require('fs');
const {LAWD_CODES}=require('../src/lib/publicDataApi.ts');
const file='.tools/site-followup.jsonl';
const done=new Set(fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').map(s=>JSON.parse(s).key):[]);
const q=require('../.tools/site-plan.json').output.filter(t=>!done.has(t.key)&&t.reason==='unlocated');
let cursor=0,stop=false;
async function worker(){
 while(!stop&&cursor<q.length){
 const t=q[cursor++],region=LAWD_CODES.find(r=>r.code===t.code)?.region?.replace(/화성시 .+구/,'화성시')||'';
 const name=t.name.replace(/\([^)]*\)|[A-Z]?\d+(-\d+)?(BL|블록|블럭)|공공분양주택|주상복합|아파트/gi,'').replaceAll(' ','');
 const places=new Map();
 for(const search of new Set([region+' '+name,region.split(' ')[0]+' '+name.slice(-8),region+' '+t.dong+' '+name.slice(-5)])){
 if(stop||!name)break;
 const r=await fetch('https://dapi.kakao.com/v2/local/search/keyword.json?query='+encodeURIComponent(search),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(20000)});
 if(!r.ok){stop=true;throw Error('HTTP '+r.status)}
 for(const d of (await r.json()).documents)if(/아파트$|빌라,연립주택$|주거시설$|주상복합$/.test(d.category_name))places.set(d.id,[d.place_name,d.address_name,+d.y,+d.x,d.id]);
 await new Promise(r=>setTimeout(r,130));
 }
 if(!stop)fs.appendFileSync(file,JSON.stringify({key:t.key,places:[...places.values()]})+'\n');
 }
}
Promise.all([worker(),worker(),worker()]).then(()=>console.log(cursor));
