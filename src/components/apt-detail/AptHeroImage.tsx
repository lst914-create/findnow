"use client";

import { useEffect, useRef, useState } from "react";
import { loadKakaoMap } from "@/lib/kakaoMapLoader";

type Props = {
  imageUrl?: string;
  name: string;
  lat?: number | null;
  lng?: number | null;
  /** 좌표가 없을 때 지오코딩할 주소 (예: "경기 구리시 수택동 266-2") */
  address?: string;
};

/** 두 좌표 사이 방위각(도). 로드뷰가 단지 쪽을 바라보게 할 때 쓴다. */
function bearing(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  const rad = Math.PI / 180;
  const y = Math.sin((toLng - fromLng) * rad) * Math.cos(toLat * rad);
  const x = Math.cos(fromLat * rad) * Math.sin(toLat * rad) - Math.sin(fromLat * rad) * Math.cos(toLat * rad) * Math.cos((toLng - fromLng) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

/**
 * 단지 상세 상단 사진.
 * 등록된 사진이 있으면 그 사진을, 없거나 깨지면 카카오 로드뷰(단지 쪽을 바라보는 실제 거리 사진)를 보여 준다.
 * 로드뷰 뷰어는 사진이 도착하기 전까지 회색(#888) 화면이라, 위치 지도를 먼저 깔고 사진을 다 받은 뒤에만 로드뷰를 올린다.
 * 로드뷰가 없거나 사진을 못 받으면 지도가 그대로 남고, 지도도 안 되면 단색 배경으로 둔다.
 */
export default function AptHeroImage({ imageUrl, name, lat, lng, address }: Props) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [mode, setMode] = useState<"loading" | "roadview" | "map" | "none">("loading");
  const mapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const usePhoto = Boolean(imageUrl) && !photoFailed;

  useEffect(() => {
    if (usePhoto) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    loadKakaoMap()
      .then(async (maps) => {
        let position: any = null;
        if (lat && lng) position = new maps.LatLng(lat, lng);
        else if (address && maps.services) {
          position = await new Promise((resolve) => {
            new maps.services.Geocoder().addressSearch(address, (result: any[], status: string) => {
              resolve(status === maps.services.Status.OK && result[0] ? new maps.LatLng(Number(result[0].y), Number(result[0].x)) : null);
            });
          });
        }
        if (cancelled || !mapRef.current) return;
        if (!position) return setMode("none");

        const target = position;
        mapRef.current.innerHTML = "";
        new maps.StaticMap(mapRef.current, { center: target, level: 3, marker: { position: target } });
        setMode("map");
        new maps.RoadviewClient().getNearestPanoId(target, 120, (panoId: number | null) => {
          const box = viewRef.current;
          if (cancelled || !box || !panoId) return;
          box.innerHTML = "";
          const roadview = new maps.Roadview(box);
          let ready = false;
          maps.event.addListener(roadview, "init", () => {
            ready = true;
            const from = roadview.getPosition();
            roadview.setViewpoint({ pan: bearing(from.getLat(), from.getLng(), target.getLat(), target.getLng()), tilt: 5, zoom: 0 });
          });
          roadview.setPanoId(panoId, target);
          const started = Date.now();
          timer = setInterval(() => {
            const photos = [...box.querySelectorAll("img")].filter((img) => img.src.includes("/map_roadview/"));
            const loaded = ready && photos.length > 0 && photos.every((img) => img.complete && img.naturalWidth > 0);
            if (loaded) setMode("roadview");
            if (loaded || Date.now() - started > 20_000) clearInterval(timer);
          }, 200);
        });
      })
      .catch(() => { if (!cancelled) setMode("none"); });
    return () => { cancelled = true; clearInterval(timer); };
  }, [usePhoto, lat, lng, address]);

  if (usePhoto) {
    return <img src={imageUrl} alt={name} className="h-full w-full object-cover" onError={() => setPhotoFailed(true)} />;
  }

  return (
    <div className="absolute inset-0 bg-gradient-to-br from-slate-600 to-slate-800">
      {/* 로드뷰·지도는 배경 사진처럼만 쓰고, 위의 안내 글씨를 가리지 않도록 조작은 막는다 */}
      <div ref={mapRef} className="pointer-events-none absolute inset-0" role="img" aria-label={`${name} 위치 지도`} aria-hidden={mode === "roadview"} />
      <div ref={viewRef} className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${mode === "roadview" ? "opacity-100" : "opacity-0"}`} role="img" aria-label={`${name} 주변 로드뷰`} aria-hidden={mode !== "roadview"} />
      {(mode === "roadview" || mode === "map") && (
        <span className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white">{mode === "roadview" ? "카카오 로드뷰 · 주변 거리 사진" : "카카오맵 · 단지 위치"}</span>
      )}
    </div>
  );
}
