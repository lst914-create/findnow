"use client";

import { withTestView } from "@/lib/testView";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadKakaoMap } from "@/lib/kakaoMapLoader";
import PartnerInquiryModal from "@/components/PartnerInquiryModal";

type Partner = {
  id: string; display_name: string; owner_name: string; phone: string; region: string; address?: string | null; category?: string | null;
  tagline: string; verified: boolean; lat?: number | null; lng?: number | null; pin_title?: string | null; pin_details?: string | null;
};
type Post = { id: string; partner_id: string; kind: string; title: string; body: string; region: string; contact_url?: string | null; ends_at?: string | null };
type Qna = { id: string; subject: string; visitor_name: string; created_at: string; messages: { from: string; body: string; at: string }[] };

const event = (partnerId: string, eventType: "view" | "click" | "lead", postId?: string) =>
  void fetch("/api/partner-events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ partnerId, eventType, postId }), keepalive: true }).catch(() => undefined);

/** 우리 동네 로컬 파트너: 지도 브랜드 핀, 쿠폰·이벤트, 주민 Q&A. */
export default function LocalPartnerDirectory() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [region, setRegion] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [qna, setQna] = useState<Record<string, Qna[]>>({});
  const [ask, setAsk] = useState<Partner | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapState, setMapState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("region") || "";
    const c = params.get("category") || "";
    const timer = window.setTimeout(() => { setRegion(q); setCategory(c); }, 0);
    fetch(withTestView("/api/partners?role=business"), { cache: "no-store" }).then((r) => r.json())
      .then((data) => { setPartners(data.partners || []); setPosts(data.posts || []); })
      .catch(() => undefined).finally(() => setLoading(false));
    return () => window.clearTimeout(timer);
  }, []);

  const visible = useMemo(() => partners.filter((p) =>
    (!region || `${p.region} ${p.address || ""}`.replace(/\s/g, "").includes(region.replace(/\s/g, ""))) && (!category || p.category === category)), [partners, region, category]);
  useEffect(() => { for (const partner of visible) event(partner.id, "view"); }, [visible]);

  // 지도 브랜드 핀
  useEffect(() => {
    const pins = visible.filter((p) => p.lat && p.lng);
    if (!mapRef.current || !pins.length) return;
    let cancelled = false;
    loadKakaoMap().then(() => {
      // loadKakaoMap은 kakao.maps를 돌려준다. 이 코드는 kakao.maps.Map처럼 최상위 kakao를 쓰므로 window에서 꺼낸다.
      const kakao = window.kakao;
      if (cancelled || !mapRef.current) return;
      const map = new kakao.maps.Map(mapRef.current, { center: new kakao.maps.LatLng(pins[0].lat, pins[0].lng), level: 6 });
      const bounds = new kakao.maps.LatLngBounds();
      for (const p of pins) {
        const position = new kakao.maps.LatLng(p.lat, p.lng);
        bounds.extend(position);
        const el = document.createElement("button");
        el.type = "button";
        el.className = "rounded-full border-2 border-white bg-emerald-600 px-2.5 py-1 text-xs font-black text-white shadow-lg";
        el.textContent = `${p.category === "학원/교육" ? "🏫" : p.category === "식당/카페" ? "🍽️" : "📍"} ${p.display_name}`;
        el.onclick = () => { setSelected(p.id); event(p.id, "click"); document.getElementById(`partner-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); };
        new kakao.maps.CustomOverlay({ map, position, content: el, yAnchor: 1.2 });
      }
      if (pins.length > 1) map.setBounds(bounds);
      setMapState("ready");
    }).catch(() => { if (!cancelled) setMapState("failed"); });
    return () => { cancelled = true; };
  }, [visible]);

  const openQna = (id: string) => {
    if (qna[id]) return;
    fetch(`/api/partner-threads?partnerId=${id}&public=qna`).then((r) => r.json()).then((data) => setQna((old) => ({ ...old, [id]: data.qna || [] }))).catch(() => undefined);
  };
  const categories = [...new Set([...partners.map((p) => p.category), category].filter(Boolean))] as string[];

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8"><div className="mx-auto max-w-6xl">
      <header className="rounded-3xl bg-gradient-to-r from-emerald-800 to-teal-600 p-7 text-white sm:p-10">
        <Link href="/regional" className="text-sm text-emerald-100">← 지역정보</Link>
        <p className="mt-6 text-xs font-bold tracking-widest">LOCAL PARTNERS</p>
        <h1 className="mt-2 text-3xl font-black">우리 동네 파트너</h1>
        <p className="mt-2 text-sm text-emerald-50">운영자가 사업장 정보를 확인한 학원·식당·생활 파트너의 소개, 입주민 혜택, 주민 Q&A를 모았습니다.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="지역 검색 (예: 반포동)" className="rounded-xl px-3 py-2 text-sm text-slate-900" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-xl px-3 py-2 text-sm text-slate-900">
            <option value="">전체 업종</option>{categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <Link href="/inquiries" className="rounded-xl bg-white/15 px-3 py-2 text-sm font-bold">내 문의함</Link>
        </div>
      </header>

      {visible.some((p) => p.lat && p.lng) && (
        <section className="relative mt-6 h-72 overflow-hidden rounded-3xl border bg-slate-100 sm:h-96">
          <div ref={mapRef} className="h-full w-full" />
          {mapState !== "ready" && <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">{mapState === "failed" ? "지도를 불러오지 못했습니다." : "지도 불러오는 중…"}</p>}
        </section>
      )}

      {loading ? <p className="py-12 text-center text-slate-500">파트너를 불러오는 중…</p> : visible.length ? (
        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visible.map((p) => (
          <article id={`partner-${p.id}`} key={p.id} className={`rounded-2xl border bg-white p-5 shadow-sm ${selected === p.id ? "ring-2 ring-emerald-500" : "border-slate-200"}`}>
            <div className="flex items-start justify-between gap-2">
              <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">{p.category || "로컬 파트너"}</span>
              {p.verified && <span className="rounded-full bg-emerald-600 px-2 py-1 text-[11px] font-black text-white">✓ 동네 인증 상점</span>}
            </div>
            <h2 className="mt-3 text-lg font-black">{p.display_name}</h2>
            <p className="text-sm text-slate-500">{p.address || p.region}</p>
            <p className="mt-2 text-sm text-slate-700">{p.tagline}</p>
            {p.pin_details && (
              <details className="mt-3 rounded-xl bg-slate-50 p-3 text-sm" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) event(p.id, "click"); }}>
                <summary className="cursor-pointer font-bold">{p.pin_title || "소개·커리큘럼·메뉴"}</summary>
                <p className="mt-2 whitespace-pre-wrap text-slate-700">{p.pin_details}</p>
              </details>
            )}
            <div className="mt-3 space-y-2">{posts.filter((post) => post.partner_id === p.id && post.kind !== "listing").map((post) => (
              <div key={post.id} className="rounded-xl bg-emerald-50 p-3">
                <p className="text-xs font-bold text-emerald-800">{post.kind === "coupon" ? "입주민 쿠폰" : post.kind === "banner" ? "오픈 이벤트" : "이벤트"}{post.ends_at ? ` · ~${post.ends_at.slice(0, 10)}` : ""}</p>
                <p className="mt-1 font-bold">{post.title}</p><p className="mt-1 text-sm text-slate-600">{post.body}</p>
              </div>
            ))}</div>
            <details className="mt-3 text-sm" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) openQna(p.id); }}>
              <summary className="cursor-pointer font-bold text-slate-700">주민 Q&A</summary>
              <div className="mt-2 space-y-2">
                {(qna[p.id] || []).map((q) => (
                  <div key={q.id} className="rounded-xl border p-3">
                    <p className="text-xs text-slate-400">{q.visitor_name} · {q.created_at.slice(0, 10)}</p>
                    {q.messages.map((m, i) => <p key={i} className={`mt-1 whitespace-pre-wrap ${m.from === "partner" ? "rounded-lg bg-emerald-50 p-2 text-emerald-900" : "font-bold"}`}>{m.from === "partner" ? `↳ ${p.display_name}: ` : "Q. "}{m.body}</p>)}
                  </div>
                ))}
                {qna[p.id] && qna[p.id].length === 0 && <p className="text-xs text-slate-400">아직 공개된 Q&A가 없습니다.</p>}
                <button type="button" onClick={() => { event(p.id, "lead"); setAsk(p); }} className="w-full rounded-xl border border-emerald-600 py-2 font-bold text-emerald-700">질문하기</button>
              </div>
            </details>
            <a href={`tel:${p.phone}`} onClick={() => event(p.id, "lead")} className="mt-3 block rounded-xl bg-emerald-700 px-4 py-3 text-center text-sm font-bold text-white">전화로 문의하기</a>
          </article>
        ))}</section>
      ) : <section className="mt-6 rounded-2xl border bg-white p-8 text-center text-slate-500">{region ? `"${region}"에 공개 중인 파트너가 없습니다.` : "아직 공개 중인 로컬 파트너가 없습니다."} <Link href="/pricing?role=business" className="text-emerald-700 underline">파트너 등록 안내</Link></section>}
      {ask && <PartnerInquiryModal open kind="qna" partnerId={ask.id} partnerName={ask.display_name} onClose={() => setAsk(null)} />}
    </div></main>
  );
}
