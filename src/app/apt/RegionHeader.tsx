import Link from "next/link";

/** 지역별 단지 목록 페이지의 상단 줄과 현재 위치 */
export default function RegionHeader({ trail }: { trail: { href?: string; label: string }[] }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-lg font-black tracking-tight text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white">F</span>
          <span>찾아줘</span>
        </Link>
        <Link href="/search" className="text-sm font-semibold text-slate-600 hover:text-blue-600">아파트 검색 →</Link>
      </div>
      <nav aria-label="현재 위치" className="mx-auto flex max-w-5xl flex-wrap gap-x-1.5 px-4 pb-3 text-xs text-slate-500 sm:px-6">
        {trail.map(({ href, label }, i) => (
          <span key={label}>
            {i > 0 && <span className="mr-1.5 text-slate-300">›</span>}
            {href ? <Link href={href} className="hover:text-blue-600">{label}</Link> : <span className="font-semibold text-slate-700">{label}</span>}
          </span>
        ))}
      </nav>
    </header>
  );
}
