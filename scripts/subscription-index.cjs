const {getR2JsonObject:get,putR2JsonObject:put}=require('../src/lib/r2TransactionArchive.ts');
const {normalizeModels,normalizeAptRows,normalizeRemndrRows}=require('../src/lib/applyhome.ts');
const key='subscriptions/official/v1/notices.json.gz';
async function collect(kind,parse,models=false){
 const rows=[];
 let total;
 for(let page=1;page<=50;page++){
  const params=new URLSearchParams({page,perPage:models?1000:300,serviceKey:decodeURIComponent(process.env.DATA_GO_KR_API_KEY)});
  const r=await fetch('https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/get'+kind+(models?'LttotPblancMdl?':'LttotPblancDetail?')+params,{signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error(kind+' HTTP '+r.status);
  const j=await r.json();
  if(!j.data?.length||!j.totalCount||Number(j.page)!==page)throw Error('Invalid '+kind+' page '+page);
  total??=Number(j.totalCount);
  rows.push(...parse(j.data));
  if(rows.length>=total)break;
 }
 if(!total||rows.length!==total)throw Error('Incomplete '+kind);
 console.log(kind,total);
 return rows;
}
(async()=>{
 const rows=[...await collect('APT',normalizeAptRows),...await collect('Remndr',normalizeRemndrRows)];
 const old=await get(key,[]);
 if(!old.length||rows.length<old.length*.95)throw Error('Archive missing or feed dropped over 5%');
 const map=new Map();
 for(const n of [...old,...rows]){
  const id=n.id+'-'+n.pblancNo;
  if(!/^\d+-\d+$/.test(id)||!n.name)throw Error('Invalid notice '+id);
  map.set(id,n);
 }
 if(new Set(rows.map(n=>n.id+'-'+n.pblancNo)).size!==rows.length)throw Error('Duplicate notices');
 const models=new Map();
 for(const kind of ['APT','Remndr']){
  for(const m of await collect(kind,x=>x,true)){
   const id=m.HOUSE_MANAGE_NO+'-'+m.PBLANC_NO;
   if(!map.has(id))continue;
   const list=models.get(id)||[];
   list.push(normalizeModels([m])[0]);
   models.set(id,list);
  }
 }
 console.log('matched model groups',models.size);
 if(!models.size)throw Error('No models matched');
 for(const [id,list] of models)map.get(id).models=list;
 const result=[...map.values()].sort((a,b)=>b.recruitDate.localeCompare(a.recruitDate));
 console.log('notices',result.length,result[0].name,result[0].id,result[0].pblancNo);
 if(process.argv.includes('--publish')){
  for(const n of result){
   if(!n.models?.length||!n.models.some(m=>m.topPriceManwon>0)||!n.receptStartDate||!n.receptEndDate||n.receptStartDate>n.receptEndDate||!n.totalUnits)throw Error('Review notice '+n.id);
  }
  const backup='subscriptions/official/backups/'+Date.now()+'.json.gz';
  // 날마다 달라지는 남은 날짜 표시만 바뀌었으면 백업 사본을 새로 남기지 않는다
  const content=v=>JSON.stringify(v,(k,x)=>['dDayText','status','statusBadgeColor'].includes(k)?undefined:x);
  if(content(old)!==content(result)){
   await put(backup,old);
   if(JSON.stringify(await get(backup,null))!==JSON.stringify(old))throw Error('Backup verification failed');
   await put('subscriptions/official/v1/previous.json.gz',old);
  }
  await put(key,result);
  if(JSON.stringify(await get(key,null))!==JSON.stringify(result)){await put(key,old);throw Error('Readback failed, reverted');}
 }
})().catch(e=>{console.error(e.message);process.exitCode=1});
