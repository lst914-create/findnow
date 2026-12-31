// 위치가 없던 사업의 대표 지번. 공식 주소나 사업 이름에 적힌 지번이 카카오 주소와 정확히 같거나,
// 같은 시군구에 그 이름의 단지가 하나뿐일 때만 쓴다. 동 한가운데 같은 어림 위치는 넣지 않는다.
// node --env-file=.env.local --import tsx scripts/renewal-places.cjs --collect <원장.json>
const fs=require('node:fs'),path=require('node:path');
const {region}=require('./renewal-coverage.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const file=path.join(__dirname,'renewal-places.json');
const squash=s=>String(s||'').normalize('NFKC').replace(/\s/g,'');
const area=s=>squash(s).replace(/시(?=[가-힣]+구$)/,'');
const LOT=/([가-힣]+?(?:동\d가|\d가|동|리|가))\s*(산?)\s*(\d+)(?:-(\d+))?(?:번지)?/;
function lots(t){
 const office=t.sources.some(s=>s.startsWith('busan-maintenance-api:'))&&!t.siteAddressSource;
 const clean=s=>String(s||'').normalize('NFKC').replace(/([가-힣])통(?=\s*\d)/,'$1동').replace(/([가-힣]{2,})(?:본|제?[1-9](?:[·,]\d)*)동(?=\s*산?\d)/g,'$1동');
 const out=[];
 for(const [s,basis] of [[office?'':t.address,'주소'],[t.name,'이름의 지번']]){
   const m=clean(s).match(LOT);
   // "문화동6"의 6은 지번이 아니라 구역 번호다
   if(m&&(basis==='주소'||(m[4]||+m[3]>=20||/번지/.test(m[0]))&&!/[·ㆍ][가-힣]+동/.test(s)))out.push({dong:m[1],mountain:Boolean(m[2]),main:m[3],sub:m[4]||'',basis});
 }
 return out;
}
function apartmentIndex(){
 const m=new Map();
 for(const a of require('../src/lib/apartments-master.json')){
   if(!a.region||!(a.lat>32&&a.lng>124))continue;
   const [p,...d]=a.region.split(' ');
   const stem=aptKey(a.name);
   for(const k of new Set([stem,squash(a.district).replace(/동$/,'')+stem])){
     const key=[region(p,d.join('')),area(d.join('')),k].join('|');
     if(!m.has(key))m.set(key,new Set());m.get(key).add(a);
   }
 }
 return m;
}
const aptKey=s=>squash(s).replace(/\(.*?\)/g,'').replace(/아파트/g,'').replace(/(\d+)(?:[,~·]\d+)+(?=차|단지|$)/,'$1').replace(/제(?=\d)/g,'');
function byApartment(t,index){
 if(!/재건축/.test(renewalType(t.type))||t.address)return null;
 const inner=t.name.match(/\(([가-힣0-9,·]{3,})\)/)?.[1];
 for(const raw of [t.name,inner].filter(Boolean)){
   const k=aptKey(raw);
   if(k.length<4||/구역|일대|일원|지구/.test(k))continue;
   const hits=[...(index.get([region(t.province,t.district),area(t.district),k].join('|'))||[])];
   if(hits.length===1&&hits[0].built_year&&hits[0].built_year<=2003)return hits[0];
 }
 return null;
}
async function geocode(t,l){
 const q=[t.province,t.district.replace(/^(고양|수원|용인|안양|성남|안산|부천|화성|청주|전주|천안|포항|창원)시?(?=[가-힣]+구$)/,'$1시 '),l.dong,(l.mountain?'산 ':'')+l.main+(l.sub?'-'+l.sub:'')].join(' ');
 const r=await fetch('https://dapi.kakao.com/v2/local/search/address.json?'+new URLSearchParams({query:q,analyze_type:'exact'}),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('Kakao '+r.status);
 const hits=(await r.json()).documents.map(d=>d.address).filter(a=>a&&region(a.region_1depth_name)===region(t.province,t.district)&&
   (area(a.region_2depth_name)===area(t.district)||area(a.region_2depth_name).startsWith(area(t.district)))&&
   a.region_3depth_name.split(' ').at(-1)===l.dong&&a.main_address_no===l.main&&(a.sub_address_no||'')===l.sub&&(a.mountain_yn==='Y')===l.mountain);
 if(new Set(hits.map(a=>a.address_name)).size!==1)return null;
 const a=hits[0];
 return {lat:+a.y,lng:+a.x,code:a.b_code,parcel:a.address_name};
}
// 카카오 지도에 등록된 재건축 단지, 또는 그 구역에 지어질 아파트("(예정)"). 조합 사무실은 위치 근거로 쓰지 않는다.
async function byPlace(t){
 const names=[t.name,t.name.match(/\(([가-힣0-9,·]{3,})\)/)?.[1]].filter(Boolean).map(aptKey).filter(k=>k.length>=4);
 for(const k of names){
   const r=await fetch('https://dapi.kakao.com/v2/local/search/keyword.json?'+new URLSearchParams({query:t.district+' '+k,size:'10'}),{headers:{Authorization:'KakaoAK '+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error('Kakao '+r.status);
   const hits=(await r.json()).documents.filter(p=>{
     const [a,b,c]=p.address_name.split(' '),n=squash(p.place_name).replace(/아파트/g,'');
     if(!/주거시설 > 아파트$/.test(p.category_name.trim())||region(a)!==region(t.province,t.district)||![area(b),area(b+c)].includes(area(t.district)))return false;
     return /\(예정\)/.test(n)?/\d|나래/.test(k)&&n.replace(/제(?=\d)/g,'').startsWith(k.replace(/구역$/,'')+'구역'):/재건축/.test(renewalType(t.type))&&n===k;
   });
   if(new Set(hits.map(p=>p.address_name)).size===1){const p=hits[0];return {lat:+p.y,lng:+p.x,code:'',parcel:p.address_name}}
   await new Promise(r=>setTimeout(r,150));
 }
 return null;
}
async function collect(projects){
 const rows=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{},index=apartmentIndex(),queue=[];
 const ended=require('./renewal-settle.cjs').ended;
 for(const t of Object.values(projects)){
   if(rows[t.id]||t.point||t.boundaries.length||ended(t.stage)||/해제|취소/.test(t.stage)||!t.district||/미확인/.test(t.district))continue;
   const found=lots(t);
   if(found.length)queue.push([t,found]);
   else{const a=byApartment(t,index);if(!a)queue.push([t,[]]);else rows[t.id]={name:t.name,basis:'단지 이름',lat:a.lat,lng:a.lng,code:a.bjd_code||'',parcel:a.jibun_address||a.name}}
 }
 console.log('단지 이름으로 찾음',Object.values(rows).filter(r=>r.basis==='단지 이름').length,'주소 확인할 것',queue.length);
 let errors=0;const failed=[];
 await Promise.all([0,1,2,3].map(async()=>{while(queue.length&&errors<6){
   const [t,found]=queue.shift();let hit;
   try{for(const l of found){const p=await geocode(t,l);if(p){hit={name:t.name,basis:l.basis,...p};break}await new Promise(r=>setTimeout(r,150))}if(!hit&&!t.address){const p=await byPlace(t);if(p)hit={name:t.name,basis:'지도에 등록된 단지',...p}}}catch(e){errors++;console.log(e.message);continue}
   if(hit)rows[t.id]=hit;else failed.push(t.district+' '+t.name+' / '+t.address);
   await new Promise(r=>setTimeout(r,200));
 }}));
 fs.writeFileSync(file,JSON.stringify(Object.fromEntries(Object.entries(rows).sort(([a],[b])=>a.localeCompare(b))),null,1)+'\n');
 console.log('저장',Object.keys(rows).length,'오류',errors,'못 찾음',failed.length,'\n'+failed.slice(0,40).join('\n'));
}
function apply(projects,view,notices,rows=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{}){
 let count=0;const shown=new Set(view.markers.map(m=>m.id));
 for(const [id,r] of Object.entries(rows)){
   const t=projects[id];
   if(!t||t.point||t.boundaries.length||t.name!==r.name)continue;
   t.point={lat:r.lat,lng:r.lng,code:r.code,parcel:r.parcel};t.spatialEvidence='verified-parcel';
   if(!shown.has(id)&&t.notices.length)view.markers.push({id,name:t.name,type:t.type,stage:t.stage,point:t.point,latest:notices[t.notices[0]]});
   count++;
 }
 return count;
}
module.exports={apply,collect,lots,byApartment};
if(require.main===module&&process.argv.includes('--collect'))collect(JSON.parse(fs.readFileSync(process.argv.at(-1))).projects).catch(e=>{console.error(e.message);process.exitCode=1});
