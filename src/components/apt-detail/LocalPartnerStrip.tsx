"use client";

import { withTestView } from "@/lib/testView";
import Link from "next/link";
import { useEffect, useState } from "react";
import PartnerInquiryModal from "@/components/PartnerInquiryModal";
import { HOME_CARE_CATEGORIES } from "@/components/apt-detail/HomeCareSection";

type Partner = { id: string; display_name: string; category?: string | null; region: string; address?: string | null; tagline: string; verified: boolean; phone: string; lat?: number | null; lng?: number | null; pin_title?: string | null };
type Banner = { id: string; partner_id: string; partner_name: string; category?: string | null; verified: boolean; phone: string; title: string; body: string; contact_url?: string | null; ends_at?: string | null };

const meters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180));
const event = (partnerId: string, eventType: "view" | "click" | "lead", postId?: string) =>
  void fetch("/api/partner-events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ partnerId, eventType, postId }), keepalive: true }).catch(() => undefined);

/** 단지 상세: 오픈 이벤트 배너(신규 입주 단지 타겟) + 우리동네 대표 학원·맛집 우선 노출. */
export default function LocalPartnerStrip({ aptId, aptName, lat, lng, dong }: { aptId: string; aptName: string; lat?: number; lng?: number; dong?: string }) {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [partners, setPartners] = useState<(Partner & { distance: number | null })[]>([]);
  const [ask, setAsk] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(withTestView(`/api/local-banners?aptId=${encodeURIComponent(aptId)}`)).then((r) => r.json()).then((d) => { if (alive) setBanners(d.banners || []); }).catch(() => undefined);
    fetch(withTestView("/api/partners?role=business")).then((r) => r.json()).then((d) => {
      if (!alive) return;
      const dongKey = (dong || "").replace(/(동|읍|면)$/, "");
      const rows = ((d.partners || []) as Partner[]).map((p) => ({ ...p, distance: lat && lng && p.lat && p.lng ? meters({ lat, lng }, { lat: p.lat, lng: p.lng }) : null }))
        .filter((p) => !HOME_CARE_CATEGORIES.some((c) => c.key === p.category))
        .filter((p) => (p.distance !== null ? p.distance <= 2000 : Boolean(dongKey) && `${p.region} ${p.address || ""}`.includes(dongKey)))
        .sort((a, b) => Number(b.verified) - Number(a.verified) || (a.distance ?? 9e9) - (b.distance ?? 9e9)).slice(0, 6);
      setPartners(rows);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [aptId, lat, lng, dong]);
  useEffect(() => { for (const b of banners) event(b.partner_id, "view", b.id); }, [banners]);
  useEffect(() => { for (const p of partners) event(p.id, "view"); }, [partners]);

  if (!banners.length && !partners.length) return null;
  return (
    <section className="space-y-3">
      {banners.map((b) => (
        <div key={b.id} className="rounded-3xl bg-gradient-to-r from-emerald-600 to-teal-500 p-5 text-white shadow-md">
          <p className="text-xs font-bold text-emerald-100">{aptName} 입주 축하 · {b.partner_name}{b.verified ? " · 동네 인증 상점" : ""}{b.ends_at ? ` · ~${b.ends_at.slice(0, 10)}` : ""}</p>
          <h3 className="mt-1 text-lg font-black">{b.title}</h3>
          <p className="mt-1 whitespace-pre-wrap text-sm text-emerald-50">{b.body}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={`tel:${b.phone}`} onClick={() => event(b.partner_id, "lead", b.id)} className="rounded-xl bg-white px-3 py-2 text-xs font-black text-emerald-800">전화 문의</a>
            {b.contact_url && <a href={b.contact_url} target="_blank" rel="noreferrer" onClick={() => event(b.partner_id, "click", b.id)} className="rounded-xl bg-white/20 px-3 py-2 text-xs font-bold">이벤트 보기 ↗</a>}
          </div>
        </div>
      ))}
      {partners.length > 0 && (
        <div className="rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-black text-slate-900">우리동네 대표 학원·맛집</h3>
            <Link href={`/local-partners${dong ? `?region=${encodeURIComponent(dong)}` : ""}`} className="text-xs font-bold text-emerald-700">전체 보기 →</Link>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {partners.map((p) => (
              <div key={p.id} className="rounded-2xl border p-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-emerald-700">{p.category || "로컬 파트너"}</span>
                  {p.verified && <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-black text-white">동네 인증 상점</span>}
                  {p.distance !== null && <span className="ml-auto text-[11px] text-slate-400">{p.distance < 1000 ? `${Math.round(p.distance / 10) * 10}m` : `${(p.distance / 1000).toFixed(1)}km`}</span>}
                </div>
                <p className="mt-1 font-bold text-slate-900">{p.display_name}</p>
                <p className="line-clamp-2 text-xs text-slate-500">{p.tagline}</p>
                <div className="mt-2 flex gap-2 text-xs">
                  <a href={`tel:${p.phone}`} onClick={() => event(p.id, "lead")} className="rounded-lg bg-emerald-700 px-2.5 py-1 font-bold text-white">전화</a>
                  <button type="button" onClick={() => { event(p.id, "lead"); setAsk({ id: p.id, name: p.display_name }); }} className="rounded-lg border border-emerald-600 px-2.5 py-1 font-bold text-emerald-700">질문하기</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {ask && <PartnerInquiryModal open kind="qna" partnerId={ask.id} partnerName={ask.name} context={{ apartmentId: aptId, label: `${aptName} 주민 질문` }} onClose={() => setAsk(null)} />}
    </section>
  );
}
