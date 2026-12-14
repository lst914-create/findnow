// node --import tsx scripts/test-floor-plans.cjs
const {NextRequest}=require('next/server');
const sharp=require('sharp');
const assert=require('node:assert/strict');
const store=new Map();
let admin=false;
function mock(name,exports){
 const id=require.resolve('../src/lib/'+name+'.ts');
 require.cache[id]={id,filename:id,loaded:true,exports};
}
mock('adminAuth',{isAdminRequest:async()=>admin});
mock('apartments',{getCanonicalApartmentId:id=>id==='old'?'a':id,APARTMENTS_DATA:[{id:'a'},{id:'b'}]});
mock('r2TransactionArchive',{
 getR2JsonObject:async(k,d)=>store.get(k)??d,
 putR2JsonObject:async(k,v)=>store.set(k,v),
 getR2GzippedSourceFile:async k=>store.get(k),
 putR2GzippedSourceFile:async(k,v)=>store.set(k,v)
});
const {GET,POST}=require('../src/app/api/floor-plans/route.ts');
const url='http://localhost/api/floor-plans?aptId=';
const get=id=>GET(new NextRequest(url+id));
const post=body=>POST(new NextRequest(url+'old',{method:'POST',body}));
(async()=>{
 const data=new FormData();
 assert.equal((await post(data)).status,401);
 admin=true;
 data.set('area','84.95');data.set('type','84a');data.set('source','test');
 const png=await sharp({create:{width:2500,height:100,channels:3,background:'white'}}).png().toBuffer();
 data.set('file',new File([png],'plan.png',{type:'image/png'}));
 assert.equal((await post(data)).status,400);
 data.set('permission','on');
 assert.equal((await post(data)).status,200);
 const [p]=await (await get('a')).json();
 assert.equal(p.type,'84A');
 const path='a&image='+p.image;
 const meta=await sharp(Buffer.from(await (await get(path)).arrayBuffer())).metadata();
 assert.equal(meta.format,'webp');assert.equal(meta.width,2400);
 assert.deepEqual(await (await get('b')).json(),[]);
 data.set('remove',p.image);data.set('type',p.type);
 assert.equal((await post(data)).status,200);
 assert.equal((await get(path)).status,404);
 console.log('Floor plan checks passed');
})();
