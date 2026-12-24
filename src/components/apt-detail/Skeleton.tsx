/** 값을 받는 동안의 자리표시. "불러오는 중" 같은 글자는 검색엔진이 본문으로 읽으므로 넣지 않는다. */
export default function Skeleton({ className = "h-4 w-20" }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block animate-pulse rounded bg-slate-300/50 align-middle ${className}`} />;
}
