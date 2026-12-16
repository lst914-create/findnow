const test=require('node:test');
const assert=require('node:assert/strict');
test('retain parcel identity across renames but separate districts and subnumbers',()=>{
 const {anchor}=require('./renewal-daily.cjs');
 const p={id:'national:a',province:'서울특별시',district:'서초구',type:'재개발',name:'가칭',address:'방배동 922-1'};
 assert(anchor(p));
 assert.equal(anchor(p),anchor({...p,name:'변경',id:'national:b'}));
 assert.notEqual(anchor(p),anchor({...p,address:'방배동 922'}));
 assert.notEqual(anchor(p),anchor({...p,district:'강남구'}));
 assert.equal(anchor({...p,address:'방배동 922 일대'}),undefined);
});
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
test('renames are dated once per source and do not mutate earlier snapshots',()=>{
 const {track}=require('./renewal-identity.cjs');
 const t={},past=[{source:'a',name:'가칭',day:'2026-01-01'}];
 track(t,'a','정식명','2026-02-01',past);
 track(t,'a','정식명','2026-03-01',past);
 assert.equal(past.length,1);
 assert.deepEqual(t.nameHistory.map(x=>x.name),['가칭','정식명']);
});
test('district changes keep an exact parcel ID and reject a different subnumber',()=>{
 const {restoreIds}=require('./renewal-identity.cjs');
 const id='incheon-maintenance-monthly:A',p={id,name:'송월',type:'재개발',province:'인천광역시',address:'송월동 12-16'};
 const archive={old:{...p,id:'old',boundaries:[],sources:['incheon-maintenance-monthly:B']}};
 const ids={};
 restoreIds([{...p,address:'송월동 12-17'}],{},ids,archive,{});
 assert.equal(ids[id],undefined);
 restoreIds([p],{},ids,archive,{});
 assert.equal(ids[id],'old');
});
