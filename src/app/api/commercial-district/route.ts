import { NextRequest } from "next/server";
import { respondNearbyStores } from "@/lib/commercialRequest";
import { makeDataSourceMeta } from "@/types/dataSource";
import type { CommercialDistrictResponse } from "@/types/commercialDistrict";

/** GET /api/commercial-district?aptId=&radius= : 반경 안 업종별 점포 수 (카카오 로컬) */
export async function GET(req: NextRequest) {
  return respondNearbyStores(req, (found, at): CommercialDistrictResponse => ({
    ...at,
    totalStoreCount: found.total,
    distribution: found.distribution,
    meta: makeDataSourceMeta("KAKAO_LOCAL", new Date().toISOString().slice(0, 10)),
  }));
}
