"use client";
import {useEffect,useState} from "react";

type Row={keys:string[];clicks:number;impressions:number;position:number;ctr:number};
type Report={day:string;urls:number;checked:string;counts:Record<string,number>;errors:string[];referralViews?:Record<string,number>;google?:{rows?:Row[];query?:Row[];page?:Row[]};inspected?:number;passed?:number;issues?:{url:string;reason:string}[]};
export default function SearchHealth(){
 const [data,setData]=useState<Report[]>();
 const [error,setError]=useState(false);
 useEffect(()=>{fetch("/api/admin/search-health",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(setData).catch(()=>setError(true))},[]);
 const r=data?.[0];
 if(!r)return <p>{error?"점검 기록을 읽지 못했습니다.":data?"아직 점검 기록이 없습니다.":"검색 기록을 읽고 있습니다."}</p>;
 const days=r.google?.rows||[];
 const sum=(key:"clicks"|"impressions")=>days.reduce((a,b)=>a+b[key],0);
 return <section className="space-y-6 rounded-2xl bg-white p-5 text-sm text-slate-700">
 <div className="flex flex-wrap justify-between gap-3"><h2 className="text-xl font-bold">검색 노출 관리</h2><span>최근 점검 {new Date(r.checked).toLocaleString("ko-KR")}</span></div>
 <div className="flex flex-wrap gap-5 font-bold text-blue-700">
 <a href="https://search.google.com/search-console">Google Search Console ↗</a>
 <a href="https://searchadvisor.naver.com/console/board">네이버 서치어드바이저 ↗</a>
 <a href="/sitemap.xml">사이트맵 ↗</a></div>
 <div className="rounded-xl bg-slate-50 p-4"><strong>사이트맵 {r.urls.toLocaleString()}개 · 점검 오류 {r.errors.length}건</strong>
 {r.errors.map((e,i)=><p className="break-all text-red-700" key={i}>{e}</p>)}
 <details className="mt-2"><summary>파일별 주소 수</summary>{Object.entries(r.counts).map(([k,v])=><p key={k}>{k} · {v.toLocaleString()}</p>)}</details></div>
 <h3 className="font-bold">구글 검색 실적</h3>
 {!r.google?<p>검색 실적 미수집 · 서비스 계정 연결 및 점검 오류를 확인하세요.</p>:<>
 <p>최근 7일 집계 · 노출 {sum("impressions")}회 · 클릭 {sum("clicks")}회</p>
 {r.inspected && r.passed!=null?<p>표본 색인 통과율 {(100*r.passed/r.inspected).toFixed(1)}% ({r.passed}/{r.inspected})</p>:<p>Google 색인 검사 결과 없음 · 연결 및 검사 상태 확인 필요</p>}
 {r.issues?.map(x=><p className="break-all" key={x.url}>{x.reason} · {x.url}</p>)}
 {([["날짜",days],["검색어 · 28일",r.google.query],["페이지 · 28일",r.google.page]] as const).map(([label,rows])=><details key={label}><summary>{label}</summary>
 <table className="w-full text-right"><thead><tr><th className="text-left">{label}</th><th>노출</th><th>클릭</th><th>클릭률</th><th>순위</th></tr></thead><tbody>{rows?.map(x=><tr key={x.keys[0]}><td className="max-w-40 break-all text-left">{x.keys[0]}</td><td>{x.impressions}</td><td>{x.clicks}</td><td>{(x.ctr*100).toFixed(1)}%</td><td>{x.position.toFixed(1)}</td></tr>)}</tbody></table></details>)}</>}
 <h3 className="font-bold">유입 도메인별 조회 기록 · 최근 28일</h3>
 {data?.map(d=><div key={d.day} className="flex flex-wrap gap-4 border-t border-slate-100 py-2"><strong>{d.day}</strong>{Object.entries(d.referralViews||{}).map(([k,v])=><span key={k}>{k} {v}회</span>)}{!Object.keys(d.referralViews||{}).length&&"기록 없음"}</div>)}
 </section>
}
