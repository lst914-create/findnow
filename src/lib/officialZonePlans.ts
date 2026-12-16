import { getR2JsonObject, isR2TransactionArchiveConfigured } from "./r2TransactionArchive";
import { createHash } from "node:crypto";

type Plan = {
  id: string; name: string; stage: string; type: string; early: boolean;
  bbox: number[]; geometry: { type: string; coordinates: unknown[] };
};
const root = "redevelopment/spatial/v1/plans/";
const source = "https://data.seoul.go.kr/dataList/OA-22712/F/1/datasetView.do";
let cached: { until: number; value: Promise<Plan[]> } | undefined;

async function readPlans() {
  const meta = await getR2JsonObject<{ key: string; count: number; digest: string; source: string } | null>(root+"current.json.gz", null);
  if (!meta || meta.source !== source || meta.key !== root+meta.digest+".json.gz") throw Error("Invalid plan manifest");
  const plans = await getR2JsonObject<Plan[]>(meta.key, []);
  if (plans.length !== meta.count || createHash("sha256").update(JSON.stringify(plans)).digest("hex") !== meta.digest) throw Error("Invalid plan dataset");
  return plans;
}

export async function officialZonePlans([west,south,east,north]: number[]) {
  if (east < 126.7 || west > 127.3 || north < 37.4 || south > 37.75 || !isR2TransactionArchiveConfigured()) return [];
  if (!cached || cached.until < Date.now()) {
    cached = {until: Date.now()+300000, value: readPlans().catch(error => {
      cached = undefined;
      console.warn("[서울플랜+] 도면 조회 실패", error);
      return [];
    })};
  }
  return (await cached.value).filter(({bbox:[x,y,X,Y]})=>x<=east && X>=west && y<=north && Y>=south)
    .map(({id,geometry,name,type,stage,early})=>({
      type:"Feature", id, geometry,
      properties:{__boundaryKey:id,__boundaryLayer:"서울플랜+",__project:{name,type,stage,early,url:source}},
    }));
}
