import SearchTrail from "@/components/SearchTrail";
import Link from "next/link";
import RegionHeader from "@/app/apt/RegionHeader";
import { REGIONS } from "@/lib/aptIndex";
import { pageMetadata } from "@/lib/seo";

const SIDO_ORDER = ["서울", "경기", "인천", "부산", "대구", "광주", "대전", "울산", "세종", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];

export const metadata = pageMetadata(
  "/apt",
  "지역별 아파트 실거래가 — 전국 시·군·구 단지 목록",
  "서울·경기·인천부터 제주까지 전국 시·군·구별 아파트 단지 목록입니다. 지역을 고르면 동별 단지와 최근 매매·전세 실거래가를 볼 수 있습니다.",
);

export default function ApartmentRegionsPage() {
  const sidos = [...new Set(REGIONS.map((r) => r.sido))].sort((a, b) => SIDO_ORDER.indexOf(a) - SIDO_ORDER.indexOf(b));
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <SearchTrail items={[["홈","/"],["지역별 아파트","/apt"]]}/>
      <RegionHeader trail={[{ href: "/", label: "홈" }, { label: "지역별 아파트" }]} />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-black text-slate-900">지역별 아파트 실거래가</h1>
        <p className="mt-2 text-sm text-slate-600">시·군·구를 고르면 동별 단지 목록과 최근 실거래가를 볼 수 있어요.</p>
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
      </main>
    </div>
  );
}
