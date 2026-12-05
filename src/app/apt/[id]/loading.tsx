export default function ApartmentDetailLoading() {
  return (
    <section
      className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-7xl px-4 pb-24 pt-24 sm:px-6"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="h-5 w-24 animate-pulse rounded bg-slate-200" />
          <div className="h-10 w-32 animate-pulse rounded-full bg-slate-200" />
        </div>
        <div className="h-56 animate-pulse rounded-3xl bg-slate-200 sm:h-80" />
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8">
          <div className="h-7 w-2/3 animate-pulse rounded bg-slate-200" />
          <div className="mt-5 grid grid-cols-3 gap-3">
            <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        </div>
        <p className="text-center text-sm font-semibold text-slate-500">
          단지 상세 분석을 불러오고 있습니다.
        </p>
      </div>
    </section>
  );
}
