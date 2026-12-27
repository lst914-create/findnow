/**
 * 한국부동산원 청약홈 분양정보 OpenAPI 연동 라이브러리
 * - 아파트 분양공고 목록 & 상세 (getAPTLttotPblancDetail)
 * - 아파트 주택형별 분양가/공급규모 (getAPTLttotPblancMdl)
 * - 무순위/잔여세대 분양공고 (getRemndrLttotPblancDetail)
 * - 무순위 주택형별 분양가 (getRemndrLttotPblancMdl)
 */


export interface SubscriptionModel {
  modelNo: string;
  houseType: string; // 전용면적 타입 (예: "084.9200", "059.8800")
  exclusiveAreaSqm: number; // 전용면적 (m2)
  pyeong: number; // 평형 환산 (예: 25, 34)
  supplyAreaSqm?: number; // 공급면적
  topPriceManwon: number; // 최고 공급금액 (만원)
  supplyUnits: number; // 일반공급 세대수
  specialSupplyUnits: number; // 특별공급 세대수
  subBreakdown?: {
    multiChild?: number; // 다자녀
    newlywed?: number; // 신혼부부
    firstLife?: number; // 생애최초
    oldParents?: number; // 노부모부양
    institution?: number; // 기관추천
    newborn?: number; // 신생아
  };
}

export type SubscriptionStatus =
  | "청약접수중"
  | "접수예정"
  | "마감/발표대기"
  | "발표완료";

export interface SubscriptionNotice {
  id: string; // 주택관리번호 (HOUSE_MANAGE_NO)
  pblancNo: string; // 공고번호 (PBLANC_NO)
  name: string; // 주택명 (HOUSE_NM)
  region: string; // 공급지역명 (SUBSCRPT_AREA_CODE_NM - 예: 서울, 경기, 부산)
  address: string; // 공급위치 (HSSPLY_ADRES)
  zip?: string;
  type: "APT" | "무순위" | "오피스텔";
  detailType: string; // 민영, 국민, 무순위, 공공 등
  rentType: string; // 분양주택, 분양전환공공임대 등
  totalUnits: number; // 총 공급 세대수 (TOT_SUPLY_HSHLDCO)
  generalSupplyUnits?: number; // 일반분양 세대수 (재개발/지주택 조합원 물량 분리 시)
  recruitDate: string; // 모집공고일 (YYYY-MM-DD)
  receptStartDate: string; // 청약접수 시작일 (YYYY-MM-DD)
  receptEndDate: string; // 청약접수 종료일 (YYYY-MM-DD)
  specialSupplyStartDate?: string; // 특별공급 시작일
  specialSupplyEndDate?: string;
  rank1Date?: string; // 1순위 접수일
  rank2Date?: string; // 2순위 접수일
  winnerAnnounceDate: string; // 당첨자 발표일 (YYYY-MM-DD)
  contractStartDate?: string; // 계약 시작일
  contractEndDate?: string;
  moveInMonth?: string; // 입주예정월 (예: "2027-03")
  company?: string; // 시공사
  developer?: string; // 시행사/사업주체
  tel?: string; // 문의처
  homepage?: string; // 분양 공식 홈페이지
  pblancUrl: string; // 청약홈 원문 상세 URL
  status: SubscriptionStatus;
  statusBadgeColor: string; // tailwind color class
  dDayText: string; // "D-3", "오늘 접수", "접수 마감"
  minPriceManwon?: number; // 최저 분양가 (만원)
  maxPriceManwon?: number; // 최고 분양가 (만원)
  models?: SubscriptionModel[]; // 주택형 모델 목록
}

export interface SubscriptionSummaryStats {
  totalCount: number;
  ongoingCount: number; // 청약접수중
  upcomingCount: number; // 접수예정
  remndrCount: number; // 무순위 줍줍
  seoulCount: number;
  gyeonggiCount: number;
  otherCount: number;
}

// ==========================================
// 메모리 캐시 (10분 TTL)
// ==========================================
/**
 * 날짜 문자열 YYYY-MM-DD 또는 YYYYMMDD를 표준화
 */
function normalizeDateStr(dateStr?: string | null): string {
  if (!dateStr) return "";
  const cleaned = dateStr.replace(/[^0-9]/g, "");
  if (cleaned.length === 8) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 6)}-${cleaned.slice(6, 8)}`;
  }
  return dateStr.trim();
}

/**
 * 입주예정월 포맷 (202803 -> 2028년 03월)
 */
function formatMoveInMonth(ym?: string | null): string | undefined {
  if (!ym) return undefined;
  const cleaned = ym.replace(/[^0-9]/g, "");
  if (cleaned.length === 6) {
    return `${cleaned.slice(0, 4)}년 ${parseInt(cleaned.slice(4, 6), 10)}월`;
  }
  return ym;
}

/**
 * 청약 상태 및 D-Day 계산
 */
export function computeStatusAndDDay(
  receptStartStr: string,
  receptEndStr: string,
  winnerAnnounceStr: string
): { status: SubscriptionStatus; dDayText: string; statusBadgeColor: string } {
  const today = koreaToday();
  today.setHours(0, 0, 0, 0);

  const parseDate = (dStr: string) => {
    if (!dStr) return null;
    const parts = dStr.split("-").map(Number);
    if (parts.length === 3) {
      return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    return null;
  };

  const start = parseDate(receptStartStr);
  const end = parseDate(receptEndStr);
  const announce = parseDate(winnerAnnounceStr);

  // 1. 접수 시작일 이전 -> 접수예정
  if (start && today < start) {
    const diffDays = Math.round((start.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return {
      status: "접수예정",
      dDayText: diffDays === 1 ? "내일 접수" : `D-${diffDays}`,
      statusBadgeColor: "bg-blue-50 text-blue-700 border-blue-200",
    };
  }

  // 2. 접수 기간 내 -> 청약접수중
  if (start && end && today >= start && today <= end) {
    const diffDays = Math.round((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return {
      status: "청약접수중",
      dDayText: diffDays === 0 ? "오늘 마감 🔥" : `마감 D-${diffDays}`,
      statusBadgeColor: "bg-emerald-50 text-emerald-700 border-emerald-300 font-bold animate-pulse",
    };
  }

  // 3. 접수 마감 후 당첨자 발표일 전 -> 마감/발표대기
  if (end && today > end) {
    if (announce && today <= announce) {
      const diffDays = Math.round((announce.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return {
        status: "마감/발표대기",
        dDayText: diffDays === 0 ? "오늘 당첨발표" : `발표 D-${diffDays}`,
        statusBadgeColor: "bg-amber-50 text-amber-700 border-amber-200",
      };
    }
    return {
      status: "발표완료",
      dDayText: "접수마감",
      statusBadgeColor: "bg-slate-100 text-slate-500 border-slate-200",
    };
  }

  return {
    status: "접수예정",
    dDayText: "-",
    statusBadgeColor: "bg-slate-100 text-slate-600 border-slate-200",
  };
}

export function normalizeModels(dataList:Record<string,unknown>[]): SubscriptionModel[]{
    return dataList.map((m: any) => {
      const houseTy = (m.HOUSE_TY || "").trim();
      const numExclu = parseFloat(houseTy) || 0;
      const pyeong = Math.round((Number(m.SUPLY_AR)||numExclu)*0.3025);
      const topPrice = parseInt(String(m.LTTOT_TOP_AMOUNT || "0").replace(/,/g, ""), 10);

      return {
        modelNo: String(m.MODEL_NO || "01"),
        houseType: houseTy,
        exclusiveAreaSqm: numExclu,
        pyeong: pyeong > 0 ? pyeong : Math.round(numExclu / 3.3),
        supplyAreaSqm: m.SUPLY_AR ? parseFloat(m.SUPLY_AR) : undefined,
        topPriceManwon: topPrice,
        supplyUnits: Number(m.SUPLY_HSHLDCO) || 0,
        specialSupplyUnits: Number(m.SPSPLY_HSHLDCO) || 0,
        subBreakdown: {
          multiChild: Number(m.MNYCH_HSHLDCO) || 0,
          newlywed: Number(m.NWWDS_HSHLDCO) || 0,
          firstLife: Number(m.LFE_FRST_HSHLDCO) || 0,
          oldParents: Number(m.OLD_PARNTS_SUPORT_HSHLDCO) || 0,
          institution: Number(m.INSTT_RECOMEND_HSHLDCO) || 0,
          newborn: Number(m.NWBB_HSHLDCO) || 0,
        },
      };
    });

}

export function supplyNote(total:number,models:SubscriptionModel[]=[]){
 const sum=models.reduce((v,m)=>v+m.supplyUnits+m.specialSupplyUnits,0);
 return models.length&&sum!==total?"공고 총 "+total+"세대 중 주택형별 일반·특별공급 합계는 "+sum+"세대입니다. 배정 기준은 모집공고문에서 확인하세요.":"";
}

export function koreaToday(now=Date.now()){
 const d=new Date(now+9*3600000);
 return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
}

export function computeSubscriptionStats(notices: SubscriptionNotice[]): SubscriptionSummaryStats {
  let ongoingCount = 0;
  let upcomingCount = 0;
  let remndrCount = 0;
  let seoulCount = 0;
  let gyeonggiCount = 0;
  let otherCount = 0;

  for (const n of notices) {
    if (n.status === "청약접수중") ongoingCount++;
    if (n.status === "접수예정") upcomingCount++;
    if (n.type === "무순위") remndrCount++;

    if (n.region.includes("서울")) seoulCount++;
    else if (n.region.includes("경기") || n.region.includes("인천")) gyeonggiCount++;
    else otherCount++;
  }

  return {
    totalCount: notices.length,
    ongoingCount,
    upcomingCount,
    remndrCount,
    seoulCount,
    gyeonggiCount,
    otherCount,
  };
}

/**
 * 6. 금액 포맷팅 헬퍼 (예: 69280 -> 6억 9,280만)
 */
export function formatSubscriptionPrice(manwon?: number): string {
  if (!manwon || manwon <= 0) return "가격 정보 확인";
  const uk = Math.floor(manwon / 10000);
  const remainder = manwon % 10000;
  if (uk > 0) {
    return remainder > 0
      ? `${uk}억 ${remainder.toLocaleString()}만`
      : `${uk}억원`;
  }
  return `${manwon.toLocaleString()}만원`;
}

export function normalizeAptRows(dataList: any[]):SubscriptionNotice[]{
    return dataList.map((item: any) => {
      const recruitDate = normalizeDateStr(item.RCRIT_PBLANC_DE);
      const receptStart = normalizeDateStr(item.RCEPT_BGNDE || item.SPSPLY_RCEPT_BGNDE);
      const receptEnd = normalizeDateStr(item.RCEPT_ENDDE || item.GNRL_RNK2_CRSPAREA_ENDDE);
      const winnerAnnounce = normalizeDateStr(item.PRZWNER_PRESNATN_DE);

      const { status, dDayText, statusBadgeColor } = computeStatusAndDDay(
        receptStart,
        receptEnd,
        winnerAnnounce
      );

      return {
        id: String(item.HOUSE_MANAGE_NO),
        pblancNo: String(item.PBLANC_NO),
        name: item.HOUSE_NM || "아파트 분양",
        region: item.SUBSCRPT_AREA_CODE_NM || "기타",
        address: item.HSSPLY_ADRES || "",
        zip: item.HSSPLY_ZIP,
        type: "APT",
        detailType: item.HOUSE_DTL_SECD_NM || "민영",
        rentType: item.RENT_SECD_NM || "분양주택",
        totalUnits: Number(item.TOT_SUPLY_HSHLDCO) || 0,
        recruitDate,
        receptStartDate: receptStart,
        receptEndDate: receptEnd,
        specialSupplyStartDate: normalizeDateStr(item.SPSPLY_RCEPT_BGNDE),
        specialSupplyEndDate: normalizeDateStr(item.SPSPLY_RCEPT_ENDDE),
        rank1Date: normalizeDateStr(item.GNRL_RNK1_CRSPAREA_RCPTDE),
        rank2Date: normalizeDateStr(item.GNRL_RNK2_CRSPAREA_RCPTDE),
        winnerAnnounceDate: winnerAnnounce,
        contractStartDate: normalizeDateStr(item.CNTRCT_CNCLS_BGNDE),
        contractEndDate: normalizeDateStr(item.CNTRCT_CNCLS_ENDDE),
        moveInMonth: formatMoveInMonth(item.MVN_PREARNGE_YM),
        company: item.CNSTRCT_ENTRPS_NM || undefined,
        developer: item.BSNS_MBY_NM || undefined,
        tel: item.MDHS_TELNO || undefined,
        homepage: item.HMPG_ADRES || undefined,
        pblancUrl:
          item.PBLANC_URL ||
          `https://www.applyhome.co.kr/ai/aia/selectAPTLttotPblancDetail.do?houseManageNo=${item.HOUSE_MANAGE_NO}&pblancNo=${item.PBLANC_NO}`,
        status,
        statusBadgeColor,
        dDayText,
      };
    });
}

export function normalizeRemndrRows(dataList: any[]):SubscriptionNotice[]{
    return dataList.map((item: any) => {
      const recruitDate = normalizeDateStr(item.RCRIT_PBLANC_DE);
      const receptStart = normalizeDateStr(item.SUBSCRPT_RCEPT_BGNDE || item.GNRL_RCEPT_BGNDE);
      const receptEnd = normalizeDateStr(item.SUBSCRPT_RCEPT_ENDDE || item.GNRL_RCEPT_ENDDE || receptStart);
      const winnerAnnounce = normalizeDateStr(item.PRZWNER_PRESNATN_DE);

      const { status, dDayText, statusBadgeColor } = computeStatusAndDDay(
        receptStart,
        receptEnd,
        winnerAnnounce
      );

      return {
        id: String(item.HOUSE_MANAGE_NO),
        pblancNo: String(item.PBLANC_NO),
        name: item.HOUSE_NM || "무순위 잔여세대",
        region: item.SUBSCRPT_AREA_CODE_NM || "기타",
        address: item.HSSPLY_ADRES || "",
        zip: item.HSSPLY_ZIP,
        type: "무순위",
        detailType: "무순위/줍줍",
        rentType: "분양주택",
        totalUnits: Number(item.TOT_SUPLY_HSHLDCO) || 0,
        recruitDate,
        receptStartDate: receptStart,
        receptEndDate: receptEnd,
        winnerAnnounceDate: winnerAnnounce,
        contractStartDate: normalizeDateStr(item.CNTRCT_CNCLS_BGNDE),
        contractEndDate: normalizeDateStr(item.CNTRCT_CNCLS_ENDDE),
        moveInMonth: formatMoveInMonth(item.MVN_PREARNGE_YM),
        developer: item.BSNS_MBY_NM || undefined,
        tel: item.MDHS_TELNO || undefined,
        homepage: item.HMPG_ADRES || undefined,
        pblancUrl:
          item.PBLANC_URL ||
          `https://www.applyhome.co.kr/ai/aia/selectAPTRemndrLttotPblancDetailView.do?houseManageNo=${item.HOUSE_MANAGE_NO}&pblancNo=${item.PBLANC_NO}`,
        status,
        statusBadgeColor,
        dDayText,
      };
    });
}
