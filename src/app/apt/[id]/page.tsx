import { isSparseApt } from "@/lib/sparseApts";
import SearchTrail from "@/components/SearchTrail";
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { APARTMENT_ID_ALIASES } from "@/lib/apartments";
import { findApartment } from "@/lib/findApartment";
import { getNearbyApartments } from "@/lib/nearbyApartments";
import { regionCodeOf } from "@/lib/aptIndex";
import { getAptSummary } from "@/lib/aptSummary";
import { dotDate, manwonText } from "@/lib/aptSummaryTypes";
import AptDetailClient from "@/components/AptDetailClient";

interface PageProps {
  params: Promise<{ id: string }>;
}

// 단지 정보는 하루에 한 번 바뀌는 정적 자료라서, 단지마다 처음 방문할 때 한 번만 그리고 하루 동안 CDN에 둔다.
// 최근 실거래 요약은 서버가 첫 HTML에 넣고(검색엔진용이자 첫 화면), 전체 거래·주변 정보는 브라우저가 API로 받아 최신으로 채운다.
// 빈 목록 = 빌드 때 미리 만들지 않고 첫 방문 때 만든다 (단지가 4만 개가 넘어 빌드에서 다 만들 수 없음).
export const revalidate = 86400;
export async function generateStaticParams() {
  return [];
}

// 단지마다 제목·설명·canonical(이름으로 들어와도 단지 id 주소로)을 정해 검색 결과에 단지 이름이 나오게 한다
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const apt = findApartment(id, APARTMENT_ID_ALIASES[decodedId] || decodedId);
  if (!apt) return { title: "단지를 찾을 수 없습니다", robots: { index: false } };
  const place = String(apt.region || "").trim();
  const summary = await getAptSummary(apt.id);
  const sale = summary?.sales[0];
  const facts = [
    apt.household_count ? `${Number(apt.household_count).toLocaleString()}세대` : null,
    apt.built_year ? `${apt.built_year}년 준공` : null,
    sale ? `최근 매매 ${manwonText(sale.amount)}, ${dotDate(sale.date)}` : null,
  ].filter(Boolean).join(" · ");
  const title = `${apt.name} 실거래가·시세 (${place})`;
  const description = `${place} ${apt.name}${facts ? ` (${facts})` : ""}의 매매·전세·월세 실거래가, 평형별 시세 추이, 주변 학군·교통·재개발 정보를 한 번에 확인하세요.`;
  const url = `/apt/${encodeURIComponent(apt.id)}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    // 5년간 신고된 거래가 하나도 없거나 한두 건뿐인 소규모 단지는 보여 줄 내용이 없어 색인에서 뺀다. 거래가 들어오면 자동으로 풀린다.
    // 저장소를 못 읽은 때(summary가 null)에는 빼지 않는다.
    ...(summary && (!summary.hasDeals || isSparseApt(apt.id, summary.lastDeal)) ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title: `${title} | 찾아줘`, description, url, type: "website", siteName: "찾아줘", locale: "ko_KR" },
  };
}

export default async function ApartmentDetailPage({ params }: PageProps) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const canonicalId = APARTMENT_ID_ALIASES[decodedId];
  if (canonicalId) redirect(`/apt/${canonicalId}`);

  const apt = findApartment(id, decodedId);

  if (!apt) {
    notFound();
  }
  const region=regionCodeOf(apt);
  const items:[string,string][]=[["홈","/"],["지역별 아파트","/apt"]];
  if(region)items.push([apt.region,"/apt/region/"+region]);
  items.push([apt.name,"/apt/"+encodeURIComponent(apt.id)]);
  return <><SearchTrail items={items}/><AptDetailClient
    apt={apt}
    summary={await getAptSummary(apt.id)}
    regionCode={region}
    initialNearbyApts={getNearbyApartments(apt)}
  /></>;
}
