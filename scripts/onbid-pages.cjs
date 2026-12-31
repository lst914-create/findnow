const SIZE=200;
const key=x=>[x.cltrMngNo,x.pbctCdtnNo,x.pbctNo].join('/');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function parsePage(j,i){
 const code=j?.header?.resultCode??j?.result?.resultCode;
 const b=j?.body;
 if(i===1&&(code==='03'||(code==='00'&&String(b?.totalCount)==='0'))&&!b?.items?.item?.length)
   return {pageNo:i,totalCount:0,numOfRows:SIZE,items:{item:[]}};
 const total=Number(b?.totalCount),list=b?.items?.item;
 if(code!=='00'||Number(b?.pageNo)!==i||!Number.isSafeInteger(total)||total<=0||Number(b.numOfRows)!==SIZE)return null;
 if(!Array.isArray(list)||list.length!==Math.min(SIZE,total-(i-1)*SIZE)||list.some(x=>!x?.cltrMngNo||!x.pbctCdtnNo))return null;
 return {...b,totalCount:total,numOfRows:SIZE};
}
async function collect({get,put,filters,previous,request,wait=sleep,now=Date.now}){
 const scope=JSON.stringify([SIZE,previous,filters]);
 const state=await get('progress',null);
 const started=now();
 const resume=state?.scope===scope&&started-state.started<3*3600000;
 const generation=resume?state.started:started;
 const pending=new Set(resume?state.pending:[]);
 const save=()=>put('progress',{scope,started:generation,pending:[...pending]});
 await save();
 const rows=new Map();
 for(const flag of ['N','Y']){
   let total, end=1;
   const gaps=[];
   async function load(i,attempts){
     const id=flag+i;
     pending.add(id);
     let reason='Invalid response';
     for(let n=0;n<attempts;n++){
       if(now()-started>=24*60000){await save();throw Error('Resume required '+id)}
       if(n)await wait(2000*2**(n-1));
       let r,j;
       try{
         r=await request(flag,i,SIZE);
         if(r.ok)j=await r.json();
       }catch(e){reason=e.name}
       if([401,403,429].includes(r?.status)){
         await save();throw Error('HTTP '+r.status+' '+id);
       }
       const page=parsePage(j,i);
       if(page){
         if(total!==undefined&&total!==page.totalCount){
           await put('progress',null);
           throw Error('Count changed '+id);
         }
         await put(id,{generation,page});
         pending.delete(id);
         return page;
       }
       if(r)reason='HTTP '+r.status+' code '+(j?.header?.resultCode??j?.result?.resultCode??'-');
       console.warn('Onbid',id,n+1,reason);
     }
     await save();
   }
   function accept(page){
     for(const item of page.items.item){
       if(rows.has(key(item))){
         throw Error('Duplicate item '+flag+page.pageNo);
       }
       rows.set(key(item),item);
     }
   }
   try{
     for(let i=1;i<=end;i++){
       const id=flag+i;
       const stored=resume?await get(id,null):null;
       const cached=stored?.generation===generation?parsePage({header:{resultCode:'00'},body:stored.page},i):null;
       const page=cached&&(!total||cached.totalCount===total)?cached:await load(i,i===1?4:2);
       if(!page){
         if(i===1||gaps.length>=4)throw Error('Incomplete '+id);
         gaps.push(i);continue;
       }
       pending.delete(id);
       if(i===1){
         total=page.totalCount;
         if(!total&&!filters.mdfcnYmdStart){await put('progress',null);throw Error('Empty full '+flag)}
         end=Math.ceil(total/SIZE);
       }
       accept(page);
     }
     for(const i of gaps){
       await wait(4000);
       const page=await load(i,3);
       if(!page)throw Error('Incomplete '+flag+i);
       accept(page);
     }
   }catch(e){
     if(e.message.startsWith('Duplicate item'))await put('progress',null);
     throw e;
   }
 }
 await save();
 return {rows,generation};
}
function health(lastSuccess,failures,now=Date.now()){
 const age=lastSuccess?Math.floor((now-lastSuccess)/60000):null;
 const stale=age===null||age>=30*60;
 return {lastSuccess,failures,ageMinutes:age,stale,level:failures>=3||stale?'error':failures?'warning':'ok'};
}
module.exports={collect,parsePage,key,health};
