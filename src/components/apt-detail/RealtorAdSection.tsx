"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtorAd } from "@/types/report";
import PartnerInquiryModal from "@/components/PartnerInquiryModal";

// 노출·클릭·문의 기록 → 파트너 대시보드 통계
function track(adId: string, action: "view" | "click" | "contact") {
  void fetch("/api/ads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adId, action }), keepalive: true }).catch(() => undefined);
}

interface Props {
  aptId: string;
  aptName: string;
}

export function RealtorAdSection({ aptId, aptName }: Props) {
  const router = useRouter();
  const [ads, setAds] = useState<RealtorAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const firstAdId = ads[0]?.id;
  useEffect(() => { if (firstAdId) track(firstAdId, "view"); }, [firstAdId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/ads?slot=apt_detail_top&aptId=${encodeURIComponent(aptId)}`)
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setAds(json.ads || []);
      })
      .catch(() => {
        if (!cancelled) setAds([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [aptId]);

  if (loading) {
    return <div className="h-28 bg-slate-100 animate-pulse rounded-3xl" />;
  }

  // 등록된 광고가 있는 경우
  if (ads.length > 0) {
    const ad = ads[0];
    return (
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center text-2xl font-bold">
              🏢
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30">
                  {ad.isVerified ? "공식 인증 파트너" : "중개 파트너"}
                </span>
                {ad.badges && ad.badges.map((b) => (
                  <span key={b} className="text-[11px] font-bold text-amber-300">
                    ★ {b}
                  </span>
                ))}
              </div>
              <h4 className="font-extrabold text-lg text-white mt-1">
                {ad.agencyName}
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">
                대표 {ad.realtorName} {ad.tagline ? `· ${ad.tagline}` : `· ${aptName} 전담 매물 상담`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={`tel:${ad.phone}`}
              onClick={() => track(ad.id, "contact")}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 font-bold text-sm text-white transition-colors flex items-center gap-1.5"
            >
              <span>📞</span> 전화 문의
            </a>
            <button
              type="button"
              onClick={() => { track(ad.id, "contact"); setChatOpen(true); }}
              className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 font-bold text-sm text-slate-950 transition-colors flex items-center gap-1.5"
            >
              <span>💬</span> 1:1 안심 채팅
            </button>
            {ad.ctaType === "url" && ad.ctaTarget ? (
              <a
                href={ad.ctaTarget}
                target="_blank"
                rel="noreferrer"
                onClick={() => track(ad.id, "click")}
                className="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 font-bold text-sm text-white transition-colors flex items-center gap-1.5"
              >
                <span>🌐</span> 매물 보기
              </a>
            ) : null}
          </div>
        </div>
        {(ad.priceText || (ad.photos && ad.photos.length > 0)) && (
          <div className="mt-4 border-t border-white/10 pt-4">
            {ad.priceText && <p className="text-sm font-black text-amber-300">💰 {ad.priceText}</p>}
            {ad.photos && ad.photos.length > 0 && (
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {ad.photos.map((ref, i) => (
                  <button key={ref} type="button" onClick={() => { setViewer(i); track(ad.id, "click"); }} className="relative shrink-0 overflow-hidden rounded-xl border border-white/15 transition active:scale-95">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/partner-photos?p=${encodeURIComponent(ref)}`} alt={`${ad.tagline || aptName} 사진 ${i + 1}`} loading="lazy" className={`${i === 0 ? "h-28 w-40" : "h-28 w-28"} object-cover`} />
                    {i === 0 && ad.photos!.length > 1 && <span className="absolute bottom-1 right-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold">사진 {ad.photos!.length}장</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {viewer !== null && ad.photos && ad.photos[viewer] && (
          <div role="dialog" aria-label="매물 사진" className="fixed inset-0 z-[90] flex flex-col bg-black/90 p-4" onClick={() => setViewer(null)}>
            <div className="flex items-center justify-between text-sm font-bold text-white">
              <span>{ad.agencyName} · {viewer + 1}/{ad.photos.length}</span>
              <button type="button" aria-label="닫기" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-lg transition active:scale-90">✕</button>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center" onClick={(e) => e.stopPropagation()}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/partner-photos?p=${encodeURIComponent(ad.photos[viewer])}`} alt={`사진 ${viewer + 1}`} className="max-h-full max-w-full rounded-xl object-contain" />
              {viewer > 0 && <button type="button" aria-label="이전 사진" onClick={() => setViewer(viewer - 1)} className="absolute left-0 grid h-11 w-11 place-items-center rounded-full bg-white/20 text-2xl text-white transition active:scale-90">‹</button>}
              {viewer < ad.photos.length - 1 && <button type="button" aria-label="다음 사진" onClick={() => setViewer(viewer + 1)} className="absolute right-0 grid h-11 w-11 place-items-center rounded-full bg-white/20 text-2xl text-white transition active:scale-90">›</button>}
            </div>
            {ad.description && <p className="mx-auto mt-3 max-w-2xl text-center text-sm text-slate-200" onClick={(e) => e.stopPropagation()}>{ad.description}</p>}
          </div>
        )}
        <PartnerInquiryModal open={chatOpen} onClose={() => setChatOpen(false)} kind="chat" partnerId={ad.realtorId} partnerName={ad.agencyName}
          context={{ apartmentId: aptId, postId: ad.id, label: `${aptName} · ${ad.tagline || "매물 상담"}` }} />
      </div>
    );
  }

  // 기본 상태: 공인중개사 입점 신청 안내 카드
  return (
    <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/60 rounded-3xl p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">
              중개 파트너 모집
            </span>
            <span className="text-xs font-medium text-blue-700">공식 검증 중개사 입점</span>
          </div>
          <h4 className="font-extrabold text-slate-900 text-base mt-1.5">
            {aptName} 전문 공인중개사님이신가요?
          </h4>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            단지 상세 페이지 전담 슬롯에 중개사무소를 등록하고, 실거래가·입지 분석을 확인한 실제 매수·임차 희망 고객의 문의를 직접 받아보세요.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            router.push("/pricing?role=realtor");
          }}
          className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors shrink-0 shadow-sm"
        >
          중개 파트너 등록 신청 ↗
        </button>
      </div>
    </div>
  );
}
export default RealtorAdSection;
