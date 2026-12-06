import { normalizeAptName } from "./normalizeAptName";

/** Exact public-transaction names used for the two complexes whose K-apt
 * catalog name differs from the MOLIT transaction name. Callers also require
 * a matching legal dong and compatible construction year.
 */
const TRANSACTION_NAME_ALIASES: Record<string, string[]> = {
  "kapt-A13824005": ["신천장미1차", "신천장미2차", "장미1차", "장미2차"],
  "kapt-A13879102": ["잠실주공5단지", "주공아파트5단지", "주공5단지"],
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

