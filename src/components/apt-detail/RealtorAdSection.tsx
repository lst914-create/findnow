"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { RealtorAd } from "@/types/report";
import { withTestView } from "@/lib/testView";
import PartnerInquiryModal from "@/components/PartnerInquiryModal";
import { guessListingDeal, listingPriceLabel, listingSpecLabel, type ListingDeal } from "@/lib/partnerListing";

// 노출·클릭·문의 기록 → 파트너 대시보드 통계
function track(adId: string, action: "view" | "click" | "contact") {
  void fetch("/api/ads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adId, action }), keepalive: true }).catch(() => undefined);
}

const photoUrl = (ref: string) => `/api/partner-photos?p=${encodeURIComponent(ref)}`;
const dealOf = (ad: RealtorAd): ListingDeal => ad.listing?.deal ?? guessListingDeal(ad.priceText, ad.tagline);
const priceOf = (ad: RealtorAd) => (ad.listing ? listingPriceLabel(ad.listing) : ad.priceText || "가격 문의");

type Agent = {
  id: string;
  name: string;
  phone: string;
  tagline: string;
  verified: boolean;
  counts: Record<ListingDeal, number>;
  firstAdId: string;
};

const MAX_AGENTS = 3;
const PREVIEW_LISTINGS = 3;

/** 여러 중개사가 같은 집(거래·가격·면적·동·층이 모두 같음)을 올렸으면 한 줄로 묶는다. 동이나 층을 안 적은 매물은 묶지 않는다. */
function groupListings(ads: RealtorAd[]) {
  const groups = new Map<string, RealtorAd[]>();
  for (const ad of ads) {
    const l = ad.listing;
    const key = l?.dong && l.floor ? JSON.stringify([l.deal, l.price, l.rent, l.area_m2, l.dong, l.floor]) : ad.id;
    const group = groups.get(key);
    if (!group) groups.set(key, [ad]);
    else if (!group.some((other) => other.realtorId === ad.realtorId)) group.push(ad);
    else groups.set(ad.id, [ad]);
  }
  return [...groups.values()];
}

interface Props {
  aptId: string;
  aptName: string;
}

/** 단지 상세: 이 단지 매물을 올린 중개사 목록 + 매물 목록. 등록 매물이 없으면 입점 안내 카드. */
export function RealtorAdSection({ aptId, aptName }: Props) {
  const router = useRouter();
  const [ads, setAds] = useState<RealtorAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [chat, setChat] = useState<RealtorAd | null>(null);
  const [detail, setDetail] = useState<RealtorAd | null>(null);
  const [offices, setOffices] = useState<RealtorAd[]>([]);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [deal, setDeal] = useState<ListingDeal | "전체">("전체");
  const [showAllListings, setShowAllListings] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(withTestView(`/api/ads?slot=apt_detail_top&aptId=${encodeURIComponent(aptId)}`))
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

  // 중개사별로 묶어 매매·전세·월세 건수를 센다 . 매물이 가장 많은 3명만 보여 준다 (같으면 인증 중개사 먼저)
  const agents = useMemo(() => {
    const byId = new Map<string, Agent>();
    for (const ad of ads) {
      const agent = byId.get(ad.realtorId) ?? {
        id: ad.realtorId,
        name: ad.agencyName,
        phone: ad.phone,
        tagline: ad.agencyTagline || `대표 ${ad.realtorName}`,
        verified: ad.isVerified,
        counts: { 매매: 0, 전세: 0, 월세: 0 },
        firstAdId: ad.id,
      };
      agent.counts[dealOf(ad)] += 1;
      byId.set(ad.realtorId, agent);
    }
    const total = (a: Agent) => a.counts.매매 + a.counts.전세 + a.counts.월세;
    return [...byId.values()].sort((a, b) => total(b) - total(a) || Number(b.verified) - Number(a.verified)).slice(0, MAX_AGENTS);
  }, [ads]);

  const filtered = useMemo(() => groupListings(deal === "전체" ? ads : ads.filter((ad) => dealOf(ad) === deal)), [ads, deal]);
  const visibleListings = showAllListings ? filtered : filtered.slice(0, PREVIEW_LISTINGS);

  // 처음 보이는 매물만 노출로 센다
  const shownKey = visibleListings.flat().map((ad) => ad.id).join(",");
  useEffect(() => {
    if (shownKey) for (const id of shownKey.split(",")) track(id, "view");
  }, [shownKey]);

  const openDetail = (ad: RealtorAd, group: RealtorAd[]) => {
    setOffices(group);
    track(ad.id, "click");
    setPhotoIndex(0);
    setDetail(ad);
  };
  const call = (ad: Pick<RealtorAd, "id" | "phone">) => {
    track(ad.id, "contact");
    window.location.href = `tel:${ad.phone}`;
  };
  const openChat = (ad: RealtorAd) => {
    track(ad.id, "contact");
    setChat(ad);
  };

  if (loading) {
    return <div className="h-28 animate-pulse rounded-3xl bg-slate-100" />;
  }

  if (ads.length === 0) {
    return (
      <div className="rounded-3xl border border-blue-200/60 bg-gradient-to-r from-blue-50 to-indigo-50 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">중개 파트너 모집</span>
              <span className="text-xs font-medium text-blue-700">공식 검증 중개사 입점</span>
            </div>
            <h4 className="mt-1.5 text-base font-extrabold text-slate-900">{aptName} 전문 공인중개사님이신가요?</h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              이 단지 매물을 등록하면 단지 상세 페이지의 &apos;이 단지 중개사&apos;와 &apos;이 단지 매물&apos;에 사진·가격과 함께 노출되고(중개사는 매물이 많은 3곳), 실제 매수·임차 희망 고객의 전화·채팅 문의를 직접 받을 수 있어요.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/pricing?role=realtor")}
            className="shrink-0 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-slate-800"
          >
            중개 파트너 등록 신청 ↗
          </button>
        </div>
      </div>
    );
  }

  const agentAd = (agent: Agent) => ads.find((ad) => ad.id === agent.firstAdId)!;

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      {/* 이 단지 중개사 */}
      <section className="px-5 pb-2 pt-4 sm:px-6">
        <h3 className="text-base font-black text-slate-900">이 단지 중개사</h3>
        <ul className="divide-y divide-slate-100">
          {agents.map((agent) => (
            <li key={agent.id} className="flex items-center gap-3 py-2.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-indigo-100 text-base font-black text-indigo-700">{agent.name.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black text-slate-900">{agent.name}</p>
                <p className="truncate text-xs text-slate-500">
                  {agent.verified && <span className="mr-1.5 font-bold text-indigo-700">인증</span>}
                  {(["매매", "전세", "월세"] as const).filter((d) => agent.counts[d] > 0).map((d, i) => (
                    <span key={d}>{i > 0 && " · "}{d} <b className="text-indigo-600">{agent.counts[d]}</b></span>
                  ))}
                </p>
              </div>
              <button type="button" aria-label={`${agent.name} 전화 문의`} onClick={() => call({ id: agent.firstAdId, phone: agent.phone })} className="shrink-0 rounded-lg bg-indigo-50 px-3 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100">전화</button>
              <button type="button" aria-label={`${agent.name} 채팅 문의`} onClick={() => openChat(agentAd(agent))} className="-ml-1.5 shrink-0 rounded-lg bg-indigo-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-indigo-700">채팅</button>
            </li>
          ))}
        </ul>
      </section>

      {/* 이 단지 매물 */}
      <section className="border-t-8 border-slate-50 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-black text-slate-900">이 단지 매물</h3>
          <div className="flex gap-1">
            {(["전체", "매매", "전세", "월세"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => { setDeal(d); setShowAllListings(false); }}
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${deal === d ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">등록된 {deal} 매물이 없어요.</p>
        ) : (
          <ul className="mt-1 divide-y divide-slate-100">
            {visibleListings.map((group) => {
              const ad = group.find((item) => item.photos?.length) ?? group[0]; // 사진 있는 매물을 대표로
              const spec = ad.listing ? listingSpecLabel(ad.listing) : "";
              return (
                <li key={ad.id}>
                  <button type="button" onClick={() => openDetail(ad, group)} className="flex w-full items-start gap-4 py-4 text-left">
                    <div className="min-w-0 flex-1">
                      <span className="inline-block rounded-md bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-white">검수 매물</span>
                      <p className="mt-1.5 text-lg font-black text-slate-900 sm:text-xl">{priceOf(ad)}</p>
                      {spec && <p className="mt-1 text-sm text-slate-500">{spec}</p>}
                      <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-500">{ad.tagline || ad.description}</p>
                      <span className="mt-2 flex items-center gap-2">
                        <span className="flex shrink-0 -space-x-2">
                          {group.slice(0, 4).map((o) => <span key={o.id} className="grid h-7 w-7 place-items-center rounded-full border-2 border-white bg-indigo-100 text-[11px] font-black text-indigo-700">{o.agencyName.slice(0, 1)}</span>)}
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-600">{group.length > 1 ? `${group.length}곳에서 등록` : ad.agencyName}</span>
                      </span>
                    </div>
                    {ad.photos && ad.photos.length > 0 && (
                      <span className="relative shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photoUrl(ad.photos[0])} alt={`${aptName} 매물 사진`} loading="lazy" className="h-24 w-24 rounded-2xl object-cover sm:h-28 sm:w-28" />
                        {ad.photos.length > 1 && <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white">{ad.photos.length}장</span>}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {filtered.length > PREVIEW_LISTINGS && (
          <button
            type="button"
            onClick={() => setShowAllListings(!showAllListings)}
            className="mt-2 w-full rounded-2xl border-2 border-indigo-500 py-3 text-base font-black text-indigo-600 transition hover:bg-indigo-50"
          >
            {showAllListings ? "접기" : `이 단지 매물 ${filtered.length}개 보기`}
          </button>
        )}
      </section>

      {/* 매물 상세 */}
      {detail && (
        <div role="dialog" aria-label="매물 상세" className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={() => setDetail(null)}>
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            {detail.photos && detail.photos.length > 0 && (
              <div className="relative bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl(detail.photos[photoIndex])} alt={`매물 사진 ${photoIndex + 1}`} className="mx-auto max-h-[50vh] w-full object-contain" />
                <span className="absolute bottom-2 right-2 rounded-md bg-black/60 px-2 py-0.5 text-xs font-bold text-white">{photoIndex + 1}/{detail.photos.length}</span>
                {photoIndex > 0 && <button type="button" aria-label="이전 사진" onClick={() => setPhotoIndex(photoIndex - 1)} className="absolute left-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/25 text-2xl text-white">‹</button>}
                {photoIndex < detail.photos.length - 1 && <button type="button" aria-label="다음 사진" onClick={() => setPhotoIndex(photoIndex + 1)} className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/25 text-2xl text-white">›</button>}
              </div>
            )}
            <div className="space-y-2 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block rounded-md bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-white">검수 매물</span>
                  <p className="mt-1.5 text-2xl font-black text-slate-900">{priceOf(detail)}</p>
                  {detail.listing && listingSpecLabel(detail.listing) && <p className="text-sm text-slate-500">{listingSpecLabel(detail.listing)}</p>}
                </div>
                <button type="button" aria-label="닫기" onClick={() => setDetail(null)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500">✕</button>
              </div>
              {offices.length > 1 && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="이 매물을 등록한 중개사">
                  {offices.map((o) => (
                    <button key={o.id} type="button" aria-pressed={o.id === detail.id} onClick={() => { if (o.id !== detail.id) openDetail(o, offices); }}
                      className={`max-w-full truncate rounded-full px-3 py-2 text-xs font-bold ${o.id === detail.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{o.agencyName}</button>
                  ))}
                </div>
              )}
              {detail.tagline && <p className="font-bold text-slate-800">{detail.tagline}</p>}
              {detail.description && <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{detail.description}</p>}
              <p className="pt-1 text-xs text-slate-400">
                {detail.agencyName} · 대표 {detail.realtorName}
                {detail.createdAt ? ` · ${detail.createdAt.slice(0, 10).replaceAll("-", ".")} 등록` : ""}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button type="button" onClick={() => call(detail)} className="rounded-xl bg-indigo-50 py-3 text-sm font-bold text-indigo-700">전화 문의</button>
                <button type="button" onClick={() => { openChat(detail); setDetail(null); }} className="rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white">채팅 문의</button>
              </div>
              {detail.ctaType === "url" && detail.ctaTarget && (
                <a href={detail.ctaTarget} target="_blank" rel="noreferrer" onClick={() => track(detail.id, "click")} className="block pt-1 text-center text-xs font-bold text-slate-500 underline">
                  중개사 사이트에서 보기 ↗
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {chat && (
        <PartnerInquiryModal
          open
          onClose={() => setChat(null)}
          kind="chat"
          partnerId={chat.realtorId}
          partnerName={chat.agencyName}
          context={{ apartmentId: aptId, postId: chat.id, label: `${aptName} · ${chat.listing ? listingPriceLabel(chat.listing) : chat.tagline || "매물 상담"}` }}
        />
      )}
    </div>
  );
}
export default RealtorAdSection;
