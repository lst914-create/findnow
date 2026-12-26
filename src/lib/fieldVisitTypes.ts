/** 임장(현장 방문) 요청서와 보고서 — 화면과 서버가 함께 쓰는 형식 */

export const VISIT_KINDS = ["아파트", "빌라·연립", "단독·다가구", "재개발·재건축", "오피스텔·상가"] as const;
export type VisitKind = (typeof VISIT_KINDS)[number];

export const VISIT_STATUS = { unpaid: "결제 전", open: "중개사 기다리는 중", accepted: "임장 진행 중", reported: "보고서 도착", canceled: "취소됨" } as const;
export type VisitStatus = keyof typeof VISIT_STATUS;

export const VISIT_PURPOSES = ["실거주로 살 집", "투자", "전세·월세", "아직 고민 중"] as const;

const COMMON = ["역·버스·도로 접근", "언덕·골목 경사", "소음·냄새", "주차 상황", "학교·상가·공원", "밤길·치안 분위기"];
export const VISIT_CHECKS: Record<VisitKind, string[]> = {
  "아파트": ["단지 관리 상태", "동 간격·일조", ...COMMON, "매물·시세 분위기"],
  "빌라·연립": ["외벽·누수 흔적", "일조·앞 건물 간격", ...COMMON, "불법 증축 의심 여부", "매물·시세 분위기"],
  "단독·다가구": ["건물 노후 상태", "도로에 접한 정도", ...COMMON, "매물·시세 분위기"],
  "재개발·재건축": ["구역 노후도", "사업 진행 현수막·공고", "이주·철거 상황", "신축 빌라 여부", ...COMMON, "매물·시세 분위기"],
  "오피스텔·상가": ["건물 관리 상태", "공실·유동인구", ...COMMON, "매물·시세 분위기"],
};

export const REPORT_SECTIONS = [
  { key: "building", label: "건물·단지 상태", hint: "외관, 관리 상태, 노후 정도, 눈에 띈 하자" },
  { key: "access", label: "교통·접근", hint: "역까지 실제로 걸은 시간, 경사, 버스, 차량 진입" },
  { key: "living", label: "주변 생활 환경", hint: "학교, 마트, 공원, 소음, 냄새, 밤 분위기, 주차" },
  { key: "market", label: "매물·시세 분위기", hint: "현장에서 확인한 매물 수, 호가, 거래 분위기" },
  { key: "evening", label: "저녁 시간 분위기", hint: "해가 진 뒤 다시 가 본 골목 밝기, 소음, 주차, 유동인구" },
  { key: "compare", label: "주변 대안 비교", hint: "가까운 비슷한 곳 2곳 이상과 견준 장단점과 가격" },
  { key: "answer", label: "요청 사항에 대한 답", hint: "요청자가 확인해 달라고 한 내용에 하나씩 답해 주세요" },
  { key: "summary", label: "종합 의견", hint: "좋은 점, 아쉬운 점, 다시 확인할 점" },
] as const;
export type ReportSectionKey = (typeof REPORT_SECTIONS)[number]["key"];

const BASIC_SECTIONS: ReportSectionKey[] = ["building", "access", "living", "answer", "summary"];
/** 임장 상품 (부가세 포함 가격). required: 비워 두면 보고서를 보낼 수 없는 항목 */
export const VISIT_TIERS = {
  basic: { label: "기본", price: 99_000, minPhotos: 5, required: BASIC_SECTIONS, points: ["현장 1회 방문", "사진 5장 이상", "건물 상태·교통·주변 환경", "요청 사항 답변과 종합 의견"] },
  premium: { label: "고급", price: 199_000, minPhotos: 10, required: [...BASIC_SECTIONS, "market", "evening", "compare"] as ReportSectionKey[], points: ["기본에 담긴 내용 모두", "사진 10장", "낮과 저녁 두 번 확인", "매물·시세 조사", "주변 대안 2곳 비교"] },
} as const;
export type VisitTier = keyof typeof VISIT_TIERS;
/** 요금이 생기기 전에 받은 요청서에는 상품이 없어 기본으로 본다 */
export const visitTier = (visit: { tier?: VisitTier }) => VISIT_TIERS[visit.tier ?? "basic"];

export type VisitPayment = {
  order_id: string;
  amount: number;
  method: string;
  status: "ready" | "waiting_deposit" | "paid";
  payment_key: string | null;
  paid_at: string | null;
  virtual_account: { bank: string; account_number: string; due_date: string; customer_name: string } | null;
  /** needed: 운영자가 환불해야 함, done: 환불 끝, none: 환불 없이 마무리 */
  refund: "needed" | "done" | "none" | null;
  refunded_amount: number;
  refund_note: string | null;
};

export type VisitReport = {
  visited_on: string;
  photos: string[];
  sections: Partial<Record<ReportSectionKey, string>>;
  submitted_at: string;
};

export type FieldVisit = {
  id: string;
  key_hash: string;
  account_id: string | null;
  tier?: VisitTier;
  payment?: VisitPayment | null;
  kind: VisitKind;
  region: string;
  target: string;
  apartment_id: string | null;
  renewal_id: string | null;
  purpose: string;
  checks: string[];
  detail: string;
  wish_date: string | null;
  name: string;
  contact: string;
  status: VisitStatus;
  partner_id: string | null;
  partner_name: string | null;
  partner_phone: string | null;
  accepted_at: string | null;
  report: VisitReport | null;
  created_at: string;
  updated_at: string;
};

/** 요청자에게 보여 주는 형식 */
export type MyVisit = Omit<FieldVisit, "key_hash" | "account_id" | "partner_id" | "payment"> & { payment: Omit<VisitPayment, "payment_key" | "refund_note"> | null };
/** 관리자에게만 환불 실패 이유까지 보여 준다 */
export type AdminVisit = MyVisit & { refund_note: string | null };
/** 중개사에게 보여 주는 형식. 맡기 전에는 이름을 가리고 연락처를 뺀다. */
export type DeskVisit = Omit<FieldVisit, "key_hash" | "account_id" | "partner_id" | "contact" | "payment"> & { contact: string | null; mine: boolean };
