'use client';
import {useEffect,useState} from 'react';
type Listing={id:string;title:string;body:string;price?:string;agency:string;contact?:string};
export default function RenewalMarket({id}:{id:string}){
 const [items,setItems]=useState<Listing[]|null>();
 useEffect(()=>{
   const controller=new AbortController();
   fetch('/api/redevelopment/market?id='+encodeURIComponent(id),{signal:controller.signal})
    .then(r=>r.ok?r.json():null).then(data=>{if(!controller.signal.aborted)setItems(data)})
    .catch(()=>{if(!controller.signal.aborted)setItems(null)});
   return ()=>controller.abort();
 },[id]);
 return <div className="my-3 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
  <div className="flex flex-wrap gap-3 items-center"><strong className="mr-auto">중개사 매물 {items?items.length+'건':items===null?'조회 불가':'조회 중'}</strong>
  <a className="text-blue-700" href="https://www.courtauction.go.kr/" target="_blank" rel="noopener noreferrer">법원경매 ↗</a>
  <a className="text-blue-700" href="https://www.onbid.co.kr/" target="_blank" rel="noopener noreferrer">온비드 공매 ↗</a></div>
  {items?.map(t=><details key={t.id} className="border-t mt-2 pt-2"><summary className="cursor-pointer">{t.title} · {t.price} · {t.agency}</summary><p className="my-2 whitespace-pre-wrap break-words">{t.body}</p>{t.contact&&<a href={t.contact} rel="noopener noreferrer" target="_blank" className="text-blue-700">매물 문의 ↗</a>}</details>)}
 </div>;
}
