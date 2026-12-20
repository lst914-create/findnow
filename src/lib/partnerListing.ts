/**
 * 중개사 아파트 매물의 정형 정보 (거래유형·가격·면적·타입·동·층).
 * 단지 상세의 "이 단지 매물" 카드와 중개사별 매매·전세·월세 건수에 쓴다.
 * 예전 매물(정형 정보 없음)은 가격 문구에서 거래유형만 추정한다.
 */
export type ListingDeal = "매매" | "전세" | "월세";
export const LISTING_DEALS: ListingDeal[] = ["매매", "전세", "월세"];

export type ListingDetail = {
  deal: ListingDeal;
  /** 매매가 또는 보증금 (만원) */
  price: number;
  /** 월세 (만원) — 월세일 때만 */
  rent?: number | null;
  /** 전용면적 ㎡ */
  area_m2?: number | null;
  /** 타입 (예: 111A) */
  type_label?: string | null;
  /** 동 (예: 7409) */
  dong?: string | null;
  /** 층 (예: 10, 저층) */
  floor?: string | null;
};

const num = (value: unknown) => {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

/** 요청 본문의 listing 값을 검사해 저장할 형태로 바꾼다. 문제가 있으면 { error }. */
export function parseListingDetail(value: unknown): ListingDetail | { error: string } {
  if (!value || typeof value !== "object") return { error: "거래유형과 가격을 입력해 주세요." };
  const raw = value as Record<string, unknown>;
  const deal = raw.deal as ListingDeal;
  if (!LISTING_DEALS.includes(deal)) return { error: "거래유형(매매·전세·월세)을 골라 주세요." };
  const price = num(raw.price);
  if (!price || price > 10_000_000) return { error: deal === "월세" ? "보증금을 만원 단위로 입력해 주세요." : `${deal}가를 만원 단위로 입력해 주세요.` };
  const rent = deal === "월세" ? num(raw.rent) : null;
  if (deal === "월세" && (!rent || rent > 100_000)) return { error: "월세를 만원 단위로 입력해 주세요." };
  const area = num(raw.area_m2);
  if (area !== null && area > 1000) return { error: "전용면적을 ㎡로 입력해 주세요." };
  return {
    deal,
    price: Math.round(price),
    ...(rent ? { rent: Math.round(rent) } : {}),
    area_m2: area ? Math.round(area * 100) / 100 : null,
    type_label: text(raw.type_label, 12),
    dong: text(raw.dong, 12)?.replace(/동$/, "") || null,
    floor: text(raw.floor, 12)?.replace(/층$/, "") || null,
  };
}

/** 만원 → "10억 5,000" / "4억" / "9,500" */
export function formatManwon(manwon: number) {
  const eok = Math.floor(manwon / 10000);
  const rest = manwon % 10000;
  if (!eok) return rest.toLocaleString();
  return rest ? `${eok}억 ${rest.toLocaleString()}` : `${eok}억`;
}

/** "매매 10억 5,000" / "월세 4억 / 100" */
export function listingPriceLabel(detail: ListingDetail) {
  return detail.deal === "월세" && detail.rent
    ? `월세 ${formatManwon(detail.price)} / ${detail.rent.toLocaleString()}`
    : `${detail.deal} ${formatManwon(detail.price)}`;
}

/** "111A / 84m², 7409동 10층" (있는 것만) */
export function listingSpecLabel(detail: ListingDetail) {
  const left = [detail.type_label, detail.area_m2 ? `${detail.area_m2}m²` : null].filter(Boolean).join(" / ");
  const right = [detail.dong ? `${detail.dong}동` : null, detail.floor ? `${detail.floor}층` : null].filter(Boolean).join(" ");
  return [left, right].filter(Boolean).join(", ");
}

/** 정형 정보가 없는 예전 매물: 가격 문구·제목에서 거래유형을 추정한다. */
export function guessListingDeal(...texts: (string | null | undefined)[]): ListingDeal {
  const joined = texts.filter(Boolean).join(" ");
  if (/월세|보증금\s*\d|\/\s*\d+\s*만?\s*$/.test(joined)) return "월세";
  if (/전세/.test(joined)) return "전세";
  return "매매";
}
