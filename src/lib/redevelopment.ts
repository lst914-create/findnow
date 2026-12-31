import masterZonesRaw from "./redevelopment-master.json";

export interface RedevelopmentStage {
  name: string;
  isCompleted: boolean;
  isCurrent: boolean;
  date?: string;
  description?: string;
}

export interface RedevelopmentTransaction {
  id: string;
  date: string;
  type: "다세대" | "연립" | "단독" | "다가구" | "아파트";
  builtYear: number;
  addressDetail: string;
  floor?: string;
  tradePriceManwon: number;
  landPyeong: number;        // 대지지분 (평). 신고된 대지면적이 없으면 0
  exclusivePyeong: number;   // 전용면적 (평)
  landPricePerPyeongManwon: number; // 대지지분 평당가 (만원/평). 모르면 0
  isZoneJibun?: boolean;
}

export interface RedevelopmentNotice {
  id: string;
  title: string;
  org: string;
  date: string;
  type: "고시" | "공고" | "보도자료" | "결재문서" | "입찰공고";
  contentSnippet?: string;
  isNew?: boolean;
  link?: string;
}

// 학군
export interface SchoolInfo {
  name: string;
  type: "초등학교" | "중학교" | "고등학교";
  distance: string;
  walkMinutes: number;
  rating?: string;
}

// 대중교통
export interface TransitInfo {
  type: "지하철" | "버스";
  name: string;
  line?: string;
  distance: string;
  walkMinutes: number;
}

/** 구역과 같은 법정동(재건축은 그 단지)에서 최근 12개월 동안 신고된 매매의 집계 */
export interface ZoneMarket {
  mode: "apartment" | "house";
  dong: string;
  count: number;
  /** 매매가 하위 25%·가운데·상위 25% (만원) */
  low: number;
  median: number;
  high: number;
  latest: { date: string; price: number; type: string };
  /** 대지면적이 신고된 거래의 대지 평당가 가운데 값(만원/평)과 그 건수 */
  landPerPyeong: number | null;
  landCount: number;
  asOf: string;
}

export interface RedevelopmentZone {
  permanentProjectId?: string;
  id: string;
  name: string;
  type: "재개발" | "재건축" | "신속통합기획" | "모아타운" | "공공재개발";
  status:
  | "기본계획수립"
  | "정비구역지정"
  | "추진위원회승인"
  | "조합설립인가"
  | "건축심의"
  | "사업시행인가"
  | "관리처분인가"
  | "이주철거"
  | "착공"
  | "일반분양"
  | "준공";
  statusDate: string;
  region: string;
  district: string;
  address: string;
  lat: number;
  lng: number;

  // 공식 경계 좌표. 지도에서 고른 경계로 화면이 채우며, 직접 정리한 목록에는 넣지 않는다
  polygon: { lat: number; lng: number }[];

  // 사업성 핵심 지표
  totalUnits: number;          // 계획 총 세대수
  generalUnits: number;        // 일반분양 세대수
  generalRatio: number;        // 일반분양 비율 (%)
  builder: string;             // 시공사

  /** 국토교통부 신고 매매를 매일 집계한 최근 1년 시세. 아직 집계가 없으면 비어 있다 (src/lib/zoneTrades.ts). */
  market?: ZoneMarket;

  approvedListingCount?: number;
  auctionCount?: number;
  // 타임라인 단계
  stages: RedevelopmentStage[];

  // 고시공고/자료실
  notices: RedevelopmentNotice[];
  documents?: { title: string; url?: string; type: "link" | "file" }[];

  // 인근 지하철역
  nearestStation: string;
  walkMinutes: number;

  // 직접 정리한 상세 자료가 없고 통합 원장(공식 경계 사업)에서 만든 구역일 때만 존재.
  // 상세 시트는 이 값이 있으면 세대수·분담금처럼 원장에 없는 지표를 숨긴다.
  registry?: {
    uid: string;
    typeLabel: string;      // 원장 사업 유형 (가로주택정비, 소규모재건축 등 세분 유형)
    stageLabel: string;     // 원장 원문 단계 (정규화 전)
    displayStage?: string;  // 화면에 쓰는 단계 이름 (표준 단계 이름이 사실과 다를 때만 표준과 다르다)
    closed: boolean;        // 해제·취소·중단 등으로 멈춘 사업
  };
}

export const REDEVELOPMENT_STAGES_ORDER = [
  "기본계획수립",
  "정비구역지정",
  "추진위원회승인",
  "조합설립인가",
  "건축심의",
  "사업시행인가",
  "관리처분인가",
  "이주철거",
  "착공",
  "일반분양",
  "준공",
] as const;

// 준공/입주가 이미 완료된 구역은 진행 중인 정비사업 목록에서 완전 배제
const COMPLETED_ZONE_IDS = new Set<string>([
  // 2026-12-31 공동주택 정보(사용승인·세대수)와 서울플랜+·이전고시로 입주를 확인한 구역
  "imun-3", // 이문아이파크자이 2025
  "jangwi-4", // 장위자이레디언트 2025
  "yeongcheon-1", // 경희궁 유보라, 서울플랜+ 준공 2026-06-25
  "incheon-bupyeong-4", // 부평역 해링턴플레이스 2024
  "incheon-juan-1", // 힐스테이트푸르지오주안 2023
  "guri-inchang-c", // 구리역롯데캐슬시그니처, 이전고시 2026-12-24
  "nyj-deokso-6a", // 덕소강변신일해피트리 2026
  "gangdong-dunchon", // 둔촌주공 (올림픽파크포레온 입주 완료)
  "seongdong-wangsimni", // 왕십리 뉴타운 (텐즈힐·센트라스 입주 완료)
  // 정비몽땅 준공인가 (2026-12-22 공식 목록 대조)
  "imun-1", // 이문1 래미안 라그란데
  "cheongnyangni-7", // 청량리7 롯데캐슬 하이루체
  "hwigyeong-3", // 휘경3 휘경자이 디센시아
  "junghwa-1", // 중화1 리버센SK뷰롯데캐슬
]);

const isCompletedZone = (z: { id?: string; status?: string }) =>
  !z?.id ||
  COMPLETED_ZONE_IDS.has(z.id) ||
  z.status === "준공" ||
  z.status === "입주";

// 2026-12-22 재개발닷컴 구역 페이지와 대조해 늦거나 틀린 값을 바로잡는다 (redevelopment-audit-2026-12-22.md 표 A).
// date 가 없으면 단계 일자를 모르는 것: 화면에는 일자를 빼고 보여 준다.
type ZoneCorrection = Partial<Pick<RedevelopmentZone, "status" | "statusDate" | "totalUnits" | "generalUnits" | "generalRatio" | "builder">> & { stageNote?: string };
export const ZONE_CORRECTIONS: Record<string, ZoneCorrection> = {
  "guri-sutaek-e": { status: "착공", statusDate: "2025.12.23", totalUnits: 3022 }, // 구리시 도시재정비센터 구역별 현황
  "yeouido-sibeom": { status: "건축심의", statusDate: "2025.11.13" }, // 서울플랜+ (통합심의)
  "junghwa-2": { status: "정비구역지정", statusDate: "" }, // 정비사업 정보몽땅
  "hannam-3": { status: "착공", statusDate: "2026.11.26", totalUnits: 5970, generalUnits: 1063, generalRatio: 18 },
  "hannam-4": { statusDate: "2025.11.14", builder: "삼성물산", generalUnits: 774, generalRatio: 33 },
  "hannam-5": { statusDate: "2026.04.30", totalUnits: 2592, builder: "DL이앤씨", generalUnits: 640, generalRatio: 25 },
  "hannam-2": { totalUnits: 1311, generalUnits: 185, generalRatio: 14 },
  "noryangjin-1": { status: "관리처분인가", statusDate: "2026.04.23", totalUnits: 3103, generalUnits: 1494, generalRatio: 48 },
  "noryangjin-3": { statusDate: "2026.02.25", totalUnits: 1250, generalUnits: 449, generalRatio: 36 },
  "bukahyeon-2": { status: "관리처분인가", statusDate: "2026.04.23", generalUnits: 692, generalRatio: 30 },
  "bukahyeon-3": { totalUnits: 3633, generalUnits: 479, generalRatio: 13 },
  "sangbong-7": { statusDate: "2015.11.19", totalUnits: 511, generalUnits: 243, generalRatio: 48 },
  "myeonmok-7": { status: "건축심의", statusDate: "2026.09.03", totalUnits: 1515, builder: "SK에코플랜트 · 현대건설", generalUnits: 579, generalRatio: 38, stageNote: "신속통합기획 통합심의 통과" },
  "imun-4": { status: "관리처분인가", statusDate: "2024.04.01", totalUnits: 3488, builder: "현대건설 · 롯데건설", generalUnits: 1203, generalRatio: 34 },
  "cheongnyangni-6": { statusDate: "2024.11.07", stageNote: "관리처분계획 공람 중 (2026.04.29)" },
  "jangwi-10": { status: "착공", statusDate: "2025.12.31", totalUnits: 1931, generalUnits: 940, generalRatio: 49 },
  "jangwi-14": { status: "건축심의", statusDate: "2023.11.28", totalUnits: 2846, generalUnits: 880, generalRatio: 31 },
  "galhyeon-1": { status: "착공", statusDate: "2025.11.28" },
  // 정비몽땅 단계 (2026-12-22 공식 목록 대조)
  // 준공 구역은 위 COMPLETED_ZONE_IDS 로 목록에서 빠진다. 아파트 상세의 주변 정비사업도 같은 값을 쓰도록 단계를 준공으로 둔다.
  "imun-1": { status: "준공", statusDate: "" },
  "cheongnyangni-7": { status: "준공", statusDate: "" },
  "hwigyeong-3": { status: "준공", statusDate: "" },
  "junghwa-1": { status: "준공", statusDate: "" },
  "imun-3": { status: "준공", statusDate: "" },
  "yeongcheon-1": { status: "준공", statusDate: "2026.06.25" },
  "jangwi-4": { status: "준공", statusDate: "" },
  "incheon-bupyeong-4": { status: "준공", statusDate: "" },
  "incheon-juan-1": { status: "준공", statusDate: "" },
  "guri-inchang-c": { status: "준공", statusDate: "" },
  "nyj-deokso-6a": { status: "준공", statusDate: "" },
  // 2026-12-31 공식 기록과 전수 대조 (연결표: zoneOfficial.json). 일자는 서울플랜+에 적힌 인가일.
  "sangbong-9": { status: "착공", statusDate: "2024.12.09" },
  "myeonmok-moa-1": { status: "정비구역지정", statusDate: "", stageNote: "모아타운 관리지역 고시" },
  "myeonmok-moa-3": { status: "정비구역지정", statusDate: "", stageNote: "모아타운 관리지역 고시" },
  "heukseok-9": { statusDate: "2025.04.04" },
  "gongdeok-1": { statusDate: "2023.10.23" },
  "banpo-124": { statusDate: "2024.03.29" },
  "jamsil-5": { statusDate: "2026.07.01" },
  "jangwi-6": { statusDate: "2024.03.20" },
  "jeonnong-9": { status: "조합설립인가", statusDate: "2023.07.13" },
  "suwon-paldal-3": { status: "관리처분인가", statusDate: "" }, // 경기도청
  "seongnam-sujin-1": { status: "관리처분인가", statusDate: "" }, // 경기도청
  "busan-udong-3": { status: "관리처분인가", statusDate: "" }, // 부산시
  "ulsan-b-04": { status: "관리처분인가", statusDate: "" }, // 국토교통부
  "daegu-beomeo-woobang": { status: "착공", statusDate: "", totalUnits: 0 }, // 범어아이파크1차로 2024년 분양
  "chungjeongro-1": { status: "조합설립인가", statusDate: "2025.03.26" },
  // 2023.09.15 / 10.15 / 11.15 로 몰려 있던 일자는 실제 고시일이 아니었다
  "gwangmyeong-12": { statusDate: "" },
  "seongsu-2": { statusDate: "" },
  "daejeon-doma-3": { statusDate: "" },
};

/**
 * 현재 단계로 만든 진행 단계 목록. 앞 단계의 고시일은 출처를 확인할 수 없어 적지 않는다.
 * 표준 순서에 없는 단계(공공주택 사전청약 등)는 현재 단계 하나만 보여 준다.
 */
function buildStages(status: string, date: string, note?: string): RedevelopmentStage[] {
  const now: RedevelopmentStage = { name: status, isCompleted: true, isCurrent: true, ...(date ? { date } : {}), ...(note ? { description: note } : {}) };
  const at = (REDEVELOPMENT_STAGES_ORDER as readonly string[]).indexOf(status);
  return at < 0 ? [now] : REDEVELOPMENT_STAGES_ORDER.map((name, i) => (i === at ? now : { name, isCompleted: i < at, isCurrent: false }));
}

type MasterZone = Pick<RedevelopmentZone, "id" | "name" | "type" | "status" | "region" | "district" | "address" | "lat" | "lng" | "totalUnits" | "builder" | "nearestStation" | "walkMinutes">;

// 공식 목록(정보몽땅·서울플랜+·국토부·지자체)에 없는 이름이라 단계를 확인할 수 없는 구역. 같은 자리의 공식 사업은 지도에 따로 나온다.
const UNCONFIRMED_ZONE_IDS = new Set(["junghwa-moa-1", "hyochang-north", "seokgwan-1"]);

/**
 * 재개발·재건축 핵심 구역 (redevelopment-master.json).
 * - 위치: 공식 경계의 가운데, 없으면 대표 지번 좌표. 역은 그 위치에서 잰 가장 가까운 역이다.
 * - 단계 일자·일반분양 세대수: 공개 자료와 대조한 값(ZONE_CORRECTIONS)만 쓰고, 나머지는 비워 둔다.
 * - 시세(market)·고시(notices)·경계: 서버가 국토교통부 신고 거래와 사업 원장에서 붙인다.
 * 출처를 댈 수 없는 가격·프리미엄·거래·고시·면적은 이 파일들에 넣지 않는다.
 */
export const REDEVELOPMENT_DATA: RedevelopmentZone[] = (masterZonesRaw as MasterZone[]).filter((zone) => !isCompletedZone(zone) && !UNCONFIRMED_ZONE_IDS.has(zone.id)).map((zone) => {
  const { stageNote, ...fix } = ZONE_CORRECTIONS[zone.id] ?? {};
  const status = fix.status ?? zone.status;
  const statusDate = fix.statusDate ?? "";
  return { generalUnits: 0, generalRatio: 0, ...zone, ...fix, status, statusDate, polygon: [], notices: [], stages: buildStages(status, statusDate, stageNote) };
});
