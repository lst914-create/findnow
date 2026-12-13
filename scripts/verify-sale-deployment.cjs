const fs=require("node:fs");
const [input,out]=process.argv.slice(2);
const report=JSON.parse(fs.readFileSync(input));
const ledger=require("../src/lib/verified-sale-links.json");
const base="https://findnow-five.vercel.app/api/transactions";
async function json(url,options){
 for(let i=0;i<3;i++){
  try{
   const res=await fetch(url,{...options,signal:AbortSignal.timeout(65000)});
   if(res.ok)return await res.json();
  }catch{}
  await new Promise(r=>setTimeout(r,1500*(i+1)));
 }
 throw Error("API failed "+url);
}
async function pool(tasks,n,fn){
 let i=0;
 await Promise.all(Array.from({length:n},async()=>{while(i<tasks.length)await fn(tasks[i++])}));
}
async function main(){
 const batches=[];
 for(let i=0;i<report.length;i+=40)batches.push(report.slice(i,i+40));
 await pool(batches,3,async batch=>{
  const data=await json(base+"/marker-prices",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({apartments:batch.map(({id})=>({id}))})});
  for(const row of batch){
   row.price=data.prices[row.id]?.sale?.amount||null;
   row.resolved=data.resolvedIds.includes(row.id);
  }
 });
 fs.writeFileSync(out,JSON.stringify(report));
 const targets=report.filter(r=>ledger[r.id]||r.price);
 await pool(targets,4,async row=>{
  const data=await json(base+"?aptId="+encodeURIComponent(row.id));
  row.details=data.trades.filter(x=>!x.isCanceled&&x.dealAmount>0).length;
 });
 fs.writeFileSync(out,JSON.stringify(report));
 console.log({total:report.length,markers:report.filter(x=>x.price).length,both:targets.filter(x=>x.details&&x.price).length,unresolved:report.filter(x=>!x.resolved).length});
}
main();
