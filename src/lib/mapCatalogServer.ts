import "server-only";
import masterApartments from "@/lib/apartments-master.json";
import apartmentOverrides from "@/lib/apartment-overrides.json";
import { APARTMENTS_DATA, getCanonicalApartmentId, type Apartment } from "@/lib/apartments";
import { ALL_PARTS, packApartments, type MapRegion, type PackedApartments } from "@/lib/mapCatalogCodec";
import { resolveLawdCode } from "@/lib/markerPriceLogic";
import { transactionSites } from "@/lib/transactionSites";

const master = new Map([...(masterApartments as Record<string, unknown>[]), ...(apartmentOverrides as Record<string, unknown>[]), ...transactionSites]
  .map((a) => [String(a.id), a as Record<string, unknown>]));

type Entry = MapRegion & { apts: Apartment[] };

/** 시·군·구별 단지 묶음. 파일 이름은 대표 법정동 코드이고, 겹치면 번호를 붙인다. */
const ENTRIES: Entry[] = (() => {
  const byName = new Map<string, Apartment[]>();
  for (const apt of APARTMENTS_DATA) {
    const list = byName.get(apt.region);
    if (list) list.push(apt); else byName.set(apt.region, [apt]);
  }
  const used = new Set<string>();
  return [...byName].map(([name, apts]) => {
    const counts = new Map<string, number>();
    let box: MapRegion["box"] = null;
    const middle = (key: "lat" | "lng") => { const v = apts.map((a) => Number(a[key])).filter(Boolean).sort((a, b) => a - b); return v[v.length >> 1] || 0; };
    const midLat = middle("lat"), midLng = middle("lng");
    for (const apt of apts) {
      const code = resolveLawdCode(master.get(getCanonicalApartmentId(apt.id)) || (apt as unknown as Record<string, unknown>));
      if (code) counts.set(code, (counts.get(code) || 0) + 1);
      const lat = Number(apt.lat), lng = Number(apt.lng);
      if (!lat || !lng) continue;
      // 좌표가 잘못 적힌 단지 하나 때문에 먼 곳을 볼 때도 이 지역 파일을 받는 일을 막는다 (2도 = 약 200km)
      if (Math.abs(lat - midLat) + Math.abs(lng - midLng) > 2) continue;
      box = box ? [Math.min(box[0], lat), Math.min(box[1], lng), Math.max(box[2], lat), Math.max(box[3], lng)] : [lat, lng, lat, lng];
    }
    const codes = [...counts].sort((a, b) => b[1] - a[1]).map(([code]) => code);
    const base = codes[0] || "none";
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
    used.add(key);
    return { key, name, count: apts.length, codes, box, apts };
  });
})();

export const MAP_REGIONS: MapRegion[] = ENTRIES.map(({ key, name, count, codes, box }) => ({ key, name, count, codes, box }));
const PART_SIZE = Math.ceil(APARTMENTS_DATA.length / ALL_PARTS);
export const MAP_PARTS = [...ENTRIES.map((e) => e.key), ...Array.from({ length: ALL_PARTS }, (_, i) => `all-${i}`)];

export function mapPart(part: string): PackedApartments | null {
  const all = part.match(/^all-(\d+)$/);
  if (all) return Number(all[1]) < ALL_PARTS ? packApartments(APARTMENTS_DATA.slice(Number(all[1]) * PART_SIZE, (Number(all[1]) + 1) * PART_SIZE)) : null;
  const entry = ENTRIES.find((e) => e.key === part);
  return entry ? packApartments(entry.apts) : null;
}
