import type { Metadata } from "next";
import LandRegister from "@/components/LandRegister";

export const metadata: Metadata = {
  title: "부동산 대장 한눈에 보기 — 건축물대장·토지대장·공시가격 무료 조회",
  description: "주소 하나로 건축물대장, 토지대장, 지적도, 토지이용계획, 공시지가와 주택 공시가격을 로그인 없이 한 화면에서 확인하세요. 아파트, 빌라, 상가, 토지 모두 조회됩니다.",
  alternates: { canonical: "/land-register" },
};

const GUIDE: [string, string][] = [
  ["건축물대장", "건물의 용도, 구조, 층수, 면적과 사용승인일이 적혀 있습니다. 실제로 쓰는 모습과 대장의 용도가 다르면 대출이나 전입에 문제가 생길 수 있으니 함께 비교해 보세요."],
  ["토지대장과 지적도", "땅의 지목, 면적, 경계를 확인하는 장부입니다. 면적은 토지대장, 소유권은 등기부등본을 기준으로 봅니다."],
  ["토지이용계획", "그 땅에 걸린 규제를 보여 줍니다. '저촉'은 땅 일부가 걸쳐 있다는 뜻이고, '접함'은 바로 옆에 붙어 있다는 뜻입니다."],
  ["공시지가와 공시가격", "보유세와 건강보험료 등을 계산할 때 쓰는 정부 가격입니다. 실제 거래되는 값과는 다르므로 시세는 실거래가로 확인해야 합니다."],
];

export default function LandRegisterPage() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">부동산 대장 한눈에 보기</h1>
      <p className="mb-5 mt-2 break-keep text-slate-600">주소 하나로 건축물대장, 토지대장, 지적도, 토지이용계획, 공시가격을 모아 봅니다. 아파트뿐 아니라 빌라, 상가, 토지도 조회됩니다.</p>
      <LandRegister />
      <section className="mt-10 border-t border-slate-200 pt-6">
        <h2 className="text-lg font-bold text-slate-900">각 장부에서 볼 것</h2>
        <dl className="mt-3 grid gap-4 sm:grid-cols-2">{GUIDE.map(([t, d]) => <div key={t}><dt className="font-bold text-slate-900">{t}</dt><dd className="mt-1 break-keep text-sm leading-relaxed text-slate-600">{d}</dd></div>)}</dl>
        <h2 className="mt-8 text-lg font-bold text-slate-900">여기서 확인할 수 없는 것</h2>
        <p className="mt-2 break-keep text-sm leading-relaxed text-slate-600">소유자 이름, 근저당·압류 같은 권리관계, 위반건축물 표시는 나오지 않습니다. 계약 전에는 인터넷등기소의 등기부등본과 정부24의 대장 원본을 꼭 확인하세요. 이 화면은 참고용이며 증명서로 쓸 수 없습니다.</p>
      </section>
    </main>
  );
}
