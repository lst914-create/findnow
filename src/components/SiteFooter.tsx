"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/search", label: "아파트 찾기" },
  { href: "/redevelopment", label: "재개발" },
  { href: "/subscriptions", label: "분양·청약" },
  { href: "/regional", label: "지역정보" },
  { href: "/community", label: "커뮤니티" },
];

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
        <nav aria-label="사이트 메뉴">
          <h2 className="text-xs font-extrabold text-slate-900">서비스</h2>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            {LINKS.map((link) => <li key={link.href}><Link className="hover:text-blue-700" href={link.href}>{link.label}</Link></li>)}
            <li><Link className="hover:text-blue-700" href="/pricing">요금제</Link></li>
          </ul>
        </nav>
        <nav aria-label="정책 및 데이터 안내">
          <h2 className="text-xs font-extrabold text-slate-900">안내</h2>
          <ul className="mt-3 space-y-2 text-xs">
            <li><Link className="hover:text-blue-700" href="/data">데이터 출처·갱신 기준</Link></li>
            <li><Link className="hover:text-blue-700" href="/terms">이용 안내</Link></li>
            <li><Link className="hover:text-blue-700" href="/privacy">개인정보 처리 안내</Link></li>
          </ul>
        </nav>
      </div>
      <div className="mx-auto mt-7 max-w-7xl border-t border-slate-100 pt-4 text-[10px] text-slate-400">
        찾아줘 · 베타 서비스
      </div>
    </footer>
  );
}
