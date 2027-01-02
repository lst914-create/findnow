import { NextRequest, NextResponse } from "next/server";
import { addressOfApt, findParcels, getParcelMap, getRegister, getUnit, isPnu } from "@/lib/landRegister";

export const maxDuration = 30;
const WINDOW_MS = 10 * 60_000, MAX_PER_WINDOW = 120;
const recent = new Map<string, number[]>();

/** 공공 자료 하루 조회 한도를 한 사람이 다 쓰지 않게 막는다 */
function rateLimited(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now(), hits = (recent.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (hits.length < MAX_PER_WINDOW) hits.push(now);
  else return true;
  if (recent.size > 5000) recent.clear();
  recent.set(ip, hits);
  return false;
}

/** {q} 주소 찾기 · {pnu} 대장 모아 보기 · {apt} 단지의 대장 · {pnu, map} 지적도 · {pnu, dong, ho} 한 세대(quick: 공시가격 자료만). 사용자가 누를 때만 부르며, 주소가 접속 기록에 남지 않게 POST로 받는다. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const q = String(body?.q ?? "").trim().slice(0, 80), ho = String(body?.ho ?? "").trim().slice(0, 12), dong = String(body?.dong ?? "").trim().slice(0, 30);
  if (!body || (body.apt !== undefined ? typeof body.apt !== "string" || body.apt.length > 80 : body.pnu === undefined ? q.length < 2 : !isPnu(body.pnu))) return NextResponse.json({ error: "주소를 다시 확인해 주세요." }, { status: 400 });
  if (rateLimited(request)) return NextResponse.json({ error: "조회가 너무 많습니다. 10분 뒤 다시 시도해 주세요." }, { status: 429 });
  try {
    if (typeof body.apt === "string") {
      const address = addressOfApt(body.apt);
      const found = address ? await findParcels(address) : null;
      if (!found?.exact || found.parcels.length !== 1) return NextResponse.json({ error: "이 단지의 대장 주소를 찾지 못했습니다." }, { status: 404 });
      return NextResponse.json({ register: await getRegister(found.parcels[0].pnu) });
    }
    if (!isPnu(body.pnu)) return NextResponse.json(await findParcels(q));
    if (body.map) return NextResponse.json({ map: await getParcelMap(body.pnu) });
    if (ho) return NextResponse.json({ unit: await getUnit(body.pnu, dong, ho, body.quick === true) });
    return NextResponse.json({ register: await getRegister(body.pnu) });
  } catch {
    return NextResponse.json({ error: "공공 자료를 잠시 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 503 });
  }
}
