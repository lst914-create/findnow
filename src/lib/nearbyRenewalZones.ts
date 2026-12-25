// 좌표 반경 안의 정비사업 구역을 모은다 (아파트 상세 '주변 정비사업'과 '반경 요약'이 같이 쓴다).
// 1) 상세 자료가 있는 핵심 구역(redevelopment-master.json, 약 220곳)
// 2) 재개발 지도에 게시된 전국 사업: 고시 마커와 공식 경계 (renewalView, 사업 5천여 건)
// 예전에는 1)만 봐서 잠실엘스 옆 잠실우성1·2·3차 같은 구역이 "주변 정비사업 없음"으로 나왔다.
import masterZonesRaw from "./redevelopment-master.json";
import { ZONE_CORRECTIONS } from "./redevelopment";
import { renewalView } from "./renewalView";
import { queryGeometry, readGeometry } from "./renewalGeometry";
import type { NearbyRedevelopmentZone, RedevelopmentStage, RedevelopmentType } from "@/types/redevelopmentNearby";

function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** 원장마다 다른 단계 표기를 상세 화면의 대표 단계로 맞춘다. 끝난 사업은 null (주변 정비사업에서 뺀다). */
export function toNearbyStage(raw: unknown): RedevelopmentStage | null {
  const s = String(raw || "");
  if (/해제|취소|철회/.test(s)) return null;
  if (/준공|입주|완료|청산|해산/.test(s)) return null;
  if (/착공|이주|철거|분양/.test(s)) return "착공";
  if (/관리처분/.test(s)) return "관리처분인가";
  if (/사업시행|사업승인|사업계획/.test(s)) return "사업시행인가";
  // 추진위원회·"조합설립준비중"은 아직 조합이 없는 단계다 (경기도 소규모정비 목록의 3분의 2가 여기에 해당)
  if (/추진위|동의서|연번|주민협의|조합.*(준비|추진중)/.test(s)) return "조합설립 준비중";
  if (/조합|주민합의체|시행자지정|건축심의|통합심의/.test(s)) return "조합설립";
  if (/구역|지정|공고|후보|고시|입안|계획|선정/.test(s)) return "구역지정";
  return "미정";
}

export async function nearbyRenewalZones(lat: number, lng: number, radiusM: number, aptId?: string): Promise<NearbyRedevelopmentZone[]> {
  if (!lat || !lng) return [];
  const zones: NearbyRedevelopmentZone[] = [];
  const curated = new Set<string>();

  for (const raw of masterZonesRaw as any[]) {
    // 재개발 페이지와 같은 보정값(단계·세대수·시공사)을 쓴다
    const zone = raw?.id && ZONE_CORRECTIONS[raw.id] ? { ...raw, ...ZONE_CORRECTIONS[raw.id] } : raw;
    if (zone.id) curated.add(String(zone.id));
    if (!zone.lat || !zone.lng) continue;
    const stage = toNearbyStage(zone.status ?? zone.stage);
    const d = Math.round(distanceM(lat, lng, zone.lat, zone.lng));
    if (!stage || d > radiusM) continue;
    zones.push({
      id: String(zone.id),
      name: zone.name ?? "정비구역",
      type: (zone.type ?? "재개발") as RedevelopmentType,
      stage,
      address: zone.address ?? "",
      lat: zone.lat,
      lng: zone.lng,
      distanceM: d,
      plannedUnits: zone.totalUnits ?? zone.planned_units ?? undefined,
      areaM2: zone.zoneAreaM2 ?? zone.area_m2 ?? undefined,
      executor: zone.builder ?? zone.executor ?? undefined,
      includesTargetApt: aptId ? Boolean(zone.apt_ids?.includes(aptId)) : false,
      detailUrl: `/redevelopment?zone=${encodeURIComponent(zone.id)}`,
    });
  }

  const view = await renewalView().catch(() => null);
  if (view) {
    const siteOf = new Map((view.catalog || []).map((c) => [c.id, c.site]));
    const seen = new Set<string>();
    const add = (uid: string, name: string, type: string, rawStage: string, pLat: number, pLng: number, inside = false) => {
      const site = siteOf.get(uid);
      if ((site && curated.has(site)) || seen.has(uid)) return;
      const stage = toNearbyStage(rawStage);
      const d = inside ? 0 : Math.round(distanceM(lat, lng, pLat, pLng));
      if (!stage || d > radiusM) return;
      seen.add(uid);
      zones.push({
        id: uid, name, type: type as RedevelopmentType, stage, address: "", lat: pLat, lng: pLng, distanceM: d,
        includesTargetApt: inside,
        detailUrl: /^project:[0-9a-f]{32}$/.test(uid) ? `/redevelopment?zone=${encodeURIComponent(uid)}` : "/redevelopment",
      });
    };

    // 공식 경계: 경계 상자 중심까지 거리 (단지가 경계 안이면 0)
    if (view.geometryKey) {
      try {
        const db = await readGeometry(view.geometryKey);
        const hidden = new Set(view.hidden);
        const dLat = radiusM / 111_000;
        const dLng = radiusM / (111_000 * Math.cos((lat * Math.PI) / 180));
        for (const row of queryGeometry(db, [lng - dLng, lat - dLat, lng + dLng, lat + dLat])) {
          if (hidden.has(row.key)) continue;
          const project = view.registry[row.key];
          if (!project) continue;
          const i = db.rows.indexOf(row);
          const [w, s, e, n] = db.boxes[i];
          const inside = lng >= w && lng <= e && lat >= s && lat <= n;
          add(project.uid, project.name, project.type, project.stage, (s + n) / 2, (w + e) / 2, inside);
        }
      } catch (error) {
        console.error("[nearbyRenewalZones] geometry", error);
      }
    }
    // 고시 마커 (경계가 아직 없는 사업)
    for (const m of view.markers) add(m.id, m.name, m.type, m.stage, m.point.lat, m.point.lng);
  }

  // 같은 사업이 원장마다 이름을 달리해 두 번 잡히는 경우를 합친다
  // (예: "잠실우성아파트 재건축정비사업조합"과 "잠실우성1,2,3차", "대치 은마아파트"와 "은마아파트").
  // 이름 핵심어가 서로 포함되고 150m 안에 있으면 같은 사업으로 본다. 먼저 넣은(핵심 구역·경계) 쪽을 남긴다.
  const core = (name: string) => name
    .replace(/\([^)]*\)/g, "")
    .replace(/(\d)\s*차/g, "$1")
    .replace(/아파트|재건축|재개발|정비사업|사업|조합|일원|일대|주택|[\s,·.\-]/g, "");
  // "구리 수택E구역 재개발"과 "수택E"처럼 구역 기호까지 같으면 대표 좌표가 서로 떨어져 있어도 같은 사업이다.
  const zoneMark = (name: string) => name.match(/([가-힣]{2,}[A-Z])(?:구역|$)/)?.[1] ?? "";
  const sameMark = (a: string, b: string) => { const x = zoneMark(a), y = zoneMark(b); return Boolean(x && y) && (x.endsWith(y) || y.endsWith(x)); };
  const kept: (NearbyRedevelopmentZone & { core: string })[] = [];
  for (const zone of zones) {
    const c = core(zone.name);
    const twin = c.length >= 2
      ? kept.find((k) => {
        const d = distanceM(k.lat, k.lng, zone.lat, zone.lng);
        return (d < 150 && k.core.length >= 2 && (k.core.includes(c) || c.includes(k.core))) || (d < 700 && k.type === zone.type && sameMark(k.name, zone.name));
      })
      : undefined;
    if (twin) {
      if (twin.stage === "미정" && zone.stage !== "미정") twin.stage = zone.stage;
      twin.distanceM = Math.min(twin.distanceM, zone.distanceM);
      twin.plannedUnits ??= zone.plannedUnits;
      continue;
    }
    kept.push({ ...zone, core: c });
  }
  return kept.map(({ core: _core, ...zone }) => zone).sort((a, b) => a.distanceM - b.distanceM);
}
