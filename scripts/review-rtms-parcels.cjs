// node --import tsx scripts/review-rtms-parcels.cjs remaining.jsonl cache-dir [--watch]
const fs = require('node:fs');
const {gunzipSync} = require('node:zlib');
const {normalizeJibun, getDateWindow} = require('../src/lib/markerPriceLogic.ts');
const {equivalentTransactionDong} = require('../src/lib/transactionDong.ts');
const [input, dir, mode] = process.argv.slice(2);
const targets = fs.readFileSync(input,'utf8').trim().split('\n').map(JSON.parse);
const parcels = new Map(), codes = new Set();
for(const t of targets){
  codes.add(t.code);
  for(const [dong,lot] of t.ps){
    const key = t.code+'-'+normalizeJibun(lot);
    if(!parcels.has(key)) parcels.set(key,[]);
    parcels.get(key).push({dong,id:t.id});
  }
}
const pending = new Set(getDateWindow(60).months.flatMap(m=>[...codes].map(c=>c+'-'+m+'.gz')));
const candidates = new Map();
let idle = 0;
function scan(){
  const before = pending.size;
  for(const file of fs.readdirSync(dir)){
    if(!pending.has(file)) continue;
    const xml = gunzipSync(fs.readFileSync(dir+'/'+file)).toString();
    for(const item of xml.match(/<item>[\s\S]*?<\/item>/g)||[]){
      const field = k=>(item.match(new RegExp('<'+k+'>(.*?)</'+k+'>'))?.[1]||'').trim();
      const code = field('sggCd'), lot = normalizeJibun(field('jibun'));
      if(!lot || lot==='0'||code!==file.slice(0,5)) continue;
      const possible = parcels.get(code+'-'+lot);
      if(!possible || field('cdealDay') || field('cdealType')==='O') continue;
      const dong = field('umdNm'), name = field('aptNm'), year = field('buildYear');
      const price = Number(field('dealAmount').replaceAll(',',''));
      if(!(price>0)) continue;
      for(const id of new Set(possible.filter(p=>equivalentTransactionDong(p.dong,dong)).map(p=>p.id))){
        const key = JSON.stringify([id,code,dong,lot,name,year]);
        const c = candidates.get(key)||{id,code,dong,lot,name,year,count:0};
        c.count++;
        candidates.set(key,c);
      }
    }
    pending.delete(file);
  }
  idle = before===pending.size ? idle+1 : 0;
  const rows = [...candidates.values()];
  const status = {pending:pending.size,targets:targets.length,parcelHits:new Set(rows.map(r=>r.id)).size};
  fs.writeFileSync(dir+'/review.json',JSON.stringify({...status,rows}));
  if(mode==='--watch' && pending.size && idle<12) setTimeout(scan,10000);
  else console.log(status);
}
scan();
