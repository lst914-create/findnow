import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { authenticatePartner, isPartnerPhotoRef, partnerPhotoKey, partnerPhotoUrl, partnerStoreConfigured } from "@/lib/partnerStore";
import { getR2RawObject, putR2RawObject } from "@/lib/r2TransactionArchive";

export const runtime = "nodejs";

/** 브라우저가 이미 줄여 보내지만, 원본을 그대로 보내는 경우까지 받아 준다 (Vercel 요청 한도 4.5MB 안). */
const MAX_UPLOAD = 4 * 1024 * 1024;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** GET ?p=파트너ID/사진ID — 사진은 바뀌지 않으므로 CDN·브라우저에 1년 캐시한다. */
export async function GET(request: NextRequest) {
  const ref = request.nextUrl.searchParams.get("p");
  if (!isPartnerPhotoRef(ref) || !partnerStoreConfigured()) return new Response(null, { status: 404 });
  const bytes = await getR2RawObject(partnerPhotoKey(ref)).catch(() => null);
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable" },
  });
}

/**
 * POST (본문: 이미지 바이트, 헤더: x-partner-id, x-partner-secret)
 * 사진 한 장을 받아 방향을 바로잡고 긴 변 1600px 이하 webp(품질 78)로 바꿔 저장한다.
 * 메타데이터(촬영 위치 등)는 다시 인코딩하면서 빠진다.
 */
export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return fail("지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.", 503);
  const partner = await authenticatePartner(request.headers.get("x-partner-id"), request.headers.get("x-partner-secret"));
  if (!partner) return fail("파트너 관리 인증을 확인해 주세요.", 401);
  if (partner.status !== "approved") return fail("프로필 승인 후 사진을 올릴 수 있습니다.", 403);
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_UPLOAD) return fail("사진 한 장은 4MB 이하로 올려 주세요.", 413);
  const input = Buffer.from(await request.arrayBuffer());
  if (!input.length || input.length > MAX_UPLOAD) return fail("사진 한 장은 4MB 이하로 올려 주세요.", 413);
  try {
    const image = sharp(input, { limitInputPixels: 50_000_000 });
    const meta = await image.metadata();
    if (!meta.format || !["jpeg", "png", "webp", "gif", "avif", "heif"].includes(meta.format) || (meta.pages || 1) > 1) {
      return fail("JPG, PNG, WEBP 사진만 올릴 수 있습니다.", 400);
    }
    const webp = await image.rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78, effort: 4 }).toBuffer({ resolveWithObject: true });
    const ref = `${partner.id}/${randomBytes(10).toString("hex")}`;
    await putR2RawObject(partnerPhotoKey(ref), webp.data);
    return NextResponse.json({ photo: ref, url: partnerPhotoUrl(ref), bytes: webp.data.length, width: webp.info.width, height: webp.info.height }, { status: 201 });
  } catch {
    return fail("사진을 읽지 못했습니다. 다른 사진으로 시도해 주세요.", 400);
  }
}
