import {NextRequest} from 'next/server';
import {isTestViewer} from '@/lib/memberSession';
import {renewalView} from '@/lib/renewalView';
import {renewalListings} from '@/lib/renewalListings';
import {base,onbid,openBids} from '@/lib/onbid';
import {getR2JsonObject as get,putR2JsonObject as put} from '@/lib/r2TransactionArchive';
type Job={token:string;expires:number;addresses:string[]};
export async function POST(req:Request){
 const auth=req.headers.get('authorization');
 if(!auth||!/^Bearer [a-f0-9]{64}$/.test(auth))return new Response(null,{status:403});
 const job=await get<Job|null>(base+'job.json.gz',null);
 if(!job||job.expires<Date.now()||auth!=='Bearer '+job.token)return new Response(null,{status:403});
 const key=process.env.KAKAO_REST_API_KEY||process.env.NEXT_PUBLIC_KAKAO_REST_KEY;
 if(!key)return new Response(null,{status:503});
 await put(base+'job.json.gz',null);
 const results=[];
 for(const query of job.addresses.slice(0,30)){
 const r=await fetch('https://dapi.kakao.com/v2/local/search/address.json?'+new URLSearchParams({query,analyze_type:'exact'}),{headers:{Authorization:'KakaoAK '+key},signal:AbortSignal.timeout(4000)});
 if(!r.ok)return new Response(null,{status:502});
 results.push((await r.json()).documents.map((d:{address:unknown})=>d.address).filter(Boolean));
 }
 return Response.json(results);
}
export async function GET(req:NextRequest){
 const params=new URL(req.url).searchParams;
 const q=params.get('q')?.replace(/\s/g,'').slice(0,60);
 const view=await renewalView();
 if(view?.catalog&&q&&q.length>=2){
   return Response.json(view.catalog.filter(t=>!/해제|청산|폐지|준공|해산/.test(t.stage)&&(t.region+t.name).replace(/\s/g,'').includes(q)).slice(0,30));
 }
 const id=params.get('id');
 if(!id)return Response.json([],{status:400});
 if(params.get('type')==='onbid'){
 const data=await onbid(),items=openBids(data,view?.redirects?.[id]||id);
 return Response.json({at:data?.at,items},{status:items?200:503});
 }
 const items=await renewalListings(await isTestViewer(req)).catch(()=>null);
 return items?Response.json(items.filter(t=>t.project===id||t.site===id)):Response.json([],{status:503});
}
