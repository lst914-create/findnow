const {renewalType}=require('../src/lib/renewalTypes.ts');
const types={273:'재개발',274:'재건축',424:'가로주택정비',275:'소규모재건축'};
function label(s){
 return s.normalize('NFKC').replace(/[\s·ㆍ]/g,'').replace(/(?:(?:소규모재건축|가로주택정비|재개발|재건축)(?:정비)?(?:사업)?(?:조합)?)+$/,'').replace(/(?:정비)?구역$/,'');
}
function applyBusan({projects,ids,add,old,rows,day}){
 const ledger={...old.busanSites};
 for(const [code,r] of Object.entries(rows)){
   if(!/^BARA_\d+$/.test(code)||r.code!==code||!r.name||!types[r.no]||!r.district)continue;
   ledger[code]={...r,address:r.address||((ledger[code]?.name===r.name&&ledger[code]?.district===r.district)?ledger[code].address:''),checked:day};
 }
 const candidates=Object.values(projects).filter(p=>p.province?.startsWith('부산'));
 const index=new Map();
 for(const p of candidates)for(const a of p.aliases){
   const k=renewalType(p.type)+'|'+label(a);
   if(!index.has(k))index.set(k,new Set());
   index.get(k).add(p);
 }
 const byName=s=>types[s.no]+'|'+label(s.name);
 const groups=Object.groupBy(Object.values(ledger),byName);
 for(const s of Object.values(ledger)){
   if(/테스트/.test(s.name))continue;
   const source='busanSite:'+s.code;
   const hits=[...(index.get(byName(s))||[])].filter(p=>
    (p.district===s.district||p.sources.some(x=>x.startsWith('busan-maintenance-api:'))&&groups[byName(s)].length===1));
   const preferred=hits.filter(t=>t.sources.some(x=>x.startsWith('busan-maintenance-api:')));
   const chosen=preferred.length===1?preferred[0]:hits.length===1?hits[0]:null;
   if(!ids[source]&&!chosen&&hits.length)continue;
   if(chosen?.sources.some(k=>k.startsWith('busanSite:')&&k!==source))continue;
   const t=add(source,{...s,type:types[s.no],province:'부산광역시'},chosen?.id);
   if(t.sources.filter(k=>k.startsWith('busanSite:')).length>1)continue;
   if(s.address&&(t.sources.length===1||!t.address||t.sources.some(k=>k.startsWith('busan-maintenance-api:')))){
     t.address=s.address;t.district=s.district;t.siteAddressSource=source;
   }
   if(s.stage&&!/해제|취소|폐지/.test(t.stage))t.stage=s.stage;
   (t.reports??=[]).push({source:'busanSite',name:s.name,stage:s.stage,link:'https://dynamice.busan.go.kr/home/'+s.code+'/main.do'});
 }
 return ledger;
}
module.exports={applyBusan};
