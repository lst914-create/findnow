"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function SiteFooter() {
  const pathname = usePathname();
  if (pathname === "/redevelopment") return null;

  return (
    <footer className="border-t border-slate-200 bg-white px-5 py-8 text-slate-600 md:px-8 md:py-10">
      <div className="mx-auto grid max-w-7xl gap-8 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <Link href="/" className="text-lg font-black tracking-tight text-slate-900">찾아줘</Link>
          <p className="mt-2 max-w-md text-xs leading-6 text-slate-500">
            아파트 실거래와 재개발, 청약 정보를 한곳에서 비교하는 베타 서비스입니다.
            거래 신고·공개 시차와 데이터 매칭 오류가 있을 수 있으니 계약 전 원자료를 확인해 주세요.
          </p>
          <p className="mt-3 text-[11px] leading-5 text-amber-800">
            정식 운영자·사업자 정보와 개인정보 처리 문서는 확인 후 게시해야 합니다.
          </p>
        </div>
        <section aria-labelledby="footer-business-info">
          <h2 id="footer-business-info" className="text-xs font-extrabold text-slate-900">사업자 정보</h2>
          <div className="mt-3 min-h-16 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-xs leading-5 text-slate-400">
            사업자 정보를 게시할 공간입니다.
          </div>
        </section>
        <nav aria-label="정책 및 데이터 안내">
          <h2 className="text-xs font-extrabold text-slate-900">안내</h2>
          <ul className="mt-3 space-y-2 text-xs">
            <li><Link className="hover:text-blue-700" href="/data">데이터 출처·갱신 기준</Link></li>
            <li><Link className="hover:text-blue-700" href="/terms">이용 안내</Link></li>
            <li>
              <Link className="hover:text-blue-700" href="/privacy">개인정보 처리문서</Link>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">개인정보 처리 내용을 게시할 공간입니다.</p>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
