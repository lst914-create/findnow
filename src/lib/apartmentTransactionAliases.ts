import { normalizeAptName } from "./normalizeAptName";

/** Exact public-transaction names used for the two complexes whose K-apt
 * catalog name differs from the MOLIT transaction name. Callers also require
 * a matching legal dong and compatible construction year.
 */
const TRANSACTION_NAME_ALIASES: Record<string, string[]> = {
  "kapt-A13824005": ["신천장미1차", "신천장미2차", "장미1차", "장미2차"],
  "kapt-A13879102": ["잠실주공5단지", "주공아파트5단지", "주공5단지"],
  "kakao-11322897": ["풍림아이원아파트", "풍림아이원1차", "풍림아이원1차아파트", "풍림아이원1차103동"],
  "kapt-A13551103": ["한양1차(영동한양)", "한양1차"],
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
