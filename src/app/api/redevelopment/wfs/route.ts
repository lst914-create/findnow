import { NextResponse } from "next/server";
import { officialZonePlans } from "@/lib/officialZonePlans";
import { renewalView } from "@/lib/renewalView";
import { boundaryMatchIdentity, getBoundaryMatchSuggestion, loadBoundaryReviewOverrides, persistObservedBoundaryFeatures, type BoundaryFeatureInput } from "@/lib/redevelopmentBoundaryMatches";
import { getR2JsonObject, isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";
import { createHash } from "node:crypto";

export const dynamic = "force-dynamic";

// VWorld LMIS layers: redevelopment area, designated maintenance area,
// and residential-environment improvement district. LT_C_UQ111 is a
// general urban-area land-use layer, so it must not be used as a boundary.
const BOUNDARY_LAYERS = [
  { id: "LT_C_UD501", label: "재개발구역" },
  { id: "LT_C_UD602", label: "정비구역" },
] as const;

type GeoFeature = { type?: string; geometry?: unknown; properties?: Record<string, unknown> };

function normalizeFeatureCollection(payload: any): GeoFeature[] | null {
  const collection =
    payload?.response?.result?.featureCollection ??
    payload?.featureCollection ??
    (Array.isArray(payload?.features) ? payload : null);
  return Array.isArray(collection?.features) ? collection.features : null;
}

function errorMessage(payload: any) {
  return String(
    payload?.response?.err?.text ??
    payload?.response?.error?.text ??
    payload?.response?.error?.message ??
    payload?.response?.message ??
    payload?.message ??
    ""
  );
}

async function readJsonResponse(response: Response) {
  const body = await response.text();
  try {
    return { payload: JSON.parse(body), parseError: "" };
  } catch {
    // VWorld may return an XML/HTML error even when JSON was requested.
    // Avoid echoing provider bodies or URLs, which can contain request details.
    return {
      payload: null,
      parseError: `응답 형식 오류 (HTTP ${response.status}, ${response.headers.get("content-type") || "content-type 없음"})`,
    };
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const bboxValue = searchParams.get("bbox");
  const coords = bboxValue?.split(",").map((value) => Number(value.trim()));

  if (
    !coords ||
    coords.length !== 4 ||
    coords.some((value) => !Number.isFinite(value)) ||
    coords[0] < 123 || coords[2] > 132 || coords[1] < 32 || coords[3] > 39 ||
    coords[0] >= coords[2] || coords[1] >= coords[3]
  ) {
    return NextResponse.json({ success: false, message: "유효하지 않은 지도 범위입니다.", features: [] }, { status: 400 });
  }

  const [minLng, minLat, maxLng, maxLat] = coords;
  const apiKey = process.env.VWORLD_API_KEY || process.env.NEXT_PUBLIC_VWORLD_API_KEY;
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const requestHost = forwardedHost || new URL(request.url).host;
  const origin = request.headers.get("origin");
  let originHost = "";
  try {
    originHost = origin ? new URL(origin).host : "";
  } catch {
    // Ignore malformed Origin and use the host serving this request.
  }
  // VWorld validates the calling domain against the domain registered for the key.
  // Falling back to localhost made production requests fail whenever VWORLD_DOMAIN
  // was not explicitly configured, even though a valid key was present.
  const domain = process.env.VWORLD_DOMAIN || originHost || requestHost;

  const planRequest = officialZonePlans(coords);
  const viewRequest = renewalView();
  if (!apiKey) {
    const plans = await planRequest;
    if (plans.length) return NextResponse.json({success:true,hasApiKey:false,features:plans,count:plans.length,bbox:coords,source:"서울플랜+"});
    return NextResponse.json({
      success: false,
      hasApiKey: false,
      message: "공식 구역 경계를 불러오려면 VWorld API 키가 필요합니다.",
      features: [],
      bbox: coords,
    });
  }

  const layerResults = await Promise.all(BOUNDARY_LAYERS.map(async ({ id, label }) => {
    const params = new URLSearchParams({
      service: "data",
      request: "GetFeature",
      data: id,
      key: apiKey,
      format: "json",
      geomFilter: `BOX(${minLng},${minLat},${maxLng},${maxLat})`,
      geometry: "true",
      size: "1000",
      domain,
    });

    let dataFeatures: GeoFeature[] | null = null;
    let dataFailure = "";
    try {
      const dataResponse = await fetch(`https://api.vworld.kr/req/data?${params}`, { cache: "no-store" });
      const { payload, parseError } = await readJsonResponse(dataResponse);
      dataFeatures = normalizeFeatureCollection(payload);
      if (!dataResponse.ok || !dataFeatures) {
        dataFailure = errorMessage(payload) || (!dataResponse.ok ? `Data API HTTP ${dataResponse.status}` : parseError);
      }
    } catch (error) {
      dataFailure = `Data API ${error instanceof Error ? error.message : String(error)}`;
    }

    // WFS 1.1 + EPSG:4326 follows the CRS axis order (latitude, longitude),
    // while the browser-facing bbox is longitude, latitude. Swap the axes here.
    // Always try WFS: the Data API may return a valid but empty collection for a
    // layer that is available through WFS.
    const wfsParams = new URLSearchParams({
      SERVICE: "WFS",
      REQUEST: "GetFeature",
      TYPENAME: id.toLowerCase(),
      VERSION: "1.1.0",
      OUTPUT: "application/json",
      SRSNAME: "EPSG:4326",
      MAXFEATURES: "1000",
      BBOX: `${minLat},${minLng},${maxLat},${maxLng},EPSG:4326`,
      KEY: apiKey,
      DOMAIN: domain,
    });
    try {
      const wfsResponse = await fetch(`https://api.vworld.kr/req/wfs?${wfsParams}`, { cache: "no-store" });
      const { payload, parseError } = await readJsonResponse(wfsResponse);
      const wfsFeatures = normalizeFeatureCollection(payload);
      if (wfsResponse.ok && wfsFeatures) {
        return { id, label, features: wfsFeatures.length ? wfsFeatures : dataFeatures ?? [], error: "" };
      }
      if (dataFeatures) return { id, label, features: dataFeatures, error: "" };
      return {
        id,
        label,
        features: [],
        error: errorMessage(payload) || dataFailure ||
          (!wfsResponse.ok ? `WFS HTTP ${wfsResponse.status}` : parseError),
      };
    } catch (error) {
      if (dataFeatures) return { id, label, features: dataFeatures, error: "" };
      const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : "";
      const wfsFailure = `WFS ${error instanceof Error ? error.message : String(error)}${cause}`;
      return { id, label, features: [], error: [dataFailure, wfsFailure].filter(Boolean).join(" · ") };
    }
  }));

  const successfulLayers = layerResults.filter((result) => !result.error);
  const boundaryInputs: BoundaryFeatureInput[] = layerResults.flatMap((result) => result.features.map((feature) => ({
    feature,
    layerId: result.id,
    layerName: result.label,
  })));
  let overrides: Awaited<ReturnType<typeof loadBoundaryReviewOverrides>> = {};
  let spatial: Record<string,string> = {};
  type Registry = Record<string,{name:string;type:string;url:string|null}>;
  let registry: Registry = {};
  if (isR2TransactionArchiveConfigured()) {
    const ledger = await getR2JsonObject<{lookup: Record<string,string>; registry?:Registry}>("redevelopment/spatial/v1/current.json.gz", {lookup:{}})
      .catch(() => null);
    spatial = ledger?.lookup || {};
    registry = ledger?.registry || {};
    try {
      overrides = await loadBoundaryReviewOverrides(boundaryInputs);
      // Persist only official boundary observations and linkage metadata, never user data.
      await persistObservedBoundaryFeatures(boundaryInputs);
    } catch (error) {
      console.warn("[VWorld boundary crosswalk] R2 update failed", error);
    }
  }
  const features: GeoFeature[] = layerResults.flatMap((result) =>
    result.features.map((feature) => {
      const input: BoundaryFeatureInput = { feature, layerId: result.id, layerName: result.label };
      const id = boundaryMatchIdentity(input);
      const saved = id ? overrides[id] : undefined;
      const suggestion = getBoundaryMatchSuggestion(input);
      const geometryHash = createHash("sha256").update(JSON.stringify(feature.geometry ?? null)).digest("hex");
      const spatialKey = [result.id.toLowerCase(),feature.properties?.mnum,geometryHash].join(":");
      const spatialId = spatial[spatialKey];
      const matchedZoneId = saved?.reviewStatus === "rejected"
        ? null
        : saved?.reviewStatus === "confirmed" && saved.matchedZoneId
          ? saved.matchedZoneId
          : spatialId || suggestion?.autoMatchedZoneId || null;
      return {
      ...feature,
      properties: {
        ...(feature.properties ?? {}),
        __boundaryLayer: result.label,
        __boundaryLayerId: result.id,
        __boundaryKey: id || "",
        __reviewStatus: saved?.reviewStatus,
        __matchMode: saved?.reviewStatus === "rejected" ? "rejected" : saved?.reviewStatus === "confirmed" ? "reviewed" : matchedZoneId ? "automatic" : "unmatched",
        __candidateZoneIds: suggestion?.candidateZoneIds || [],
        __autoMatchStatus: suggestion?.autoMatchStatus || "unmatched",
        __matchedZoneId: matchedZoneId,
        __project: saved?.reviewStatus === "rejected" || saved?.reviewStatus === "confirmed" ? null : registry[spatialKey],
      },
    };
    })
  );

  const [plans,view] = await Promise.all([planRequest,viewRequest]);
  features.push(...plans);
  if(view){
    const hidden=new Set(view.hidden);
    for(const f of features){
      const p=f.properties;
      if(!p||p.__reviewStatus==="rejected"||p.__reviewStatus==="confirmed")continue;
      const key=p.__boundaryLayer==="서울플랜+"?String(p.__boundaryKey):
        [String(p.__boundaryLayerId).toLowerCase(),p.mnum,createHash("sha256").update(JSON.stringify(f.geometry??null)).digest("hex")].join(":");
      if(hidden.has(key)){p.__project=null;p.__matchedZoneId=null;continue}
      const entry=view.registry[key];
      if(entry){
        p.__project={...(p.__project as object),...entry};
        p.__matchedZoneId=entry.site||null;
      }
    }
  }
  if (successfulLayers.length === 0 && !plans.length) {
    return NextResponse.json({
      success: false,
      hasApiKey: true,
      message: layerResults.map((result) => result.error).filter(Boolean).join(" · ") || "VWorld 경계 데이터를 불러오지 못했습니다.",
      features: [],
      bbox: coords,
    }, { status: 502 });
  }

  return NextResponse.json({
    success: true,
    hasApiKey: true,
    source: "VWorld 정비구역 · 서울시 서울플랜+",
    planCount: plans.length,
    noticeMarkers:view?.markers.filter(({point:p})=>p.lng>=minLng&&p.lng<=maxLng&&p.lat>=minLat&&p.lat<=maxLat)||[],
    count: features.length,
    layerCounts: Object.fromEntries(layerResults.map((result) => [result.id, result.features.length])),
    layerErrors: layerResults.filter((result) => result.error).map(({ id, label, error }) => ({ id, label, error })),
    message: features.length === 0
      ? "현재 화면 범위에서 VWorld 정비구역 경계가 조회되지 않았습니다. 키의 등록 도메인과 데이터 범위를 확인하세요."
      : undefined,
    features,
    bbox: coords,
  });
}

