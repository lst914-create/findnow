import links from "./verified-sale-links.json";
import repairs from "./site-repairs.json";
import { sharedArchivesOf, sharedLotOwner } from "./sharedLots";
import type { SiteMatcher } from "./siteArchiveMatch";
import { getApartmentTransactionsFromR2, getUnmatchedTransactionsFromR2, getR2JsonObject } from "./r2TransactionArchive";

type Link = { uid: string; tuple: unknown[]; archives: string[] };
const ledger: Record<string, Link[]> = links;
const repairImports: Record<string, string> = repairs.imports;

/** 단지 하나의 추가 보관 파일 이름들 */
export const verifiedArchives = (id: string) => (hasVerifiedSales(id) ? ledger[id].flatMap((e) => e.archives) : []);

export function hasVerifiedSales(id: string) {
  return Object.hasOwn(ledger, id) && ledger[id].length > 0;
}

// An archive can contain unrelated buildings. Only import the exact original sale identity.
export async function readApartmentRowsWith(matchesSite: SiteMatcher, id: string, aliases: string[], years: number[],
  offline?: (key:string)=>Awaited<ReturnType<typeof getApartmentTransactionsFromR2>>) {
  const original = new Set([id, ...aliases]);
  const entries = hasVerifiedSales(id) ? ledger[id] : [];
  const keys = new Set([...original, ...entries.flatMap(e => e.archives), ...sharedArchivesOf(id)]);
  const supplementary = new Set<string>();
  const groups = await Promise.all([...keys].map(async key => {
    if (key.startsWith("site-") && key === id) return [];
    const allowed = new Set(entries.filter(e => e.archives.includes(key)).map(e => JSON.stringify(e.tuple)));
    const rows = offline ? offline(key) : key === "verified:" + id && allowed.size
      ? await getR2JsonObject<Awaited<ReturnType<typeof getApartmentTransactionsFromR2>>>(
          "transactions/verified-sales/v1/" + id + ".json.gz", [])
      : key.startsWith("unmatched:") && allowed.size
      ? (await Promise.all(years.map(year => getUnmatchedTransactionsFromR2(key.slice(10), String(year))))).flat()
      : await getApartmentTransactionsFromR2(key, years);
    return rows.flatMap(row => {
      const lotOwner = sharedLotOwner(key, row.apt_name_raw);
      if (lotOwner) return lotOwner === id ? [{ ...row, verifiedSaleTarget: id }] : [];
      if (allowed.size && row.trade_type === "매매" && !row.is_canceled && Number(row.price) > 0 &&
          allowed.has(JSON.stringify([row.lawd_code,row.umd_name,row.jibun_raw,row.apt_name_raw,row.build_year,row.apt_seq]))) {
        if (key === "verified:" + id) supplementary.add(row.id);
        return [{ ...row, verifiedSaleTarget: id }];
      }
      if (matchesSite(id,key,row)) return [{ ...row, verifiedSaleTarget: id }];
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
  const digests = new Set([...original].map(key=>repairImports[key]).filter(Boolean));
  for (const digest of digests) {
    const rows = offline ? offline("repair:"+digest) :
      await getR2JsonObject<Awaited<ReturnType<typeof getApartmentTransactionsFromR2>>>(
        "transactions/site-repairs/v1/"+digest+".json.gz", []);
    const keyFor = (r:typeof all[number]) => JSON.stringify([fingerprint(r),r.apt_name_raw,r.trade_type]);
    const current = new Map<string, string[]>();
    for (const [key,r] of unique) {
      // A cancelled filing can coexist with a separately registered replacement.
      if ((r.is_canceled || r.cancel_date) && rows.some(row =>
        (row as {registeredReplacement?:boolean}).registeredReplacement && keyFor(row) === keyFor(r))) continue;
      const fp = keyFor(r);
      if (!current.has(fp)) current.set(fp,[]);
      current.get(fp)!.push(key);
    }
    for (const row of rows) {
      if (!years.includes(Number(row.deal_date?.slice(0,4)))) continue;
      // Preserve separate filings with identical amounts, floor, area and date.
      if (row.officialOrdinal) {
        const matches = [...unique.values()].filter(r => !r.is_canceled && !r.cancel_date &&
          (r.trade_type === "입주권" || r.trade_type === "분양권") &&
          r.deal_date === row.deal_date && Number(r.price) === Number(row.price) &&
          Number(r.area_sqm) === Number(row.area_sqm) && Number(r.floor) === Number(row.floor) &&
          r.lawd_code === row.lawd_code &&
          [r.umd_name,r.jibun_raw,r.apt_name_raw].join("|").normalize("NFKC").replace(/\s/g,"") ===
          [row.umd_name,row.jibun_raw,row.apt_name_raw].join("|").normalize("NFKC").replace(/\s/g,""));
        const active = matches[Number(row.officialOrdinal) - 1];
        if (active) {
          unique.set(active.source_record_id || active.id, {...active, verifiedSaleTarget:id});
        } else {
          unique.set(row.source_record_id || row.id, {...row, verifiedSaleTarget:id});
        }
        continue;
      }
      const existing = current.get(keyFor(row))?.pop();
      const key = existing || row.source_record_id || row.id;
      unique.set(key, {...(unique.get(key) || row),verifiedSaleTarget:id});
    }
  }
  return [...unique.values()];
}
