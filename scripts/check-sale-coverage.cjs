const fs=require('fs');
const {getTransactionCoverageFromR2,getUnmatchedTransactionsFromR2}=require('../src/lib/r2TransactionArchive.ts');
const {getDateWindow}=require('../src/lib/markerPriceLogic.ts');
const {months,years}=getDateWindow(60);
const codes=[...new Set(JSON.parse(fs.readFileSync(process.argv[2])).map(x=>x.code))];
let missing=0,unmatched=0,errors=0;
async function worker(){
 while(codes.length){
  const code=codes.pop();
  try{
   const coverage=await getTransactionCoverageFromR2(code);
   const gaps=months.filter(m=>{const e=coverage[m]?.['매매'];return !e?.completed_at||e.total_count!==e.stored_count});
   const rows=(await Promise.all(years.map(y=>getUnmatchedTransactionsFromR2(code,String(y))))).flat().filter(r=>r.trade_type==='매매'&&!r.is_canceled&&r.price>0);
   missing+=gaps.length;unmatched+=rows.length;
   fs.appendFileSync(process.argv[3],JSON.stringify({code,gaps,rows})+'\n');
  }catch{errors++;console.log(code)}
 }
}
Promise.all(Array.from({length:3},worker)).then(()=>console.log({missing,unmatched,errors}));
