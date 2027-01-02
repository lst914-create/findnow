import { NextRequest, NextResponse } from "next/server";
import { addressOfApt, complexAt } from "@/lib/landRegisterComplex";

export const maxDuration = 30;

/** {apt} 단지의 주소 · {pnu, address} 그 지번의 우리 단지와 최근 실거래. 우리 자료만 읽는다. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (typeof body?.apt === "string" && body.apt.length <= 80) return NextResponse.json({ address: addressOfApt(body.apt) });
  const pnu = body?.pnu, address = body?.address;
  if (typeof pnu !== "string" || !/^\d{10}[12]\d{8}$/.test(pnu) || typeof address !== "string" || address.length > 120) return NextResponse.json({ error: "주소를 다시 확인해 주세요." }, { status: 400 });
  return NextResponse.json({ complex: await complexAt(pnu, address) });
}
