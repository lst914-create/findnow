const {APARTMENTS_DATA,APARTMENT_ID_ALIASES}=require('../src/lib/apartments.ts');
const {resolveLawdCode}=require('../src/lib/markerPriceLogic.ts');
const {getR2MarkerPriceIndex,getR2JsonObject,putR2JsonObject}=require('../src/lib/r2TransactionArchive.ts');
const {officialNotices}=require('../src/lib/subscriptionIndex.ts');
const evidence=require('../src/lib/noticeEvidence.json');
const {kstDay}=require('../src/lib/siteAnalytics.ts');
(async()=>{
 const rows=await officialNotices();
 // 청약홈 총 세대수가 주택형 합계보다 많은 것은 공공분양 본청약에서 정상이다 (사전청약 당첨분이 총수에만 들어간다).
 // 공고문으로 확인한 공고와 이런 공공분양은 빼고, 자료가 잘못됐을 수 있는 공고만 남긴다.
 const explained=(n,counted)=>{
  const e=evidence[n.id];
  if(e&&e.total===n.totalUnits&&e.counted===counted)return true;
  return counted>0&&counted<n.totalUnits&&/본청약|공공분양|공공임대|토지임대부|이익공유형/.test(n.name);
 };
 // 위치를 정할 수 없다고 확인한 곳: 지번이 지도에 없고 이름도 일부뿐이다 (2022년 분양권 1건)
 const unplaceable=new Set(['molit-44250-521d8dce87f3c2b3ec628c1e']);
 const differences=[];
 for(const n of rows){
  const counted=n.models?.reduce((s,m)=>s+m.supplyUnits+m.specialSupplyUnits,0);
  if(counted!==n.totalUnits&&!explained(n,counted))differences.push({id:n.id,name:n.name,total:n.totalUnits,counted});
 }
 const groups=new Map(),issues=[],errors=[];
 for(const a of APARTMENTS_DATA){
  if(APARTMENT_ID_ALIASES[a.id])continue;
  const code=resolveLawdCode(a);
  if(!code){issues.push({id:a.id,reason:'no-region'});continue}
  if(!groups.has(code))groups.set(code,[]);
  groups.get(code).push(a);
 }
 const queue=[...groups],stats={day:kstDay(),regions:queue.length,notices:rows.length,differences:differences.length,priced:0,rightsOnly:0,noCoordinates:0,noSale:0,invalid:0,missingIndex:0};
 await Promise.all(Array.from({length:6},async()=>{
  for(let pair;(pair=queue.pop());){
   const [code,apts]=pair;
   try{
    const idx=await getR2MarkerPriceIndex(code);
    if(!idx?.prices)throw Error('missing index');
    if(!idx.complete)errors.push(code+' incomplete');
    for(const a of apts){
     const p=idx.prices[a.id];
     function issue(reason){stats[reason]++;issues.push({code,id:a.id,name:a.name,reason})}
     if(!(a.id in idx.prices))issue('missingIndex');
     if(!p?.sale)issue('noSale');
     else{
      stats.priced++;
      if(p.sale.rightsOnly)stats.rightsOnly++;
      if(!unplaceable.has(a.id)&&!(a.lat>32&&a.lat<40&&a.lng>124&&a.lng<133))issue('noCoordinates');
     }
     for(const t of [p?.sale,p?.jeonse,p?.wolse])if(t&&(!(t.amount>0||t.monthlyRent>0)||!t.dealDate||!(t.areaSqm>0)))issue('invalid');
    }
   }catch{errors.push(code+' read failed')}
  }
 }));
 const last=await getR2JsonObject('quality/latest.json.gz',null);
 if(last&&stats.priced<last.priced*.95)errors.push('price coverage drop');
 if(stats.invalid)errors.push('invalid price rows');
 console.log(stats,errors.length,errors.slice(0,6));
 if(process.argv.includes('--publish')){
  await putR2JsonObject('quality/daily/'+stats.day+'.json.gz',{stats,errors,differences,issues});
  await putR2JsonObject('quality/status.json.gz',{...stats,errors});
  if(!errors.length)await putR2JsonObject('quality/latest.json.gz',stats);
 }
 if(errors.length)process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1});
