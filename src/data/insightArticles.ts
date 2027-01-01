import { withExtras } from "./articleExtras";
import { DATA_ARTICLES } from "./dataArticles";
import figures from "./articleFigures.json";

export type InsightCategory =
  | "실거래·시세"
  | "재개발·정비사업"
  | "분양·청약"
  | "대출·세금·계약"
  | "지역·입지";

export interface InsightImage {
  src: string;
  alt: string;
  caption?: string;
}

export interface InsightTable {
  caption: string;
  head: string[];
  rows: string[][];
}

export interface InsightSource {
  label: string;
  url: string;
}

export interface InsightSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: InsightTable;
}

export interface InsightArticle {
  slug: string;
  title: string;
  category: InsightCategory;
  summary: string;
  publishedAt: string;
  updatedAt: string;
  readMinutes: number;
  keywords: string[];
  keyTakeaways: string[];
  images?: InsightImage[];
  sections: InsightSection[];
  relatedTool: {
    label: string;
    href: string;
    description: string;
  };
  isCustom?: boolean;
  /** 공식 확인처 */
  sources?: InsightSource[];
  /** 본문을 쓸 때 대조한 법령·발표와 확인한 날 */
  basis?: string;
  /** 직접 집계한 글의 자료와 계산 방법 */
  method?: { source: string; note: string };
}

/** 본문을 따로 둔 기본 가이드의 메타 정보 */
export type GuideMeta = Omit<InsightArticle, "summary" | "readMinutes" | "keyTakeaways" | "sections">;

export const INSIGHT_IMAGE_PRESETS: Array<{ label: string; src: string }> = [
  { label: "프리미엄 아파트 전경 (반포)", src: "/images/apts/banpo.png" },
  { label: "학군·대단지 아파트 (대치)", src: "/images/apts/daechi.png" },
  { label: "대단지 주거 타운 (헬리오)", src: "/images/apts/helio.png" },
  { label: "신도시 역세권 단지 (킨텍스)", src: "/images/apts/kintex.png" },
  { label: "도심 주상복합·직주근접 (마포)", src: "/images/apts/mapo.png" },
  { label: "신축 브랜드 단지 (판교)", src: "/images/apts/pangyo.png" },
  { label: "초고가 하이엔드 단지", src: "/apt-tier-ultra.jpg" },
  { label: "신축 브랜드 대단지", src: "/apt-tier-premium.jpg" },
  { label: "중형 실수요 아파트", src: "/apt-tier-mid.jpg" },
  { label: "실속형 주거 단지", src: "/apt-tier-standard.jpg" },
];

export const INSIGHT_CATEGORIES: InsightCategory[] = [
  "실거래·시세",
  "재개발·정비사업",
  "분양·청약",
  "대출·세금·계약",
  "지역·입지",
];

/** 기본 가이드의 제목·분류. 본문은 guides 폴더에 있다. */
const BASE_ARTICLES: GuideMeta[] = [
  {
    slug: "real-estate-price-guide",
    title: "아파트 실거래가 해석법: 1층 제외 최근 거래월 평균을 보는 이유",
    category: "실거래·시세",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["아파트 실거래가", "최근 거래월 평균", "1층 제외", "국토교통부 실거래가", "시세 비교"],
    relatedTool: {
      label: "전국 아파트 실거래가 지도에서 바로 확인하기",
      href: "/",
      description: "지도 마커와 상세 분석에서 1층 제외 최근 거래월 평균 시세와 5년 그래프를 비교해 보세요.",
    },
  },
  {
    slug: "jeonse-ratio-gap-risk",
    title: "전세가율과 갭투자 리스크, 역전세 방어 체크리스트",
    category: "실거래·시세",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["전세가율", "역전세", "갭투자 리스크", "전세보증보험", "전월세 시세"],
    relatedTool: {
      label: "단지별 매매·전월세 시세 동시 비교하기",
      href: "/search",
      description: "아파트 조건 검색에서 매매가와 전월세 시세를 한눈에 비교해 보세요.",
    },
  },
  {
    slug: "redevelopment-stages-guide",
    title: "재개발·재건축 추진 단계 총정리: 구역지정부터 입주까지",
    category: "재개발·정비사업",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["재개발 단계", "조합설립인가", "사업시행인가", "관리처분인가", "정비사업"],
    relatedTool: {
      label: "전국 재개발 지도에서 단계별 구역 보기",
      href: "/redevelopment",
      description: "지도 위에서 진행단계별 재개발 구역 위치와 고시 내역을 바로 확인해 보세요.",
    },
  },
  {
    slug: "redevelopment-checklist",
    title: "재개발 매물 계약 전 확인할 5가지: 자격·단계·총투자금",
    category: "재개발·정비사업",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["재개발 체크리스트", "권리산정기준일", "비례율", "추정분담금", "대지지분"],
    relatedTool: {
      label: "내 자금에 맞는 재개발 구역 추천받기",
      href: "/redevelopment/recommend",
      description: "보유 자금과 희망 지역 조건에 맞는 재개발 구역을 필터링해 보세요.",
    },
  },
  {
    slug: "subscription-score-guide",
    title: "청약 가점제 84점 계산법과 흔히 하는 실수 4가지",
    category: "분양·청약",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["청약 가점 계산", "무주택 기간", "부양가족 수", "청약 부적격", "청약홈"],
    relatedTool: {
      label: "청약·분양 캘린더에서 모집공고 확인하기",
      href: "/subscriptions/calendar",
      description: "예정된 분양 일정과 지역별 청약 단지를 캘린더로 한눈에 확인해 보세요.",
    },
  },
  {
    slug: "special-supply-comparison",
    title: "생애최초·신혼부부·신생아 특별공급 비교: 2026년 바뀐 비율과 소득 기준",
    category: "분양·청약",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["특별공급", "생애최초", "신혼부부 특별공급", "신생아 특례", "청약 전략"],
    relatedTool: {
      label: "분양·청약 단지 목록 바로 보기",
      href: "/subscriptions",
      description: "모집 중인 분양 단지와 예상 분양가, 공급 유형 정보를 확인해 보세요.",
    },
  },
  {
    slug: "location-value-factors",
    title: "초품아·역세권·학군, 아파트 가격에 얼마나 반영될까",
    category: "지역·입지",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["초품아", "역세권", "학군지", "아파트 입지", "환금성"],
    relatedTool: {
      label: "역세권·초품아 조건으로 아파트 찾기",
      href: "/search",
      description: "역세권 도보 거리와 학군 조건을 조합해 우리 가족에게 맞는 아파트를 검색해 보세요.",
    },
  },
  {
    slug: "floor-plan-59-vs-84",
    title: "전용 59㎡(25평) vs 84㎡(34평), 실수요와 환금성 선택 기준",
    category: "실거래·시세",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["전용 59㎡", "전용 84㎡", "국민평형", "아파트 평형", "갈아타기"],
    relatedTool: {
      label: "단지별 평형별 실거래가 비교하기",
      href: "/",
      description: "관심 단지를 선택해 25평·34평 등 평형별 가격 추이를 직접 비교해 보세요.",
    },
  },
  {
    slug: "mortgage-dsr-ltv-guide",
    title: "주택담보대출 LTV·DSR 핵심 정리와 자금조달계획서 준비 팁",
    category: "대출·세금·계약",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["DSR 계산", "LTV 기준", "주택담보대출", "자금조달계획서", "생애최초 대출"],
    relatedTool: {
      label: "내 예산에 맞는 아파트 매물·시세 찾기",
      href: "/search",
      description: "예상 가용 자금과 대출 한도에 맞는 전국 아파트를 조건 검색으로 찾아보세요.",
    },
  },
  {
    slug: "contract-due-diligence",
    title: "매매·전세 계약 전 등기부등본과 건축물대장 필수 확인 5단계",
    category: "대출·세금·계약",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["등기부등본 보는법", "건축물대장", "위반건축물", "가압류", "부동산 계약 주의사항"],
    relatedTool: {
      label: "우리 동네 공인중개사·로컬 파트너 보기",
      href: "/local-partners",
      description: "찾아줘에 등록된 지역 중개사무소와 업체 정보를 확인해 보세요.",
    },
  },
  {
    slug: "new-town-gtx-checkpoint",
    title: "3기 신도시 왕숙과 GTX-B: 입주와 개통 사이 교통 공백 계산하기",
    category: "지역·입지",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["3기 신도시", "왕숙지구", "GTX-B", "교통 호재", "분양가상한제"],
    relatedTool: {
      label: "지도에서 왕숙·다산·수도권 시세 한눈에 비교하기",
      href: "/",
      description: "검색창에 지역명(예: 왕숙, 다산, 성수)을 검색해 주변 단지와 시세를 바로 비교해 보세요.",
    },
  },
  {
    slug: "regional-infra-guide",
    title: "주거 만족도와 집값을 좌우하는 생활 인프라·지역 정보 보는 법",
    category: "지역·입지",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    keywords: ["생활 인프라", "지역정보", "공세권", "주거 만족도", "랜드마크"],
    relatedTool: {
      label: "지역정보에서 동네별 명소·생활 인프라 보기",
      href: "/regional",
      description: "관심 지역의 공원, 문화시설, 랜드마크와 지역 파트너 정보를 확인해 보세요.",
    },
  },
  {
    slug: "first-time-homebuyer-checklist",
    title: "생애최초 내 집 마련 7단계 체크리스트 — 예산부터 등기까지",
    category: "대출·세금·계약",
    publishedAt: "2026-12-28",
    updatedAt: "2026-12-28",
    keywords: ["생애최초 내 집 마련", "주택 매매 체크리스트", "부동산 계약", "특약 사항", "취득세"],
    relatedTool: {
      label: "상급지 갈아타기·예산 비교 도구 열기",
      href: "/upgrade",
      description: "현재 자산과 대출 조건을 입력해 매수 가능한 가격대와 후보 단지를 살펴보세요.",
    },
  },
  {
    slug: "redevelopment-contribution-guide",
    title: "재개발·재건축 추가분담금 계산 구조와 비례율 읽는 법",
    category: "재개발·정비사업",
    publishedAt: "2026-12-28",
    updatedAt: "2026-12-28",
    keywords: ["추가분담금", "비례율", "권리가액", "종전자산평가액", "재개발 사업성"],
    relatedTool: {
      label: "재개발 지도에서 구역별 추진 단계·시세 확인하기",
      href: "/redevelopment",
      description: "전국 정비사업 구역의 위치, 진행 단계, 고시·공고 내역을 지도에서 바로 조회해 보세요.",
    },
  },
  {
    slug: "apt-supply-volume-market-guide",
    title: "아파트 입주 물량이 매매·전세 시장에 미치는 영향 읽는 법",
    category: "실거래·시세",
    publishedAt: "2026-12-28",
    updatedAt: "2026-12-28",
    keywords: ["입주 물량", "전세 시장", "아파트 공급", "적정 수요", "역전세"],
    relatedTool: {
      label: "실거래 순위·매수 심리 지표 함께 확인하기",
      href: "/rankings",
      description: "최근 거래량이 집중되는 지역과 단지를 확인해 수급 흐름을 점검해 보세요.",
    },
  },
  {
    slug: "jeonse-deposit-safety-guide",
    title: "전세보증금 지키는 전세사기 예방·보증보험 가입 체크리스트",
    category: "대출·세금·계약",
    publishedAt: "2026-12-28",
    updatedAt: "2026-12-28",
    keywords: ["전세사기 예방", "전세보증보험", "대항력", "확정일자", "선순위 근저당"],
    relatedTool: {
      label: "지역별 아파트 전세 실거래가·시세 비교하기",
      href: "/apt",
      description: "계약하려는 단지와 인근 유사 면적의 최근 매매·전세 실거래가를 직접 대조해 보세요.",
    },
  },
  {
    slug: "official-price-vs-market-price",
    title: "공시가격·호가·실거래가·KB시세의 차이와 올바른 활용법",
    category: "실거래·시세",
    publishedAt: "2026-12-28",
    updatedAt: "2026-12-28",
    keywords: ["공시가격", "실거래가", "KB시세", "호가", "아파트 시세 기준"],
    relatedTool: {
      label: "전국 아파트 최근 실거래가 순위 확인하기",
      href: "/rankings",
      description: "실제 신고된 매매·전월세 거래 데이터로 지역별 시세 흐름을 확인해 보세요.",
    },
  },
  {
    slug: "apartment-acquisition-tax-guide",
    title: "아파트 취득세·보유세·양도소득세 기본 구조 한눈에 정리",
    category: "대출·세금·계약",
    publishedAt: "2026-12-28",
    updatedAt: "2026-12-28",
    keywords: ["취득세", "재산세", "종합부동산세", "양도소득세", "1세대 1주택 비과세"],
    relatedTool: {
      label: "상급지 갈아타기 자금 시뮬레이터 바로가기",
      href: "/upgrade",
      description: "보유 주택 매도 금액과 추가 자금 여력을 기준으로 갈아타기 후보 단지를 비교해 보세요.",
    },
  },
  {
    slug: "subscription-disqualification-mistakes",
    title: "청약 부적격 당첨을 부르는 대표 실수 6가지와 예방법",
    category: "분양·청약",
    publishedAt: "2026-12-28",
    updatedAt: "2026-12-28",
    keywords: ["청약 부적격", "부양가족 산정", "무주택 기간", "청약통장 예치금", "특별공급 자격"],
    relatedTool: {
      label: "분양·청약 일정과 공고 캘린더 보기",
      href: "/subscriptions/calendar",
      description: "진행 중인 전국 분양 공고와 특별공급·일반공급 일정을 달력에서 한눈에 확인하세요.",
    },
  },
  {
    slug: "redevelopment-vs-reconstruction",
    title: "재개발과 재건축의 차이 — 사업 방식·자격·수익성 비교",
    category: "재개발·정비사업",
    publishedAt: "2026-12-28",
    updatedAt: "2026-12-28",
    keywords: ["재개발 재건축 차이", "정비사업", "조합원 지위 양도", "재건축 초과이익환수제", "임대주택 의무비율"],
    relatedTool: {
      label: "재개발 지도·고시 업데이트 한눈에 보기",
      href: "/redevelopment/updates",
      description: "전국 정비사업 구역의 최신 고시·공고와 사업 단계 변화를 확인해 보세요.",
    },
  },
];

/** 실거래를 직접 집계한 글을 먼저 보여 준다 */
export const INSIGHT_ARTICLES: InsightArticle[] = [...DATA_ARTICLES, ...BASE_ARTICLES.map(withExtras)];

const DEFAULT_IMAGES_BY_SLUG: Record<string, InsightImage[]> = {
  "real-estate-price-guide": [
    { src: "/images/apts/banpo.png", alt: "아파트 단지 전경" },
    { src: "/apt-tier-premium.jpg", alt: "기준층과 로열층 아파트 외관" },
  ],
  "jeonse-ratio-gap-risk": [
    { src: "/images/apts/helio.png", alt: "대단지 아파트 전경" },
    { src: "/apt-tier-mid.jpg", alt: "중형 아파트 주거 단지" },
  ],
  "redevelopment-stages-guide": [
    { src: "/images/apts/mapo.png", alt: "도심 정비사업 신축 단지" },
    { src: "/apt-tier-ultra.jpg", alt: "재개발 완료 후 신축 아파트" },
  ],
  "redevelopment-checklist": [
    { src: "/images/apts/daechi.png", alt: "정비사업 예정지 인근 단지" },
    { src: "/apt-tier-standard.jpg", alt: "노후 주거지와 신축 단지" },
  ],
  "subscription-score-guide": [
    { src: "/images/apts/pangyo.png", alt: "신축 분양 아파트 단지" },
    { src: "/apt-tier-premium.jpg", alt: "신축 아파트 외관" },
  ],
  "special-supply-comparison": [
    { src: "/images/apts/kintex.png", alt: "신도시 분양 단지" },
    { src: "/apt-tier-mid.jpg", alt: "신혼·실수요 선호 아파트" },
  ],
  "location-value-factors": [
    { src: "/images/apts/daechi.png", alt: "학군지·초품아 아파트 단지" },
    { src: "/images/apts/banpo.png", alt: "역세권 대단지 아파트" },
  ],
  "floor-plan-59-vs-84": [
    { src: "/apt-tier-mid.jpg", alt: "전용 59㎡·84㎡ 실수요 단지" },
    { src: "/images/apts/helio.png", alt: "국민평형 중심 대단지" },
  ],
  "mortgage-dsr-ltv-guide": [
    { src: "/apt-tier-standard.jpg", alt: "실수요 매수 대상 아파트" },
    { src: "/images/apts/pangyo.png", alt: "신축 주거 단지" },
  ],
  "contract-due-diligence": [
    { src: "/images/apts/mapo.png", alt: "주거용 아파트 및 주상복합" },
    { src: "/apt-tier-standard.jpg", alt: "계약 전 점검 대상 단지" },
  ],
  "new-town-gtx-checkpoint": [
    { src: "/images/apts/kintex.png", alt: "GTX 역세권 신도시 단지" },
    { src: "/apt-tier-premium.jpg", alt: "신도시 신축 아파트" },
  ],
  "regional-infra-guide": [
    { src: "/images/apts/banpo.png", alt: "공원·수변 인접 아파트" },
    { src: "/images/apts/pangyo.png", alt: "생활권 인프라가 갖춰진 단지" },
  ],
  "first-time-homebuyer-checklist": [
    { src: "/images/apts/pangyo.png", alt: "실수요 신축 아파트 단지" },
    { src: "/apt-tier-mid.jpg", alt: "중형 실수요 아파트 전경" },
  ],
  "redevelopment-contribution-guide": [
    { src: "/images/apts/mapo.png", alt: "정비사업 완료 신축 단지" },
    { src: "/apt-tier-ultra.jpg", alt: "재건축·재개발 신축 아파트" },
  ],
  "apt-supply-volume-market-guide": [
    { src: "/images/apts/helio.png", alt: "대단지 신규 입주 아파트" },
    { src: "/images/apts/kintex.png", alt: "신도시 아파트 단지" },
  ],
  "jeonse-deposit-safety-guide": [
    { src: "/apt-tier-standard.jpg", alt: "전세 계약 점검 대상 주거 단지" },
    { src: "/images/apts/mapo.png", alt: "도심 아파트 전경" },
  ],
  "official-price-vs-market-price": [
    { src: "/images/apts/banpo.png", alt: "아파트 시세 비교 단지" },
    { src: "/apt-tier-premium.jpg", alt: "대단지 아파트 외관" },
  ],
  "apartment-acquisition-tax-guide": [
    { src: "/apt-tier-mid.jpg", alt: "주택 취득·보유 세금 참고 이미지" },
    { src: "/images/apts/daechi.png", alt: "주거 밀집 아파트 단지" },
  ],
  "subscription-disqualification-mistakes": [
    { src: "/images/apts/pangyo.png", alt: "청약 분양 신축 아파트" },
    { src: "/images/apts/kintex.png", alt: "신도시 분양 단지 전경" },
  ],
  "redevelopment-vs-reconstruction": [
    { src: "/images/apts/mapo.png", alt: "재개발 정비사업 신축 단지" },
    { src: "/images/apts/daechi.png", alt: "재건축 검토 노후 아파트 단지" },
  ],
};

export function getArticleImages(article: InsightArticle): InsightImage[] {
  if (article.images && article.images.length > 0) {
    return article.images;
  }
  // 집계 글은 내용과 상관없는 사진 대신 표만 보여 준다
  if (article.method) return [];
  // 특정 단지의 사진이 아니므로 그렇게 밝힌다
  return (
    DEFAULT_IMAGES_BY_SLUG[article.slug] || [
      { src: "/images/apts/banpo.png", alt: "" },
      { src: "/apt-tier-premium.jpg", alt: "" },
    ]
  ).map(({ src }) => ({ src, alt: "아파트 단지 참고 이미지", caption: "이해를 돕기 위한 이미지이며 특정 단지의 사진이 아닙니다." }));
}

export interface ArticleFigure extends InsightImage {
  /** 그림을 넣을 단락의 순서 */
  section: number;
  width: number;
  height: number;
}

/** 글의 표와 예시로 직접 그린 그림 (scripts/insight-figures.ts) */
export function getArticleFigure(article: InsightArticle): ArticleFigure | undefined {
  return article.isCustom ? undefined : (figures as Record<string, ArticleFigure>)[article.slug];
}

export function getInsightArticleBySlug(slug: string): InsightArticle | undefined {
  return INSIGHT_ARTICLES.find((article) => article.slug === slug);
}
