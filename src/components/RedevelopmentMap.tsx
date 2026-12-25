"use client";

import { useEffect, useRef, useState } from "react";
import {renewalType,renewalTypes} from "@/lib/renewalTypes";
import { RedevelopmentZone, NearbyApartment } from "@/lib/redevelopment";
import { loadKakaoMap } from "@/lib/kakaoMapLoader";
import { formatBillionPriceText } from "@/lib/representativePrice";
import { getStoredUser } from "@/lib/authStore";
import { canUse } from "@/lib/planAccess";
import ProPaywallModal from "@/components/ProPaywallModal";

interface RedevelopmentMapProps {
  typeFilter?: string;
  zones: RedevelopmentZone[];
  selectedZone: RedevelopmentZone | null;
  onSelectZone: (zone: RedevelopmentZone) => void;
  focusCoord?: { lat: number; lng: number; level?: number; ts: number } | null;
}

// 좌측 마커 표시 모드
type MarkerDataMode = "trades" | "asks" | "auctions" | "apartments";

// 우측 마커 상단 표시 기준
type MarkerBadgeCriteria = "진행단계" | "세대수" | "평당가";

// 상세 자료와 연결되지 않은 공식 경계 사업(project:…)도 원장 페이지 대신 같은 상세 시트로 연다.
// 원장에서 사업 정보를 받고, 좌표·경계는 지도가 이미 가진 폴리곤으로, 법정동은 카카오 역지오코딩으로 채운다.
let registryRequest: AbortController | null = null;
async function openRegistryProject(
  uid: string,
  select: (zone: RedevelopmentZone) => void,
  ring?: number[][],
  point?: { lat: number; lng: number },
) {
  registryRequest?.abort();
  const controller = new AbortController();
  registryRequest = controller;
  const fallback = () => window.open("/redevelopment/updates?tab=projects&q=" + encodeURIComponent(uid), "_blank", "noopener,noreferrer");
  try {
    const res = await fetch("/api/redevelopment/project?id=" + encodeURIComponent(uid), { signal: controller.signal });
    const data = res.ok ? await res.json() : null;
    if (controller.signal.aborted) return;
    if (!data?.success || !data.zone) return fallback();
    const zone: RedevelopmentZone = data.zone;
    const vertices = (ring || []).filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]));
    if (vertices.length) {
      zone.polygon = vertices.map(([lng, lat]) => ({ lat, lng }));
      zone.lat = vertices.reduce((sum, c) => sum + c[1], 0) / vertices.length;
      zone.lng = vertices.reduce((sum, c) => sum + c[0], 0) / vertices.length;
    } else if (point && !zone.lat) {
      zone.lat = point.lat;
      zone.lng = point.lng;
    }
    // 원장 주소가 비었거나 법정동이 없으면 실거래 조회가 안 되므로 좌표로 법정동을 찾아 붙인다.
    const rest = zone.address.split(/\s+/).slice(2).join(" ");
    const geocoder = window.kakao?.maps?.services?.Geocoder;
    if (zone.lat && geocoder && !/[가-힣\d](동\d*가?|읍|면|리|가)(\s|\d|$)/.test(rest)) {
      const region = await new Promise<string>((resolve) => {
        new geocoder().coord2RegionCode(zone.lng, zone.lat, (result: { region_type: string; address_name: string }[], status: string) => {
          resolve(status === window.kakao.maps.services.Status.OK ? result.find((r) => r.region_type === "B")?.address_name || "" : "");
        });
      });
      if (controller.signal.aborted) return;
      if (region) zone.address = [region, rest].filter(Boolean).join(" ");
    }
    select(zone);
  } catch {
    if (!controller.signal.aborted) fallback();
  }
}

export default function RedevelopmentMap({
  typeFilter="전체",
  zones,
  selectedZone,
  onSelectZone,
  focusCoord,
}: RedevelopmentMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const kakaoMapInstanceRef = useRef<any>(null);
  const overlaysRef = useRef<any[]>([]);
  const polygonsRef = useRef<any[]>([]);
  const wfsPolygonsRef = useRef(new Map<string,any>());
  const selection = useRef(onSelectZone);
  useEffect(()=>{selection.current=onSelectZone},[onSelectZone]);
  const wfsInfoOverlayRef = useRef<any>(null);
  const aptOverlaysRef = useRef<any[]>([]);
  const measurePathRef = useRef<any[]>([]);
  const measurePolylineRef = useRef<any>(null);
  const measureMarkersRef = useRef<any[]>([]);
  const measureLabelRef = useRef<any>(null);
  const roadviewContainerRef = useRef<HTMLDivElement>(null);
  const roadviewRef = useRef<any>(null);
  const roadviewClientRef = useRef<any>(null);

  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapError, setMapError] = useState(false);

  // 🏛️ 국토교통부 브이월드(VWorld) 공식 법적 지적 경계선(WFS) 연동 상태
  const [useOfficialWfs, setUseOfficialWfs] = useState(true);
  const [wfsStatus, setWfsStatus] = useState<{
    loading: boolean;
    hasKey: boolean;
    count: number;
    message?: string;
  }>({
    loading: false,
    hasKey: true,
    count: 0,
  });

  // 🔴 [좌측 빨간 상자] 마커 데이터 표시 모드
  const [markerMode, setMarkerMode] = useState<MarkerDataMode>("trades");
  const [showApartments, setShowApartments] = useState(true); // '단지' 토글

  // 🔴 [우측 빨간 상자] 레이어 및 지도 분석 도구
  // The bundled polygons are reference approximations. Only show them on request;
  // official legal boundaries are loaded from VWorld when available.
  const [showVirtualZone, setShowVirtualZone] = useState(false);
  const [useDistrict, setUseDistrict] = useState(false); // 지적도
  const [isSkyview, setIsSkyview] = useState(false); // 위성뷰
  const [showDeterioration, setShowDeterioration] = useState(false); // 노후도
  const [showLandUse, setShowLandUse] = useState(false); // 용도지역
  const [showTerrain, setShowTerrain] = useState(false); // 경사도(지형도)
  const [showRoadview, setShowRoadview] = useState(false);
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measurePointCount, setMeasurePointCount] = useState(0);
  const [measureDistanceText, setMeasureDistanceText] = useState("");
  const [roadviewStatus, setRoadviewStatus] = useState("지도를 클릭해 로드뷰 위치를 바꿀 수 있습니다.");
  const [badgeCriteria, setBadgeCriteria] = useState<MarkerBadgeCriteria>("진행단계"); // 표시 기준
  const [proPrompt, setProPrompt] = useState<string | null>(null);

  // 단계별 테마 색상 반환
  const getStageColor = (status: RedevelopmentZone["status"]) => {
    switch (status) {
      case "이주철거":
      case "착공":
        return { bg: "#f59e0b", border: "#d97706", text: "#fff" }; // 앰버
      case "관리처분인가":
        return { bg: "#8b5cf6", border: "#7c3aed", text: "#fff" }; // 보라
      case "사업시행인가":
        return { bg: "#2563eb", border: "#1d4ed8", text: "#fff" }; // 블루
      case "건축심의":
        return { bg: "#10b981", border: "#059669", text: "#fff" }; // 에메랄드
      case "조합설립인가":
        return { bg: "#0284c7", border: "#0369a1", text: "#fff" }; // 하늘
      default:
        return { bg: "#e11d48", border: "#be123c", text: "#fff" }; // 로즈
    }
  };

  // 지도 초기화
  useEffect(() => {
    let isMounted = true;

    loadKakaoMap()
      .then((kakaoMaps) => {
        if (!isMounted || !mapContainerRef.current) return;

        const initialCenter = selectedZone
          ? new kakaoMaps.LatLng(selectedZone.lat, selectedZone.lng)
          : new kakaoMaps.LatLng(37.6115, 127.0425); // 장위동 중심

        const options = {
          center: initialCenter,
          level: 6,
        };

        const map = new kakaoMaps.Map(mapContainerRef.current, options);
        kakaoMapInstanceRef.current = map;

        setMapLoaded(true);
      })
      .catch((err) => {
        console.error("Failed to load Kakao Map for Redevelopment:", err);
        setMapError(true);
      });

    return () => {
      isMounted = false;
      if (mapContainerRef.current) {
        mapContainerRef.current.innerHTML = "";
      }
      kakaoMapInstanceRef.current = null;
    };
  }, []);

  // 패널 접기/펼치기 등으로 지도 컨테이너 크기 변경 시 relayout 호출
  useEffect(() => {
    if (!mapLoaded || !mapContainerRef.current || !kakaoMapInstanceRef.current) return;
    const container = mapContainerRef.current;
    const handleResize = () => {
      kakaoMapInstanceRef.current?.relayout();
    };
    const observer = new ResizeObserver(handleResize);
    observer.observe(container);
    window.addEventListener("resize", handleResize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [mapLoaded]);


  // 1. 카카오맵 레이어 (지적도, 스카이뷰, 지형도) 상태 반영
  useEffect(() => {
    if (!mapLoaded || !window.kakao || !kakaoMapInstanceRef.current) return;
    const kakaoMaps = window.kakao.maps;
    const map = kakaoMapInstanceRef.current;

    // 지적도 (USE_DISTRICT)
    if (useDistrict) {
      map.addOverlayMapTypeId(kakaoMaps.MapTypeId.USE_DISTRICT);
    } else {
      map.removeOverlayMapTypeId(kakaoMaps.MapTypeId.USE_DISTRICT);
    }

    // 스카이뷰 (HYBRID vs ROADMAP)
    if (isSkyview) {
      map.setMapTypeId(kakaoMaps.MapTypeId.HYBRID);
    } else {
      map.setMapTypeId(kakaoMaps.MapTypeId.ROADMAP);
    }

    // 지형도 (TERRAIN)
    if (showTerrain) {
      map.addOverlayMapTypeId(kakaoMaps.MapTypeId.TERRAIN);
    } else {
      map.removeOverlayMapTypeId(kakaoMaps.MapTypeId.TERRAIN);
    }

  }, [mapLoaded, useDistrict, isSkyview, showTerrain]);

  // 거리재기: 안내창 대신 지도 클릭 이벤트를 활성화하고 누적 선 길이를 표시합니다.
  useEffect(() => {
    if (!mapLoaded || !window.kakao?.maps || !kakaoMapInstanceRef.current || !isMeasuring) return;
    const kakaoMaps = window.kakao.maps;
    const map = kakaoMapInstanceRef.current;
    map.setCursor?.("crosshair");

    const onMapClick = (event: any) => {
      const position = event.latLng;
      measurePathRef.current = [...measurePathRef.current, position];
      const points = measurePathRef.current;

      if (!measurePolylineRef.current) {
        measurePolylineRef.current = new kakaoMaps.Polyline({
          path: points,
          strokeWeight: 4,
          strokeColor: "#2563eb",
          strokeOpacity: 0.9,
          strokeStyle: "solid",
        });
        measurePolylineRef.current.setMap(map);
      } else {
        measurePolylineRef.current.setPath(points);
      }

      measureMarkersRef.current.push(new kakaoMaps.Marker({ map, position }));

      let meters = 0;
      for (let i = 1; i < points.length; i += 1) {
        const lat1 = points[i - 1].getLat() * Math.PI / 180;
        const lat2 = points[i].getLat() * Math.PI / 180;
        const dLat = lat2 - lat1;
        const dLng = (points[i].getLng() - points[i - 1].getLng()) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
        meters += 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      }
      const distance = meters >= 1000 ? `${(meters / 1000).toFixed(2)}km` : `${Math.round(meters)}m`;
      const content = `<div style="padding:5px 9px;border-radius:999px;background:#0f172a;color:#fff;font:700 12px sans-serif;white-space:nowrap;box-shadow:0 2px 8px #0003">${points.length === 1 ? "시작" : distance}</div>`;
      measureLabelRef.current?.setMap(null);
      measureLabelRef.current = new kakaoMaps.CustomOverlay({ position, content, yAnchor: 1.6, zIndex: 50 });
      measureLabelRef.current.setMap(map);
      setMeasurePointCount(points.length);
      setMeasureDistanceText(points.length < 2 ? "첫 지점을 선택했습니다. 다음 지점을 클릭하세요." : `누적 직선거리 ${distance}`);
    };

    kakaoMaps.event.addListener(map, "click", onMapClick);
    return () => {
      kakaoMaps.event.removeListener(map, "click", onMapClick);
      map.setCursor?.("default");
    };
  }, [mapLoaded, isMeasuring]);

  // 실제 사진 파노라마를 여는 카카오 로드뷰. 해당 위치에 촬영본이 없으면 안내합니다.
  useEffect(() => {
    if (!mapLoaded || !showRoadview || !window.kakao?.maps || !kakaoMapInstanceRef.current || !roadviewContainerRef.current) return;
    const kakaoMaps = window.kakao.maps;
    const map = kakaoMapInstanceRef.current;
    const roadview = new kakaoMaps.Roadview(roadviewContainerRef.current);
    const client = new kakaoMaps.RoadviewClient();
    roadviewRef.current = roadview;
    roadviewClientRef.current = client;

    const openNearest = (position: any) => {
      setRoadviewStatus("주변 거리뷰 사진을 찾는 중입니다...");
      client.getNearestPanoId(position, 100, (panoId: number | null) => {
        if (!panoId) {
          setRoadviewStatus("이 위치 주변에는 촬영된 거리뷰가 없습니다. 지도의 다른 지점을 클릭해 보세요.");
          return;
        }
        roadview.setPanoId(panoId, position);
        setRoadviewStatus("로드뷰 사진을 표시 중입니다. 지도를 클릭하면 위치를 바꿀 수 있습니다.");
      });
    };

    const onMapClick = (event: any) => openNearest(event.latLng);
    kakaoMaps.event.addListener(map, "click", onMapClick);
    const center = map.getCenter();
    openNearest(center);

    return () => {
      kakaoMaps.event.removeListener(map, "click", onMapClick);
      roadviewRef.current = null;
      roadviewClientRef.current = null;
    };
  }, [mapLoaded, showRoadview]);

  // 공식 정비구역 경계는 VWorld 정비사업 레이어의 원본 GeoJSON을 사용한다.
  useEffect(() => {
    if (!mapLoaded || !window.kakao || !kakaoMapInstanceRef.current) return;
    const kakaoMaps = window.kakao.maps;
    const map = kakaoMapInstanceRef.current;

    // WFS 비활성화 시 기존 WFS 폴리곤 제거 후 종료
    if (!useOfficialWfs) {
      wfsPolygonsRef.current.forEach((p) => p.setMap(null));
      wfsPolygonsRef.current.clear();
      if (wfsInfoOverlayRef.current) {
        wfsInfoOverlayRef.current.setMap(null);
      }
      setWfsStatus((prev) => ({ ...prev, count: 0 }));
      return;
    }

    let debounceTimer: NodeJS.Timeout | null = null;
    let activeRequest: AbortController | undefined;

    const fetchOfficialWfsPolygons = async () => {
      activeRequest?.abort();
      const controller = new AbortController();
      activeRequest = controller;
      try {
        const bounds = map.getBounds();
        if (!bounds) return;
        const sw = bounds.getSouthWest();
        const ne = bounds.getNorthEast();

        // 줌 레벨이 너무 멀면 (전국 단위) WFS 호출 자제 (레벨 7 이하일 때만 정밀 지적선 조회)
        const currentLevel = map.getLevel();
        if (currentLevel > 7) {
          wfsPolygonsRef.current.forEach(p => p.setMap(null));
          wfsPolygonsRef.current.clear();
          wfsInfoOverlayRef.current?.setMap(null);
          setWfsStatus(prev => ({ ...prev, loading:false,count: 0 }));
          // 화면이 너무 축소된 상태일 때는 마커 중심 보기
          return;
        }

        setWfsStatus((prev) => ({ ...prev, loading: true }));

        const bbox = `${sw.getLng().toFixed(5)},${sw.getLat().toFixed(5)},${ne.getLng().toFixed(5)},${ne.getLat().toFixed(5)}`;
        const res = await fetch(`/api/redevelopment/wfs?bbox=${bbox}`, {signal:controller.signal});
        const data = await res.json();
        if (controller.signal.aborted) return;
        setWfsStatus(prev=>({
          loading: false,
          hasKey: data.hasApiKey !== false,
          count: prev.count,
          message: data.message || (!res.ok ? "정비구역 조회에 실패했습니다." : undefined),
        }));
        const layers=wfsPolygonsRef.current;
        const keep=new Set<string>();
        if (!res.ok || !data.success || !Array.isArray(data.features)) return;
        let displayed = 0;
        for (const marker of data.noticeMarkers || []) {
          if(typeFilter!=="전체"&&renewalType(marker.type)!==typeFilter)continue;
          const link=document.createElement("a");
          if(!/^project:[a-f0-9]{32}$/.test(marker.id))continue;
          if(currentLevel>5&&marker.point.parcel)continue;
          const markerKey=JSON.stringify([marker.id,marker.point,marker.name,marker.stage,marker.latest?.title]);
          keep.add(markerKey);
          if(layers.has(markerKey))continue;
          link.href="/redevelopment/updates?tab=projects&q="+encodeURIComponent(marker.id);
          link.addEventListener("click",(event)=>{
            event.preventDefault();
            openRegistryProject(marker.id,(zone)=>selection.current(zone),undefined,marker.point);
          });
          link.title=marker.latest?.title||marker.name;
          link.textContent=marker.name+" · "+(marker.stage||marker.type);

          link.style.cssText="display:block;max-width:175px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#4338ca;background:white;border:1px dashed #6366f1;padding:6px 9px;border-radius:10px;font-size:11px;font-weight:700";
          const overlay=new kakaoMaps.CustomOverlay({map,position:new kakaoMaps.LatLng(marker.point.lat,marker.point.lng),content:link,clickable:true,zIndex:22});
          layers.set(markerKey,overlay);
        }

        data.features.forEach((feature: any) => {
          const geom = feature.geometry;
          if (!geom || !geom.coordinates) return;

          const props = feature.properties || {};
          const propertyText = (keys: string[]) => {
            const key = keys.find((candidate) => props[candidate] != null && String(props[candidate]).trim());
            return key ? String(props[key]) : "";
          };
          const zoneName = propertyText(["NAM", "NAM_", "UQ_NM", "UQ_NM_K", "ZONE_NM", "name", "NAME"]) || "정비사업구역";
          const sourceName = String(props.__boundaryLayer || "법적 정비구역");
          const matchedZoneId = String(props.__matchedZoneId || "");
          const matchedZone = matchedZoneId ? zones.find((zone) => zone.id === matchedZoneId) || null : null;
          // 이름/위치가 확인되지 않은 VWorld 경계와 일반 도시계획 폴리곤은
          // 정비사업 구역처럼 보일 수 있어 사업 데이터와 연결된 경계만 표시한다.
          const project = !matchedZone ? props.__project : null;
          const officialPlan = project?.url === "https://data.seoul.go.kr/dataList/OA-22712/F/1/datasetView.do";
          const category=renewalType(matchedZone?.type||project?.type);
          if (!renewalTypes.slice(0,9).some(t=>t===category)||(typeFilter!=="전체"&&category!==typeFilter)) return;
          const color = project?.early ? "#6366f1" : "#0f766e";
          const polygons: number[][][][] =
            geom.type === "Polygon"
              ? [geom.coordinates]
              : geom.type === "MultiPolygon"
                ? geom.coordinates
                : [];

          let drawn = false;
          polygons.forEach((polygonCoords) => {
            const polygonKey=JSON.stringify([matchedZoneId,project?.uid,project?.stage,project?.name,color,polygonCoords]);
            keep.add(polygonKey);
            if(layers.has(polygonKey)){
              if(!drawn)displayed++;
              drawn=true;
              return;
            }
            const paths = polygonCoords
              .filter((ring: number[][]) => Array.isArray(ring) && ring.length >= 4)
              .map((ring: number[][]) => ring.map((c) => new kakaoMaps.LatLng(c[1], c[0])));
            if (!paths.length) return;

            const polygon = new kakaoMaps.Polygon({
              path: paths,
              strokeWeight: 1.5,
              strokeColor: color,
              strokeOpacity: 0.92,
              strokeStyle: project?.early ? "shortdash" : "solid",
              fillColor: project?.early ? "#818cf8" : "#14b8a6",
              fillOpacity: 0.13,
              zIndex: 10,
            });

            polygon.setMap(map);
            if (!drawn) displayed++;
            drawn = true;

            // 호버 인터랙션
            kakaoMaps.event.addListener(polygon, "mouseover", (mouseEvent: any) => {
              polygon.setOptions({
                strokeWeight: 2.5,
                strokeColor: "#115e59",
                fillOpacity: 0.24,
              });

              if (!wfsInfoOverlayRef.current) {
                const infoDiv = document.createElement("div");
                infoDiv.className = "wfs-tooltip";
                infoDiv.style.cssText =
                  "background: rgba(15,23,42,0.94); color: #fff; padding: 7px 10px; border-radius: 9px; font-size: 11px; font-weight: 700; box-shadow: 0 5px 16px rgba(15,23,42,0.24); border: 1px solid rgba(255,255,255,0.2); pointer-events: none; white-space: nowrap;";
                wfsInfoOverlayRef.current = new kakaoMaps.CustomOverlay({
                  content: infoDiv,
                  yAnchor: 1.3,
                  zIndex: 45,
                });
              }

              const tooltipEl = wfsInfoOverlayRef.current.getContent() as HTMLElement;
              if (tooltipEl) {
                tooltipEl.textContent = matchedZone
                  ? `🏛️ ${matchedZone.type} · ${matchedZone.name}`
                  : [project?.type || sourceName, project?.name || zoneName, project?.stage].filter(Boolean).join(" · ");
              }
              wfsInfoOverlayRef.current.setPosition(mouseEvent.latLng);
              wfsInfoOverlayRef.current.setMap(map);
            });

            kakaoMaps.event.addListener(polygon, "mouseout", () => {
              polygon.setOptions({
                strokeWeight: 1.5,
                strokeColor: color,
                fillOpacity: 0.13,
              });
              if (wfsInfoOverlayRef.current) {
                wfsInfoOverlayRef.current.setMap(null);
              }
            });

            // 클릭 시 해당 구역과 이름이 매칭되는 존 선택
            kakaoMaps.event.addListener(polygon, "click", () => {
              if((!matchedZoneId||!zones.some(z=>z.id===matchedZoneId))&&/^project:[a-f0-9]{32}$/.test(project?.uid||"")){
                openRegistryProject(project.uid,(zone)=>selection.current(zone),polygonCoords[0]);
                return;
              }
              const matchedZone = matchedZoneId
                ? zones.find((zone) => zone.id === matchedZoneId)
                : !props.__boundaryKey
                  ? zones.find((zone) => zone.name.replace(/\s+/g, "").includes(zoneName.replace(/\s+/g, "")) || zoneName.replace(/\s+/g, "").includes(zone.name.replace(/\s+/g, "")))
                  : undefined;
              if (matchedZone) {
                selection.current(matchedZone);
              } else if (project?.latest?.url?.startsWith("https://")) {
                window.open(project.latest.url, "_blank", "noopener,noreferrer");
              } else if (officialPlan || project?.url === "https://dynamice.busan.go.kr/home/BARA_0000000000215/main.do" || project?.url?.startsWith("https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?seq=")) {
                window.open(project.url, "_blank", "noopener,noreferrer");
              }
            });

            layers.set(polygonKey,polygon);
          });
        });
        layers.forEach((layer,key)=>{
          if(!keep.has(key)){layer.setMap(null);layers.delete(key)}
        });
        setWfsStatus(prev => ({ ...prev, count: displayed }));
      } catch (err) {
        if (!controller.signal.aborted) console.error("[WFS Auto Fetch Error]:", err);
      } finally {
        if (!controller.signal.aborted) setWfsStatus((prev) => ({ ...prev, loading: false }));
      }
    };

    // 지도가 멈췄을 때(idle) 디바운스로 실시간 공식 지적선 호출
    const invalidate = () => {
      activeRequest?.abort();
      if(debounceTimer)clearTimeout(debounceTimer);
      wfsInfoOverlayRef.current?.setMap(null);
    };
    kakaoMaps.event.addListener(map,"bounds_changed",invalidate);
    const handleIdle = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchOfficialWfsPolygons();
      }, 350);
    };

    kakaoMaps.event.addListener(map, "idle", handleIdle);
    // 최초 진입 시 즉시 1회 로드
    fetchOfficialWfsPolygons();

    return () => {
      activeRequest?.abort();
      if (debounceTimer) clearTimeout(debounceTimer);
      kakaoMaps.event.removeListener(map,"bounds_changed",invalidate);
      kakaoMaps.event.removeListener(map, "idle", handleIdle);
      wfsPolygonsRef.current.forEach((p) => p.setMap(null));
      wfsPolygonsRef.current.clear();
      if (wfsInfoOverlayRef.current) {
        wfsInfoOverlayRef.current.setMap(null);
      }
    };
  }, [mapLoaded, useOfficialWfs, zones,typeFilter]);

  // 2. 구역 마커 & 폴리곤 & 인근 아파트 단지 핀 렌더링
  useEffect(() => {
    if (!mapLoaded || !window.kakao || !window.kakao.maps || !kakaoMapInstanceRef.current)
      return;

    const kakaoMaps = window.kakao.maps;
    const map = kakaoMapInstanceRef.current;

    // 기존 오버레이 및 폴리곤 제거
    overlaysRef.current.forEach((overlay) => overlay.setMap(null));
    overlaysRef.current = [];

    polygonsRef.current.forEach((polygon) => polygon.setMap(null));
    polygonsRef.current = [];

    aptOverlaysRef.current.forEach((overlay) => overlay.setMap(null));
    aptOverlaysRef.current = [];

    // --- [A] 정비구역 렌더링 ---
    zones.forEach((zone) => {
      const isSelected = selectedZone?.id === zone.id;
      const color = getStageColor(zone.status);

      // (1) 폴리곤 (가상구역/경계선 토글)
      if (showVirtualZone && zone.polygon && zone.polygon.length > 2) {
        const path = zone.polygon.map(
          (coord) => new kakaoMaps.LatLng(coord.lat, coord.lng)
        );

        // 노후도 모드 켜져있을 경우 노후도 비율에 따른 색상 강조
        const fillColor = showDeterioration
          ? zone.zoneStatus && zone.zoneStatus.deteriorationRate >= 80
            ? "#dc2626"
            : "#ea580c"
          : color.bg;

        const polygon = new kakaoMaps.Polygon({
          path: path,
          strokeWeight: isSelected ? 3.5 : 2.2,
          strokeColor: isSelected ? "#0f172a" : color.border,
          strokeOpacity: isSelected ? 0.95 : 0.85,
          strokeStyle: "solid",
          fillColor: fillColor,
          fillOpacity: showDeterioration ? 0.48 : isSelected ? 0.4 : 0.26,
        });

        polygon.setMap(map);

        kakaoMaps.event.addListener(polygon, "mouseover", () => {
          if (selectedZone?.id !== zone.id) {
            polygon.setOptions({ strokeWeight: 3, fillOpacity: 0.35 });
          }
        });

        kakaoMaps.event.addListener(polygon, "mouseout", () => {
          if (selectedZone?.id !== zone.id) {
            polygon.setOptions({
              strokeWeight: 2,
              fillOpacity: showDeterioration ? 0.45 : 0.22,
            });
          }
        });

        kakaoMaps.event.addListener(polygon, "click", () => {
          selection.current(zone);
        });

        polygonsRef.current.push(polygon);
      }

      // (2) 구역 마커 (Custom Overlay)
      const contentDiv = document.createElement("div");
      contentDiv.className = "custom-zone-marker";
      contentDiv.style.cursor = "pointer";
      contentDiv.style.position = "relative";
      contentDiv.style.transform = isSelected ? "scale(1.1) translateY(-6px)" : "scale(1)";
      contentDiv.style.transition = "transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)";
      contentDiv.style.zIndex = isSelected ? "35" : "15";

      // 뱃지 표시 기준에 따른 상단 뱃지 텍스트
      let topBadgeText: string = zone.status;
      if (badgeCriteria === "세대수") {
        topBadgeText = `${zone.totalUnits.toLocaleString()}세대`;
      } else if (badgeCriteria === "평당가") {
        topBadgeText = zone.avgLandPricePerPyeongManwon
          ? `${Math.round(zone.avgLandPricePerPyeongManwon).toLocaleString()}만/평`
          : zone.recentTradePriceDisplay;
      }

      // 마커 모드(실거래 / 매물 / 경매)에 따른 메인 라인 텍스트
      let mainPriceLine = `대지 ${
        zone.avgLandPricePerPyeongManwon
          ? Math.round(zone.avgLandPricePerPyeongManwon).toLocaleString() + "만/평"
          : zone.recentTradePriceDisplay
      }`;
      let subLine = `${zone.totalUnits.toLocaleString()}세대${zone.generalRatio ? ` · ${zone.generalRatio}% 분양` : ""}`;

      if (markerMode === "asks") {
        mainPriceLine = "등록 매물 "+(zone.approvedListingCount==null?"조회 대기":zone.approvedListingCount+"건");
        subLine = `P ${zone.estimatedPremiumDisplay}`;
      } else if (markerMode === "auctions") {
        mainPriceLine = zone.auctionCount==null?"공매 조회 대기":"온비드 공매 "+zone.auctionCount+"건";
        subLine = "구역 선택 후 조회";
      }
      mainPriceLine = formatBillionPriceText(mainPriceLine);
      topBadgeText = formatBillionPriceText(topBadgeText);
      subLine = formatBillionPriceText(subLine);

      contentDiv.innerHTML = `
        <div style="
          background: #ffffff;
          border-radius: 14px;
          box-shadow: 0 4px 16px rgba(0,0,0,0.2), 0 1px 3px rgba(0,0,0,0.1);
          border: 2px solid ${isSelected ? "#1e293b" : "#e2e8f0"};
          padding: 6px 10px;
          min-width: 110px;
          text-align: center;
          font-family: inherit;
        ">
          <div style="display: flex; align-items: center; justify-content: center; gap: 4px; margin-bottom: 2px;">
            <span style="
              background: ${color.bg};
              color: ${color.text};
              font-size: 10px;
              font-weight: 700;
              padding: 2px 6px;
              border-radius: 6px;
              letter-spacing: -0.2px;
            ">${topBadgeText}</span>
            <span style="font-size: 11px; color: #64748b; font-weight: 600;">${zone.type}</span>
          </div>
          <div style="font-size: 13px; font-weight: 800; color: #0f172a; white-space: nowrap; letter-spacing: -0.3px;">
            ${zone.name}
          </div>
          <div style="font-size: 11px; font-weight: 700; color: ${
            markerMode === "asks" ? "#7c3aed" : "#2563eb"
          }; margin-top: 1px;">
            ${mainPriceLine}
          </div>
          <div style="font-size: 10px; color: #94a3b8; font-weight: 500;">
            ${subLine}
          </div>
        </div>
        <div style="
          width: 0;
          height: 0;
          border-left: 6px solid transparent;
          border-right: 6px solid transparent;
          border-top: 6px solid ${isSelected ? "#1e293b" : "#ffffff"};
          margin: -1px auto 0;
        "></div>
      `;

      contentDiv.addEventListener("click", () => {
        selection.current(zone);
      });

      const position = new kakaoMaps.LatLng(zone.lat, zone.lng);
      const customOverlay = new kakaoMaps.CustomOverlay({
        position: position,
        content: contentDiv,
        yAnchor: 1.15,
      });

      customOverlay.setMap(map);
      overlaysRef.current.push(customOverlay);
    });

    // --- [B] 인근 아파트 단지 핀 렌더링 (재개발닷컴 시그니처 단지 마커) ---
    if (showApartments && selectedZone && selectedZone.nearbyApartments) {
      // 선택된 구역 주변 가상 좌표 오프셋으로 아파트 핀 생성
      const offsets = [
        { lat: 0.004, lng: -0.005 },
        { lat: 0.005, lng: 0.006 },
        { lat: -0.004, lng: 0.005 },
        { lat: -0.005, lng: -0.004 },
      ];

      selectedZone.nearbyApartments.forEach((apt, idx) => {
        const offset = offsets[idx % offsets.length];
        const aptLat = selectedZone.lat + offset.lat;
        const aptLng = selectedZone.lng + offset.lng;

        const aptDiv = document.createElement("div");
        aptDiv.style.cursor = "pointer";
        aptDiv.style.zIndex = "25";

        // 재개발닷컴 스타일의 [84 11.5억] 파란색 둥근 배지
        aptDiv.innerHTML = `
          <div style="
            display: inline-flex;
            align-items: center;
            background: #2563eb;
            color: #ffffff;
            border-radius: 9999px;
            padding: 3px 8px;
            font-size: 11px;
            font-weight: 800;
            box-shadow: 0 2px 8px rgba(37,99,235,0.4);
            border: 1.5px solid #ffffff;
            white-space: nowrap;
          ">
            <span style="opacity: 0.8; font-size: 9px; margin-right: 3px;">84</span>
            <span>${formatBillionPriceText(apt.recentPriceDisplay)}</span>
          </div>
          <div style="
            background: rgba(15,23,42,0.85);
            color: #ffffff;
            font-size: 9px;
            font-weight: 600;
            border-radius: 4px;
            padding: 1px 4px;
            margin-top: 2px;
            text-align: center;
            white-space: nowrap;
          ">${apt.name}</div>
        `;

        const aptOverlay = new kakaoMaps.CustomOverlay({
          position: new kakaoMaps.LatLng(aptLat, aptLng),
          content: aptDiv,
          yAnchor: 1.1,
        });

        aptOverlay.setMap(map);
        aptOverlaysRef.current.push(aptOverlay);
      });
    }
  }, [
    zones,
    selectedZone,
    mapLoaded,
    showVirtualZone,
    showDeterioration,
    markerMode,
    showApartments,
    badgeCriteria,
  ]);

  // 선택된 구역 변경 시 중심 이동
  useEffect(() => {
    // 원장 구역은 좌표가 없을 수 있다(0,0) — 그때는 지도를 옮기지 않는다.
    // 링크(?zone=…)로 들어오면 구역이 지도보다 먼저 정해지므로, 지도가 준비된 뒤에도 한 번 더 실행한다.
    if (!mapLoaded || !selectedZone || !selectedZone.lat || !selectedZone.lng || !kakaoMapInstanceRef.current || !window.kakao) return;
    const kakaoMaps = window.kakao.maps;
    const map = kakaoMapInstanceRef.current;
    
    // 목록에서 선택되어 지도가 방금 활성화된 경우를 위해 relayout 먼저 호출
    map.relayout();
    const moveLatLon = new kakaoMaps.LatLng(selectedZone.lat, selectedZone.lng);
    const from = map.getCenter();
    if (Math.abs(from.getLat() - selectedZone.lat) > 0.05 || Math.abs(from.getLng() - selectedZone.lng) > 0.05) {
      // 먼 곳은 이동·확대 애니메이션이 겹치면 엉뚱한 곳에 멈출 수 있어 바로 옮긴다.
      if (map.getLevel() > 5) map.setLevel(5);
      map.setCenter(moveLatLon);
      return;
    }
    map.panTo(moveLatLon);
    if (map.getLevel() > 5) {
      map.setLevel(5, { animate: true });
    }
  }, [selectedZone, mapLoaded]);

  // 검색창 검색 결과 위치로 지도 중심 이동
  useEffect(() => {
    // 검색이 지도 SDK 초기화보다 먼저 끝난 경우에도 준비가 완료되면 이동한다.
    if (!mapLoaded || !focusCoord || !kakaoMapInstanceRef.current || !window.kakao) return;
    const kakaoMaps = window.kakao.maps;
    const map = kakaoMapInstanceRef.current;

    map.relayout();
    if (focusCoord.level) {
      map.setLevel(focusCoord.level, { animate: true });
    }
    map.panTo(new kakaoMaps.LatLng(focusCoord.lat, focusCoord.lng));
  }, [focusCoord, mapLoaded]);

  const clearMeasurement = () => {
    measurePolylineRef.current?.setMap(null);
    measurePolylineRef.current = null;
    measureMarkersRef.current.forEach((marker) => marker.setMap(null));
    measureMarkersRef.current = [];
    measureLabelRef.current?.setMap(null);
    measureLabelRef.current = null;
    measurePathRef.current = [];
    setMeasurePointCount(0);
    setMeasureDistanceText("");
    setIsMeasuring(false);
  };

  return (
    <div className="relative w-full h-full bg-slate-100 overflow-hidden font-sans">
      <ProPaywallModal open={Boolean(proPrompt)} feature={proPrompt || ""} trialAvailable={false} onClose={() => setProPrompt(null)} />
      <div ref={mapContainerRef} className="absolute inset-0" style={{ touchAction: 'none' }} />

      {showRoadview && (
        <section className="absolute left-16 top-3 z-40 w-[min(440px,calc(100%-5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2">
            <div className="min-w-0">
              <strong className="text-xs font-black text-slate-800">카카오 거리뷰</strong>
              <p className="truncate text-[10px] text-slate-500">{roadviewStatus}</p>
            </div>
            <button onClick={() => setShowRoadview(false)} className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100" aria-label="거리뷰 닫기">닫기</button>
          </header>
          <div ref={roadviewContainerRef} className="h-[min(300px,42vh)] min-h-44 w-full bg-slate-100" />
        </section>
      )}

      {(isMeasuring || measurePointCount > 0) && (
        <section className="absolute left-1/2 top-3 z-40 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-blue-200 bg-white/95 px-3 py-2 shadow-lg backdrop-blur">
          <span className="min-w-0 truncate text-[11px] font-semibold text-slate-700">
            {isMeasuring ? (measureDistanceText || "지도를 클릭해 측정 지점을 추가하세요") : `측정 완료 · ${measureDistanceText || "지점 없음"}`}
          </span>
          {isMeasuring && <button onClick={() => setIsMeasuring(false)} className="shrink-0 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[10px] font-bold text-white">완료</button>}
          <button onClick={clearMeasurement} className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[10px] font-bold text-slate-600">초기화</button>
        </section>
      )}

      {/* 로딩 표시 (스켈레톤 및 지능형 인디케이터) */}
      {!mapLoaded && !mapError && (
        <div className="absolute inset-0 bg-slate-50/95 backdrop-blur-sm flex flex-col items-center justify-center p-4 z-30">
          <div className="w-full max-w-xs bg-white p-5 rounded-3xl shadow-lg border border-slate-200/80 text-center space-y-3 animate-fadeIn">
            <div className="flex items-center justify-center gap-2">
              <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
              <span className="text-xs font-black text-slate-800">재개발 정비구역 지도 연결 중...</span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium">전국 정비구역 인허가 위치를 불러옵니다</p>
          </div>
        </div>
      )}

      {/* 에러 폴백 */}
      {mapError && (
        <div className="absolute inset-0 bg-slate-100 flex flex-col items-center justify-center p-6 text-center">
          <div className="text-4xl mb-2">🗺️</div>
          <p className="text-slate-700 font-semibold mb-1">지도를 불러올 수 없습니다.</p>
          <p className="text-slate-500 text-xs">네트워크 상태를 확인해주세요.</p>
        </div>
      )}

      {/* ======================================================== */}
      {/* 🔴 [좌측 빨간 상자] 마커 모드 토글 - 모바일에서는 top-auto bottom-32 */}
      {/* ======================================================== */}
      <div className="absolute top-auto bottom-28 md:top-20 md:bottom-auto left-3 md:left-4 z-20 flex flex-col bg-white rounded-xl md:rounded-2xl shadow-xl border border-slate-200/90 p-1 gap-0.5 md:gap-1 select-none backdrop-blur-md h-auto">
        <button
          onClick={() => setMarkerMode("trades")}
          className={`flex items-center justify-center px-3 py-2 rounded-xl text-xs font-bold transition-all ${
            markerMode === "trades"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
          title="실거래가 기준 마커"
        >
          <span className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                markerMode === "trades" ? "bg-blue-400" : "bg-slate-300"
              }`}
            />
            실거래
          </span>
        </button>

        <button
          onClick={() => setMarkerMode("asks")}
          className={`flex items-center justify-center px-3 py-2 rounded-xl text-xs font-bold transition-all ${
            markerMode === "asks"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
          title="승인된 구역 매물 수 표시"
        >
          매물
        </button>

        <button
          onClick={() => setMarkerMode("auctions")}
          className={`flex items-center justify-center px-3 py-2 rounded-xl text-xs font-bold transition-all ${
            markerMode === "auctions"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
          title="법원경매 및 온비드 조회 안내"
        >
          경공매
        </button>
        {markerMode==="auctions"&&<a className="rounded-lg bg-white p-2 text-xs font-bold text-blue-700" href="/redevelopment/updates?tab=onbid">전국 공매 ↗</a>}

        {/* '단지' 버튼: 재개발닷컴처럼 파란색 배경 강조 토글 */}
        <button
          onClick={() => setShowApartments((prev) => !prev)}
          className={`flex items-center justify-center px-3 py-2 rounded-xl text-xs font-black transition-all ${
            showApartments
              ? "bg-blue-600 text-white shadow-md shadow-blue-500/30"
              : "bg-slate-100 text-slate-400 hover:bg-slate-200"
          }`}
          title="인근 아파트 단지 실거래가 마커 켜기/끄기"
        >
          단지
        </button>
      </div>

      {/* ======================================================== */}
      {/* 🔴 [우측 빨간 상자] 지도 레이어 & 분석 도구 세로 컨트롤 바 */}
      {/* ======================================================== */}
      <div className="absolute top-3 md:top-4 right-3 md:right-4 z-20 flex flex-col gap-1.5 md:gap-2 select-none">
        {/* 호갱노노 스타일 세련된 플로팅 줌 컨트롤러 */}
        <div className="flex flex-col bg-white/95 backdrop-blur-md rounded-xl md:rounded-2xl shadow-xl border border-slate-200/90 overflow-hidden">
          <button
            onClick={() => {
              if (!kakaoMapInstanceRef.current) return;
              kakaoMapInstanceRef.current.setLevel(kakaoMapInstanceRef.current.getLevel() - 1, { animate: true });
            }}
            className="w-8 h-8 md:w-10 md:h-9 flex items-center justify-center text-slate-700 hover:bg-slate-100 font-extrabold text-base cursor-pointer border-b border-slate-100 transition-colors"
            title="지도 확대"
          >
            +
          </button>
          <button
            onClick={() => {
              if (!kakaoMapInstanceRef.current) return;
              kakaoMapInstanceRef.current.setLevel(kakaoMapInstanceRef.current.getLevel() + 1, { animate: true });
            }}
            className="w-8 h-8 md:w-10 md:h-9 flex items-center justify-center text-slate-700 hover:bg-slate-100 font-extrabold text-base cursor-pointer transition-colors"
            title="지도 축소"
          >
            −
          </button>
        </div>

        {/* 레이어 컨트롤 - 모바일에서는 숨김 */}
        <div className="hidden md:flex bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/90 p-1.5 flex-col gap-1 text-[11px] font-bold">
          {/* 🏛️ 국토교통부 공식 법적 지적 경계선 (V-World WFS) */}
          <button
            onClick={() => setUseOfficialWfs((prev) => !prev)}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
              useOfficialWfs
                ? "bg-indigo-600 text-white shadow-md ring-2 ring-indigo-300"
                : "text-slate-600 hover:bg-slate-100"
            }`}
            title={wfsStatus.message || "찾아줘 공간 DB · 기획 및 소규모 사업은 점선"}
          >
            <div className="flex items-center gap-1">
              <span>사업경계</span>
              {wfsStatus.loading && (
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-white animate-ping"></span>
              )}
            </div>
            {useOfficialWfs && wfsStatus.count > 0 && (
              <span className="text-[9px] font-extrabold opacity-90">{wfsStatus.count}개</span>
            )}
            {useOfficialWfs && !wfsStatus.loading && wfsStatus.count === 0 && (
              <span className="text-[9px] font-extrabold text-amber-600">확인 필요</span>
            )}
          </button>

          {/* 참고 경계 (정확한 법적 경계가 아닌 기존 참고용 도형) */}
          <button
            onClick={() => {
              if (!canUse("map_layers", getStoredUser())) { setProPrompt("가상 정비구역 레이어"); return; }
              setShowVirtualZone((prev) => !prev);
            }}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
              showVirtualZone
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
            title="공식 경계 자료가 없는 구역에 참고용 도형을 표시합니다. 법적 경계와 다를 수 있습니다."
          >
            <span>참고경계</span>
          </button>

          {/* 지적도 */}
          <button
            onClick={() => setUseDistrict((prev) => !prev)}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
              useDistrict
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
            title="카카오 지적편집도 오버레이"
          >
            <span>지적도</span>
          </button>

          {/* 위성뷰 */}
          <button
            onClick={() => setIsSkyview((prev) => !prev)}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
              isSkyview
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
            title="위성 스카이뷰 전환"
          >
            <span>위성뷰</span>
          </button>

          {/* 노후도 */}
          <button
            onClick={() => {
              if (!canUse("map_layers", getStoredUser())) { setProPrompt("정비구역 노후도 레이어"); return; }
              setShowDeterioration((prev) => !prev);
            }}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
              showDeterioration
                ? "bg-rose-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
            title="구역 노후도 시각화"
          >
            <span>노후도</span>
          </button>

          {/* 용도지역 */}
          <button
            onClick={() => setShowLandUse((prev) => !prev)}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
              showLandUse
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
            title="용도지역 확인"
          >
            <span>용도</span>
          </button>

          {/* 경사도 (지형도) */}
          <button
            onClick={() => {
              if (!canUse("map_layers", getStoredUser())) { setProPrompt("지형·경사도 분석 레이어"); return; }
              setShowTerrain((prev) => !prev);
            }}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
              showTerrain
                ? "bg-teal-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
            title="등고선 지형도 오버레이"
          >
            <span>경사도</span>
          </button>

          {/* 거리뷰 (로드뷰) */}
          <button
            onClick={() => {
              setIsMeasuring(false);
              setShowRoadview((prev) => !prev);
            }}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
              showRoadview
                ? "bg-amber-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
            title="실제 거리뷰 사진 보기"
          >
            <span>거리뷰</span>
          </button>

          {/* 거리재기 */}
          <button
            onClick={() => {
              setShowRoadview(false);
              if (isMeasuring) {
                setIsMeasuring(false);
              } else {
                clearMeasurement();
                setIsMeasuring(true);
              }
            }}
            className={`px-2.5 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${isMeasuring ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
            title="거리재기 도구"
          >
            <span>거리재기</span>
          </button>
        </div>

        {/* 하단 표시 기준 토글 박스 */}
        <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/90 p-1.5 flex flex-col items-center gap-1">
          <span className="text-[10px] text-slate-400 font-bold px-1">표시</span>
          <button
            onClick={() => {
              if (badgeCriteria === "진행단계") setBadgeCriteria("세대수");
              else if (badgeCriteria === "세대수") setBadgeCriteria("평당가");
              else setBadgeCriteria("진행단계");
            }}
            className="w-full px-2 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-[10px] font-black border border-blue-200 hover:bg-blue-100 transition-colors whitespace-nowrap"
            title="마커 상단 표시 기준 변경"
          >
            {badgeCriteria} ▾
          </button>
        </div>
      </div>

      {/* 상단 좌측 단계 범례 - 모바일에서는 숨김 */}
      <div className="hidden md:flex absolute top-4 left-4 z-10 flex-col gap-2">
        <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-lg border border-slate-200/80 px-3.5 py-2 flex items-center gap-2 text-xs">
          <span className="font-bold text-slate-700 mr-1 flex items-center gap-1 text-[11px]">
            <span className="inline-block w-2 h-2 rounded-full bg-blue-600"></span>단계 범례
          </span>
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-semibold text-[10px]">
              구역지정
            </span>
            <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 font-semibold text-[10px]">
              조합설립
            </span>
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-[10px]">
              건축심의
            </span>
            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-[10px]">
              사업시행
            </span>
            <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 font-semibold text-[10px]">
              관리처분
            </span>
            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 font-semibold text-[10px]">
              이주·착공
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

