import ProvinceResults from "./ProvinceResults";
import SearchTrail from "@/components/SearchTrail";
import Link from "next/link";
import RegionHeader from "@/app/apt/RegionHeader";
import RegionNavSelect from "@/components/RegionNavSelect";
import { REGIONS } from "@/lib/aptIndex";
import { SIDO_LIST } from "@/lib/regionData";
import { pageMetadata } from "@/lib/seo";

const SIDO_ORDER = ["서울", "경기", "인천", "부산", "대구", "광주", "대전", "울산", "세종", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];

export const metadata = pageMetadata(
  "/apt",
  "지역별 아파트 실거래가 — 전국 시·군·구 단지 목록",
  "서울·경기·인천부터 제주까지 전국 시·군·구별 아파트 단지 목록입니다. 지역을 고르면 동별 단지와 최근 매매·전세 실거래가를 볼 수 있습니다.",
);

export default async function ApartmentRegionsPage({ searchParams }: {
  searchParams: Promise<{ sido?: string; page?: string }>;
}) {
  const query = await searchParams;
  const selected = REGIONS.find(r => r.sido === query.sido)?.sido;
  const sidos = [...new Set(REGIONS.map((r) => r.sido))].sort((a, b) => SIDO_ORDER.indexOf(a) - SIDO_ORDER.indexOf(b));
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <SearchTrail items={[["홈","/"],["지역별 아파트","/apt"]]}/>
      <RegionHeader trail={[{ href: "/", label: "홈" }, { label: "지역별 아파트" }]} />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-black text-slate-900">지역별 아파트 실거래가</h1>
        <p className="mt-2 text-sm text-slate-600">시·도 전체를 조회하거나 시·군·구를 선택해 동별 실거래가를 확인하세요.</p>
        <nav aria-label="지역 선택" className="mt-6">
          <RegionNavSelect
            confirm key={selected ?? ""} top={selected}
            topLabel="시·도" subLabel="시·군·구" emptySub="시·군·구 없음"
            regions={sidos.map((sido) => ({
              value: sido, href: `/apt?sido=${encodeURIComponent(sido)}`,
              label: SIDO_LIST.find((s) => s.code === sido)?.name ?? sido,
              subs: REGIONS.filter((r) => r.sido === sido).map((r) => ({ value: r.code, label: r.name, href: `/apt/region/${r.code}` })),
            }))}
          />
        </nav>
        {selected && <ProvinceResults sido={selected} page={Number(query.page)} />}
        {/* 접어 두되 링크는 HTML에 남긴다: 검색엔진이 시·군·구 페이지를 찾아가는 길이다 */}
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-semibold text-slate-500">전체 지역 한눈에 보기</summary>
          {sidos.map((sido) => (
            <section key={sido} className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <h2 className="text-base font-extrabold text-slate-900">{sido}</h2>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                {REGIONS.filter((r) => r.sido === sido).map((r) => (
                  <li key={r.code}>
                    <Link prefetch={false} href={`/apt/region/${r.code}`} className="text-sm font-semibold text-slate-700 hover:text-blue-600">{r.name}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </details>
      </main>
    </div>
  );
}
