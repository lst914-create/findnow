import evidence from "@/lib/noticeEvidence.json";
import {supplyNote,type SubscriptionModel,type SubscriptionNotice} from "@/lib/applyhome";

export default function NoticeSupply({notice,models=[]}:{notice:SubscriptionNotice;models?:SubscriptionModel[]}){
 const text=supplyNote(notice.totalUnits,models);
 if(!text)return null;
 const row=(evidence as Record<string,typeof evidence[keyof typeof evidence]>)[notice.id];
 const same=row&&notice.id===notice.pblancNo&&row.total===notice.totalUnits&&row.counted===models.reduce((sum,m)=>sum+m.supplyUnits+m.specialSupplyUnits,0);
 return <div className="my-3 rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
 {same?<><p>청약홈 총 {row.total.toLocaleString()}세대 · 일반·특별공급 합계 {row.counted.toLocaleString()}세대</p>
 <p>{row.note}</p><a href={row.url} className="font-semibold text-blue-700" target="_blank" rel="noopener noreferrer">모집공고문 PDF ↗</a></>:text}
 </div>;
}
