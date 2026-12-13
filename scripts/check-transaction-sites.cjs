// node --import tsx scripts/check-transaction-sites.cjs [--rtms]
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {gunzipSync}=require('node:zlib');
const {APARTMENTS_DATA,getCanonicalApartmentId:canonical,getApartmentIdsForCanonicalId:archives}=require('../src/lib/apartments.ts');
const sources=require('../src/lib/molit-source-apartments.json');
const old=require('../src/lib/apartment-id-aliases.json');
const ledger=require('../src/lib/transaction-sites.json');
const byId=new Map(APARTMENTS_DATA.map(a=>[a.id,a]));
const compact=s=>String(s||'').replace(/\s/g,'');
const key=(code,dong,lot,name)=>[code,compact(dong),lot,compact(name)].join('/');
const addresses=new Map(),sales=new Set();
const rows=[];
for(const s of sources){
 if(old[s.id])continue;
 const id=canonical(s.id),t=byId.get(id);
 assert(t,'No destination for '+s.id);
 assert(archives(id).includes(s.id));
 const status=ledger.points[s.id]?'신규 지도 ID':ledger.matches[s.id]?'대표 ID 연결':'주소 추가 확인';
 if(ledger.points[s.id]||ledger.matches[s.id]){
  assert(t.lat>33&&t.lat<39&&t.lng>124&&t.lng<132,id);
  assert.equal(canonical(id),id);
 }
 const k=key(s.sgg_cd,s.district,s.jibun,s.name);
 if(!addresses.has(k))addresses.set(k,new Set());
 addresses.get(k).add(id);
 rows.push([s.id,s.name,s.region,s.district,s.jibun,status,id,t.lat,t.lng]);
}
if(process.argv.includes('--rtms')){
 for(const f of fs.readdirSync('.tools/rtms').filter(f=>/^\d{5}-\d{6}\.gz$/.test(f))){
  const xml=gunzipSync(fs.readFileSync('.tools/rtms/'+f)).toString();
  for(const item of xml.match(/<item>[\s\S]*?<\/item>/g)||[]){
   const g=k=>(item.match(new RegExp('<'+k+'>(.*?)</'+k+'>'))?.[1]||'').trim();
   const ids=addresses.get(key(f.slice(0,5),g('umdNm'),g('jibun'),g('aptNm')));
   if(ids?.size===1&&!g('cdealDay')&&g('cdealType')!=='O'&&Number(g('dealAmount').replaceAll(',',''))>0)sales.add([...ids][0]);
  }
 }
}
const linked=new Set(rows.filter(r=>r[7]&&r[8]).map(r=>r[6]));
console.log({sources:rows.length,sites:Object.keys(ledger.points).length,merged:Object.keys(ledger.matches).length,
 distinct:linked.size,missing:rows.filter(r=>!r[7]).length,
 verifiedInLocalSales:[...linked].filter(id=>sales.has(id)).length});
const report=rows.map(r=>[...r,sales.has(r[6])?'대표 ID의 매매 원문 확인':'미확인',r[7]?'https://findnow-five.vercel.app/apt/'+r[6]:'']);
report.unshift(['원본 ID','거래명','지역','법정동','지번','처리 결과','대표 ID','위도','경도','보관 매매 222개 지역 대조','상세 주소']);
fs.writeFileSync('.tools/site-audit.csv','\ufeff'+report.map(row=>row.map(x=>'"'+String(x??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n'));
