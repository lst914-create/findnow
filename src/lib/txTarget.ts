import type { SiteMatcher, SiteSource } from "@/lib/siteArchiveMatch";
import { matchesSiteSource } from "@/lib/siteArchiveMatch";

/** 단지 하나의 거래를 찾는 데 필요한 정보만 담은 것. 전국 목록(52MB)을 읽지 않으려고 빌드 때 만들어 둔다. */
export type TxTarget = { apt: Record<string, unknown>; ids: string[]; sites: Record<string, SiteSource> };
/** 문자열이면 통합된 단지의 새 id */
export type TxShard = Record<string, TxTarget | string>;

export const TX_SHARDS = 256;
export const TX_FIELDS = ["id", "name", "sgg_cd", "bjd_code", "region", "api_region", "apiRegion", "district", "umd_nm", "jibun", "built_year"] as const;

export function txShardOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % TX_SHARDS;
}

export const siteMatcherOf = (target: TxTarget): SiteMatcher => (_owner, archive, row) => {
  const source = target.sites[archive];
  return !!source && matchesSiteSource(source, row);
};

const shards = new Map<number, Promise<TxShard>>();
function loadShard(origin: string, shard: number) {
  let hit = shards.get(shard);
  if (!hit) {
    // 배포마다 새로 만들어지는 파일이라 서버 메모리에만 둔다
    hit = fetch(`${origin}/api/tx-target/${shard}`, { cache: "no-store", signal: AbortSignal.timeout(2000) }).then((r) => {
      if (!r.ok) throw new Error(`tx-target ${r.status}`);
      return r.json() as Promise<TxShard>;
    });
    shards.set(shard, hit);
    hit.catch(() => shards.delete(shard));
  }
  return hit;
}

/** 목록에 없거나 파일을 받지 못하면 null (호출한 쪽이 전국 목록으로 찾는다) */
export async function loadTxTarget(origin: string, id: string): Promise<TxTarget | null> {
  try {
    let found = (await loadShard(origin, txShardOf(id)))[id];
    if (typeof found === "string") found = (await loadShard(origin, txShardOf(found)))[found];
    return found && typeof found === "object" ? found : null;
  } catch (error) {
    console.error("[tx-target]", error instanceof Error ? error.message : error);
    return null;
  }
}
