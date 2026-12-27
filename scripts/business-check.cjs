const assert=require('node:assert/strict');
const {koreaToday,computeStatusAndDDay,normalizeModels,supplyNote}=require('../src/lib/applyhome.ts');
const original=Date.now;
try{
 for(const tz of ['Asia/Seoul','UTC','America/Los_Angeles']){
  process.env.TZ=tz;
  for(const [time,status] of [['2026-12-31T14:59:59Z','접수예정'],['2026-12-31T15:00:00Z','청약접수중'],['2027-01-01T15:00:00Z','마감/발표대기']]){
   Date.now=()=>Date.parse(time);
   assert.equal(computeStatusAndDDay('2027-01-01','2027-01-01','2027-01-03').status,status);
   assert.ok(koreaToday().getHours()===0);
  }
 }
}finally{Date.now=original}
const models=normalizeModels([{HOUSE_TY:'084.9000A',SUPLY_AR:'112',SUPLY_HSHLDCO:3,SPSPLY_HSHLDCO:14,LTTOT_TOP_AMOUNT:'55,000'}]);
assert.equal(models[0].pyeong,34);
assert.equal(models[0].topPriceManwon,55000);
assert.equal(supplyNote(17,models),'');
assert.match(supplyNote(30,models),/17세대/);
console.log('KST, notice totals, models OK');
const {acquisition,firstSource}=require('../src/lib/acquisition.ts');
require('node:assert/strict').equal(firstSource('https://m.search.naver.com/?q=abc'),'naver');
require('node:assert/strict').equal(firstSource('https://www.google.com.example.com/'),'other');
require('node:assert/strict').equal(acquisition('https://www.google.com'),'unattributed');
