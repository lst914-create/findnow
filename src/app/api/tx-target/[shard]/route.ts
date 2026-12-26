import { txShards } from "@/lib/txTargetBuilder";
import { TX_SHARDS } from "@/lib/txTarget";

/** 거래 조회 서버가 읽는 단지별 작은 정보 파일. 배포 때 미리 만들어 둔다. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => Array.from({ length: TX_SHARDS }, (_, i) => ({ shard: String(i) }));

export async function GET(_request: Request, { params }: { params: Promise<{ shard: string }> }) {
  return Response.json(txShards()[Number((await params).shard)] ?? {});
}
