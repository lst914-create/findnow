import "server-only";
import { APARTMENTS_DATA, APARTMENT_ID_ALIASES, getApartmentIdsForCanonicalId } from "@/lib/apartments";
import { findTransactionTarget } from "@/lib/transactionTarget";
import { siteArchiveSource } from "@/lib/transactionSites";
import { verifiedArchives } from "@/lib/verifiedSaleRows";
import type { SiteSource } from "@/lib/siteArchiveMatch";
import { TX_FIELDS, TX_SHARDS, txShardOf, type TxShard, type TxTarget } from "@/lib/txTarget";

let shards: TxShard[] | null = null;

/** 단지별 거래 조회 정보를 파일 256개로 나눈다. 빌드할 때만 실행된다. */
export function txShards(): TxShard[] {
  if (shards) return shards;
  shards = Array.from({ length: TX_SHARDS }, () => ({}));
  for (const { id } of APARTMENTS_DATA) {
    const raw = findTransactionTarget(id) as Record<string, unknown> | undefined;
    if (!raw) continue; // 원본이 없으면 파일에 넣지 않아 기존 방식으로 찾는다
    const ids = getApartmentIdsForCanonicalId(id);
    const sites: Record<string, SiteSource> = {};
    for (const key of new Set([...ids, ...verifiedArchives(id)])) {
      const source = siteArchiveSource(id, key);
      if (source) sites[key] = source;
    }
    const apt: TxTarget["apt"] = {};
    for (const field of TX_FIELDS) if (raw[field] != null && raw[field] !== "") apt[field] = raw[field];
    shards[txShardOf(id)][id] = { apt, ids, sites };
  }
  for (const [alias, id] of Object.entries(APARTMENT_ID_ALIASES)) {
    if (typeof shards[txShardOf(id)][id] === "object") shards[txShardOf(alias)][alias] ??= id;
  }
  return shards;
}
