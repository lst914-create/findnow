import { MAP_REGIONS } from "@/lib/mapCatalogServer";

/** 시·군·구 목록과 범위. 지도가 화면에 걸친 지역을 고를 때 쓴다. 배포할 때 한 번 만들어 둔다. */
export const dynamic = "force-static";

export function GET() {
  return Response.json(MAP_REGIONS);
}
