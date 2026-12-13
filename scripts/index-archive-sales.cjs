// node --env-file=.env.local --import tsx scripts/index-archive-sales.cjs KEYS_JSON OUTPUT_JSONL
const fs = require("node:fs");
const {getR2JsonObject} = require("../src/lib/r2TransactionArchive.ts");
const {getDateWindow} = require("../src/lib/markerPriceLogic.ts");
const [input, output] = process.argv.slice(2);
const {fromDate, years} = getDateWindow(60);
const completed = new Set();
if (fs.existsSync(output)) {
  for (const line of fs.readFileSync(output,"utf8").split("\n").filter(Boolean)) {
    const [key,date] = JSON.parse(line);
    if (date===fromDate) completed.add(key);
  }
}
const keys = JSON.parse(fs.readFileSync(input,"utf8")).filter(key=>{
  const match=key.match(/\/(\d{4})\.json\.gz$/);
  return match && years.includes(Number(match[1])) && !completed.has(key);
});
let cursor=0, failures=0;
async function worker(){
  while(cursor<keys.length){
    const key=keys[cursor++];
    try {
      const rows=await getR2JsonObject(key,null);
      if(!Array.isArray(rows))throw Error("missing archive");
      const counts=new Map();
      for(const row of rows){
        if(row.trade_type!=="매매"||row.is_canceled||!(row.price>0)||row.deal_date<fromDate)continue;
        const identity=JSON.stringify([row.lawd_code,row.umd_name,row.jibun_raw,row.apt_name_raw,row.build_year,row.apt_seq]);
        counts.set(identity,(counts.get(identity)||0)+1);
      }
      const groups=Array.from(counts,([identity,count])=>[...JSON.parse(identity),count]);
      fs.appendFileSync(output,JSON.stringify([key,fromDate,groups])+"\n");
      completed.add(key);
      if(completed.size%10000===0)console.log(completed.size,key);
    } catch(error){
      failures++;
      if(failures<5)console.error(key,error.message);
    }
  }
}
Promise.all(Array.from({length:20},worker)).then(()=>{
  console.log({completed:completed.size,failures});
  if(failures)process.exitCode=1;
});
