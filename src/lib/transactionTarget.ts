/* eslint-disable @typescript-eslint/no-explicit-any */
import masterApartments from "@/lib/apartments-master.json";
import apartmentOverrides from "@/lib/apartment-overrides.json";
import { transactionSites } from "@/lib/transactionSites";

export const catalogApartments: any[] = [...(masterApartments as any[]), ...(apartmentOverrides as any[])];
const mappedSites = new Map<string, any>(transactionSites.filter((t) => t.lat && t.lng).map((t) => [t.id, t]));

/** 실거래를 대조할 때 쓰는 단지 원본(주소·지번·법정동 코드). 단지 상세 API와 서버 요약이 같은 기준을 쓰게 한다. */
export function findTransactionTarget(id: string): any {
  return mappedSites.get(id) || catalogApartments.find((a) => a.id === id);
}
