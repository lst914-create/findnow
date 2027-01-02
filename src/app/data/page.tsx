import Link from "next/link";
import InfoPageLayout from "@/components/InfoPageLayout";

export const metadata = {
  title: "데이터 출처와 갱신 기준",
  description: "찾아줘가 쓰는 실거래가, 공동주택, 청약, 주변 시설 데이터의 출처와 갱신 기준을 안내합니다.",
  alternates: { canonical: "/data" },
};

const SOURCES = [
  { name: "아파트 매매·전월세 실거래", source: "국토교통부 실거래가 공개자료", href: "https://www.data.go.kr/" },
  { name: "건축물대장", source: "국토교통부 건축물대장정보(공공데이터포털)", href: "https://www.data.go.kr/" },
  { name: "토지대장·지적도·토지이용계획·공시가격", source: "국토교통부 국가공간정보(브이월드)", href: "https://www.vworld.kr/" },
  { name: "공동주택 기본·관리 정보", source: "공동주택관리정보시스템(K-apt)", href: "https://www.k-apt.go.kr/" },
  { name: "분양·청약 공고", source: "한국부동산원 청약홈", href: "https://www.applyhome.co.kr/" },
  { name: "주소·장소·주변 시설", source: "카카오 로컬 검색 결과 및 내부 거리 계산", href: "https://developers.kakao.com/" },
];

export default function DataInfoPage() {
  return (
    <InfoPageLayout title="데이터 출처와 갱신 기준" subtitle="각 화면의 숫자가 어디서 왔고 무엇을 의미하는지 안내합니다.">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
        <strong>데이터 이용 안내</strong>
        <p className="mt-1">거래 신고 후 공개까지 시차가 있고, 단지·면적 매칭과 전국 적재 범위도 계속 점검 중입니다. 최신 거래가 모두 반영되었다고 보장하지 않습니다.</p>
      </div>
      <section>
        <h2 className="text-base font-extrabold text-slate-900">정보 출처</h2>
        <ul className="mt-3 space-y-3">
          {SOURCES.map((item) => (
            <li key={item.name} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="font-bold text-slate-800">{item.name}</div>
              <a className="text-blue-700 underline underline-offset-2" href={item.href} target="_blank" rel="noreferrer">{item.source} ↗</a>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-base font-extrabold text-slate-900">갱신 주기와 기준일</h2>
        <p>실거래 수집 자동화는 하루 한 번 실행하도록 설정되어 있습니다. 이는 원천 데이터가 매일 새로 올라온다는 뜻은 아닙니다. 계약 신고·공개 지연, API 호출 제한, 적재 실패가 있으면 실제 반영은 더 늦어질 수 있습니다.</p>
        <p>기준일 또는 최종 갱신일이 표시되지 않은 정보는 그 날짜를 확인할 수 없다는 뜻입니다. 요청 시각을 데이터 갱신일로 대신 표시하지 않도록 보완하고 있습니다.</p>
        <p>현재 전국 60개월치 실거래 자료의 적재와 매칭 품질을 확인 중입니다. 단지별 데이터가 일부 기간만 있거나 누락될 수 있으므로 상세 화면의 거래 내역과 출처 정보를 함께 확인해 주세요.</p>
      </section>
      <section>
        <h2 className="text-base font-extrabold text-slate-900">가격 표시 읽는 법</h2>
        <p>지도 가격은 면적·거래유형별 최근 거래를 요약한 값일 수 있으며, 특정 매물의 호가나 확정 감정가가 아닙니다. 전월세 추정치, 계산된 거리·점수, 사용자가 입력한 정보는 공식 실거래 신고값과 구분되어야 합니다.</p>
      </section>
      <div className="flex flex-wrap gap-4">
        <Link href="/about" className="inline-block font-bold text-blue-700 underline underline-offset-2">찾아줘 소개 보기 →</Link>
        <Link href="/contact" className="inline-block font-bold text-blue-700 underline underline-offset-2">데이터 오류 제보·문의 →</Link>
        <Link href="/terms" className="inline-block font-bold text-blue-700 underline underline-offset-2">서비스 이용약관 보기 →</Link>
      </div>
    </InfoPageLayout>
  );
}
