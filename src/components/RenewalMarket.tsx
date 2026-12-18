'use client';
import {useEffect,useState} from 'react';
import type {Auction} from '@/lib/onbid';
const stamp=(s:string)=>s?.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/,'$1.$2.$3 $4:$5');
type Listing={id:string;title:string;body:string;price?:string;agency:string;contact?:string};
export default function RenewalMarket({id}:{id:string}){
 const [bids,setBids]=useState<{at:number;items:Auction[]}|null>();
 const [items,setItems]=useState<Listing[]|null>();
 useEffect(()=>{
   const controller=new AbortController();
   setItems(undefined);setBids(undefined);
   fetch('/api/redevelopment/market?type=onbid&id='+encodeURIComponent(id),{signal:controller.signal})
    .then(r=>r.ok?r.json():null).then(data=>{if(!controller.signal.aborted)setBids(data)})
    .catch(()=>{if(!controller.signal.aborted)setBids(null)});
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
 <div className="border-t mt-3 pt-3"><strong>온비드 공매 {bids?new Set(bids.items.map(b=>b.no)).size+'건':bids===null?'조회 불가':'조회 중'}</strong>
 {bids&&<span className="ml-2 text-slate-500">대표 지번 기준 · {new Date(bids.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</span>}
  {bids&&Array.from(new Set(bids.items.map(b=>b.no))).map(no=>{
 const rounds=bids.items.filter(b=>b.no===no).sort((a,b)=>a.end.localeCompare(b.end));
 const b=rounds[0];
 return <details key={no} className="mt-2"><summary>{b.method} · {b.name} · {/^\d+$/.test(b.price)?Number(b.price).toLocaleString()+'원':b.price}</summary>
 물건관리번호 {b.no}
 {rounds.map((r,i)=><p key={i} className="my-2">{stamp(r.start)} ~ {stamp(r.end)} · {/^[0-9]+$/.test(r.price)?Number(r.price).toLocaleString()+'원':r.price}</p>)}</details>})}</div>
 </div>;
}
