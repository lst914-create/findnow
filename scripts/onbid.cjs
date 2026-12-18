const fs=require('fs'),{prepare}=require('./zone-spatial.cjs');
const {getR2JsonObject:get,putR2JsonObject:put}=require('../src/lib/r2TransactionArchive.ts');
const dir='.tools/onbid';
fs.mkdirSync(dir,{recursive:true});
const base='redevelopment/onbid/v1/';
const day=ms=>new Date(ms+32400000).toISOString().slice(0,10).replaceAll('-','');
let filters={};
function parsePage(j,i){
 const code=j?.header?.resultCode??j?.result?.resultCode;
 if(i===1&&(code==='03'||(code==='00'&&String(j.body?.totalCount)==='0')))
   return {totalCount:0,numOfRows:500,items:{item:[]}};
 if(code!=='00'||Number(j.body?.pageNo)!==i||!(j.body.totalCount>0&&j.body.numOfRows>0))return null;
 const item=j.body.items?.item;
 if(!Array.isArray(item)||!item.length||item.some(x=>!x?.cltrMngNo||!x.pbctCdtnNo))return null;
 return j.body;
}
async function page(flag,i){
 const file=dir+'/'+(filters.mdfcnYmdStart?filters.mdfcnYmdStart+'-'+filters.mdfcnYmdEnd+'-':'')+flag+i+'.json';
 if(process.argv.includes('--resume')&&fs.existsSync(file)&&Date.now()-fs.statSync(file).mtimeMs<3600000)return JSON.parse(fs.readFileSync(file));
 for(let retry=0;retry<3;retry++){
 const r=await fetch('https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2?'+new URLSearchParams({serviceKey:decodeURIComponent(process.env.DATA_GO_KR_API_KEY),...filters,pageNo:i,numOfRows:500,resultType:'json',prptDivCd:'0007,0010,0005,0004,0002,0003,0006,0008,0011,0013',pvctTrgtYn:flag}),{signal:AbortSignal.timeout(35000)}).catch(()=>null);
 if(r?.status===429||r?.status===403)throw Error('HTTP '+r.status);
 const j=r?.ok?await r.json().catch(()=>null):null;
 const body=parsePage(j,i);
 if(body){fs.writeFileSync(file,JSON.stringify(body));return body}
 console.warn('Page retry',flag,i,r?.status,j?.result?.resultCode??j?.header?.resultCode);
 await new Promise(ok=>setTimeout(ok,2000));
 }
 throw Error('Incomplete '+flag+i);
}
async function run(){
 const prev=await get(base+'current.json.gz',null);
 const key=x=>[x.cltrMngNo,x.pbctCdtnNo,x.pbctNo].join('/');
 const rows=new Map();
 if(process.argv.includes('--delta')&&prev?.full&&day(prev.full)===day(Date.now())){
 const old=await get(base+'active.json.gz',null);
 if(old?.length){filters={mdfcnYmdStart:day(prev.at-3600000),mdfcnYmdEnd:day(Date.now())};for(const x of old)rows.set(key(x),x)}
 }
 for(const flag of ['N','Y']){
 let end=1;
 for(let i=1;i<=end;i++){
 const body=await page(flag,i);
 if(!filters.mdfcnYmdStart&&!body.totalCount)throw Error('Empty full snapshot '+flag);
 if(i===1){end=Math.ceil(body.totalCount/body.numOfRows); console.log(flag,body.totalCount,end)}
 for(const x of body.items.item)rows.set([x.cltrMngNo,x.pbctCdtnNo,x.pbctNo].join('/'),x);
 }
 }
 const now=new Date(Date.now()+32400000).toISOString().replace(/\D/g,'').slice(0,12);
 const items=[...rows.values()].filter(x=>['입찰진행중','입찰준비중'].includes(x.pbctStatNm)&&/^\d{12}$/.test(x.cltrBidEndDt)&&x.cltrBidEndDt>now&&x.cltrBidEndDt.slice(0,4)<=Number(now.slice(0,4))+1);
 const meta=await get('redevelopment/integrated/v1/current.json.gz',null),v=await get(meta.viewKey,null),g=await get(v.geometryKey,null);
 const shapes=g.rows.filter(r=>v.registry[r.key]).map(r=>[v.registry[r.key],prepare(r.geometry)]);
 const cache=await get(base+'points.json.gz',{}),file=dir+'/points.json';
 if(fs.existsSync(file))Object.assign(cache,JSON.parse(fs.readFileSync(file)));
 function addr(x){
 const prefix=[x.lctnSdnm,x.lctnSggnm,x.lctnEmdNm].join(' ')+' ';
 const name=String(x.onbidCltrNm).replace(/\s+/g,' ');
 if(!x.lctnEmdNm||!name.startsWith(prefix))return;
 const m=name.slice(prefix.length).match(/^([가-힣0-9]+리 )?(산\s*)?(\d+)(?:-(\d+))?(?=\s|번지|외|$)/);
 if(m)return prefix+(m[1]||'')+(m[2]?'산':'')+m[3]+(m[4]?'-'+m[4]:'');
 }
 const loc=x=>x.ltnoPnu&&+x.ltnoPnu.slice(11,15)?x.ltnoPnu:addr(x);
 const jobs=[...new Map(items.filter(loc).map(x=>[loc(x),x])).values()].filter(x=>!cache[loc(x)]||Date.now()-cache[loc(x)].at>86400000*14);
 console.log('unique/active/lookups',rows.size,items.length,jobs.length);
 const remote=!process.env.KAKAO_REST_API_KEY;
 const responses=new Map();
 function address(x){
 const p=loc(x),b=+p.slice(-4),lot=(+p.slice(11,15))+(b?'-'+b:'');
 return p.includes(' ')?p:[x.lctnSdnm,x.lctnSggnm,x.lctnEmdNm,p[10]==='1'?'산'+lot:lot].join(' ');
 }
 let failed=false;
 if(remote)for(let i=0;i<jobs.length;i+=25){
 const batch=jobs.slice(i,i+25),token=require('crypto').randomBytes(32).toString('hex');
 await put(base+'job.json.gz',{token,expires:Date.now()+90000,addresses:batch.map(address)});
 const r=await fetch('https://findnow-five.vercel.app/api/redevelopment/market',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(55000)}).catch(()=>null);
 if(!r?.ok){console.log('Address lookup failed',r?.status);failed=true;break}
 const data=await r.json();batch.forEach((x,j)=>responses.set(loc(x),data[j]));
 }

 let cnt=0;
 async function worker(){
 while(jobs.length){
 const x=jobs.pop(),p=loc(x),named=p.includes(' '),b=+p.slice(-4),query=address(x);
 let addresses=responses.get(p);
 if(remote&&!addresses)continue;
 if(!remote){
 const r=await fetch('https://dapi.kakao.com/v2/local/search/address.json?'+new URLSearchParams({query,analyze_type:'exact'}),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(12000)}).catch(()=>null);
 if(!r?.ok){if(r?.status===429||r?.status===401||r?.status===403)throw Error('Address HTTP '+r.status); continue}
 addresses=(await r.json()).documents.map(d=>d.address).filter(Boolean);
 }
 const a=addresses.filter(a=>named?a&&a.address_name.replace(/\s/g,'')===query.replace(/\s/g,''):a&&a.b_code===p.slice(0,10)&&+a.main_address_no===+p.slice(11,15)&&+a.sub_address_no===b&&a.mountain_yn===(p[10]==='1'?'Y':'N'));
 cache[p]={at:Date.now(),...a.length===1?{lat:+a[0].y,lng:+a[0].x}:{}};
 if(++cnt%100===0)fs.writeFileSync(file,JSON.stringify(cache));
 if(!remote)await new Promise(ok=>setTimeout(ok,180));
 }}
 await Promise.all(Array.from({length:4},worker));
 fs.writeFileSync(file,JSON.stringify(cache));
 const byId={},pins=new Set();
 for(const x of items){
 const pt=cache[loc(x)];if(!pt?.lat)continue;
 pins.add(loc(x));
 const ids=new Set();
 for(const [t,inside] of shapes)if(inside(pt))for(const id of [t.uid,t.site,...(t.relatedIds||[])])if(id)ids.add(id);
 for(const id of ids)(byId[id]??=[]).push({name:x.onbidCltrNm,no:x.cltrMngNo,start:x.cltrBidBgngDt,end:x.cltrBidEndDt,price:x.lowstBidPrcIndctCont,method:x.dspsMthodNm});
 }
 const snapshot={full:filters.mdfcnYmdStart?prev.full:Date.now(),at:Date.now(),byId,projects:Object.keys(byId).filter(id=>id.startsWith('project:')).length};
 console.log('pins/projects',pins.size,snapshot.projects);
 fs.writeFileSync(dir+'/result.json',JSON.stringify(snapshot));
 if(process.argv.includes('--publish')){
 if(pins.size<Math.min(100,items.length)||!items.length||!pins.size||!shapes.length)throw Error('Incomplete sync');
 await put(base+'points.json.gz',cache);
 await put(base+'active.json.gz',items);
 await put(base+'current.json.gz',snapshot);
 if(failed)throw Error('Address refresh pending');
 }

}
module.exports={parsePage};
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1});
