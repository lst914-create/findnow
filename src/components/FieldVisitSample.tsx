"use client";

import { useState } from "react";
import { REPORT_SECTIONS, VISIT_TIERS, type ReportSectionKey, type VisitTier, type VisitKind } from "@/lib/fieldVisitTypes";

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

type Sample = {
  title: string;
  detail: string;
  photos: readonly (readonly [string, string])[];
  questions: string[];
  text: Record<ReportSectionKey, string>;
};

const examples: Record<VisitKind, Sample> = {
  아파트: { title: "○○아파트 101동", detail: "84㎡ · 실거주로 살 집", photos: PHOTOS, questions: QUESTIONS, text: TEXT },
  "빌라·연립": {
    title: "○○빌라 302호", detail: "49㎡ · 신혼집",
    photos: [["🏘️","건물 간격"],["☀️","거실 채광"],["🅿️","필로티 주차"],["🧱","외벽 균열"],["💧","창틀 물자국"],["🚪","공동 현관"],["🪜","계단 폭"],["🌙","귀갓길 조명"],["🚗","이중 주차"],["🛒","골목 상권"]],
    questions: ["맞은편 집에서 거실이 보이나요?", "비가 샌 흔적이 있나요?", "주차할 때 다른 차를 빼야 하나요?"],
    text: {
      building: "거실 옆 창틀에 물자국이 남아 있습니다. 바깥쪽 실리콘이 갈라져 있지만 원인은 추가 점검이 필요합니다.",
      access: "버스 정류장에서 평지로 6분 걸립니다. 마지막 골목은 차 한 대가 지나갈 폭입니다.",
      living: "거실 정면에 맞은편 건물의 창이 보입니다. 오후 2시에는 창가까지 햇빛이 들었습니다.",
      market: "인근 같은 면적 매물 두 곳은 주차 자리 지정 여부가 달라 관리비와 별도로 비교했습니다.",
      evening: "밤 9시에는 안쪽 두 자리가 앞차에 막혀 있었습니다.",
      compare: "옆 골목 A빌라는 주차가 독립적이고, B연립은 앞이 트여 있지만 계단이 가파릅니다.",
      answer: "1. 맞은편에서 거실이 일부 보입니다.\n2. 창틀에 흔적이 있습니다.\n3. 안쪽 자리는 앞차 이동이 필요합니다.",
      summary: "정류장 접근은 편합니다. 창틀 보수 기록과 세대별 주차 위치를 확인하세요.",
    },
  },
  "단독·다가구": {
    title: "○○동 다가구주택", detail: "지상 3층 · 거주와 임대",
    photos: [["🏠","대문과 마당"],["🚚","진입로 폭"],["💧","마당 배수구"],["🧱","담장 상태"],["🔌","세대별 계량기"],["🌧️","옥상 방수층"],["🚪","임차인 출입구"],["🚗","야간 주차"],["🌙","계단 조명"],["🌳","인접 대지"]],
    questions: ["이삿짐 차량이 들어오나요?", "빗물이 고이나요?", "임차인과 출입구가 분리되나요?"],
    text: {
      building: "마당 배수구에 낙엽이 쌓여 있고 담장 아래에 물때가 보입니다. 세대별 전기 계량기는 따로 설치돼 있습니다.",
      access: "골목 입구의 회전 폭이 좁아 대형 이삿짐 차량은 진입 전 실측이 필요합니다.",
      living: "1층은 마당에서 바로 들어가고 위층은 외부 계단을 씁니다. 대문은 함께 사용합니다.",
      market: "빈방과 비슷한 인근 원룸 두 곳의 월세를 확인했습니다. 실제 임대 수입은 계약서 대조가 필요합니다.",
      evening: "밤에는 골목 주차로 진입 폭이 줄었고 계단 센서등 한 곳이 켜지지 않았습니다.",
      compare: "A주택은 마당이 넓고 B주택은 출입문이 완전히 나뉩니다.",
      answer: "1. 대형 차량은 진입 확인이 필요합니다.\n2. 방문일은 맑아 물 고임은 확인하지 못했습니다.\n3. 대문만 공용입니다.",
      summary: "세대 간 동선이 적게 겹칩니다. 비 오는 날 배수 상태와 옥상 보수 이력을 확인하세요.",
    },
  },
  "재개발·재건축": {
    title: "○○정비구역", detail: "후보 물건 주변 · 현장 조사",
    photos: [["🗺️","구역 안내판"],["🏚️","대상 건물"],["🚧","통제 구간"],["🛣️","접근 도로"],["🏗️","철거 현장"],["📋","조합 게시판"],["🏪","영업 중인 상가"],["🌙","밤길 조명"],["🚶","우회 보행로"],["🚇","역 연결 동선"]],
    questions: ["대상지가 구역 안인가요?", "철거가 시작됐나요?", "역까지 우회해야 하나요?"],
    text: {
      building: "대상 건물은 출입문과 창호가 남아 있습니다. 골목 끝 두 동에는 철거 가림막이 설치돼 있습니다.",
      access: "동쪽 길을 막아 역에서 북쪽 길로 돌아왔습니다. 도보로 12분 걸렸습니다.",
      living: "대로변 상가는 영업 중이고 안쪽 골목은 빈 점포가 섞여 있습니다.",
      market: "주변 중개업소 두 곳의 호가는 지분 면적이 달랐습니다. 권리와 추가 부담금은 별도 확인이 필요합니다.",
      evening: "해가 진 뒤 가림막 옆 보도가 어두웠습니다.",
      compare: "A구역은 역까지 평지이고 B구역은 우회 구간이 짧습니다.",
      answer: "1. 현장 안내판만으로는 필지 포함 여부를 확정할 수 없습니다.\n2. 가림막만 보였고 철거 작업은 보지 못했습니다.\n3. 북쪽으로 우회합니다.",
      summary: "통행 여건이 바뀌고 있습니다. 최신 고시 도면과 지번을 대조하고 사업 단계는 관할 기관에 확인하세요.",
    },
  },
  "오피스텔·상가": {
    title: "○○오피스텔 1층 상가", detail: "전용 38㎡ · 점포 임차",
    photos: [["🏬","점포 전면"],["🚶","점심 유동 인구"],["🪧","간판 시야"],["🚘","방문 주차"],["🛗","승강기 동선"],["📦","하역 공간"],["🏪","주변 공실"],["🌙","저녁 상권"],["💡","야간 간판"],["🚇","역 출구"]],
    questions: ["역에서 간판이 보이나요?", "주 출입 동선과 겹치나요?", "손님 주차가 가능한가요?"],
    text: {
      building: "점포 전면은 유리창이고 기둥이 오른쪽 일부를 가립니다. 공용 승강기는 건물 뒤편에 있습니다.",
      access: "역에서 4분 걸렸습니다. 차량은 뒷골목의 지하 주차장으로 진입합니다.",
      living: "점심에는 인근 사무실에서 식당가로 가는 사람이 많았습니다. 입주민 출입구는 반대쪽입니다.",
      market: "같은 층 두 매장의 월세와 별도 관리비를 구분해 비교했습니다.",
      evening: "저녁 8시에는 점심보다 통행량이 줄고 뒤편 편의점 쪽에 사람이 모였습니다.",
      compare: "A점포는 코너라 노출이 좋고 B점포는 하역 공간이 넓습니다.",
      answer: "1. 출구에서는 안 보이고 모퉁이를 돌아야 보입니다.\n2. 입주민 주 동선과 다릅니다.\n3. 방문 차량은 지하에 등록할 수 있습니다.",
      summary: "점심 시간의 접근성이 좋습니다. 계약 전 업종 제한과 무료 주차 지원 시간을 확인하세요.",
    },
  },
};

export default function FieldVisitSample({ kind }: { kind: VisitKind }) {
  const sample = examples[kind];
  const [open, setOpen] = useState(true);
  const [tier, setTier] = useState<VisitTier>("premium");
  const { required, minPhotos } = VISIT_TIERS[tier];
  const extra = (key: ReportSectionKey) => !(VISIT_TIERS.basic.required as readonly ReportSectionKey[]).includes(key);

  return (
    <section aria-labelledby="visit-sample-title" className="border-y border-slate-200 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="visit-sample-title" className="text-base font-extrabold text-slate-900">📸 {kind} 보고서 예시</h2>
          <p className="mt-1 break-keep text-xs leading-5 text-slate-500">가상의 {kind} 보고서입니다. 예시를 바꿔도 신청 상품은 바뀌지 않아요.</p>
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
          <p className="text-sm font-bold text-slate-900">{sample.title} <span className="font-medium text-slate-500">· {sample.detail}</span></p>
          <div className={`grid gap-2 ${open ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3"}`}>
            {sample.photos.slice(0, open ? minPhotos : 3).map(([icon, caption]) => (
              <div key={caption} className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl bg-slate-200 p-1 text-center">
                <span aria-hidden className="text-2xl">{icon}</span>
                <span className="break-keep text-[11px] font-bold leading-4 text-slate-600">{caption}</span>
              </div>
            ))}
          </div>
          {open && <p className="text-xs text-slate-500">실제 보고서에는 이 자리에 중개사가 찍은 현장 사진이 들어가요.</p>}
          <div className="rounded-xl bg-white p-3">
            <p className="text-xs font-bold text-slate-500">요청한 내용</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-sm leading-6 text-slate-700">{sample.questions.map((q) => <li key={q}>{q}</li>)}</ol>
          </div>
          {open && REPORT_SECTIONS.filter((s) => (required as readonly ReportSectionKey[]).includes(s.key)).map((s) => (
            <section key={s.key}>
              <h3 className="text-sm font-extrabold text-slate-900">{s.label}{extra(s.key) && <span className="ml-1.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">고급</span>}</h3>
              <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-slate-700">{sample.text[s.key]}</p>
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
