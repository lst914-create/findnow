const {LAWD_CODES}=require('../src/lib/publicDataApi.ts');
const {getTransactionCoverageFromR2,getR2JsonObject,putR2JsonObject}=require('../src/lib/r2TransactionArchive.ts');
const {ownershipKey,ownershipLabel,ownershipPath}=require('../src/lib/rightsOwnership.ts');
const {months}=require('../src/lib/markerPriceLogic.ts').getDateWindow(60);
const codes=[...new Set(['41310',...LAWD_CODES.map(r=>r.code)])].filter(c=>!process.argv[2]||c===process.argv[2]);
if(!codes.length)throw Error('Invalid district code');
const key=decodeURIComponent(process.env.DATA_GO_KR_API_KEY||process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY);
let pos=0,stop=false,complete=0,checked=0,errors=0;
async function scan(code){
 const coverage=await getTransactionCoverageFromR2(code);
 const path=ownershipPath(code);
 const index=await getR2JsonObject(path,{months:[],labels:{}});
 const before=index.months.length;
 try{
 for(const month of months){
  if(stop||index.months.includes(month)||coverage[month]?.입주권?.total_count===0)continue;
  const all=[];
  for(let page=1;;page++){
   const u=new URL('https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade');
   u.search=new URLSearchParams({serviceKey:key,LAWD_CD:code,DEAL_YMD:month,numOfRows:1000,pageNo:page});
   await new Promise(resolve=>setTimeout(resolve,600));
   const res=await fetch(u,{signal:AbortSignal.timeout(20000)});
   if([401,403,429].includes(res.status)){stop=true;console.log(res.status);return}
   const xml=await res.text();
   const total=Number(xml.match(/<totalCount>(\d+)</)?.[1]);
   if(!res.ok||!Number.isFinite(total)||!/<resultCode>0+<\/resultCode>/.test(xml))throw Error('source');
   const part=xml.match(/<item>[\s\S]*?<\/item>/g)||[];
   all.push(...part);
   if(total===all.length)break;
   if(!part.length||all.length>total)throw Error('pagination');
  }
  for(const item of all){
   const g=k=>(item.match(new RegExp('<'+k+'>(.*?)</'+k+'>'))?.[1]||'').trim().replaceAll('&amp;','&');
   const label=ownershipLabel(g('ownershipGbn'));
   if(!label)continue;
   const hash=ownershipKey({lawd_code:code,deal_date:[g('dealYear'),g('dealMonth').padStart(2,'0'),g('dealDay').padStart(2,'0')].join('-'),umd_name:g('umdNm'),jibun_raw:g('jibun'),apt_name_raw:g('aptNm'),area_sqm:g('excluUseAr'),floor:g('floor'),price:g('dealAmount').replaceAll(',','')});
   index.labels[hash]=hash in index.labels&&index.labels[hash]!==label?'':label;
  }
  index.months.push(month);checked++;
 }
 if(!stop)complete++;
 }finally{
 if(index.months.length>before)await putR2JsonObject(path,index);
 if(code==='41310'||complete%25===0)console.log({code,complete,checked,labels:Object.keys(index.labels).length});
 }
}
async function worker(){while(!stop&&pos<codes.length){const code=codes[pos++];try{await scan(code)}catch{errors++;console.log('retry',code);if(errors>=10)stop=true}}}
worker().then(()=>{console.log({total:codes.length,complete,checked,errors,stop});if(stop||errors)process.exitCode=1});
