// Read-only R2 audit. Reuse completed batches only within this audit run.
const fs=require('node:fs'),z=require('node:zlib');
const {getR2JsonObject,listR2TransactionObjectKeys}=require('../src/lib/r2TransactionArchive.ts');
const {years,fromDate}=require('../src/lib/markerPriceLogic.ts').getDateWindow(60);
const dir='.tools/db-'+fromDate;
fs.mkdirSync(dir,{recursive:true});
const fields=['lawd_code','umd_name','jibun_raw','apt_name_raw','build_year','apt_seq','trade_type','deal_date','price','area_sqm','floor','monthly_rent','source_record_id','id','is_canceled','cancel_date'];
async function main(){
 const path=dir+'/keys.json';
 if(!fs.existsSync(path)){
  const keys=(await Promise.all(['apartments','unmatched','verified-sales/v1'].map(s=>listR2TransactionObjectKeys('transactions/'+s+'/')))).flat()
    .filter(k=>k.includes('verified-sales')||years.some(y=>k.endsWith('/'+y+'.json.gz')));
  fs.writeFileSync(path,JSON.stringify(keys.sort()));
 }
 const keys=JSON.parse(fs.readFileSync(path));
 console.log(dir,keys.length);
 let next=0,errors=0,done=0;
 const size=160;
 async function worker(){
  while(next<keys.length&&errors<8){
   const first=next;next+=size;
   const out=dir+'/'+first+'.gz';
   if(fs.existsSync(out))continue;
   const batch=keys.slice(first,first+size);
   const data=[];
   try{
    for(let i=0;i<batch.length;i+=6){
     data.push(...await Promise.all(batch.slice(i,i+6).map(async k=>{
      const rows=await getR2JsonObject(k,null);
      if(!Array.isArray(rows))throw Error('Missing '+k);
      return [k,rows.filter(t=>t.deal_date>=fromDate).map(t=>fields.map(f=>t[f]))];
     })));
    }
    fs.writeFileSync(out+'.part',z.gzipSync(JSON.stringify(data),{level:1}));
    fs.renameSync(out+'.part',out);
    done+=batch.length;
    if(done%16000===0)console.log(done);
   }catch(e){console.log(first,e.message.slice(0,80));errors++}
  }
 }
 await Promise.all(Array.from({length:6},worker));
 console.log({done,errors});
 if(errors)process.exitCode=1;
}
module.exports={fields,dir};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
