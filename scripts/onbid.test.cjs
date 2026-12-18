const test=require('node:test');
const assert=require('node:assert/strict');
const {parsePage}=require('./onbid.cjs');
test('Onbid returns zero changes in either response envelope',()=>{
 for(const envelope of ['header','result']){
  const j={[envelope]:{resultCode:'03',resultMsg:'NODATA_ERROR'}};
  assert.deepEqual(parsePage(j,1).items.item,[]);
  assert.equal(parsePage(j,2),null);
 }
});
test('invalid payloads and permission errors cannot clear the snapshot',()=>{
 for(const j of [null,{result:{resultCode:'11'}},{header:{resultCode:'00'}},{header:{resultCode:'00'},body:{totalCount:3,pageNo:1,numOfRows:500,items:{item:[]}}}])assert.equal(parsePage(j,1),null);
});
