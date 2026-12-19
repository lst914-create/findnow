/** 분실물 찾기 — 화면과 서버가 함께 쓰는 타입·상수 (서버 전용 코드 없음) */

export const LOST_KINDS = ["휴대폰", "지갑", "가방", "카드·신분증", "현금·상품권", "전자기기", "의류·잡화", "서류·책", "열쇠", "기타"] as const;

export type LostFoundSource = "seoul" | "police";

export type LostFoundItem = {
  id: string;
  source: LostFoundSource;
  name: string;
  kind: string;
  /** 습득일 YYYY-MM-DD */
  date: string;
  /** 보관 중 / 찾아감 / 경찰서로 넘김 */
  status: "보관" | "수령" | "이관";
  /** 보관 기관 (버스·택시 회사, 경찰서) */
  keeper: string;
  /** 보관 장소 세부 (회사 분실센터 등) */
  keeperPlace?: string;
  /** "서울", "경기" 등 시·도 */
  sido: string;
  /** 보관 기관 이름에서 찾은 시·군·구 (경찰청 데이터만) */
  district?: string;
  image?: string;
  views?: number;
};

export type LostFoundSnapshot = {
  updatedAt: string;
  policeAvailable: boolean;
  items: LostFoundItem[];
};
