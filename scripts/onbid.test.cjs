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

const {collect,health}=require('./onbid-pages.cjs');
function harness(){
 const store=new Map(),calls=[],delays=[];
 const opts={
  filters:{},previous:1,now:()=>1000,
  get:async k=>store.get(k),put:async(k,v)=>store.set(k,structuredClone(v)),
  wait:async ms=>delays.push(ms),
  request:async(flag,i,size)=>{
   calls.push(flag+i);
   if(opts.fail?.(flag,i))return {ok:false,status:opts.status||504};
   const totalCount=flag==='N'?401:1;
   const item=Array.from({length:Math.min(size,totalCount-size*(i-1))},(_,j)=>({cltrMngNo:flag+i+'-'+j,pbctCdtnNo:1}));
   return {ok:true,json:async()=>({header:{resultCode:'00'},body:{totalCount,numOfRows:size,pageNo:i,items:{item}}})};
  }
 };
 return {opts,calls,store,delays};
}
test('504 saves later pages and resumes only missing and unvisited pages',async()=>{
 const {opts,calls,store,delays}=harness();
 opts.fail=(f,i)=>i===2;
 await assert.rejects(collect(opts),/Incomplete N2/);
 assert.deepEqual(store.get('progress').pending,['N2']);
 assert.ok(store.has('N3'));
 assert.deepEqual(delays,[2000,4000,2000,4000]);
 calls.length=0;opts.fail=null;
 assert.equal((await collect(opts)).rows.size,402);
 assert.deepEqual(calls,['N2','Y1']);
 assert.deepEqual(store.get('progress').pending,[]);
});
test('rate limit stops immediately, new snapshot invalidates old checkpoint',async()=>{
 const {opts,calls}=harness();
 opts.status=429;opts.fail=(f,i)=>i===2;
 await assert.rejects(collect(opts),/429/);
 assert.deepEqual(calls,['N1','N2']);
 opts.previous++;opts.fail=null;calls.length=0;
 await collect(opts);
 assert.deepEqual(calls,['N1','N2','N3','Y1']);
});
test('short pages never replace a complete page',()=>{
 assert.equal(parsePage({header:{resultCode:'00'},body:{pageNo:1,totalCount:2,numOfRows:200,items:{item:[{cltrMngNo:'A',pbctCdtnNo:1}]}}},1),null);
});
test('allow daily collection plus six hours of scheduling delay',()=>{
 assert.equal(health(1,1,1000).level,'warning');
 assert.equal(health(1,3,1000).level,'error');
 const {openBids}=require('../src/lib/onbid.ts');
 for(const hours of [24,29,30,31]){
   const at=Date.now()-hours*3600000;
   assert.equal(health(at,1).stale,hours>=30);
   assert.equal(openBids({at,byId:{}},'test')===null,hours>=30);
 }
});
test('missing addresses and storage failures leave previous index and active rows intact',async()=>{
 const {publishSnapshot}=require('./onbid.cjs');
 const prev={activeKey:'redevelopment/onbid/v1/active-a.json.gz',projects:1};
 const args={prev,snapshot:{at:Date.now(),projects:1},items:[{}],pins:new Set(['p']),shapes:[{}],cache:{},failed:true};
 const writes=[];
 const store=async k=>{if(k.endsWith('current.json.gz'))throw Error('storage');writes.push(k)};
 await assert.rejects(publishSnapshot(args,store),/Incomplete/);
 assert.equal(writes.length,0);
 args.failed=false;
 await assert.rejects(publishSnapshot(args,store),/storage/);
 assert(!writes.includes(prev.activeKey));
 assert(writes[1].endsWith('active-b.json.gz'));
});
