"use client";

import { useEffect, useRef, useState } from "react";
import { loadKakaoMap } from "@/lib/kakaoMapLoader";
import type { RegionalPlace } from "@/lib/regionalApi";
import type { LatLng } from "@/lib/regionalNearby";

export type MapPartner = { id: string; name: string; category?: string | null; lat: number; lng: number; eventTitle?: string };

const ICON: Record<RegionalPlace["category"], string> = { tourist: "🏞️", facility: "🏛️", food: "🍽️", special: "🛍️" };

/**
 * 지역정보 지도: 장소(카테고리 아이콘), 로컬 파트너 이벤트(초록 핀), 기준 위치(파란 점).
 * 핀을 누르면 onSelect로 목록의 해당 카드로 이동한다.
 */
export default function RegionalPlacesMap({ places, partners, origin, originLabel, selectedId, onSelect }: {
  places: RegionalPlace[];
  partners: MapPartner[];
  origin: LatLng | null;
  originLabel?: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    let cancelled = false;
    const overlays: { setMap: (m: unknown) => void }[] = [];
    // 지도 스크립트가 응답 없이 멈추면(차단·허용 도메인 밖) 10초 뒤 안내로 바꾼다
    const giveUp = window.setTimeout(() => { if (!cancelled) setState((s) => (s === "loading" ? "failed" : s)); }, 10000);
    loadKakaoMap().then(() => {
      // loadKakaoMap은 kakao.maps를 돌려준다. 이 코드는 kakao.maps.Map처럼 최상위 kakao를 쓰므로 window에서 꺼낸다.
      const kakao = window.kakao;
      if (cancelled || !ref.current) return;
      ref.current.innerHTML = "";
      const pts = places.filter((p) => p.lat > 0 && p.lng > 0);
      const first = origin || pts[0] || partners[0] || { lat: 37.5665, lng: 126.978 };
      const map = new kakao.maps.Map(ref.current, { center: new kakao.maps.LatLng(first.lat, first.lng), level: 6 });
      map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
      const bounds = new kakao.maps.LatLngBounds();
      const add = (lat: number, lng: number, el: HTMLElement, z = 1) => {
        const position = new kakao.maps.LatLng(lat, lng);
        bounds.extend(position);
        const o = new kakao.maps.CustomOverlay({ map, position, content: el, yAnchor: 1.1, zIndex: z });
        overlays.push(o);
      };
      for (const p of pts) {
        const el = document.createElement("button");
        el.type = "button";
        el.title = p.title;
        const active = p.id === selectedId;
        el.className = `rounded-full border-2 px-2 py-1 text-[11px] font-bold shadow-md whitespace-nowrap ${active ? "border-blue-600 bg-blue-600 text-white" : "border-white bg-white text-slate-800"}`;
        el.textContent = `${ICON[p.category]} ${p.title.length > 10 ? `${p.title.slice(0, 10)}…` : p.title}`;
        el.onclick = () => onSelectRef.current(p.id);
        add(p.lat, p.lng, el, active ? 5 : 1);
      }
      for (const p of partners) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "rounded-full border-2 border-white bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white shadow-lg whitespace-nowrap";
        el.textContent = `🎁 ${p.name}${p.eventTitle ? ` · ${p.eventTitle.slice(0, 12)}` : ""}`;
        el.onclick = () => onSelectRef.current(`partner-${p.id}`);
        add(p.lat, p.lng, el, 4);
      }
      if (origin) {
        const el = document.createElement("div");
        el.className = "flex flex-col items-center";
        el.innerHTML = `<span class="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">${(originLabel || "기준 위치").replace(/[<>&]/g, "")}</span><span class="mt-0.5 block h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow"></span>`;
        add(origin.lat, origin.lng, el, 6);
      }
      if (pts.length + partners.length > 1) map.setBounds(bounds, 40, 40, 40, 40);
      window.clearTimeout(giveUp);
      setState("ready");
    }).catch(() => { if (!cancelled) setState("failed"); });
    return () => { cancelled = true; window.clearTimeout(giveUp); overlays.forEach((o) => o.setMap(null)); };
  }, [places, partners, origin, originLabel, selectedId]);

  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-3xl border border-slate-200 bg-slate-100 sm:h-[520px]">
      <div ref={ref} className="h-full w-full" />
      {state !== "ready" && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">
          {state === "loading" ? "지도를 불러오는 중…" : "지도를 불러오지 못했습니다. 목록 보기를 이용해 주세요."}
        </div>
      )}
    </div>
  );
}
