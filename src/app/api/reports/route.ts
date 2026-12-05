import { NextResponse } from "next/server";

// Paid reports stay unavailable until ownership, payment, and durable storage
// are verified. Never trust a caller-supplied userId or coupon as proof.
function unavailable() {
  return NextResponse.json(
    {
      error: "reports_unavailable",
      message: "리포트 구매·조회 기능은 회원 인증과 결제 연동 후 제공됩니다.",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}

export async function GET() {
  return unavailable();
}

export async function POST() {
  return unavailable();
}
