import { NextRequest } from "next/server";
import { respondNearbyStores } from "@/lib/commercialRequest";

/** GET /api/commercial/stores?aptId=&radius= : 업종마다 가까운 점포 최대 15곳 (카카오 로컬) */
export async function GET(req: NextRequest) {
  return respondNearbyStores(req, (found) => ({ success: true, total: found.total, stores: found.stores }));
}
