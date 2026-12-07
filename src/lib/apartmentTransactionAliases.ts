import { normalizeAptName } from "./normalizeAptName";

/** Exact public-transaction names whose official MOLIT names differ from the
 * apartment catalog. Callers still require the same legal dong and parcel or
 * a compatible construction year before assigning the transaction.
 */
const TRANSACTION_NAME_ALIASES: Record<string, string[]> = {
  "kapt-A13824005": ["신천장미1차", "신천장미2차", "장미1차", "장미2차"],
  "kapt-A13879102": ["잠실주공5단지", "주공아파트5단지", "주공5단지"],
  "kakao-11322897": ["풍림아이원아파트", "풍림아이원1차", "풍림아이원1차아파트", "풍림아이원1차103동"],
  "kapt-A13551103": ["한양1차(영동한양)", "한양1차"],
  "kapt-A13528004": ["한보미도맨션1,2차", "한보미도맨션1차,2차", "한보미도맨션1차", "미도1차", "미도2차"],
  "kapt-A13583604": ["선경1차(1동-7동)", "선경2차(8동-12동)", "대치선경1차", "대치선경2차", "선경1차", "선경2차"],
  "kapt-A13528105": ["개포우성1차", "개포우성1차아파트", "개포1차우성"],
  "kapt-A13508010": ["쌍용플레티넘밸류", "쌍용플래티넘밸류"],
  "kakao-11348220": ["브라운스톤역삼", "브라운스톤역삼아파트"],
};

const TRANSACTION_PARCEL_ALIASES: Record<string, string[]> = {
  "kakao-11322897": ["910-3", "910-4", "910-5"],
};

export function matchesApartmentTransactionName(
  transactionName: unknown,
  apartment: { id?: unknown; name?: unknown },
): boolean {
  const normalizedTransactionName = normalizeAptName(String(transactionName || ""));
  if (!normalizedTransactionName) return false;

  const normalizedCatalogName = normalizeAptName(String(apartment.name || ""));
  if (normalizedCatalogName === normalizedTransactionName) return true;

  const aliases = TRANSACTION_NAME_ALIASES[String(apartment.id || "")] || [];
  return aliases.some((alias) => normalizeAptName(alias) === normalizedTransactionName);
}


export function matchesApartmentTransactionParcel(parcel: unknown, apartment: { id?: unknown }): boolean {
  const raw = String(parcel || "").trim().replace(/\s+/g, "").replace(/^산/, "");
  const [main = "", sub = "0"] = raw.split("-");
  const normalizedMain = Number.parseInt(main, 10);
  const normalizedSub = Number.parseInt(sub, 10) || 0;
  if (!Number.isFinite(normalizedMain)) return false;
  const normalized = `${normalizedMain}${normalizedSub ? `-${normalizedSub}` : ""}`;
  return (TRANSACTION_PARCEL_ALIASES[String(apartment.id || "")] || []).includes(normalized);
}
