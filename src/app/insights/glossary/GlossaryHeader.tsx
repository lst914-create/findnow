import Link from "next/link";

export default function GlossaryHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white">
              F
            </span>
            <span>찾아줘</span>
          </Link>
          <span className="hidden text-slate-300 sm:inline">|</span>
          <span className="hidden text-sm font-bold text-slate-600 sm:inline">부동산 용어사전</span>
        </div>
        <nav aria-label="주요 서비스 이동" className="flex items-center gap-3 text-xs font-semibold text-slate-600 sm:gap-5 sm:text-sm">
          <Link href="/insights" className="hover:text-blue-600">
            부동산 가이드
          </Link>
          <Link href="/news" className="hover:text-blue-600">
            부동산뉴스
          </Link>
          <Link href="/search" className="hover:text-blue-600">
            아파트 검색
          </Link>
        </nav>
      </div>
    </header>
  );
}
