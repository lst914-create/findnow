import { createHash } from "node:crypto";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { APARTMENTS_DATA, getCanonicalApartmentId } from "@/lib/apartments";
import { getR2JsonObject, putR2JsonObject, getR2GzippedSourceFile, putR2GzippedSourceFile } from "@/lib/r2TransactionArchive";

type Plan = { area: number; type: string; image: string; source: string; approvedAt: string };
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
  return Response.json(plans.map(({ area, type, image }) => ({ area, type, image })));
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
  if (!type || type.length > 24 || !(area > 0 && area <= 2000) || !source || source.length > 500 ||
      data.get("permission") !== "on" || !(file instanceof File) || file.size > 4194304) return fail(400);
  let bytes: Buffer;
  try {
    const input = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40000000 });
    const meta = await input.metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format) || (meta.pages || 1) > 1) return fail(400);
    bytes = await input.rotate().resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 90 }).toBuffer();
  } catch { return fail(400); }
  const image = hash(bytes);
  await putR2GzippedSourceFile(key + "/" + image + ".webp.gz", bytes);
  const plans = (await read(key)).filter(p => p.type !== type || p.area !== area);
  plans.push({ type, area, source, image, approvedAt: new Date().toISOString() });
  await putR2JsonObject(key + "/index.json.gz", plans.sort((a,b) => a.area - b.area || a.type.localeCompare(b.type)));
  return Response.json({ ok: true });
}
