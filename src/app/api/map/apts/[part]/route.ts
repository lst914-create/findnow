import { MAP_PARTS, mapPart } from "@/lib/mapCatalogServer";

/**
 * 단지 목록 파일(가격 제외). 시·군·구별 파일은 지도가, all-0 ~ all-7은 검색이 쓴다.
 * 목록은 배포 때만 바뀌므로 미리 만들어 두어 서버 함수를 실행하지 않는다.
 */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => MAP_PARTS.map((part) => ({ part }));

export async function GET(_request: Request, { params }: { params: Promise<{ part: string }> }) {
  const data = mapPart((await params).part);
  return data ? Response.json(data) : Response.json({ error: "지역을 찾을 수 없습니다." }, { status: 404 });
}
