import Link from "next/link";
import InfoPageLayout from "@/components/InfoPageLayout";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "/about",
  "찾아줘 소개",
  "찾아줘(FindNow)의 서비스 소개, 주요 기능, 데이터 출처, 운영 원칙과 운영사 정보를 안내합니다.",
);

const FEATURES = [
  {
    title: "전국 아파트 실거래가 지도·검색",
    desc: "국토교통부 실거래가 공개자료를 바탕으로 전국 아파트의 매매·전세·월세 거래 흐름과 면적별 시세를 지도와 검색으로 비교할 수 있습니다.",
    href: "/search",
  },
  {
    title: "재개발·재건축 구역 탐색",
    desc: "전국 정비사업 구역의 위치, 추진 단계, 고시·공고 내역과 주변 시세를 한눈에 확인할 수 있도록 정리합니다.",
    href: "/redevelopment",
  },
  {
    title: "분양·청약 일정과 분석",
    desc: "청약홈 분양 공고, 캘린더, 당첨·경쟁 현황 및 내 집 마련 체크리스트를 함께 제공합니다.",
    href: "/subscriptions",
  },
  {
    title: "부동산 가이드·용어사전·뉴스",
    desc: "실거래가 해석법, 재개발 사업성 기초, 청약 가점, 대출·세금·계약 체크리스트 등 실수요자를 위한 자체 가이드 콘텐츠를 운영합니다.",
    href: "/insights",
  },
];

export default function AboutPage() {
  return (
    <InfoPageLayout
      title="찾아줘(FindNow) 소개"
      subtitle="전국 아파트 실거래가·재개발·청약 정보를 한곳에서 비교하는 부동산 정보 플랫폼입니다."
    >
      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">서비스를 만든 이유</h2>
        <p>
          집을 알아보거나 갈아타기를 준비할 때는 실거래가, 전월세 시세, 정비사업 추진 단계, 분양·청약 일정,
          주변 교통과 생활 인프라를 여러 사이트에 흩어져 확인해야 하는 불편이 큽니다.
          찾아줘(FindNow)는 공공 데이터와 자체 정리한 해설 가이드를 연결해, 실수요자가 필요한 기준을
          한곳에서 빠르고 투명하게 비교할 수 있도록 돕기 위해 운영하고 있습니다.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-extrabold text-slate-900">주요 제공 기능</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-4 transition-colors hover:border-blue-200 hover:bg-blue-50/40"
            >
              <div className="font-bold text-slate-900">{item.title}</div>
              <p className="mt-1.5 text-xs leading-6 text-slate-600">{item.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">데이터와 콘텐츠 운영 원칙</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>출처의 투명한 표시:</strong> 국토교통부 실거래가 공개자료, 공동주택관리정보시스템(K-apt),
            한국부동산원 청약홈 등 확인 가능한 공공 자료를 기반으로 가공하며, 각 출처와 갱신 기준을{" "}
            <Link href="/data" className="font-semibold text-blue-700 underline underline-offset-2">
              데이터 출처·갱신 기준
            </Link>
            에 공개합니다.
          </li>
          <li>
            <strong>추정치와 공식 자료의 구분:</strong> 실제 신고 거래와 계산·추정 지표, 이용자 입력값을
            혼동하지 않도록 화면에서 구분해 안내하며, 확인되지 않은 날짜를 임의로 갱신일로 표시하지 않습니다.
          </li>
          <li>
            <strong>참고 정보로서의 역할:</strong> 찾아줘가 제공하는 시세·통계·가이드 콘텐츠는 의사결정을 돕기 위한
            참고 정보이며, 감정평가·중개·법률·세무·투자 자문을 대신하지 않습니다.
          </li>
          <li>
            <strong>오류 정정 및 이용자 피드백:</strong> 단지 정보, 실거래 매칭, 게시글·가이드 내용에 오류가 있거나
            개선 제안이 있다면 언제든{" "}
            <Link href="/contact" className="font-semibold text-blue-700 underline underline-offset-2">
              문의하기
            </Link>
            로 알려 주세요.
          </li>
        </ul>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <h2 className="text-base font-extrabold text-slate-900">운영사 정보</h2>
        <dl className="grid gap-1.5 text-xs leading-6 text-slate-600 sm:grid-cols-2">
          <div><dt className="inline font-semibold text-slate-800">서비스명:</dt> <dd className="inline">찾아줘 (FindNow)</dd></div>
          <div><dt className="inline font-semibold text-slate-800">상호:</dt> <dd className="inline">정품온리원</dd></div>
          <div><dt className="inline font-semibold text-slate-800">대표자:</dt> <dd className="inline">서유나</dd></div>
          <div><dt className="inline font-semibold text-slate-800">사업자등록번호:</dt> <dd className="inline">435-71-00579</dd></div>
          <div><dt className="inline font-semibold text-slate-800">통신판매업 신고번호:</dt> <dd className="inline">제 2025-다산-0747 호</dd></div>
          <div><dt className="inline font-semibold text-slate-800">이메일:</dt> <dd className="inline"><a href="mailto:lst914@gmail.com" className="text-blue-700 hover:underline">lst914@gmail.com</a></dd></div>
          <div className="sm:col-span-2"><dt className="inline font-semibold text-slate-800">사업장 소재지:</dt> <dd className="inline">경기도 남양주시 다산지금로 146번길 67</dd></div>
        </dl>
      </section>
    </InfoPageLayout>
  );
}
