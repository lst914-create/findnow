const fs=require('fs');
function query(t){
 if(!t.address||t.boundaries.length||t.point||t.sources.some(s=>s.startsWith('busan-maintenance-api:')))return;
 const province={'서울특별시':'서울','경기도':'경기','인천광역시':'인천'}[t.province];
 if(!province||!t.district||!/[구시군]$/.test(t.district))return;
 const a=t.address.replace(/^(서울특별시|서울|경기도|경기|인천광역시|인천)\s+/,'').replace(new RegExp('^'+t.district+'\\s+'),'').trim();
 const m=a.match(/^((?:[가-힣]+(?:구|읍|면)\s+){0,2}[가-힣\d]+(?:동\d가|동|리|가))\s*(산?\s*\d+(?:-\d+)?)(?:번지)?\s*(?:일원|일대|일부)?$/);
 if(m)return [province,t.district,m[1],m[2].replace(/\s/g,'')].join(' ');
}
const compact=s=>s.replace(/^서울특별시/,'서울').replace(/^경기도/,'경기').replace(/^인천광역시/,'인천').replace(/\s+/g,'');
function valid(q,p){return !!p?.address&&compact(q)===compact(p.address)&&/^\d{10}$/.test(p.bjd)&&p.lat>32&&p.lat<39&&p.lng>124&&p.lng<132}
async function collect(){
 const get=require('../src/lib/r2TransactionArchive.ts').getR2JsonObject;
 const meta=await get('redevelopment/integrated/v1/current.json.gz',null);
 const d=await get(meta.key,null),file='.tools/renewal-points.json';
 if(!process.env.KAKAO_REST_API_KEY||!d?.projects)throw Error('Regional ledger or address key unavailable');
 const cache={};for(const p of Object.values(d.locations||{}))cache[compact(p.address)]=p;
 for(const f of ['legacy-coords','regional-coords','seoul-coords','renewal-points']){
 if(fs.existsSync('.tools/'+f+'.json'))for(const p of Object.values(require('../.tools/'+f+'.json')))if(p?.address)cache[compact(p.address)]=p
 }
 const queries=[...new Set(Object.values(d.projects).map(query).filter(Boolean))];
 const points={...d.locations},pending=[];
 for(const q of queries){const p=cache[compact(q)];if(valid(q,p))points[q]=p;else pending.push(q)}
 const save=()=>fs.writeFileSync(file,JSON.stringify(points));
 console.log({total:queries.length,cached:Object.keys(points).length,pending:pending.length});
 let stop=false,errors=0;
 async function worker(){
 while(!stop&&pending.length){
 const q=pending.shift();
 try{
 const r=await fetch('https://dapi.kakao.com/v2/local/search/address.json?'+new URLSearchParams({query:q,analyze_type:'exact'}),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(8000)});
 if(!r.ok){console.log(r.status);stop=true;break}
 const {documents}=await r.json();
 const a=documents.length===1?documents[0].address:null;
 if(a){const p={address:a.address_name,bjd:a.b_code,lng:+a.x,lat:+a.y};if(valid(q,p))points[q]=p}
 }catch{if(++errors>8)stop=true}
 if(pending.length%100===0){save();console.log('remaining',pending.length,'matched',Object.keys(points).length)}
 await new Promise(r=>setTimeout(r,220))
 }}
 await Promise.all([worker(),worker(),worker()]);save();console.log({matched:Object.keys(points).length,errors})
}
if(require.main===module)collect();
module.exports={query,valid};
