const fs=require('fs'),assert=require('node:assert/strict');
const {getR2JsonObject,putR2JsonObject}=require('../src/lib/r2TransactionArchive.ts');
const {hash}=require('./zone-spatial.cjs');
const prefix='redevelopment/municipal/v1/',file='.tools/municipal-updates.json';
(async()=>{
 const prev=await getR2JsonObject(prefix+'latest.json.gz',null);
 const old=prev?await getR2JsonObject(prev.key,null):{items:{},history:[]};
 if(prev)assert.equal(hash(old),prev.digest);
 if(process.argv.includes('--restore')){
 fs.mkdirSync('.tools',{recursive:true}); fs.writeFileSync(file,JSON.stringify(old));return;
 }
 const incoming=JSON.parse(fs.readFileSync(file));
 assert(incoming.through&&(!prev||incoming.through>=old.through));
 const history=[...old.history],items={...old.items};
 for(const [id,v] of Object.entries(incoming.items)){
 assert(v.issuer&&v.title&&v.url==='https://www.eum.go.kr/web/gs/gv/'+id);
 if(items[id]&&hash(items[id])!==hash(v))history.push({old:items[id],changed:incoming.through});
 items[id]=v;
 }
 const issuers={};
 for(const [id,v] of Object.entries(items))(issuers[v.issuer]??=[]).push(id);
 const data={through:incoming.through,items,issuers,history,incomplete:incoming.incomplete||[]};
 const digest=hash(data),key=prefix+digest+'.json.gz';
 const meta={key,digest,through:data.through,issuers:Object.keys(issuers).length,rows:Object.keys(items).length,incomplete:data.incomplete};
 console.log(meta);
 if(process.argv.includes('--publish')&&prev?.digest!==digest){
 assert(meta.rows>0);
 await putR2JsonObject(key,data);
 assert.equal(hash(await getR2JsonObject(key,null)),digest);
 await putR2JsonObject(prefix+'latest.json.gz',meta);
 assert.deepEqual(await getR2JsonObject(prefix+'latest.json.gz',null),meta);
 }
 if(process.argv.includes('--publish')&&data.incomplete.length){
   console.error('EUM partial snapshot saved, watermark preserved',data.incomplete);
   process.exitCode=1;
 }
})();
