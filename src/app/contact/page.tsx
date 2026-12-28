import Link from "next/link";
import InfoPageLayout from "@/components/InfoPageLayout";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "/contact",
  "문의하기",
  "찾아줘(FindNow) 서비스 이용 문의, 데이터 오류 제보, 개인정보·게시물 삭제 요청, 광고·제휴 문의를 접수하는 방법을 안내합니다.",
);

const TOPICS = [
  {
    title: "데이터 오류·정정 제보",
    desc: "아파트 단지명·주소·면적·실거래가 매칭 또는 재개발 구역 정보의 오류를 발견하셨다면 해당 페이지 주소와 내용을 함께 보내 주세요.",
  },
  {
    title: "계정·결제·임장 요청 문의",
    desc: "로그인, 유료 멤버십 결제·해지·환불, 임장 요청 진행 관련 문의는 가입하신 이메일과 함께 접수해 주세요.",
  },
  {
    title: "개인정보·게시물 삭제 요청",
    desc: "개인정보 열람·정정·삭제 또는 커뮤니티 게시물 삭제·권리 침해 신고는 대상 주소(URL)와 요청 사유를 보내 주시면 확인 후 처리합니다.",
  },
  {
    title: "파트너·광고·제휴 문의",
    desc: "공인중개사·지역 파트너 입점, 콘텐츠 협업, 광고 및 제휴 제안은 담당자 연락처와 제안 내용을 이메일로 보내 주세요.",
  },
];

export default function ContactPage() {
  return (
    <InfoPageLayout
      title="문의하기"
      subtitle="서비스 이용, 데이터 정정, 개인정보 보호, 제휴와 관련한 문의를 이메일로 접수하고 있습니다."
    >
      <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-blue-950">
        <h2 className="text-base font-extrabold">공식 고객 문의 이메일</h2>
        <p className="mt-2 text-lg font-black">
          <a href="mailto:lst914@gmail.com" className="underline underline-offset-4 hover:text-blue-700">
            lst914@gmail.com
          </a>
        </p>
        <p className="mt-2 text-xs leading-6 text-blue-900/90">
          접수된 문의는 영업일 기준 2~3일 이내 순차적으로 확인하여 회신드립니다.
          비밀번호·카드번호·주민등록번호 등 민감한 정보는 이메일에 포함하지 마세요.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-extrabold text-slate-900">문의 유형별 안내</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {TOPICS.map((topic) => (
            <div key={topic.title} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="font-bold text-slate-900">{topic.title}</div>
              <p className="mt-1.5 text-xs leading-6 text-slate-600">{topic.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">자주 찾는 안내</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <Link href="/about" className="font-semibold text-blue-700 underline underline-offset-2">
              찾아줘 소개
            </Link>{" "}
            — 서비스 구성과 운영 원칙 확인
          </li>
          <li>
            <Link href="/data" className="font-semibold text-blue-700 underline underline-offset-2">
              데이터 출처·갱신 기준
            </Link>{" "}
            — 실거래가·청약·공동주택 데이터 출처와 갱신 주기 확인
          </li>
          <li>
            <Link href="/privacy" className="font-semibold text-blue-700 underline underline-offset-2">
              개인정보 처리방침
            </Link>{" "}
            — 수집 항목, 광고 쿠키, 탈퇴·삭제 절차 안내
          </li>
          <li>
            <Link href="/terms" className="font-semibold text-blue-700 underline underline-offset-2">
              서비스 이용약관
            </Link>{" "}
            — 이용 조건, 결제·환불, 게시물 운영 기준 안내
          </li>
        </ul>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <h2 className="text-base font-extrabold text-slate-900">사업자 정보</h2>
        <dl className="space-y-1 text-xs leading-6 text-slate-600">
          <div><dt className="inline font-semibold text-slate-800">상호:</dt> <dd className="inline">정품온리원</dd></div>
          <div><dt className="inline font-semibold text-slate-800">대표자:</dt> <dd className="inline">서유나</dd></div>
          <div><dt className="inline font-semibold text-slate-800">사업자등록번호:</dt> <dd className="inline">435-71-00579</dd></div>
          <div><dt className="inline font-semibold text-slate-800">통신판매업 신고번호:</dt> <dd className="inline">제 2025-다산-0747 호</dd></div>
          <div><dt className="inline font-semibold text-slate-800">사업장 소재지:</dt> <dd className="inline">경기도 남양주시 다산지금로 146번길 67</dd></div>
        </dl>
      </section>
    </InfoPageLayout>
  );
}
