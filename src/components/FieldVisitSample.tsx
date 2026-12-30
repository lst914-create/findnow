"use client";

import { useState } from "react";
import { REPORT_SECTIONS, VISIT_TIERS, type ReportSectionKey, type VisitTier } from "@/lib/fieldVisitTypes";

/**
 * 임장 보고서 예시. 가상의 단지로 쓴 글이며 화면에도 그렇게 밝힌다.
 * 보여 주는 항목과 사진 수는 상품 정의(VISIT_TIERS)를 따르므로 실제 보고서와 어긋나지 않는다.
 */
const QUESTIONS = ["역에서 정문까지 언덕이 심한가요?", "101동 앞이 막혀 있나요?", "저녁에 주차할 자리가 있나요?"];

const PHOTOS = [
  ["🚪", "단지 정문"], ["⛰️", "역에서 오는 오르막"], ["🏢", "101동 앞 전망"], ["🅿️", "지하 주차장"], ["🧱", "외벽·현관 상태"],
  ["🌙", "저녁 9시 골목"], ["🚗", "저녁 주차 상황"], ["🏫", "초등학교 가는 길"], ["🛒", "단지 앞 상가"], ["🌳", "단지 안 산책로"],
] as const;

const TEXT: Record<ReportSectionKey, string> = {
  building: "외벽은 최근에 새로 칠해 깨끗합니다. 101동 1층 현관 천장에 물이 샌 자국이 있어 관리사무소에 물으니 작년에 배관을 고쳤다고 합니다. 승강기는 교체한 지 얼마 되지 않아 조용했습니다.",
  access: "역 2번 출구에서 정문까지 보통 걸음으로 9분 걸렸습니다. 마지막 200m가 오르막이라 유모차나 짐이 있으면 힘들 수 있습니다. 정문 앞 정류장에는 마을버스가 섭니다.",
  living: "초등학교까지 걸어서 5분이고 큰길을 한 번 건넙니다. 단지 앞에 마트와 병원이 모여 있습니다. 큰길 쪽 동은 창을 열면 차 소리가 들리고, 안쪽 동은 조용했습니다.",
  market: "근처 중개업소 3곳에 물었습니다. 84㎡ 매물은 6건이고 부르는 값은 8억 2,000만~8억 7,000만원입니다. 층이 낮은 집은 가격 조정이 가능하다는 답을 들었습니다.",
  evening: "저녁 9시에 다시 갔습니다. 단지 안은 가로등이 밝았지만 후문 골목은 어두운 편입니다. 지상 주차장은 꽉 찼고 지하 2층에 빈자리가 있었습니다.",
  compare: "A단지: 역까지 4분으로 더 가깝지만 세대당 주차가 적고 약 5,000만원 비쌉니다.\nB단지: 평지이고 조용하지만 10년 더 오래됐고 약 7,000만원 쌉니다.",
  answer: "1. 마지막 200m만 오르막이고 나머지는 평지입니다.\n2. 101동 앞은 3층 상가라 5층부터는 트여 보입니다. 4층 아래는 상가 옥상이 보입니다.\n3. 지상은 자리가 없었고 지하 2층에는 있었습니다.",
  summary: "좋은 점: 학교와 상가가 가깝고 관리가 잘 됩니다.\n아쉬운 점: 역에서 오는 오르막, 큰길 쪽 동의 소음.\n다시 확인할 점: 101동을 보신다면 5층 이상을 권하고, 계약 전에 누수 이력을 서류로 확인하세요.",
};

export default function FieldVisitSample() {
  const [open, setOpen] = useState(false);
  const [tier, setTier] = useState<VisitTier>("basic");
  const { required, minPhotos } = VISIT_TIERS[tier];
  const extra = (key: ReportSectionKey) => !(VISIT_TIERS.basic.required as readonly ReportSectionKey[]).includes(key);

  return (
    <section aria-labelledby="visit-sample-title" className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="visit-sample-title" className="text-base font-extrabold text-slate-900">📸 이런 보고서를 받아요</h2>
          <p className="mt-1 break-keep text-xs leading-5 text-slate-500">형식을 보여 드리려고 가상의 단지로 만든 예시예요.</p>
        </div>
        <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">예시</span>
      </div>

      {open && (
        <div className="mt-4 flex gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="보고서 예시 종류">
          {(Object.keys(VISIT_TIERS) as VisitTier[]).map((t) => (
            <button key={t} type="button" aria-pressed={tier === t} onClick={() => setTier(t)} className={`flex-1 rounded-lg py-2 text-xs font-bold ${tier === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{VISIT_TIERS[t].label} {VISIT_TIERS[t].price.toLocaleString()}원</button>
          ))}
        </div>
      )}

      <div id="visit-sample-body" className={`relative mt-4 ${open ? "" : "max-h-56 overflow-hidden"}`}>
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-bold text-slate-900">○○아파트 101동 <span className="font-medium text-slate-500">· 84㎡ · 실거주로 살 집</span></p>
          <div className={`grid gap-2 ${open ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3"}`}>
            {PHOTOS.slice(0, open ? minPhotos : 3).map(([icon, caption]) => (
              <div key={caption} className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl bg-slate-200 p-1 text-center">
                <span aria-hidden className="text-2xl">{icon}</span>
                <span className="break-keep text-[11px] font-bold leading-4 text-slate-600">{caption}</span>
              </div>
            ))}
          </div>
          {open && <p className="text-xs text-slate-500">실제 보고서에는 이 자리에 중개사가 찍은 현장 사진이 들어가요.</p>}
          <div className="rounded-xl bg-white p-3">
            <p className="text-xs font-bold text-slate-500">요청한 내용</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-sm leading-6 text-slate-700">{QUESTIONS.map((q) => <li key={q}>{q}</li>)}</ol>
          </div>
          {open && REPORT_SECTIONS.filter((s) => (required as readonly ReportSectionKey[]).includes(s.key)).map((s) => (
            <section key={s.key}>
              <h3 className="text-sm font-extrabold text-slate-900">{s.label}{extra(s.key) && <span className="ml-1.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">고급</span>}</h3>
              <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-slate-700">{TEXT[s.key]}</p>
            </section>
          ))}
        </div>
        {!open && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white to-transparent" />}
      </div>

      <button type="button" aria-expanded={open} aria-controls="visit-sample-body" onClick={() => setOpen(!open)} className="mt-3 w-full rounded-xl border border-blue-200 bg-blue-50 py-3 text-sm font-extrabold text-blue-700">
        {open ? "예시 접기" : "보고서 예시 전체 보기"}
      </button>
    </section>
  );
}
