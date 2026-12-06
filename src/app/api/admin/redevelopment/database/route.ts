import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { getR2JsonObject, isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";

export const dynamic = "force-dynamic";

type ProjectRow = {
  id: string;
  province: string;
  municipality: string;
  name: string;
  projectType: string;
  currentStage: string;
  currentStageLabel: string;
  stageConflict: boolean;
  stageReports: Array<Record<string, unknown>>;
  sourceRecordIds: Array<{ sourceId: string; id: string }>;
  sourceCount: number;
  lastObservedAt: string | null;
  reviewClass: string;
  candidateMapZoneIds: string[];
  boundaryStatus: "unverified";
  geometry: null;
};

type ProjectDatabase = {
  schemaVersion: number;
  generatedAt: string;
  completeness: string;
  projects: ProjectRow[];
  municipalityCoverage: Array<Record<string, unknown>>;
  municipalityAudit?: Array<Record<string, unknown>>;
};

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!isR2TransactionArchiveConfigured()) return NextResponse.json({ error: "R2 저장소가 설정되지 않았습니다." }, { status: 503 });

  try {
    const manifest = await getR2JsonObject<{
      fetchedAt?: string;
      databaseKey?: string;
      databaseReadbackVerified?: boolean;
      historyReadbackVerified?: boolean;
      changeHistoryKey?: string;
    } | null>("redevelopment/local-sources/v1/manifest.json.gz", null);
    if (!manifest?.databaseKey) return NextResponse.json({ loaded: false, records: [], message: "정규화 DB가 아직 생성되지 않았습니다." }, { headers: { "Cache-Control": "no-store" } });

    const { searchParams } = new URL(request.url);
    const view = searchParams.get("view") || "projects";
    if (view === "changes") {
      if (!manifest.changeHistoryKey) return NextResponse.json({ loaded: true, records: [] }, { headers: { "Cache-Control": "no-store" } });
      const history = await getR2JsonObject<{ month: string; updatedAt: string; events: Array<Record<string, unknown>> } | null>(manifest.changeHistoryKey, null);
      return NextResponse.json({
        loaded: Boolean(history),
        updatedAt: history?.updatedAt || null,
        readbackVerified: manifest.historyReadbackVerified || false,
        records: (history?.events || []).slice(-500).reverse(),
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const database = await getR2JsonObject<ProjectDatabase | null>(manifest.databaseKey, null);
    if (!database) return NextResponse.json({ loaded: false, records: [], message: "정규화 DB 원장을 읽지 못했습니다." }, { status: 502 });
    if (view === "municipalities") {
      return NextResponse.json({
        loaded: true,
        generatedAt: database.generatedAt,
        completeness: database.completeness,
        observedOnly: true,
        count: database.municipalityCoverage.length,
        records: database.municipalityCoverage,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (view === "jurisdiction-audit") {
      const records = database.municipalityAudit || [];
      return NextResponse.json({
        loaded: true,
        generatedAt: database.generatedAt,
        completeness: database.completeness,
        count: records.length,
        verifiedCompleteCount: records.filter((record) => record.auditStatus === "verified_complete").length,
        records,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (view !== "projects") return NextResponse.json({ error: "view는 projects, municipalities, jurisdiction-audit, changes 중 하나여야 합니다." }, { status: 400 });

    const query = (searchParams.get("q") || "").trim().toLocaleLowerCase("ko-KR");
    const province = (searchParams.get("province") || "").trim();
    const municipality = (searchParams.get("municipality") || "").trim();
    const boundaryStatus = searchParams.get("boundaryStatus");
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(searchParams.get("pageSize")) || 50));
    const filtered = database.projects.filter((project) =>
      (!query || `${project.name} ${project.province} ${project.municipality} ${project.projectType} ${project.currentStageLabel}`.toLocaleLowerCase("ko-KR").includes(query)) &&
      (!province || project.province.includes(province)) &&
      (!municipality || project.municipality.includes(municipality)) &&
      (!boundaryStatus || project.boundaryStatus === boundaryStatus)
    );
    return NextResponse.json({
      loaded: true,
      generatedAt: database.generatedAt,
      schemaVersion: database.schemaVersion,
      readbackVerified: manifest.databaseReadbackVerified || false,
      completeness: database.completeness,
      count: filtered.length,
      page,
      pageSize,
      records: filtered.slice((page - 1) * pageSize, page * pageSize),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "정비사업 데이터베이스를 읽지 못했습니다." }, { status: 502 });
  }
}
