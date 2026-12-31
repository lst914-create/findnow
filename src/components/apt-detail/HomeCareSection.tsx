"use client";

import { withTestView } from "@/lib/testView";
import Link from "next/link";
import { useEffect, useState } from "react";
import PartnerInquiryModal from "@/components/PartnerInquiryModal";

type Partner = { id: string; display_name: string; category?: string | null; region: string; address?: string | null; tagline: string; verified: boolean; phone: string; lat?: number | null; lng?: number | null };
type Nearby = Partner & { distance: number | null };

/** 홈케어 업종. 로컬 파트너 가입 때 고르는 업종 이름과 같아야 한다(PartnerSignupFields). */
export const HOME_CARE_CATEGORIES = [
  { key: "이사/청소", icon: "📦", hint: "이사·입주청소" },
  { key: "설치/수리", icon: "🛠️", hint: "가전 설치·집수리" },
  { key: "인테리어", icon: "🛋️", hint: "리모델링·시공" },
] as const;

const RADIUS_M = 5000;
const meters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180));
const event = (partnerId: string, eventType: "view" | "click" | "lead") =>
  void fetch("/api/partner-events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ partnerId, eventType }), keepalive: true }).catch(() => undefined);
const distanceLabel = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);

/** 단지 상세: 이사·입주 준비 흐름에 맞춰 주변 홈케어 업체(이사/청소·설치/수리·인테리어)를 보여 준다. */
export default function HomeCareSection({ aptId, aptName, lat, lng, dong }: { aptId: string; aptName: string; lat?: number; lng?: number; dong?: string }) {
  const [byCategory, setByCategory] = useState<Record<string, Nearby[]>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(withTestView("/api/partners?role=business")).then((r) => r.json()).then((d) => {
      if (!alive) return;
      const dongKey = (dong || "").replace(/(동|읍|면|리)$/, "");
      const grouped: Record<string, Nearby[]> = {};
      for (const p of (d.partners || []) as Partner[]) {
        if (!HOME_CARE_CATEGORIES.some((c) => c.key === p.category)) continue;
        const distance = lat && lng && p.lat && p.lng ? meters({ lat, lng }, { lat: p.lat, lng: p.lng }) : null;
        const near = distance !== null ? distance <= RADIUS_M : Boolean(dongKey) && `${p.region} ${p.address || ""}`.includes(dongKey);
        if (near) (grouped[p.category as string] ||= []).push({ ...p, distance });
      }
      for (const list of Object.values(grouped)) list.sort((a, b) => Number(b.verified) - Number(a.verified) || (a.distance ?? 9e9) - (b.distance ?? 9e9));
      setByCategory(grouped);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [lat, lng, dong]);

  const shown = open ? (byCategory[open] || []).slice(0, 4) : [];
  useEffect(() => { for (const p of shown) event(p.id, "view"); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const directoryHref = (category: string) => {
    const q = new URLSearchParams({ category });
    if (dong) q.set("region", dong);
    return `/local-partners?${q}`;
  };

  return (
    <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
      <h3 className="text-lg font-black text-slate-900">홈케어</h3>
      <p className="mt-0.5 text-xs text-slate-500">{aptName} 이사·입주 준비, 가까운 동네 업체에 맡겨 보세요.</p>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {HOME_CARE_CATEGORIES.map((c) => {
          const count = byCategory[c.key]?.length || 0;
          const active = open === c.key;
          return (
            <button
              key={c.key}
              type="button"
              aria-expanded={active}
              onClick={() => setOpen(active ? null : c.key)}
              className={`flex flex-col items-center gap-1.5 rounded-2xl border px-1 py-3 transition ${active ? "border-indigo-300 bg-indigo-50" : "border-transparent hover:bg-slate-50"}`}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-2xl" aria-hidden>{c.icon}</span>
              <span className="text-sm font-bold text-slate-800">{c.key}</span>
              <span className="text-[11px] text-slate-400">{count ? `주변 ${count}곳` : c.hint}</span>
            </button>
          );
        })}
      </div>

      {open && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          {shown.length ? (
            <>
              <div className="space-y-2">
                {shown.map((p) => (
                  <div key={p.id} className="rounded-2xl border border-slate-100 p-3">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-slate-900">{p.display_name}</p>
                      {p.verified && <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-black text-white">동네 인증</span>}
                      {p.distance !== null && <span className="ml-auto text-[11px] text-slate-400">{distanceLabel(p.distance)}</span>}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{p.tagline}</p>
                    <div className="mt-2 flex gap-2 text-xs">
                      <a href={`tel:${p.phone}`} onClick={() => event(p.id, "lead")} className="rounded-lg bg-indigo-600 px-2.5 py-1 font-bold text-white">전화</a>
                      <button type="button" onClick={() => { event(p.id, "lead"); setAsk({ id: p.id, name: p.display_name }); }} className="rounded-lg border border-indigo-500 px-2.5 py-1 font-bold text-indigo-600">견적 문의</button>
                    </div>
                  </div>
                ))}
              </div>
              <Link href={directoryHref(open)} className="mt-2 block text-right text-xs font-bold text-indigo-600">{open} 업체 전체 보기 →</Link>
            </>
          ) : (
            <div className="rounded-2xl bg-slate-50 p-4 text-center">
              <p className="text-sm text-slate-600">아직 이 동네에 등록된 {open} 업체가 없어요.</p>
              <Link href="/pricing?role=business" className="mt-2 inline-block rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white">우리 업체 등록하기</Link>
            </div>
          )}
        </div>
      )}

      {ask && <PartnerInquiryModal open kind="qna" partnerId={ask.id} partnerName={ask.name} context={{ apartmentId: aptId, label: `${aptName} 홈케어 문의` }} onClose={() => setAsk(null)} />}
    </section>
  );
}
