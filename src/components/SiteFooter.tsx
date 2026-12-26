"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import SupportChat from "@/components/SupportChat";

/** compact: 홈 지도 화면 왼쪽 패널 아래에 넣는 한 줄 폭 버전 (전역 푸터 대신) */
export default function SiteFooter({ compact = false }: { compact?: boolean } = {}) {
  const pathname = usePathname();
  const [supportOpen, setSupportOpen] = useState(false);
  // 전체 화면 지도 페이지에는 푸터를 두지 않는다 (지도 아래로 페이지가 늘어나지 않게)
  if (!compact && (pathname === "/" || pathname === "/redevelopment" || pathname === "/search")) return null;

  return (
    <footer className={compact ? "border-t border-slate-200 pt-5 text-slate-600" : "border-t border-slate-200 bg-white py-8 text-slate-600 md:py-10"}>
      <div className={compact ? "grid grid-cols-1 gap-4" : "mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:gap-4 lg:px-8"}>
        <div>
          <Link href="/" className="text-lg font-black tracking-tight text-slate-900">찾아줘</Link>
          <nav aria-label="정책 및 데이터 안내" className="mt-3">
            <ul className="space-y-2 text-xs">
              <li><Link className="hover:text-blue-700" href="/apt">지역별 아파트 실거래가</Link></li>
              <li><Link className="hover:text-blue-700" href="/compare">아파트 비교</Link></li>
              <li><Link className="hover:text-blue-700" href="/insights">부동산 가이드·인사이트</Link></li>
              <li><Link className="hover:text-blue-700" href="/news">오늘의 부동산 뉴스</Link></li>
              <li><Link className="hover:text-blue-700" href="/market-sentiment">매수 심리(수급지수)</Link></li>
              <li><Link className="hover:text-blue-700" href="/data">데이터 출처·갱신 기준</Link></li>
              <li><Link className="hover:text-blue-700" href="/terms">이용 안내</Link></li>
              <li><Link className="hover:text-blue-700" href="/privacy">개인정보 처리문서</Link></li>
              <li><button type="button" onClick={() => setSupportOpen(true)} className="font-bold text-[#4b63e8] hover:text-blue-700">💬 고객센터 (자동 안내)</button></li>
            </ul>
          </nav>
        </div>
        <section aria-labelledby="footer-business-info" className={compact ? "" : "lg:col-span-3"}>
          <h2 id="footer-business-info" className="text-xs font-extrabold text-slate-900">사업자 정보</h2>
          <dl className="mt-3 space-y-1 text-xs leading-5 text-slate-500">
            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
              <div><dt className="inline font-semibold text-slate-700">상호:</dt> <dd className="inline">정품온리원</dd></div>
              <div><dt className="inline font-semibold text-slate-700">대표자:</dt> <dd className="inline">서유나</dd></div>
            </div>
            <div><dt className="inline font-semibold text-slate-700">사업자등록번호:</dt> <dd className="inline">435-71-00579</dd></div>
            <div><dt className="inline font-semibold text-slate-700">통신판매업 신고번호:</dt> <dd className="inline">제 2025-다산-0747 호</dd></div>
            <div><dt className="inline font-semibold text-slate-700">이메일:</dt> <dd className="inline"><a href="mailto:lst914@gmail.com" className="hover:text-blue-700">lst914@gmail.com</a></dd></div>
            <div><dt className="inline font-semibold text-slate-700">사업장 소재지:</dt> <dd className="inline">경기도 남양주시 다산지금로 146번길 67</dd></div>
          </dl>
        </section>
      </div>
      <SupportChat open={supportOpen} onClose={() => setSupportOpen(false)} />
    </footer>
  );
}
