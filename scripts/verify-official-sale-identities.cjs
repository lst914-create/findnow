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
  let value=name.normalize("NFKC").toLowerCase().replace(/[\s.·()_-]/g,"")
    .replace(/입주자대표회의$|관리사무소$/,"").replace(/아파트$/,"")
    .replace(/에스케이/g,"sk").replace(/엘에이치/g,"lh").replace(/아이파크/g,"ipark")
    .replace(/이편한세상/g,"e편한세상").replace(/에스클래스/g,"s클래스")
    .replace(/(\d+)(차|단지)$/,"$1");
  for (const word of dong.split(/\s+/)) for (const prefix of [word,word.replace(/[동리읍면]$/,"")])
    if(prefix.length>=2 && value.startsWith(prefix) && value.length-prefix.length>=2) value=value.slice(prefix.length);
  return value.replace(/^(\d+)차([^0-9]+)$/,"$2$1");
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
  const archiveIds=new Map();
  for(const [id,owner] of Object.entries(aliases)){
    if(!archiveIds.has(owner))archiveIds.set(owner,[]);
    archiveIds.get(owner).push(id);
  }
  for(const f of facts.values()){
    const target=targets.get(f.id);
    if(!target||aliases[f.id]||!f.year||!["분양","혼합","미확인"].includes(f.saleType))continue;
    const parts=String(f.addr).match(/\s([^\s]+(?:동|리|가|읍|면))\s+(산?\d+(?:-\d+)?)(?=\s|,|$)/);
    if(!parts)continue;
    const dong=parts[1],lot=normalizeJibun(parts[2]);
    const normalize=n=>nameKey(String(n||"").replace(/\(분양\)$/,""),dong)
      .replace(/주상복합관리단|도시형생[활횔]주택|주상복합|관리단|아파트|아피트|고층|주복|apt$|맨션$/g,"")
      .replace(/liga/g,"리가").replace(/jsky/g,"제이스카이")
      .replace(/(\d+)(단지|차|구역|지구)/g,"$1");
    const sameName=n=>{
      const left=normalize(n),right=normalize(f.name);
      if(left.length<2||right.length<2)return false;
      if(left===right)return true;
      if(f.saleType==="미확인")return false;
      if(String(left.match(/\d+/g))!==String(right.match(/\d+/g)))return false;
      const a=left.replace(/\d/g,""),b=right.replace(/\d/g,"");
      if(Math.min(a.length,b.length)<2)return false;
      if(a.includes(b)||b.includes(a))return true;
      if(Math.min(a.length,b.length)<4)return false;
      for(let i=0;i<=a.length-4;i++)if(b.includes(a.slice(i,i+4)))return true;
      return false;
    };
    const peers=catalog.filter(r=>r.sgg_cd===target.code&&normalizeJibun(r.jibun)===lot&&equivalentTransactionDong(r.umd_nm||r.district,dong)&&sameName(r.name));
    if(peers.some(r=>r.id.startsWith("kapt-")&&r.id!==f.id&&!aliases[r.id]))continue;
    for(const r of peers.filter(r=>!r.id.startsWith("kapt-")&&r.id!==f.id&&!aliases[r.id])){
      if(f.id.startsWith("kakao-")&&!r.id.startsWith("molit-"))continue;
      if(r.id.startsWith("molit-")&&r.built_year&&r.built_year!==f.year)continue;
      const trades=[];
      for(const id of [r.id,...(archiveIds.get(r.id)||[])])
        trades.push(...await getApartmentTransactionsFromR2(id,window.years));
      const sales=trades.filter(t=>t.trade_type==="매매"&&!t.is_canceled&&t.price>0&&t.deal_date>=window.fromDate);
      if(!sales.length||!trades.every(t=>String(t.lawd_code)===target.code&&equivalentTransactionDong(t.umd_name,dong)&&normalizeJibun(t.jibun_raw)===lot&&sameName(t.apt_name_raw))||!sales.every(t=>Number(t.build_year)===f.year))continue;
      let correction=null;
      if(lot!==target.lot||!equivalentTransactionDong(dong,target.dong)){
        const address=f.addr.slice(0,parts.index+parts[0].trimEnd().length).trim();
        const url=new URL("https://dapi.kakao.com/v2/local/search/address.json");
        url.searchParams.set("query",address);
        const response=await fetch(url,{headers:{Authorization:"KakaoAK "+process.env.KAKAO_REST_API_KEY}});
        if(!response.ok)throw Error("주소 확인 HTTP "+response.status);
        const [doc]= (await response.json()).documents;
        if(doc?.address?.b_code?.slice(0,5)!==target.code||!equivalentTransactionDong(doc.address.region_3depth_name,dong)||normalizeJibun([doc.address.main_address_no,doc.address.sub_address_no].filter(Boolean).join("-"))!==lot)continue;
        correction={umd_nm:dong,district:doc.address.region_3depth_name,jibun:lot,jibun_address:doc.address_name,lat:Number(doc.y),lng:Number(doc.x)};
      }
      proposed.push([r.id,f.id,f.name,sales.length,correction]);
    }
  }
  const verified=proposed.filter(([id,to])=>proposed.filter(x=>x[0]===id).length===1 &&
    !proposed.some(x=>x[0]===to) && !proposed.some(x=>x[1]===id));
  console.log(JSON.stringify(verified));
  // Partial brand matches need explicit pair review before changing public IDs.
  const reviewPath=process.argv.find(arg=>arg.startsWith("--reviewed="))?.slice("--reviewed=".length);
  if(process.argv.includes("--apply")&&!reviewPath)throw Error("Supply --reviewed=<JSON array of [source,target] pairs>");
  if(process.argv.includes("--apply")&&verified.length){
    const reviewed=new Map(JSON.parse(fs.readFileSync(reviewPath,"utf8")));
    const approved=verified.filter(([id,target])=>reviewed.get(id)===target);
    const links=new Map(approved.map(([id,target])=>[id,target]));
    for(const id of Object.keys(aliases))aliases[id]=links.get(aliases[id])||aliases[id];
    for(const [id,target] of links)aliases[id]=target;
    const path=require.resolve("../src/lib/apartment-id-aliases.json");
    fs.writeFileSync(path+".tmp",JSON.stringify(Object.fromEntries(Object.entries(aliases).sort(([a],[b])=>a.localeCompare(b))),null,2)+"\n");
    fs.renameSync(path+".tmp",path);
    const corrections=new Map(approved.filter(v=>v[4]).map(v=>[v[1],v[4]]));
    if(corrections.size){
      const file=require.resolve("../src/lib/apartments-master.json");
      const newline=fs.readFileSync(file,"utf8").endsWith("\n")?"\n":"";
      for(const row of master)if(corrections.has(row.id))Object.assign(row,corrections.get(row.id));
      fs.writeFileSync(file+".tmp",JSON.stringify(master,null,2)+newline);
      fs.renameSync(file+".tmp",file);
    }
  }
  if(stop) process.exitCode=2;
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
