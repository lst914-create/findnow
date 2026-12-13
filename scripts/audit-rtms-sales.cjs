const fs=require('node:fs'),z=require('node:zlib');
const {months}=require('../src/lib/markerPriceLogic.ts').getDateWindow(60);
const [dir,...inputs]=process.argv.slice(2);
const rights=process.env.RTMS_SOURCE==='rights';
if(rights&&!dir.endsWith('rights'))throw Error('Use separate rights cache');
fs.mkdirSync(dir,{recursive:true});
const codes=[...new Set(inputs.flatMap(p=>fs.readFileSync(p,'utf8').trim().split('\n').map(JSON.parse).filter(x=>!x.gaps.length).map(x=>x.code)))];
const tasks=months.flatMap(m=>codes.map(c=>[c,m]));
let i=0,stop=false,errors=0,count=0;
async function run(){
 while(!stop&&i<tasks.length){
  const [code,m]=tasks[i++],file=dir+'/'+code+'-'+m+'.gz';
  if(fs.existsSync(file))continue;
  try{
   const items=[];
   for(let page=1;page<=30;page++){
    const url=new URL(rights?'https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade':'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade');
    url.search=new URLSearchParams({serviceKey:decodeURIComponent(process.env.DATA_GO_KR_API_KEY||process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY),numOfRows:2000,pageNo:page,LAWD_CD:code,DEAL_YMD:m});
    await new Promise(resolve=>setTimeout(resolve,350));
    const res=await fetch(url,{signal:AbortSignal.timeout(30000)});
    if([401,403,429].includes(res.status)){stop=true;console.log(res.status);return}
    const s=await res.text(),total=Number(s.match(/<totalCount>(\d+)</)?.[1]);
    if(!res.ok||!Number.isFinite(total)||!/<resultCode>0+<\/resultCode>/.test(s))throw Error('invalid '+res.status);
    const part=s.match(/<item>[\s\S]*?<\/item>/g)||[];
    items.push(...part);
    if(items.length===total){
     fs.writeFileSync(file+'.part',z.gzipSync(items.join('\n')));
     fs.renameSync(file+'.part',file);break;
    }
    if(!part.length||items.length>total||page===30)throw Error('pages');
   }
   if(++count%1000===0)console.log(count,m);
  }catch(e){if(++errors<=3)console.log(code,m,e.message);if(errors>50)stop=true}
 }
}
Promise.all(Array.from({length:rights?2:1},run)).then(()=>{console.log({count,stop,errors,total:tasks.length});if(stop||errors)process.exitCode=1});
