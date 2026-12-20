import { APARTMENTS_DATA, type Apartment } from "@/lib/apartments";
import { normalizeAptName } from "@/lib/normalizeAptName";

type NearbyApartment = { id: string; a: any; dist: number; identity: string; normalizedName: string; priority: number };

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = Math.PI / 180;
  const dLat = (lat2 - lat1) * radians;
  const dLng = (lng2 - lng1) * radians;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeLot(value: unknown): string {
  const raw = String(value || "").trim().replace(/\s+/g, "");
  if (!raw) return "";
  const mountain = raw.startsWith("산");
  const lot = mountain ? raw.slice(1) : raw;
  const [mainPart, subPart = "0"] = lot.split("-");
  const main = Number.parseInt(mainPart, 10);
  const sub = Number.parseInt(subPart, 10) || 0;
  if (!Number.isFinite(main)) return raw;
  return `${mountain ? "산" : ""}${main}${sub > 0 ? `-${sub}` : ""}`;
}

function identityOf(apartment: any): string {
  const name = normalizeAptName(String(apartment?.name || ""));
  const lot = normalizeLot(apartment?.jibun);
  return name && lot ? `${name}|${lot}` : "";
}

function priorityOf(apartment: any): number {
  return (String(apartment?.id || "").startsWith("kapt-") ? 100 : 0)
    + (apartment?.is_real_price || apartment?.isRealPrice ? 20 : 0)
    + (apartment?.jibun ? 8 : 0)
    + (apartment?.built_year ? 4 : 0)
    + (apartment?.household_count ? 2 : 0);
}

function enrich(apartment: Apartment): any {
  return {
    ...apartment,
    apiRegion: apartment.region,
    region: `${apartment.region} ${apartment.district}`,
    rent_min: 0,
    rent_max: 0,
    construction: apartment.construction && apartment.construction !== "시공사 확인" ? apartment.construction : null,
    parking: apartment.parking || (apartment.parkingRatio ? `세대당 ${apartment.parkingRatio}대` : null),
    floor_area_ratio: apartment.floor_area_ratio || (apartment.far && apartment.far !== 240 ? `${apartment.far}%` : null),
    heating: apartment.heating && apartment.heating !== "지역난방" ? apartment.heating : apartment.heatingType || null,
    station: apartment.station ? `${apartment.station} ${apartment.station_dist || ""}`.trim() : null,
    schools: apartment.schools?.length ? apartment.schools : null,
    description: apartment.description,
  };
}

/** Find nearby complexes in linear time; this runs on the server and sends only five results to the client. */
/**
 * 주변 단지 후보. 화면은 이 중 최근 매매 실거래가 있는 단지만 가까운 순으로 5곳 보여 주므로
 * (거래 유무는 브라우저에서 R2 가격을 받아 확인) 넉넉히 15곳을 넘긴다.
 */
export function getNearbyApartments(current: any, limit = 15) {
  const currentLat = Number(current?.lat);
  const currentLng = Number(current?.lng);
  if (!Number.isFinite(currentLat) || !Number.isFinite(currentLng) || currentLat === 0 || currentLng === 0) return [];

  const currentIdentity = identityOf(current);
  const candidates: NearbyApartment[] = [];
  for (const source of APARTMENTS_DATA) {
    if (source.id === current.id) continue;
    const lat = Number(source.lat);
    const lng = Number(source.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const dist = haversineKm(currentLat, currentLng, lat, lng);
    if (dist > 15) continue;
    const a = enrich(source);
    candidates.push({
      id: source.id,
      a,
      dist,
      identity: identityOf(a),
      normalizedName: normalizeAptName(String(a.name || "")),
      priority: priorityOf(a),
    });
  }

  // Keep the strongest catalog identity first, then deduplicate only within 250m grid neighbors.
  candidates.sort((left, right) => right.priority - left.priority);
  const cellLatSize = 0.25 / 111.2;
  const cellLngSize = cellLatSize / Math.max(0.1, Math.cos(currentLat * Math.PI / 180));
  const cells = new Map<string, number[]>();
  const unique: NearbyApartment[] = [];
  const cellKey = (latCell: number, lngCell: number) => `${latCell}:${lngCell}`;

  for (const candidate of candidates) {
    const latCell = Math.floor(Number(candidate.a.lat) / cellLatSize);
    const lngCell = Math.floor(Number(candidate.a.lng) / cellLngSize);
    let duplicate = false;
    for (let dy = -1; dy <= 1 && !duplicate; dy++) {
      for (let dx = -1; dx <= 1 && !duplicate; dx++) {
        for (const index of cells.get(cellKey(latCell + dy, lngCell + dx)) || []) {
          const existing = unique[index];
          if (haversineKm(Number(candidate.a.lat), Number(candidate.a.lng), Number(existing.a.lat), Number(existing.a.lng)) > 0.25) continue;
          if (candidate.identity && existing.identity) {
            duplicate = candidate.identity === existing.identity;
          } else {
            const yearA = Number(candidate.a.built_year || 0);
            const yearB = Number(existing.a.built_year || 0);
            duplicate = Boolean(candidate.normalizedName && candidate.normalizedName === existing.normalizedName
              && (!yearA || !yearB || Math.abs(yearA - yearB) <= 2));
          }
        }
      }
    }
    if (duplicate) continue;
    const index = unique.push(candidate) - 1;
    const key = cellKey(latCell, lngCell);
    cells.set(key, [...(cells.get(key) || []), index]);
  }

  return unique
    .filter((entry) => {
      if (entry.dist > 0.25) return true;
      if (currentIdentity && entry.identity) return currentIdentity !== entry.identity;
      return normalizeAptName(String(current.name || "")) !== entry.normalizedName;
    })
    .sort((left, right) => left.dist - right.dist)
    .slice(0, limit)
    .map(({ id, a, dist }) => ({ id, a, dist }));
}
