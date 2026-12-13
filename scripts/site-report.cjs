const fs=require('fs');
const {sites}=require('./site-census.cjs');
const db=require('../.tools/db-visible.json'),prices=require('../.tools/db-prices.json');
const map=new Map(sites.filter(t=>t.lat&&t.lng).map(t=>[t.id,t]));
const mapped=Object.entries(prices).filter(([id,p])=>p.sale&&map.has(id));
console.log({catalog:sites.length,located:map.size,priced:mapped.length,rightsOnly:mapped.filter(([,p])=>p.sale.rightsOnly).length});
const report=[['구분','원문 식별 조합','거래 건수','상태','가격 연결 ID']];
for(const k of ['sale','right']){
 const groups=require('../.tools/official-'+k+'.json');
 const stats={};
 for(const t of groups){
  const ids=Object.entries(db[t.key]?.visible||{}).filter(([,n])=>n[k]>0).map(([id])=>id);
  const linked=ids.filter(id=>map.has(id)&&prices[id]?.sale);
  const state=linked.length?'가격 연결':!ids.length?'조회 미연결':ids.some(id=>map.has(id))?'가격 없음':'좌표 미확인';
  stats[state]=(stats[state]||0)+1;
  report.push([k==='sale'?'매매':'권리',t.key,t[k],state,(linked.length?linked:ids).join(';')]);
 }
 console.log(k,stats);
}
fs.writeFileSync('.tools/site-result.csv','\uFEFF'+report.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n'));
