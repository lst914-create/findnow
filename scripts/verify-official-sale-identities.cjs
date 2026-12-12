// node --env-file=.env.local --import tsx scripts/verify-official-sale-identities.cjs AUDIT_JSON CACHE_JSONL [--apply]
const fs = require("node:fs");
const {getApartmentTransactionsFromR2} = require("../src/lib/r2TransactionArchive.ts");
const {getDateWindow,normalizeJibun} = require("../src/lib/markerPriceLogic.ts");
const {equivalentTransactionDong} = require("../src/lib/transactionDong.ts");
const master = require("../src/lib/apartments-master.json");
const sources = require("../src/lib/molit-source-apartments.json");
const aliases = require("../src/lib/apartment-id-aliases.json");
const [report,cachePath] = process.argv.slice(2);
const audited = JSON.parse(fs.readFileSync(report));
const targets = new Map(audited.map(r=>[r.id,r]));
const catalog = [...master,...sources];
const window = getDateWindow(60);
const facts = new Map();
if (fs.existsSync(cachePath)) for (const line of fs.readFileSync(cachePath,"utf8").trim().split("\n").filter(Boolean)) {
  const value=JSON.parse(line);
  facts.set(value.id,value);
}
function nameKey(name,dong) {
  let value=name.normalize("NFKC").replace(/[\s-]/g,"").replace(/아파트$/,"").replace(/(\d+)(차|단지)$/,"$1");
  for (const word of dong.split(/\s+/)) for (const prefix of [word,word.replace(/[동리읍면]$/,"")])
    if(prefix.length>=2 && value.startsWith(prefix) && value.length-prefix.length>=2) value=value.slice(prefix.length);
  return value.toLowerCase();
}
async function main(){
  const key=decodeURIComponent(process.env.DATA_GO_KR_API_KEY||process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY);
  const pending=process.argv.includes("--cached-only") ? [] : audited.filter(r=>r.id.startsWith("kapt-")&&!facts.has(r.id)).sort((a,b)=>Number(!!b.sales.length)-Number(!!a.sales.length));
  let cursor=0,stop="";
  await Promise.all(Array.from({length:4},async()=>{
    while(!stop && cursor<pending.length){
      const {id}=pending[cursor++];
      const url=new URL("https://apis.data.go.kr/1613000/AptBasisInfoServiceV5/getAphusBassInfoV5");
      url.search=new URLSearchParams({serviceKey:key,kaptCode:id.slice(5)});
      const response=await fetch(url);
      if(!response.ok){stop="HTTP "+response.status;break;}
      const data=await response.json();
      if(data.response?.header?.resultCode!=="00"){stop=String(data.response?.header?.resultCode);break;}
      const item=data.response?.body?.item;
      if(item?.kaptCode!==id.slice(5)) continue;
      const value={id,name:item.kaptName,addr:item.kaptAddr,year:Number(item.kaptUsedate?.slice(0,4)),saleType:item.codeSaleNm};
      fs.appendFileSync(cachePath,JSON.stringify(value)+"\n");
      facts.set(id,value);
    }
  }));
  console.log({official: facts.size,stop});
  const proposed=[];
  for(const f of facts.values()){
    const target=targets.get(f.id);
    if(!target||!f.year||f.saleType!=="분양")continue;
    const parts=String(f.addr).match(/\s([^\s]+(?:동|리|가|읍|면))\s+(산?\d+(?:-\d+)?)(?:\s|$)/);
    if(!parts||!equivalentTransactionDong(parts[1],target.dong)||normalizeJibun(parts[2])!==target.lot)continue;
    const sameName=n=>nameKey(n,target.dong)===nameKey(f.name,target.dong);
    const peers=catalog.filter(r=>r.sgg_cd===target.code&&normalizeJibun(r.jibun)===target.lot&&equivalentTransactionDong(r.umd_nm||r.district,target.dong)&&sameName(r.name));
    if(peers.some(r=>r.id.startsWith("kapt-")&&r.id!==f.id&&!aliases[r.id]))continue;
    for(const r of peers.filter(r=>!r.id.startsWith("kapt-")&&!aliases[r.id])){
      const trades=await getApartmentTransactionsFromR2(r.id,window.years);
      const sales=trades.filter(t=>t.trade_type==="매매"&&!t.is_canceled&&t.price>0&&t.deal_date>=window.fromDate);
      if(sales.length&&trades.every(t=>String(t.lawd_code)===target.code&&equivalentTransactionDong(t.umd_name,target.dong)&&normalizeJibun(t.jibun_raw)===target.lot&&sameName(t.apt_name_raw))&&sales.every(t=>Number(t.build_year)===f.year))
        proposed.push([r.id,f.id,f.name,sales.length]);
    }
  }
  const verified=proposed.filter(([id])=>proposed.filter(x=>x[0]===id).length===1);
  console.log(JSON.stringify(verified));
  if(process.argv.includes("--apply")&&verified.length){
    const links=new Map(verified.map(([id,target])=>[id,target]));
    for(const id of Object.keys(aliases))aliases[id]=links.get(aliases[id])||aliases[id];
    for(const [id,target] of links)aliases[id]=target;
    const path=require.resolve("../src/lib/apartment-id-aliases.json");
    fs.writeFileSync(path+".tmp",JSON.stringify(Object.fromEntries(Object.entries(aliases).sort(([a],[b])=>a.localeCompare(b))),null,2)+"\n");
    fs.renameSync(path+".tmp",path);
  }
  if(stop) process.exitCode=2;
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
