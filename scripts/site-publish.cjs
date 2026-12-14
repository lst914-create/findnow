const fs=require('fs');
const {getR2JsonObject,putR2JsonObject,saveR2MarkerPriceIndex,getR2MarkerPriceIndex}=require('../src/lib/r2TransactionArchive.ts');
const {resolveLawdCode}=require('../src/lib/markerPriceLogic.ts');
const {sites}=require('./site-census.cjs');
const {hash}=require('./site-official.cjs');
const {imports}=require('../src/lib/site-repairs.json');
const mode=process.argv[2];
const tasks=[];
if(mode==='repairs'){
 for(const digest of new Set(Object.values(imports)))if(!process.argv[3]||digest===process.argv[3])tasks.push(async()=>{
  const key='transactions/site-repairs/v1/'+digest+'.json.gz';
  const s=fs.readFileSync('.tools/repairs/'+digest+'.json','utf8');
  if(hash(s)!==digest)throw Error(digest);
  await putR2JsonObject(key,JSON.parse(s));
  if(hash(JSON.stringify(await getR2JsonObject(key,null)))!==digest)throw Error(key);
 });
}else{
 const prices=require('../.tools/db-prices.json');
 const byCode={};
 for(const a of sites){
  const code=resolveLawdCode(a);
  if(!prices[a.id])throw Error(a.id);
  (byCode[code]??={})[a.id]=prices[a.id];
 }
 const errors=[],checked=new Set();
 for(const [code,p] of Object.entries(byCode)){
  if(mode==='index'&&code)tasks.push(async()=>{
   const obj={version:5,generatedAt:new Date().toISOString(),complete:true,prices:p};
   await saveR2MarkerPriceIndex(code,obj);
   if(JSON.stringify(obj)!==JSON.stringify(await getR2MarkerPriceIndex(code)))throw Error(code);
  });
  if(mode==='live'){
   const ids=Object.keys(p);
   for(let i=0;i<ids.length;i+=180)tasks.push(async()=>{
    const part=ids.slice(i,i+180);
    const r=await fetch('https://findnow-five.vercel.app/api/transactions/marker-prices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apartments:part.map(id=>({id})),months:60}),signal:AbortSignal.timeout(70000)});
    if(!r.ok)throw Error(code+' '+r.status);
    const data=await r.json();
    for(const id of part){
     const sale=data.prices[id]?.sale,expected=p[id].sale;
     if(!data.resolvedIds.includes(id)||sale?.amount!==expected?.amount||!!sale?.rightsOnly!==!!expected?.rightsOnly)errors.push({id,expected,sale});
     checked.add(id);
    }
   });
  }
 }
 if(mode==='live')process.on('beforeExit',()=>{
  console.log('checked',checked.size,'differences',errors.length);
  fs.writeFileSync('.tools/live-diff.json',JSON.stringify(errors));
  if(errors.length||checked.size!==Object.keys(prices).length)process.exitCode=1;
 });
}
let i=0,done=0;
async function worker(){
 while(i<tasks.length){
  const task=tasks[i++];
  for(let n=0;;n++)try{await task();done++;break}catch(e){if(n>=2||e.message.includes('429'))throw e;await new Promise(r=>setTimeout(r,2000))}
 }
}
Promise.all(Array.from({length:4},worker)).then(()=>console.log(mode,done,tasks.length));
