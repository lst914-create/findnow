import links from "./verified-sale-links.json";
import { matchesSiteArchive } from "./transactionSites";
import { getApartmentTransactionsFromR2, getUnmatchedTransactionsFromR2, getR2JsonObject } from "./r2TransactionArchive";

type Link = { uid: string; tuple: unknown[]; archives: string[] };
const ledger: Record<string, Link[]> = links;

export function hasVerifiedSales(id: string) {
  return Object.hasOwn(ledger, id) && ledger[id].length > 0;
}

// An archive can contain unrelated buildings. Only import the exact original sale identity.
export async function readApartmentRows(id: string, aliases: string[], years: number[]) {
  const original = new Set([id, ...aliases]);
  const entries = hasVerifiedSales(id) ? ledger[id] : [];
  const keys = new Set([...original, ...entries.flatMap(e => e.archives)]);
  const supplementary = new Set<string>();
  const groups = await Promise.all([...keys].map(async key => {
    if (key.startsWith("site-") && key === id) return [];
    const allowed = new Set(entries.filter(e => e.archives.includes(key)).map(e => JSON.stringify(e.tuple)));
    const rows = key === "verified:" + id && allowed.size
      ? await getR2JsonObject<Awaited<ReturnType<typeof getApartmentTransactionsFromR2>>>(
          "transactions/verified-sales/v1/" + id + ".json.gz", [])
      : key.startsWith("unmatched:") && allowed.size
      ? (await Promise.all(years.map(year => getUnmatchedTransactionsFromR2(key.slice(10), String(year))))).flat()
      : await getApartmentTransactionsFromR2(key, years);
    return rows.flatMap(row => {
      if (allowed.size && row.trade_type === "매매" && !row.is_canceled && Number(row.price) > 0 &&
          allowed.has(JSON.stringify([row.lawd_code,row.umd_name,row.jibun_raw,row.apt_name_raw,row.build_year,row.apt_seq]))) {
        if (key === "verified:" + id) supplementary.add(row.id);
        return [{ ...row, verifiedSaleTarget: id }];
      }
      if (matchesSiteArchive(id,key,row)) return [{ ...row, verifiedSaleTarget: id }];
      return original.has(key) ? [row] : [];
    });
  }));
  const unique = new Map<string, (typeof groups)[number][number]>();
  const all = groups.flat();
  const fingerprint = (row: typeof all[number]) => JSON.stringify([
    row.deal_date, row.area_sqm, row.price, row.floor, row.umd_name, row.jibun_raw
  ]);
  const regular = supplementary.size ? new Set(all.filter(row => row.trade_type === "매매" && !supplementary.has(row.id)).map(fingerprint)) : null;
  for (const row of all) {
    if (regular && supplementary.has(row.id) && regular.has(fingerprint(row))) continue;
    const key = row.source_record_id || row.id;
    if (!unique.has(key) || row.verifiedSaleTarget === id) unique.set(key, row);
  }
  return [...unique.values()];
}
