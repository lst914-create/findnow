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
 * 등록된 사진이 있으면 그 사진을, 없거나 깨지면 카카오 로드뷰(단지 쪽을 바라보는 실제 거리 사진)를,
 * 로드뷰가 없는 곳이면 위치 지도를 보여 준다. 셋 다 안 되면 단색 배경으로 둔다 (깨진 이미지 아이콘을 보이지 않게).
 */
export default function AptHeroImage({ imageUrl, name, lat, lng, address }: Props) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [mode, setMode] = useState<"loading" | "roadview" | "map" | "none">("loading");
  const ref = useRef<HTMLDivElement>(null);
  const usePhoto = Boolean(imageUrl) && !photoFailed;

  useEffect(() => {
    if (usePhoto) return;
    let cancelled = false;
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
        if (cancelled || !ref.current) return;
        if (!position) return setMode("none");

        const target = position;
        new maps.RoadviewClient().getNearestPanoId(target, 120, (panoId: number | null) => {
          if (cancelled || !ref.current) return;
          ref.current.innerHTML = "";
          if (panoId) {
            const roadview = new maps.Roadview(ref.current);
            roadview.setPanoId(panoId, target);
            maps.event.addListener(roadview, "init", () => {
              const from = roadview.getPosition();
              roadview.setViewpoint({ pan: bearing(from.getLat(), from.getLng(), target.getLat(), target.getLng()), tilt: 5, zoom: 0 });
            });
            setMode("roadview");
          } else {
            new maps.StaticMap(ref.current, { center: target, level: 3, marker: { position: target } });
            setMode("map");
          }
        });
      })
      .catch(() => { if (!cancelled) setMode("none"); });
    return () => { cancelled = true; };
  }, [usePhoto, lat, lng, address]);

  if (usePhoto) {
    return <img src={imageUrl} alt={name} className="h-full w-full object-cover" onError={() => setPhotoFailed(true)} />;
  }

  return (
    <div className="absolute inset-0 bg-gradient-to-br from-slate-600 to-slate-800">
      {/* 로드뷰·지도는 배경 사진처럼만 쓰고, 위의 안내 글씨를 가리지 않도록 조작은 막는다 */}
      <div ref={ref} className="pointer-events-none h-full w-full" aria-label={`${name} 주변 ${mode === "roadview" ? "로드뷰" : "위치"}`} />
      {mode === "roadview" && (
        <span className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white">카카오 로드뷰 · 주변 거리 사진</span>
      )}
    </div>
  );
}
