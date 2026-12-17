const fs=require('fs');
const {regions,region}=require('./renewal-coverage.cjs');
function query(t){
 if(!t.address||t.boundaries.length||t.point||(!t.siteAddressSource&&t.sources.some(s=>s.startsWith('busan-maintenance-api:'))))return;
 const province=region(t.province,t.district);
 if(!regions.includes(province)||!t.district||!/[구시군]$/.test(t.district))return;
 const multi=t.sources.some(s=>/^(busanSite|ggStreet|ggDistrict|icSmall|incheon-maintenance-monthly|seoulPlan|seoulStats|seoulCleanup):/.test(s));
 const address=!multi?t.address.trim():t.address.trim().replace(/(?:번지)?\s*(?:외\s*\d+\s*(?:필지|개필지)|및\s*(?:[가-힣]+동\s*)?\d.*|[,，]\s*\d.*|\(당초.*|\d+단지)\s*(?:일원|일대)?$/,'');
 const a=(region(address.split(' ')[0])===province?shorten(address):address).replace(new RegExp('^'+t.district+'\\s+'),'').trim();
 const m=(multi?a.replace(/([가-힣]+)[1-9]동(?=\s*(?:산|\d))/,'$1동'):a).match(/^((?:[가-힣]+(?:구|읍|면)\s+){0,2}[가-힣\d]+(?:동\d가|동|리|가))\s*(산?\s*\d+(?:-\d+)?)(?:번지)?\s*(?:일원|일대|일부)?$/);
 if(m)return [province,t.district,m[1],m[2].replace(/\s/g,'')].join(' ');
}
function shorten(s){return s.replace(/^\S+\s+/,x=>regions.includes(region(x.trim()))&&/^(서울|경기|인천|부산|대전|대구|광주|울산|경남|충북|충남|전북|전남|경북|강원|세종|제주|경상[남북]|충청[남북]|전라[남북])(?:특별시|광역시|특별자치시|특별자치도|도)?$/.test(x.trim())?'':x)}
const compact=s=>(region(s.split(' ')[0])+shorten(s)).replace(/\s+/g,'');
function valid(q,p){
 if(!p?.address)return false;
 // A unique exact parcel hit may include a city subdivision absent in the source.
 const cityOnly=/^\S+ \S+시 [가-힣\d]+동 산?\d/.test(q);
 const same=compact(q)===compact(p.address)||cityOnly&&p.exactQuery===q&&compact(q)===compact(p.address.replace(/^(\S+ \S+시) \S+구 /,'$1 '));
 return same&&/^\d{10}$/.test(p.bjd)&&p.lat>32&&p.lat<39&&p.lng>124&&p.lng<132}
async function collect(){
 const get=require('../src/lib/r2TransactionArchive.ts').getR2JsonObject;
 const meta=await get('redevelopment/integrated/v1/current.json.gz',null);
 const d=await get(meta.key,null),file='.tools/renewal-points.json';
 if(!process.env.KAKAO_REST_API_KEY||!d?.projects)throw Error('Regional ledger or address key unavailable');
 const cache={};for(const p of Object.values(d.locations||{}))cache[compact(p.address)]=p;
 for(const f of ['legacy-coords','regional-coords','seoul-coords','renewal-points']){
 if(fs.existsSync('.tools/'+f+'.json'))for(const p of Object.values(require('../.tools/'+f+'.json')))if(p?.address){cache[compact(p.address)]=p;if(p.exactQuery)cache[compact(p.exactQuery)]=p}
 }
 const targets=process.argv.includes('--gg-street')?require('../.tools/renewal-regions.json').ggStreet.rows.map(t=>({...t,province:'경기도',sources:['ggStreet:'],boundaries:[]})):Object.values(d.projects);
 const queries=[...new Set(targets.map(query).filter(Boolean))];
 const points={...d.locations},pending=[];
 for(const q of queries){const p=d.locations?.[q]||cache[compact(q)];if(valid(q,p))points[q]=p;else if(!process.argv.includes('--city-only')||/^경기 (부천|성남|수원|용인|안양|고양)시 /.test(q))pending.push(q)}
 const save=()=>fs.writeFileSync(file,JSON.stringify(points));
 console.log({total:queries.length,cached:Object.keys(points).length,pending:pending.length});
 let stop=false,errors=0;
 async function worker(){
 while(!stop&&pending.length){
 const q=pending.shift();
 try{
 const r=await fetch('https://dapi.kakao.com/v2/local/search/address.json?'+new URLSearchParams({query:q,analyze_type:'exact'}),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(8000)});
 if(!r.ok){console.log(r.status);stop=true;errors++;break}
 const {documents}=await r.json();
 const a=documents.length===1?documents[0].address:null;
 if(a){const p={exactQuery:q,address:a.address_name,bjd:a.b_code,lng:+a.x,lat:+a.y};if(valid(q,p))points[q]=p}
 }catch{if(++errors>8)stop=true}
 if(pending.length%100===0){save();console.log('remaining',pending.length,'matched',Object.keys(points).length)}
 await new Promise(r=>setTimeout(r,220))
 }}
 await Promise.all([worker(),worker(),worker()]);save();console.log({matched:Object.keys(points).length,errors});if(errors)process.exitCode=1
}
if(require.main===module)collect();
module.exports={query,valid};
