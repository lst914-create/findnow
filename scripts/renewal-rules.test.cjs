const test=require('node:test');
const assert=require('node:assert/strict');
const {nameHit,status,address,clean}=require('./renewal-daily.cjs');
test('numbered zones remain distinct',()=>{
 assert(nameHit('장위제10구역 재개발사업','장위10구역'));
 assert(!nameHit('장위제10구역 재개발사업','장위1구역'));
 assert(!nameHit('신장위1구역 재개발사업','장위1구역'));
 assert.notEqual(clean('덕소5A구역'),clean('덕소5B구역'));
});
test('requests and amendments do not confirm a new stage',()=>{
 assert.equal(status('신림동 동의서 번호부여 요청'),null);
 assert.equal(status('정비구역 지정 공람'),null);
 assert.equal(status('부평2구역 관리처분계획 변경인가'),null);
 assert.equal(status('부평2구역 재개발사업 준공인가 및 공사완료 고시'),'준공');
 assert.equal(status('장위1구역 정비구역 해제 고시'),'해제');
});
test('include issuing district and preserve parcel subnumbers',()=>{
 assert.equal(address({title:'사업 공고(신림동 633-1번지)',issuer:'서울특별시 관악구 주택과'}),'서울특별시 관악구 신림동 633-1');
 assert.equal(address({title:'신림동 633번지',issuer:'서울특별시'}),undefined);
});
