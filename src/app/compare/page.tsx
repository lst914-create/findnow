import type { Metadata } from "next";
import CompareClient from "@/components/compare/CompareClient";
import PageGuide from "@/components/PageGuide";
import { APARTMENTS_DATA, getCanonicalApartmentId } from "@/lib/apartments";
import { RSS_ALTERNATE } from "@/lib/seo";
import { MAX_COMPARE_COUNT } from "@/types/watchlist";

type Props = { searchParams: Promise<{ ids?: string | string[] }> };

/** 주소의 ids 중 실제로 있는 단지만 최대 3곳. */
async function readApartments(searchParams: Props["searchParams"]) {
  const raw = (await searchParams).ids;
  const ids = String(Array.isArray(raw) ? raw[0] : raw || "").split(",").slice(0, 10).map((id) => getCanonicalApartmentId(id.trim()));
  return [...new Set(ids)].map((id) => APARTMENTS_DATA.find((a) => a.id === id)).filter((a) => a !== undefined).slice(0, MAX_COMPARE_COUNT);
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const names = (await readApartments(searchParams)).map((a) => a.name);
  const title = names.length > 1 ? `${names.join(" vs ")} 비교` : "아파트 비교 — 같은 평형 실거래가·역 거리·연식";
  const description = "두 아파트를 같은 평형 실거래가로 나란히 비교하세요. 매매·전세, 역과 초등학교 거리, 연식과 세대수를 한 화면에서 볼 수 있습니다.";
  return { title, description, alternates: { canonical: "/compare", types: RSS_ALTERNATE }, openGraph: { title: `${title} | 찾아줘`, description, siteName: "찾아줘", locale: "ko_KR", type: "website" } };
}

export default async function ComparePage({ searchParams }: Props) {
  return (
    <>
      <CompareClient initialApts={await readApartments(searchParams)} />
      <PageGuide page="compare" />
    </>
  );
}
