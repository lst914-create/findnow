/** 분실물 찾기 — 화면과 서버가 함께 쓰는 타입·상수 (서버 전용 코드 없음) */

export const LOST_KINDS = ["휴대폰", "지갑", "가방", "카드·신분증", "현금·상품권", "전자기기", "의류·잡화", "서류·책", "열쇠", "기타"] as const;

export type LostFoundSource = "seoul" | "police" | "portal" | "lost";

export type LostFoundItem = {
  id: string;
  source: LostFoundSource;
  name: string;
  kind: string;
  /** 습득일 (분실신고는 분실일) YYYY-MM-DD */
  date: string;
  /** 보관 중 / 찾아감 / 경찰서로 넘김 / 주인이 찾는 중(분실신고) */
  status: "보관" | "수령" | "이관" | "신고";
  /** 보관 기관 (버스·택시 회사, 경찰서). 분실신고는 잃어버린 곳 */
  keeper: string;
  /** 보관 장소 세부 (회사 분실센터 등) */
  keeperPlace?: string;
  /** "서울", "경기" 등 시·도. 경찰청이 묶어서 주는 곳은 "광주·전남" */
  sido: string;
  /** 보관 기관 이름에서 찾은 시·군·구 (경찰청 데이터만) */
  district?: string;
  image?: string;
  views?: number;
};

export type LostFoundSnapshot = {
  updatedAt: string;
  policeAvailable: boolean;
  /** 포털기관(지하철·버스회사·공항·매장 등이 경찰청 유실물 포털에 올린 습득물) 자료가 있는지 */
  portalAvailable?: boolean;
  /** 분실신고 자료가 있는지 */
  lostAvailable?: boolean;
  items: LostFoundItem[];
};
