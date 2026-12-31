// 매일 정리의 마지막 단계.
// 1) settlePairs: 출처마다 따로 남은 같은 사업을 찾는다. (국토부 목록은 주소가 없고, 표준데이터는 종류가 비어 있어 이름만으로 갈라져 있었다)
// 2) settleStages: 공식 자료가 알려 준 단계 가운데 가장 앞선 것을 사업 단계로 쓴다. (이전에는 받아 두기만 하고 반영하지 않았다)
const {region}=require('./renewal-coverage.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const {normalizeRenewalStage}=require('../src/lib/renewalStage.ts');
const {REDEVELOPMENT_STAGES_ORDER:order}=require('../src/lib/redevelopment.ts');
const {district,norm}=require('./renewal-gap.cjs');
const DONE=order.indexOf('준공');
const rank=s=>{const n=normalizeRenewalStage(s||'');return n.closed?99:n.status?order.indexOf(n.status):-1};
const ended=s=>rank(s)>=DONE&&!/일부|부분/.test(s);
const kind=t=>{const k=renewalType(t.type);return k==='기타'?renewalType(t.name):k};
const small=t=>/가로주택|소규모|자율주택|모아타운/.test(kind(t)+t.name);
const unique=xs=>[...new Set(xs)];
// 이름만으로는 어느 단지인지 알 수 없는 흔한 이름
const common=/^(?:주공|시영|현대|삼성|한신|한양|신동아|우성|대림|럭셔리|경남|쌍용|극동|삼익|동아|진흥|미도|미륭|장미|무지개|개나리|목련|제?일|신흥|중앙|역세권|시장|본동)\d*(?:차|단지)?$/;
// 새 목록이 나올 때까지 갱신되지 않는 자료. 다른 공식 자료와 엇갈리면 이쪽이 옛값이다.
const stale=t=>(t.sources||[]).every(s=>/^(?:national|local-standard-national|footprint|municipal|boundary|notice|corroborated|seoul):/.test(s));

function mainLot(t){
 if(t.sources.some(s=>s.startsWith('busan-maintenance-api:'))&&!t.siteAddressSource)return '';
 const m=String(t.address||t.point?.parcel||'').replace(/\s+/g,' ').match(/([가-힣]+?)(?:본|제?\d+)?동(\d가)?\s?(산?\d+)(?:-\d+)?(?!\d)/);
 return m?m[1]+(m[2]||'')+m[3]:'';
}
function together(a,b){
 if(unique([a.site,b.site].filter(Boolean)).length>1)return false;
 const x=mainLot(a),y=mainLot(b);
 if(x&&y&&x!==y)return false;
 const keys=unique([...a.boundaries,...b.boundaries]);
 if(keys.length>Math.max(a.boundaries.length,b.boundaries.length))return false;
 if(a.point&&b.point&&Math.hypot((a.point.lat-b.point.lat)*111000,(a.point.lng-b.point.lng)*88000)>400)return false;
 for(const [p,q] of [[a,b],[b,a]]){
   if(rank(p.stage)===99&&p.stage)return false;
   // 끝난 사업과 진행 중인 사업이 이름만 같으면, 진행 중이라는 쪽이 옛 목록일 때만 같은 사업으로 본다
   if(ended(p.stage)&&q.stage&&!ended(q.stage)&&(!stale(q)||rank(q.stage)<order.indexOf('조합설립인가')))return false;
 }
 return true;
}
function settlePairs(projects){
 const groups=new Map();
 for(const t of Object.values(projects)){
   if(!t.district||/미확인/.test(t.district)||/존치/.test(t.name))continue;
   const n=norm(t.name),k=kind(t);
   if(n.length<2||!/[가-힣]/.test(n)||k==='기타'&&t.type&&!/^\s*$/.test(t.type)&&!stale(t))continue;
   const key=[region(t.province,t.district),district(t),n].join('|');
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(t);
 }
 const pairs=[];
 for(const [key,list] of groups){
   if(list.length<2)continue;
   const name=key.split('|')[2];
   const kinds=unique(list.map(kind).filter(k=>k!=='기타'));
   for(const k of kinds){
     const clusters=[];
     // 신속통합기획은 사업 종류가 아니라 절차 이름이라, 지번이 같은 재개발·재건축이 하나뿐이면 같은 사업이다
     const main=kinds.filter(x=>x==='재개발'||x==='재건축');
     const lots=new Set(list.filter(t=>kind(t)===k).map(mainLot).filter(Boolean));
     const mine=list.filter(t=>kind(t)===k||kind(t)==='기타'&&kinds.length===1||
       kind(t)==='신속통합기획'&&main.length===1&&main[0]===k&&lots.has(mainLot(t)));
     const fits=(c,t)=>c.every(x=>together(x,t));
     for(const t of mine.filter(mainLot)){
       const c=clusters.find(c=>mainLot(c[0])===mainLot(t)&&fits(c,t));
       if(c)c.push(t);else clusters.push([t]);
     }
     const located=clusters.length;
     const clear=!common.test(name)&&(/\d/.test(name)||name.length>=3);
     if(clear)for(const t of mine.filter(t=>!mainLot(t))){
       // 같은 이름의 사업이 지번이 다른 둘 이상이면 어느 쪽인지 알 수 없으므로 남겨 둔다
       if(located>1)continue;
       const c=clusters.find(c=>fits(c,t));
       if(c)c.push(t);else if(!located)clusters.push([t]);
     }
     for(const c of clusters)for(const t of c.slice(1))pairs.push([c[0].id,t.id]);
   }
 }
 return pairs;
}
// 직접 정리한 구역과 같은 구역의 공식 기록 (src/lib/zoneOfficial.json: 지번·경계·이름으로 사람이 확인한 연결표)
function officialPairs(projects,table=require('../src/lib/zoneOfficial.json')){
 const owner=new Map(),pairs=[];
 for(const t of Object.values(projects))for(const s of t.sources||[])owner.set(s,t.id);
 for(const [site,{sources}] of Object.entries(table)){
   const own=owner.get('site:'+site);
   if(own)for(const id of unique(sources.map(s=>owner.get(s)).filter(Boolean)))if(id!==own)pairs.push([own,id]);
 }
 return pairs;
}
// 소규모 사업은 정보몽땅이 인가 전에도 '조합설립인가'로 적으므로 단계 근거로 쓰지 않는다.
function settleStages(projects,notices={}){
 const changed=[];
 for(const t of Object.values(projects)){
   if(rank(t.stage)===99)continue;
   // 합쳐진 기록이 따로 갖고 있던 단계(국토부 목록 등)도 함께 본다
   const all=[...(t.reports||[]),...(t.sourceRecords||[]).map(r=>({source:'record',stage:r.stage,date:r.date}))];
   const usable=all.filter(r=>r.stage&&!/일부|부분/.test(r.stage)&&rank(r.stage)!==99&&
     r.source!=='local-standard-national'&&!(r.source==='seoulCleanup'&&small(t)&&t.stage));
   const top=usable.sort((a,b)=>rank(b.stage)-rank(a.stage)||(b.date||'').localeCompare(a.date||''))[0]||
     (!t.stage&&all.find(r=>r.stage&&rank(r.stage)!==99));
   // 지금 단계가 앞서 있어도, 날짜가 더 최근인 서울시 기록과 다른 공식 기록이 똑같이 더 이른 단계를 말하면 옛 자료가 틀린 것이다
   const newest=usable.filter(r=>r.source==='seoulPlan'&&r.date&&!/기획|대상지/.test(r.stage)).sort((a,b)=>b.date.localeCompare(a.date))[0];
   const back=!t.site&&newest&&rank(newest.stage)<rank(t.stage)&&newest.date>(t.stageDate||'')&&
     usable.some(r=>r.source!=='seoulPlan'&&r.source!=='record'&&rank(r.stage)===rank(newest.stage))&&
     !usable.some(r=>r.source!=='record'&&rank(r.stage)>rank(newest.stage))&&
     !t.notices.some(k=>(notices[k]?.date||'')>newest.date&&/인가|준공/.test(notices[k].title));
   if(back){
     changed.push({id:t.id,name:t.name,from:t.stage,to:newest.stage,source:'seoulPlan',date:newest.date,back:true});
     t.stage=normalizeRenewalStage(newest.stage).status||newest.stage;t.stageDate=newest.date;t.stageSource='seoulPlan';continue;
   }
   if(!top||rank(top.stage)<=rank(t.stage))continue;
   changed.push({id:t.id,name:t.name,from:t.stage,to:top.stage,source:top.source,date:top.date||''});
   t.stage=normalizeRenewalStage(top.stage).status||top.stage;
   if(top.date)t.stageDate=top.date;else delete t.stageDate;
   t.reportedStage=top.stage;
   t.stageSource=top.source;
 }
 return changed;
}
// 고시로만 알려진 구역의 단계: 인가 고시(변경 인가 포함)가 있으면 그 단계까지는 간 것이다.
// 도시계획 도면에 정비구역으로 그려진 곳은 적어도 구역 지정까지는 된 곳이다. 그 뒤 단계는 확인되지 않았다고 표시한다.
function settleOutlines(projects,notices){
 let count=0;
 for(const t of Object.values(projects)){
   if(t.stage||t.site)continue;
   let best=null;
   for(const n of t.notices.map(k=>notices[k]).filter(Boolean)){
     if(/\d\s*지구/.test(n.title)&&!/\d\s*지구/.test(t.name)||/취소|효력상실|신청|공람|열람|일부|부분|예정/.test(n.title))continue;
     const s=/관리처분\S*\s*(?:변경|\(변경\))?\s*인가/.test(n.title)?'관리처분인가':/(?:공사완료|준공인가|이전고시)/.test(n.title)?'준공':/사업?\s*시행\S*\s*(?:변경|\(변경\))?\s*인가/.test(n.title)?'사업시행인가':'';
     if(s&&(!best||rank(s)>rank(best.stage)||rank(s)===rank(best.stage)&&n.date<best.date))best={stage:s,date:n.date};
   }
   if(best){t.stage=best.stage;t.stageDate=best.date;t.stageSource='notice'}
   else if(t.boundaries.length){t.stage='정비구역지정';t.stageSource='outline'}
   else continue;
   count++;
 }
 return count;
}
// 다른 사이트 이름 목록은 "빠진 사업이 있는지" 보는 점검표다. 같은 시군구에 이름이나 지번이 같은 사업이 있으면 빠진 것이 아니다.
function settleCandidates(candidates,projects){
 const strict=s=>norm(String(s).replace(/^\((?:가|가칭|임시)\)\s*/,'').replace(/\s*인근$/,'')).replace(/[·ㆍ,~]/g,'');
 const lotOf=s=>String(s).normalize('NFKC').replace(/([가-힣]{2,})(?:본|제?\d+(?:[·,]\d)*)동(?=\s*\d)/g,'$1동').match(/([가-힣]+(?:동|리|가))\s*(\d+(?:-\d+)?)(?![\d-]*단지|차)/)?.slice(1).join('')||'';
 const area=s=>String(s||'').replace(/\s/g,'').replace(/시(?=[가-힣]+구$)/,'');
 const index=new Map(),put=(k,id)=>{if(!index.has(k))index.set(k,new Set());index.get(k).add(id)};
 for(const t of Object.values(projects)){
   const ds=[area(t.district)],ward=t.address?.match(/(?:^|\s)([가-힣]+구)\s/)?.[1];
   if(ward&&/시$/.test(t.district))ds.push(area(t.district+ward));
   for(const d of ds){
     const k=region(t.province,t.district)+'|'+d+'|';
     for(const n of [t.name,...(t.aliases||[])]){put(k+strict(n),t.id);if(lotOf(n))put(k+lotOf(n),t.id)}
     const l=lotOf(t.point?.parcel||'')||lotOf(t.address);if(l)put(k+l,t.id);
     if(lotOf(t.address))put(k+lotOf(t.address),t.id);
   }
 }
 let count=0;
 for(const c of Object.values(candidates)){
   if(!['missing','review','ambiguous'].includes(c.status))continue;
   const k=region(c.province,c.district)+'|'+area(c.district)+'|',inner=c.name.match(/\(([^()]{4,})\)$/)?.[1];
   const keys=[strict(c.name),lotOf(c.name),inner&&lotOf(inner)].filter(x=>x&&x.length>1&&/[가-힣]/.test(x));
   const ids=[...new Set(keys.flatMap(x=>[...(index.get(k+x)||[])]))];
   if(!ids.length)continue;
   c.matches=ids;c.alternatives=[];c.status='covered';c.linkMethod='same-name-or-parcel';count++;
 }
 return count;
}
module.exports={settleCandidates,settleOutlines,officialPairs,settlePairs,settleStages,ended,rank};
