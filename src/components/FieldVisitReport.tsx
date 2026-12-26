import { REPORT_SECTIONS, type VisitReport } from "@/lib/fieldVisitTypes";

const photoUrl = (ref: string) => `/api/partner-photos?p=${encodeURIComponent(ref)}`;

/** 중개사가 보낸 임장 보고서 (요청자·중개사 화면 공용) */
export default function FieldVisitReport({ report, partnerName }: { report: VisitReport; partnerName: string | null }) {
  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm font-bold text-slate-900">📸 임장 보고서 <span className="font-medium text-slate-500">· {report.visited_on} 방문{partnerName ? ` · ${partnerName}` : ""}</span></p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {report.photos.map((ref, i) => (
          <a key={ref} href={photoUrl(ref)} target="_blank" rel="noreferrer" className="block aspect-[4/3] overflow-hidden rounded-xl bg-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(ref)} alt={`현장 사진 ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />
          </a>
        ))}
      </div>
      {REPORT_SECTIONS.filter((s) => report.sections[s.key]).map((s) => (
        <section key={s.key}>
          <h4 className="text-sm font-extrabold text-slate-900">{s.label}</h4>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{report.sections[s.key]}</p>
        </section>
      ))}
    </div>
  );
}
