import {renewalView} from '@/lib/renewalView';
import {renewalListings} from '@/lib/renewalListings';
export async function GET(req:Request){
 const params=new URL(req.url).searchParams;
 const q=params.get('q')?.replace(/\s/g,'').slice(0,60);
 const view=await renewalView();
 if(view?.catalog&&q&&q.length>=2){
   return Response.json(view.catalog.filter(t=>!/해제|청산|폐지|준공|해산/.test(t.stage)&&(t.region+t.name).replace(/\s/g,'').includes(q)).slice(0,30));
 }
 const id=params.get('id');
 if(!id)return Response.json([],{status:400});
 const items=await renewalListings().catch(()=>null);
 return items?Response.json(items.filter(t=>t.project===id||t.site===id)):Response.json([],{status:503});
}
