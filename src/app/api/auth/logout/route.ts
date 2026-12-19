import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/accountStore";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
