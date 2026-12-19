/* eslint-disable @typescript-eslint/no-explicit-any */
import { notFound, redirect } from "next/navigation";
import { APARTMENTS_DATA, APARTMENT_ID_ALIASES } from "@/lib/apartments";
import { normalizeAptName } from "@/lib/normalizeAptName";
import { getNearbyApartments } from "@/lib/nearbyApartments";
import AptDetailClient from "@/components/AptDetailClient";

interface PageProps {
  params: Promise<{ id: string }>;
}

// 단지 정보는 하루에 한 번 바뀌는 정적 자료라서, 단지마다 처음 방문할 때 한 번만 그리고 하루 동안 CDN에 둔다.
// 실거래·시세·주변 정보는 브라우저가 API로 따로 받아오므로 화면은 계속 최신이다.
// 빈 목록 = 빌드 때 미리 만들지 않고 첫 방문 때 만든다 (단지가 4만 개가 넘어 빌드에서 다 만들 수 없음).
export const revalidate = 86400;
export async function generateStaticParams() {
  return [];
}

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

export default async function ApartmentDetailPage({ params }: PageProps) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const canonicalId = APARTMENT_ID_ALIASES[decodedId];
  if (canonicalId) redirect(`/apt/${canonicalId}`);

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

  if (!apt) {
    notFound();
  }
  if (!apt) return notFound();

  return <AptDetailClient
    apt={apt}
    initialNearbyApts={getNearbyApartments(apt)}
  />;
}
