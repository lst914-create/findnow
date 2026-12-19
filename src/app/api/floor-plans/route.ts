import { createHash } from "node:crypto";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { APARTMENTS_DATA, getCanonicalApartmentId } from "@/lib/apartments";
import { getR2JsonObject, putR2JsonObject, getR2GzippedSourceFile, putR2GzippedSourceFile } from "@/lib/r2TransactionArchive";
import { sanitizeLayout } from "@/lib/floorPlanLayout";

// redrawn: 건설사 도면을 보고 방 배치만 옮겨 찾아줘가 새로 그린 그림 (원본 그림은 저장하지 않음)
type Plan = { area: number; type: string; image: string; source: string; approvedAt: string; redrawn?: boolean };
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const fail = (status: number) => new Response(null, { status });
const keyFor = (id: string) => "floor-plans/v1/" + hash(id);
const read = (key: string) => getR2JsonObject<Plan[]>(key + "/index.json.gz", []);
function resolveId(request: NextRequest) {
  const id = getCanonicalApartmentId(request.nextUrl.searchParams.get("aptId") || "");
  return id && APARTMENTS_DATA.some(a => a.id === id) ? id : "";
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.has("q")) {
    if (!await isAdminRequest(request)) return fail(401);
    const q = params.get("q")!.replace(/\s/g, "");
    if (!q) return fail(400);
    return Response.json(APARTMENTS_DATA.filter(a =>
      a.id === q || (a.region + a.district + a.name).replace(/\s/g, "").includes(q)
    ).slice(0, 30).map(a => ({
      id: getCanonicalApartmentId(a.id), label: [a.name, a.region, a.district, a.road_address || a.jibun_address].join(" ")
    })), { headers: { "Cache-Control": "private, no-store" } });
  }
  const id = resolveId(request);
  if (!id) return fail(404);
  const key = keyFor(id);
  const plans = await read(key);
  const image = params.get("image");
  if (image !== null) {
    if (!plans.some(p => p.image === image)) return fail(404);
    const bytes = await getR2GzippedSourceFile(key + "/" + image + ".webp.gz");
    return bytes ? new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": "image/webp", "Cache-Control": "private, no-cache"
    } }) : fail(404);
  }
  if (params.get("layout") !== null) {
    // 다시 그린 평면도를 고칠 때 편집기에 방 배치를 다시 불러온다
    if (!await isAdminRequest(request)) return fail(401);
    const plan = plans.find(p => p.image === params.get("layout") && p.redrawn);
    return plan ? Response.json(await getR2JsonObject(key + "/" + plan.image + ".layout.json.gz", null)) : fail(404);
  }
  return Response.json(plans.map(({ area, type, image, redrawn }) => ({ area, type, image, redrawn: !!redrawn })));
}

export async function POST(request: NextRequest) {
  if (!await isAdminRequest(request)) return fail(401);
  if (request.headers.get("sec-fetch-site") === "cross-site") return fail(403);
  const id = resolveId(request);
  if (!id) return fail(404);
  const key = keyFor(id);
  const data = await request.formData();
  const remove = data.get("remove");
  if (remove) {
    const plans = await read(key);
    await putR2JsonObject(key + "/index.json.gz", plans.filter(p =>
      p.image !== remove || p.type !== data.get("type") || p.area !== Number(data.get("area"))));
    return Response.json({ ok: true });
  }
  const type = String(data.get("type") || "").trim().toUpperCase();
  const area = Number(data.get("area"));
  const source = String(data.get("source") || "").trim();
  const file = data.get("file");
  const redrawn = data.get("redrawn") === "1";
  const layout = redrawn ? sanitizeLayout((() => { try { return JSON.parse(String(data.get("layout") || "")); } catch { return null; } })()) : null;
  // 원본 이미지는 게시 권한 확인이, 다시 그린 그림은 방 배치 기록이 있어야 저장한다
  if (!type || type.length > 24 || !(area > 0 && area <= 2000) || !source || source.length > 500 ||
      (redrawn ? !layout : data.get("permission") !== "on") || !(file instanceof File) || file.size > 4194304) return fail(400);
  let bytes: Buffer;
  try {
    const input = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40000000 });
    const meta = await input.metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format) || (meta.pages || 1) > 1) return fail(400);
    // 다시 그린 그림은 단순한 색면이라 화질을 낮춰도 깨지지 않는다 → 용량을 최대한 줄인다
    bytes = redrawn
      ? await input.resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).webp({ quality: 68, effort: 6, smartSubsample: true }).toBuffer()
      : await input.rotate().resize(2400, 2400, { fit: "inside", withoutEnlargement: true }).webp({ quality: 90 }).toBuffer();
  } catch { return fail(400); }
  const image = hash(bytes);
  await putR2GzippedSourceFile(key + "/" + image + ".webp.gz", bytes);
  if (layout) await putR2JsonObject(key + "/" + image + ".layout.json.gz", layout);
  const plans = (await read(key)).filter(p => p.type !== type || p.area !== area);
  plans.push({ type, area, source, image, approvedAt: new Date().toISOString(), ...(redrawn ? { redrawn: true } : {}) });
  await putR2JsonObject(key + "/index.json.gz", plans.sort((a,b) => a.area - b.area || a.type.localeCompare(b.type)));
  return Response.json({ ok: true });
}
