import { NextResponse } from "next/server";

// Paid reports stay unavailable until ownership, payment, and durable storage
// are verified. Never trust a caller-supplied userId or coupon as proof.
function unavailable() {
  return NextResponse.json(
    {
      error: "reports_unavailable",
      message: "리포트를 지금 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.",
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
