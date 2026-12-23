/* eslint-disable @typescript-eslint/no-explicit-any */
import { APARTMENTS_DATA } from "@/lib/apartments";
import { normalizeAptName } from "@/lib/normalizeAptName";

const APARTMENT_DATA_MAP: Record<string, any> = Object.fromEntries(
  APARTMENTS_DATA.map((apt) => [
    apt.id,
    {
      ...apt,
      apiRegion: apt.region,
      region: `${apt.region} ${apt.district}`,
      rent_min: 0,
      rent_max: 0,
      construction: (apt.construction && apt.construction !== "시공사 확인") ? apt.construction : null,
      parking: apt.parking || (apt.parkingRatio ? `세대당 ${apt.parkingRatio}대` : null),
      floor_area_ratio: apt.floor_area_ratio || (apt.far && apt.far !== 240 ? `${apt.far}%` : null),
      heating: (apt.heating && apt.heating !== "지역난방") ? apt.heating : (apt.heatingType || null),
    },
  ])
);

/** 주소의 id(단지 id 또는 이름)로 단지를 찾는다. */
export function findApartment(id: string, decodedId: string): any {
  let apt = APARTMENT_DATA_MAP[id] || APARTMENT_DATA_MAP[decodedId];
  if (!apt) {
    const raw = APARTMENTS_DATA.find(
      (a) =>
        a.id === id ||
        a.id === decodedId ||
        normalizeAptName(a.name) === normalizeAptName(decodedId) ||
        a.name.includes(decodedId) ||
        decodedId.includes(a.name)
    );
    if (raw) {
      apt = APARTMENT_DATA_MAP[raw.id] || raw;
    }
  }
  return apt || null;
}
