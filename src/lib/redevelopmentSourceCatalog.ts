import { SIDO_LIST, SIGUNGU_MAP } from "./regionData";

export type RedevelopmentSourceStatus = "automated" | "needs_endpoint" | "manual_review";

export type RedevelopmentSourceDefinition = {
  id: string;
  name: string;
  publisher: string;
  scope: "national" | "local";
  coverage: string;
  sourceUrl: string;
  updateCycle: string;
  /** What the publisher promises to refresh; distinct from our daily polling schedule. */
  sourceDataCategory: "project_inventory" | "notices" | "boundary" | "baseline";
  status: RedevelopmentSourceStatus;
  collectionMethod: string;
  limitation: string;
};

/** Verified source inventory. Status describes our connector, not source availability. */
export const REDEVELOPMENT_SOURCE_CATALOG: RedevelopmentSourceDefinition[] = [
  {
    id: "molit-national-baseline",
    name: "국토교통부 전국 도시정비사업 통합 데이터 (15160169)",
    publisher: "국토교통부",
    scope: "national",
    coverage: "전국 기준 목록",
    sourceUrl: "https://www.data.go.kr/data/15160169/fileData.do",
    updateCycle: "연간 원본 갱신, 월 1회 변경 확인",
    sourceDataCategory: "baseline",
    status: "automated",
    collectionMethod: "OpenAPI 전체 페이지 수집 후 원본 행과 정규화 필드를 R2 버전 스냅샷으로 보관",
    limitation: "사업 명부이며 지도 좌표와 정비구역 경계를 제공하지 않습니다.",
  },
  {
    id: "local-standard-national",
    name: "전국재개발재건축정비사업 표준데이터 (15155703)",
    publisher: "지방자치단체 / 공공데이터포털",
    scope: "national",
    coverage: "표준데이터를 등록한 지자체",
    sourceUrl: "https://www.data.go.kr/data/15155703/standard.do",
    updateCycle: "수시",
    sourceDataCategory: "baseline",
    status: "automated",
    collectionMethod: "공공데이터포털 공식 CSV 다운로드 버튼이 사용하는 표준데이터 응답을 수집해 원문 JSON 페이지와 행별 기준일을 R2에 보관",
    limitation: "개별 지자체의 등록 행만 포함될 수 있어 전국 완전성을 보장하지 않습니다. 누락 지역은 미수집/미확인으로 표시합니다.",
  },
  {
    id: "seoul-upis-notices",
    name: "서울시 도시계획 고시·공고 (UPIS)",
    publisher: "서울특별시",
    scope: "local",
    coverage: "서울특별시",
    sourceUrl: "https://data.seoul.go.kr/dataList/OA-20283/A/1/datasetView.do",
    updateCycle: "일간 (서울시 메타데이터 기준)",
    sourceDataCategory: "notices",
    status: "automated",
    collectionMethod: "서울 열린데이터광장 upisAnnouncement 전체 원문 행을 R2 원본 파일로 보관하고, 정비사업 키워드·단계 단서로 후보/검수/제외를 구분합니다.",
    limitation: "고시·공고 전체 중 키워드로 정비사업 가능 후보를 선별할 뿐 확정 사업 목록은 아닙니다. 구·사업유형·위치와 최신 현황은 정보몽땅 및 공식 고시·경계 자료로 교차 검증해야 합니다.",
  },
  {
    id: "busan-maintenance-api",
    name: "부산광역시 정비사업 정보 (3069406)",
    publisher: "부산광역시",
    scope: "local",
    coverage: "부산광역시 정비사업",
    sourceUrl: "https://www.data.go.kr/data/3069406/openapi.do",
    updateCycle: "실시간 제공 · 매일 1회 확인 (원천 변경 시 반영)",
    sourceDataCategory: "project_inventory",
    status: "automated",
    collectionMethod: "공공데이터포털에 명시된 부산시 REST API 전체 페이지를 수집하고 원문 응답·행수·수집시각을 R2에 보관합니다.",
    limitation: "API 문서에 자치구 필드와 경계 geometry가 없어 구를 주소에서 확정할 수 없는 행은 관할 구 미확인으로 두며 지도 구역에 자동 연결하지 않습니다.",
  },
  {
    id: "incheon-maintenance-monthly",
    name: "인천광역시 도시 및 주거환경 정비사업 추진현황 (15055212)",
    publisher: "인천광역시",
    scope: "local",
    coverage: "인천광역시 및 10개 군·구",
    sourceUrl: "https://www.data.go.kr/data/15055212/fileData.do",
    updateCycle: "월간",
    sourceDataCategory: "project_inventory",
    status: "automated",
    collectionMethod: "공공데이터포털에 공개된 인천시 월간 OpenAPI 전체 페이지를 수집하고 R2에 원문 응답·행 수·해시·수집시각을 보관합니다.",
    limitation: "구역 경계 geometry는 제공하지 않습니다. 인천시 월간 게시물 및 별도 소규모주택정비 자료와 대조가 필요합니다.",
  },
  {
    id: "incheon-small-housing-monthly",
    name: "인천광역시 소규모주택정비사업 추진현황 (15072776)",
    publisher: "인천광역시",
    scope: "local",
    coverage: "인천광역시 및 10개 군·구",
    sourceUrl: "https://www.data.go.kr/data/15072776/fileData.do",
    updateCycle: "월간",
    sourceDataCategory: "project_inventory",
    status: "manual_review",
    collectionMethod: "인천시가 매월 공개하는 소규모주택정비 추진현황 파일. 원문 다운로드 경로와 필드 매핑 검증 후 자동 수집기로 연결해야 합니다.",
    limitation: "정식 원문 파일의 자동 다운로드·파싱을 아직 검증하지 않아 수집 완료로 계산하지 않습니다.",
  },
  {
    id: "seoul-cleanup-status",
    name: "정비사업 정보몽땅 통합 추진현황",
    publisher: "서울특별시",
    scope: "local",
    coverage: "서울특별시 정비사업",
    sourceUrl: "https://cleanup.seoul.go.kr/cleanup/view/publicIntgrPlanSttn.do",
    updateCycle: "수시",
    sourceDataCategory: "project_inventory",
    status: "manual_review",
    collectionMethod: "공식 포털 현황표와 사업장 공개 자료를 교차 확인",
    limitation: "로그인 권한별 공개 범위가 다르므로 공개 시민 자료만 사용하고 비공개 조합원 자료는 수집하지 않습니다.",
  },
  {
    id: "seoul-quarterly-statistics",
    name: "서울특별시 도시정비사업 통계 (OA-22856)",
    publisher: "서울특별시",
    scope: "local",
    coverage: "서울특별시",
    sourceUrl: "https://data.seoul.go.kr/dataList/OA-22856/F/1/datasetView.do",
    updateCycle: "분기",
    sourceDataCategory: "baseline",
    status: "manual_review",
    collectionMethod: "분기별 공개 파일을 수집해 기준 시점과 파일 수정일을 함께 보관",
    limitation: "기준시점 통계 파일이므로 최신 진행 상황이나 구역 경계의 대체 자료가 아닙니다.",
  },
  {
    id: "seoul-plan-boundaries",
    name: "서울시 도시계획사업 현황(서울플랜+) 공간정보 (OA-22712)",
    publisher: "서울특별시",
    scope: "local",
    coverage: "서울특별시 도시계획사업 공간정보",
    sourceUrl: "https://data.seoul.go.kr/dataList/OA-22712/F/1/datasetView.do",
    updateCycle: "수시 변경",
    sourceDataCategory: "boundary",
    status: "manual_review",
    collectionMethod: "공식 SHP 배포본의 레이어·좌표계·사업유형·경계 유효성을 확인한 후 별도 공간 원장으로 적재",
    limitation: "도시계획사업 참고 공간정보이며, 실제 정비구역 경계와 다를 수 있어 최신 고시도면 교차 검증이 필요합니다.",
  },
  {
    id: "cheongju-i-system-maintenance-map",
    name: "청주시 아이시스템 정비사업 현황 지도",
    publisher: "충청북도 청주시",
    scope: "local",
    coverage: "청주시 재개발·재건축 및 도시정비사업 지도 레이어",
    sourceUrl: "https://one.cheongju.go.kr/view/info/mapinfo.html",
    updateCycle: "수시 확인 (공개 갱신 주기 미확인)",
    sourceDataCategory: "boundary",
    status: "manual_review",
    collectionMethod: "청주시 공식 지도에서 정비사업 레이어와 구역별 공개 현황·도면을 확인하고, 해당 고시 및 원문 자료와 대조한 뒤 수집기로 연결합니다.",
    limitation: "공식 사용 안내에서 지도 레이어 제공은 확인했으나, 외부 자동수집용 API·다운로드 원문과 갱신 이력은 확인되지 않아 아직 적재 완료로 계산하지 않습니다.",
  },
];

export const LOCAL_GOVERNMENT_COVERAGE_UNITS = [
  "서울특별시", "부산광역시", "대구광역시", "인천광역시", "광주광역시", "대전광역시", "울산광역시", "세종특별자치시",
  "경기도", "강원특별자치도", "충청북도", "충청남도", "전북특별자치도", "전라남도", "경상북도", "경상남도", "제주특별자치도",
].map((name) => ({
  name,
  status: name === "서울특별시" ? "partial" as const : "not_inventoried" as const,
}));

const FULL_PROVINCE_BY_CODE = Object.fromEntries(SIDO_LIST.filter((item) => item.code !== "전체").map((item) => [item.code, item.fullName]));
const CITY_PREFIXES_BY_REGION: Record<string, string[]> = {
  경기: ["수원", "성남", "고양", "용인", "안양", "부천", "안산", "화성"],
  충북: ["청주"], 충남: ["천안"], 전북: ["전주"], 경북: ["포항"], 경남: ["창원"],
};

function canonicalMunicipality(regionCode: string, value: string): string {
  const city = (CITY_PREFIXES_BY_REGION[regionCode] || []).find((prefix) => value.startsWith(prefix));
  if (!city) return value;
  const tail = value.slice(city.length);
  return `${city}시 ${tail}`.trim();
}

/**
 * Expected jurisdiction checklist seeded from the site's region selector.
 * These entries are an audit scaffold, not proof of official boundary completeness.
 * The official administrative-code roster still needs periodic reconciliation.
 */
export const LOCAL_MUNICIPALITY_AUDIT_UNITS = Object.entries(SIGUNGU_MAP).flatMap(([regionCode, municipalities]) =>
  municipalities.map((value) => ({
    id: `${regionCode}-${value}`,
    province: FULL_PROVINCE_BY_CODE[regionCode] || regionCode,
    municipality: canonicalMunicipality(regionCode, value),
    seedSource: "site-region-master" as const,
    baselineStatus: "official_roster_verification_required" as const,
  }))
);
