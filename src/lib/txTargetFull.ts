import "server-only";
import { APARTMENT_ID_ALIASES, getApartmentIdsForCanonicalId } from "@/lib/apartments";
import { catalogApartments, findTransactionTarget } from "@/lib/transactionTarget";
import { matchesSiteArchive } from "@/lib/transactionSites";

/** 작은 파일로 찾지 못한 요청(이름으로 찾기 등)만 전국 목록에서 찾는다. 무거우므로 필요할 때만 import 한다. */
export function findFullTxTarget(aptId: string, aptName: string, district: string) {
  const found = aptId ? catalogApartments.find((a) => a.id === aptId)
    : aptName ? catalogApartments.find((a) => a.name === aptName && (!district || a.district === district)) : undefined;
  const first = aptId || found?.id || "";
  const id = APARTMENT_ID_ALIASES[first] || first;
  return id ? { id, apt: findTransactionTarget(id) || found, ids: getApartmentIdsForCanonicalId(id), matchesSite: matchesSiteArchive } : null;
}
