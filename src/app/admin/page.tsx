"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MemberSection, OverviewSection, useOverview, VisitorSection } from "@/components/admin/AdminOverview";
import SearchHealth from "@/components/admin/SearchHealth";
import AdminSecurity from "@/components/admin/AdminSecurity";

const TABS = [
  { id: "overview", label: "운영 요약" },
  { id: "members", label: "회원·권한" },
  { id: "seo", label: "검색 노출" },
  { id: "visitors", label: "방문자" },
  { id: "data", label: "데이터 수집" },
  { id: "security", label: "계정·보안" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type Dashboard = {
  generatedAt: string;
  storage: { configured: boolean; reachable: boolean; coverageObjects: number | null; markerIndexes: number | null };
  coverage: { regions: number; completeRegionTypes: number; expectedRegionTypes: number; transactions: number; latestMonth: string | null; windowMonths: number };
  automation: { workflowUrl: string; schedule: string; lastRun: string | null };
  redevelopment: { loaded: boolean; receivedCount: number; expectedCount: number | null; fetchedAt: string | null; provinceCounts: Record<string, number>; matchCounts: { matched: number; ambiguous: number; unmatched: number }; missingRequired: number; coordinatesAvailable: boolean };
  localRedevelopment: { loaded: boolean; fetchedAt: string | null; runHealth?: { status: string; runStartedAt: string; completedAt: string; durationSeconds: number; allRequiredSourcesChecked: boolean; r2ReadbackVerified: boolean } | null; scheduleMonitorStatus?: string; totalUnique: number; activeSourceCount: number; failedSourceCount: number; matchCounts: { matched: number; ambiguous: number; unmatched: number }; reviewCounts: { likelyRedevelopment: number; needsReview: number; excludedWithoutEvidence: number }; sourceReviewCounts: Record<string, { likelyRedevelopment: number; needsReview: number; excludedWithoutEvidence: number }>; sourceFileMetadata: Record<string, { sourceUrl: string; sourceModifiedAt: string | null; sourceDataDateMin: string | null; sourceDataDateMax: string | null; fileRowCount: number; fileSha256: string; objectKey: string; readbackVerified?: boolean }>; sources: Array<{ id: string; name: string; publisher: string; scope: string; coverage: string; sourceUrl: string; updateCycle: string; status: string; fetchedAt: string | null; lastCheckedAt?: string | null; lastSuccessfulAt?: string | null; sourceModifiedAt?: string | null; sourceDataDateMin?: string | null; sourceDataDateMax?: string | null; contentChanged?: boolean | null; changeState?: string; receivedCount: number; error?: string }>; coverageUnits: Array<{ name: string; status: string; reportedRecordCount?: number; retainedRecordCount?: number; needsReviewCount?: number; checkedSources?: string[] }>; municipalityCoverage: Array<{ province: string; municipality: string; candidateCount: number; needsReviewCount: number; sourceIds: string[]; lastFetchedAt: string | null; coverageMeaning: string }>; municipalityAuditSummary?: { expectedJurisdictions: number; fullyAuditedJurisdictions: number; needsSourceAudit: number; unverifiedProjectInventories: number; unverifiedNoticeSources: number; unverifiedBoundaries: number; jurisdictionRosterSource: string } | null; database: { projectCount: number; observedMunicipalityCount: number; changeEventCount: number; monthlyHistoryEventCount: number; boundaryReviewCount: number; stageConflictCount: number; databaseReadbackVerified: boolean; historyReadbackVerified: boolean; recentChanges: Array<{ id: string; observedAt: string; projectId: string; sourceId: string; type: string; projectName: string; municipality: string; previousStage: string; currentStage: string }> } };
  error?: string;
};

const panelStyle = "rounded-3xl border border-slate-200 bg-white p-6 shadow-sm";
const numberFormat = new Intl.NumberFormat("ko-KR");

export default function AdminDashboardPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState("");
  const [tab, setTab] = useState<TabId>("overview");
  const [days, setDays] = useState(30);
  const overview = useOverview(days, authenticated === true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/dashboard", { cache: "no-store" });
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setDashboard(result);
        setError(result.error || "현황을 불러오지 못했습니다.");
        return;
      }
      setDashboard(result);
      setError("");
      setUpdatedAt(new Date().toLocaleString("ko-KR"));
    } catch {
      setError("서버에 연결할 수 없습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/auth", { cache: "no-store" })
      .then((response) => {
        setAuthenticated(response.ok);
        if (response.ok) void loadDashboard();
      })
      .catch(() => setAuthenticated(false));
  }, [loadDashboard]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/admin/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, password }),
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error || "로그인할 수 없습니다.");
      return;
    }
    setAuthenticated(true);
    setPassword("");
    void loadDashboard();
  }

  async function signOut() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setDashboard(null);
  }

  if (authenticated === null) return <main className="min-h-screen bg-slate-50 p-8 text-slate-600">관리자 인증 확인 중…</main>;

  if (!authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12">
        <form onSubmit={signIn} className={`${panelStyle} w-full max-w-md space-y-5`}>
          <div>
            <p className="text-sm font-bold text-blue-600">찾아줘 · 운영자 전용</p>
            <h1 className="mt-2 text-2xl font-black text-slate-900">관리자 로그인</h1>
            <p className="mt-2 text-sm text-slate-500">운영자 한 명만 쓰는 계정입니다. 아이디·비밀번호는 로그인 후 계정·보안 탭에서 바꿀 수 있습니다.</p>
          </div>
          <label className="block text-sm font-semibold text-slate-700">관리자 아이디
            <input autoComplete="username" value={id} onChange={(event) => setId(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-500" required />
          </label>
          <label className="block text-sm font-semibold text-slate-700">비밀번호
            <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-500" required />
          </label>
          {error && <p role="alert" className="text-sm font-semibold text-rose-600">{error}</p>}
          <button className="w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white hover:bg-blue-700">로그인</button>
          <Link href="/" className="block text-center text-sm text-slate-500">사이트로 돌아가기</Link>
        </form>
      </main>
    );
  }

  const storage = dashboard?.storage;
  const coverage = dashboard?.coverage;
  const completion = coverage?.expectedRegionTypes
    ? Math.round((coverage.completeRegionTypes / coverage.expectedRegionTypes) * 100)
    : 0;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-blue-600">찾아줘 · 개인 운영 콘솔</p>
            <h1 className="mt-1 text-3xl font-black">서비스 운영 현황</h1>
            <p className="mt-2 text-sm text-slate-500">운영 데이터와 실행 상태를 확인합니다. 파트너 신청·콘텐츠 검수와 최근 활동 집계는 파트너 관리에서 확인할 수 있습니다.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/insights" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800">가이드 글쓰기</Link>
            <Link href="/admin/floor-plans" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800">평면도 관리</Link>
            <Link href="/admin/partners" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800">파트너 검수</Link>
            <Link href="/admin/field-visits" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800">임장 요청</Link>
            <Link href="/admin/members" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-bold text-amber-800">유료 회원·결제</Link>
            <button onClick={() => { void loadDashboard(); void overview.reload(); }} disabled={loading || overview.loading} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">{loading ? "새로고침 중…" : "현황 새로고침"}</button>
            <button onClick={signOut} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">로그아웃</button>
          </div>
        </header>

        <nav className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3" aria-label="관리자 메뉴">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? "page" : undefined}
              className={`rounded-xl px-4 py-2 text-sm font-bold transition ${tab === t.id ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}>{t.label}</button>
          ))}
          {(tab === "overview" || tab === "visitors") && (
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="방문 집계 기간" className="ml-auto rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold">
              <option value={7}>최근 7일</option><option value={30}>최근 30일</option><option value={90}>최근 90일</option>
            </select>
          )}
        </nav>

        {tab !== "seo" && tab !== "data" && tab !== "security" && overview.error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{overview.error}</div>}
        {tab !== "seo" && tab !== "data" && tab !== "security" && !overview.data && !overview.error && <div className="h-64 animate-pulse rounded-3xl bg-slate-100" />}
        {tab === "overview" && overview.data && <OverviewSection data={overview.data} />}
        {tab === "members" && overview.data && <MemberSection data={overview.data} />}
        {tab === "visitors" && overview.data && <VisitorSection data={overview.data} />}
        {tab === "seo" && <SearchHealth />}
        {tab === "security" && <AdminSecurity />}

        {tab === "data" && <>
        {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <article className={panelStyle}>
            <p className="text-sm font-semibold text-slate-500">R2 저장소</p>
            <p className={`mt-3 text-xl font-black ${storage?.reachable ? "text-emerald-700" : "text-amber-700"}`}>{!storage?.configured ? "환경변수 미설정" : storage.reachable ? "연결 확인" : "연결 실패"}</p>
            <p className="mt-2 text-xs text-slate-500">접근 키 값은 화면에 표시하지 않습니다.</p>
          </article>
          <article className={panelStyle}>
            <p className="text-sm font-semibold text-slate-500">적재된 지역</p>
            <p className="mt-3 text-3xl font-black">{coverage ? numberFormat.format(coverage.regions) : "—"}<span className="ml-1 text-base font-semibold text-slate-500">개</span></p>
            <p className="mt-2 text-xs text-slate-500">R2 월별 커버리지 파일 기준</p>
          </article>
          <article className={panelStyle}>
            <p className="text-sm font-semibold text-slate-500">최근 60개월 완성</p>
            <p className="mt-3 text-3xl font-black">{coverage ? `${completion}%` : "—"}</p>
            <p className="mt-2 text-xs text-slate-500">지역별 매매·전월세 수집월이 모두 확인된 유형 비율</p>
          </article>
          <article className={panelStyle}>
            <p className="text-sm font-semibold text-slate-500">저장 거래 건수</p>
            <p className="mt-3 text-3xl font-black">{coverage ? numberFormat.format(coverage.transactions) : "—"}</p>
            <p className="mt-2 text-xs text-slate-500">최근 60개월 커버리지 기록의 저장 건수 합계</p>
          </article>
        </section>

        <section className="grid gap-6 lg:grid-cols-3">
          <article className={`${panelStyle} lg:col-span-2`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="text-xl font-black">실거래 데이터 점검</h2><p className="mt-1 text-sm text-slate-500">수집 완료 표시가 기록된 달만 완료로 계산합니다.</p></div>
              <span className={`rounded-full px-3 py-1 text-sm font-bold ${completion === 100 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{completion === 100 ? "60개월 전체 확인" : "추가 적재 필요"}</span>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">커버리지 기준 최신월</p><p className="mt-2 font-bold">{coverage?.latestMonth ? `${coverage.latestMonth.slice(0, 4)}년 ${Number(coverage.latestMonth.slice(4))}월` : "확인된 기록 없음"}</p></div>
              <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">60개월 완성 지역·유형</p><p className="mt-2 font-bold">{coverage ? `${coverage.completeRegionTypes} / ${coverage.expectedRegionTypes}` : "—"}</p></div>
              <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">지도 마커 인덱스</p><p className="mt-2 font-bold">{storage?.markerIndexes == null ? "조회 불가" : `${numberFormat.format(storage.markerIndexes)}개 지역 파일`}</p></div>
            </div>
            <p className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-blue-900">이 화면은 수집 커버리지와 마커 인덱스 파일 수를 확인합니다. 단지별 면적 매칭 정확도와 지도·상세 카드의 가격 일치 여부는 별도 품질 검수가 필요하며, 아직 자동 검증 수치로 가장하지 않습니다.</p>
          </article>

          <article className={panelStyle}>
            <h2 className="text-xl font-black">자동 적재</h2>
            <p className="mt-2 text-sm text-slate-500">GitHub Actions 예약 실행</p>
            <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm"><span className="font-bold">주기</span><br />{dashboard?.automation.schedule || "매일 03:00 (한국시간)"}</p>
            <p className="mt-3 text-sm text-slate-600">이 화면에는 GitHub 인증 연동이 없어 실제 마지막 실행 결과를 표시하지 않습니다.</p>
            <a href={dashboard?.automation.workflowUrl || "https://github.com/lst914-create/findnow/actions/workflows/sync-transactions-db.yml"} target="_blank" rel="noreferrer" className="mt-5 inline-flex rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white">적재 실행 내역 열기 ↗</a>
          </article>
        </section>

        <section className={panelStyle}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-xl font-black">지자체 정비사업 출처별 적재</h2><p className="mt-1 text-sm text-slate-500">국토부 기준선과 분리해 지자체 표준데이터·고시·공식 현황의 수집 여부와 원문 출처를 추적합니다.</p></div>
            <div className="flex flex-wrap gap-2"><a href="/api/admin/redevelopment/review?source=local&reviewClass=needs_review" target="_blank" rel="noreferrer" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-bold text-amber-900">지자체 자료 검수 대기 ↗</a><a href="https://github.com/lst914-create/findnow/actions/workflows/redevelopment-sync.yml" target="_blank" rel="noreferrer" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">지자체 수집 실행 내역 ↗</a></div>
          </div>
          {!dashboard?.localRedevelopment.loaded ? (
            <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">출처별 수집 스냅샷이 아직 없습니다. 최신 Actions 실행 후 이곳에서 연결된 출처와 갱신 시각을 확인할 수 있습니다.</p>
          ) : (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">전체 원문 레코드</p><p className="mt-2 text-2xl font-black">{numberFormat.format(dashboard.localRedevelopment.totalUnique)}</p></div>
                <div className="rounded-2xl bg-emerald-50 p-4"><p className="text-xs text-emerald-700">정비사업 가능성 높음</p><p className="mt-2 text-2xl font-black text-emerald-900">{numberFormat.format(dashboard.localRedevelopment.reviewCounts.likelyRedevelopment)}</p></div>
                <div className="rounded-2xl bg-amber-50 p-4"><p className="text-xs text-amber-700">사람 검수 필요</p><p className="mt-2 text-2xl font-black text-amber-900">{numberFormat.format(dashboard.localRedevelopment.reviewCounts.needsReview)}</p></div>
                <div className="rounded-2xl bg-slate-100 p-4"><p className="text-xs text-slate-500">사업 근거 불충분으로 후보 제외</p><p className="mt-2 text-2xl font-black text-slate-700">{numberFormat.format(dashboard.localRedevelopment.reviewCounts.excludedWithoutEvidence)}</p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">현재 적재된 출처</p><p className="mt-2 text-2xl font-black">{dashboard.localRedevelopment.activeSourceCount}</p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">정비사업 후보 중 기존 지도와 정확 매칭</p><p className="mt-2 text-2xl font-black">{numberFormat.format(dashboard.localRedevelopment.matchCounts.matched)}</p><p className="text-xs text-amber-700">미매칭·다중 매칭 {numberFormat.format(dashboard.localRedevelopment.matchCounts.unmatched + dashboard.localRedevelopment.matchCounts.ambiguous)}</p></div>
                <div className="rounded-2xl bg-amber-50 p-4"><p className="text-xs text-amber-800">출처 오류</p><p className="mt-2 text-2xl font-black text-amber-900">{dashboard.localRedevelopment.failedSourceCount}</p><p className="text-xs text-amber-800">자동 수집 실패 건</p></div>
              </div>
              <p className="mt-4 text-xs text-slate-500">최근 확인: {dashboard.localRedevelopment.fetchedAt ? new Date(dashboard.localRedevelopment.fetchedAt).toLocaleString("ko-KR") : "—"} · 매칭 후보는 검수 전까지 지도에 자동 반영하지 않습니다.</p>
              {dashboard.localRedevelopment.runHealth && <p className={`mt-2 rounded-xl px-3 py-2 text-xs font-semibold ${dashboard.localRedevelopment.scheduleMonitorStatus === "healthy" && dashboard.localRedevelopment.runHealth.allRequiredSourcesChecked ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>매일 실행 감시 · {dashboard.localRedevelopment.scheduleMonitorStatus === "healthy" ? "정상" : dashboard.localRedevelopment.scheduleMonitorStatus === "stale" ? "36시간 초과 · 예약 실행 지연" : dashboard.localRedevelopment.scheduleMonitorStatus === "failed" ? "최근 실행 실패 또는 필수 출처 누락" : "실행 기록 없음"} · 필수 출처 확인 {dashboard.localRedevelopment.runHealth.allRequiredSourcesChecked ? "완료" : "미완료"} · R2 읽기 검증 {dashboard.localRedevelopment.runHealth.r2ReadbackVerified ? "통과" : "실패"} · 완료 {new Date(dashboard.localRedevelopment.runHealth.completedAt).toLocaleString("ko-KR")}</p>}
              {Object.entries(dashboard.localRedevelopment.sourceFileMetadata || {}).map(([sourceId, file]) => <div key={sourceId} className="mt-3 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-950"><b>원본 데이터 검증</b> · 출처 {sourceId} · 포털 수정일 {file.sourceModifiedAt || "미제공"} · 행 기준일 {file.sourceDataDateMin || "미확인"}{file.sourceDataDateMax && file.sourceDataDateMax !== file.sourceDataDateMin ? ` ~ ${file.sourceDataDateMax}` : ""} · 행 수 {numberFormat.format(file.fileRowCount)} · SHA-256 {file.fileSha256} · R2 읽기 후 해시 {file.readbackVerified ? "일치" : "미확인"}</div>)}
              <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200">
                {dashboard.localRedevelopment.sources.map((source) => (
                  <div key={source.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0"><p className="font-bold">{source.name}</p><p className="mt-1 text-xs text-slate-500">{source.publisher} · {source.coverage} · 원천 주기: {source.updateCycle}</p><p className="mt-1 text-xs text-slate-500">원문 기준일 {source.sourceDataDateMax || "미제공"}{source.sourceModifiedAt ? ` · 포털 수정 ${source.sourceModifiedAt}` : ""} · 마지막 확인 {source.lastCheckedAt ? new Date(source.lastCheckedAt).toLocaleString("ko-KR") : "이번 실행 확인 안 됨"} · 마지막 성공 {source.lastSuccessfulAt ? new Date(source.lastSuccessfulAt).toLocaleString("ko-KR") : source.fetchedAt ? new Date(source.fetchedAt).toLocaleString("ko-KR") : "없음"} · {numberFormat.format(source.receivedCount)}건 · 변경 {source.changeState === "changed" ? "있음" : source.changeState === "no_change" ? "없음" : source.changeState === "failed" ? "확인 실패" : source.changeState === "first_observation" ? "첫 확인" : "미확인"}{source.error ? ` · ${source.error}` : ""}</p>{dashboard.localRedevelopment.sourceReviewCounts[source.id] && <p className="mt-1 text-xs text-slate-600">정비사업 후보 {numberFormat.format(dashboard.localRedevelopment.sourceReviewCounts[source.id].likelyRedevelopment)}건 · 검수 대기 {numberFormat.format(dashboard.localRedevelopment.sourceReviewCounts[source.id].needsReview)}건 · 근거 불충분 제외 {numberFormat.format(dashboard.localRedevelopment.sourceReviewCounts[source.id].excludedWithoutEvidence)}건</p>}</div>
                    <div className="flex items-center gap-3"><span className={`rounded-full px-3 py-1 text-xs font-bold ${source.status === "synced" ? "bg-emerald-100 text-emerald-700" : source.status === "failed" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}`}>{source.status === "synced" ? "이번 실행 적재 완료" : source.status === "failed" ? "수집 실패" : source.status === "manual_review" ? "수동 검수" : source.status === "stale_retained" ? "이전 적재 유지" : source.id === "seoul-upis-notices" && source.status === "not_configured" ? "서울 API 키 미설정" : "미수집·미확인"}</span><a href={source.sourceUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-blue-700">원문 ↗</a></div>
                  </div>
                ))}
              </div>
              <h3 className="mt-6 font-bold">전국 17개 시·도 출처 인벤토리</h3>
              <p className="mt-1 text-xs text-slate-500">표준 CSV에 행이 없다는 뜻은 사업이 없다는 뜻이 아닙니다. 개별 공시 원천과 대조되지 않은 시·도는 미수집·미확인으로 남깁니다.</p>
              <div className="mt-3 flex flex-wrap gap-2">{dashboard.localRedevelopment.coverageUnits.map((unit) => <span key={unit.name} className={`rounded-full px-3 py-1 text-xs font-semibold ${unit.status === "reported" ? "bg-emerald-100 text-emerald-800" : unit.status === "queried" ? "bg-blue-100 text-blue-800" : unit.status === "stale" || unit.status === "review_required" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{unit.name} · {unit.status === "reported" ? `정비사업 후보 ${numberFormat.format(unit.reportedRecordCount || 0)}건` : unit.status === "stale" ? `이전 후보 ${numberFormat.format(unit.retainedRecordCount || 0)}건 · 이번 실행 미갱신` : unit.status === "review_required" ? `검수 대기 ${numberFormat.format(unit.needsReviewCount || 0)}건 · 확정 미표시` : unit.status === "queried" ? "고시 원문 조회 · 확정 후보 없음" : "미수집·미확인 · 지자체 대조 필요"}</span>)}</div>
              <div className="mt-6 rounded-2xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h3 className="font-bold">정규화 사업 원장 · 변경 이력 · 경계 검수</h3><p className="mt-1 text-xs text-slate-500">R2에 프로젝트별 데이터베이스 형태로 저장합니다. 시군구 목록은 자료에서 관측된 곳만이며 전체 행정구역 커버리지로 해석하지 않습니다.</p></div>
<div className="flex flex-wrap gap-2"><Link href="/admin/redevelopment/boundaries" className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white">VWorld 매칭 원장 ↗</Link><a href="/api/admin/redevelopment/database?view=projects&page=1&pageSize=50" target="_blank" rel="noreferrer" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">사업 원장 ↗</a><a href="/api/admin/redevelopment/database?view=jurisdiction-audit" target="_blank" rel="noreferrer" className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800">시군구 출처 대조 원장 ↗</a><a href="/api/admin/redevelopment/database?view=municipalities" target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">관측 시군구 ↗</a><a href="/api/admin/redevelopment/database?view=changes" target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">월별 변경 이력 ↗</a></div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <p className="rounded-xl bg-slate-50 p-3 text-sm">사업 통합 후보 <b>{numberFormat.format(dashboard.localRedevelopment.database.projectCount)}</b>개</p>
                  <p className="rounded-xl bg-slate-50 p-3 text-sm">관측 시군구 <b>{numberFormat.format(dashboard.localRedevelopment.database.observedMunicipalityCount)}</b>곳</p>
                  <p className="rounded-xl bg-slate-50 p-3 text-sm">이번 실행 변경 <b>{numberFormat.format(dashboard.localRedevelopment.database.changeEventCount)}</b>건</p>
                  <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">단계 정보 충돌 <b>{numberFormat.format(dashboard.localRedevelopment.database.stageConflictCount)}</b>개 · 출처 대조 필요</p>
                  <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">경계 검증 대기 <b>{numberFormat.format(dashboard.localRedevelopment.database.boundaryReviewCount)}</b>개</p>
                </div>
                <p className="mt-2 text-xs text-slate-500">R2 DB 읽기 검증 {dashboard.localRedevelopment.database.databaseReadbackVerified ? "완료" : "미확인"} · 변경 이력 읽기 검증 {dashboard.localRedevelopment.database.historyReadbackVerified ? "완료" : "미확인"}. 후보 매칭은 공식 경계 검증과 별개입니다.</p>
                {dashboard.localRedevelopment.municipalityAuditSummary && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"><b>시군구 출처 대조 원장</b> · 기준 관할지 {numberFormat.format(dashboard.localRedevelopment.municipalityAuditSummary.expectedJurisdictions)}곳 · 완전 대조 완료 {numberFormat.format(dashboard.localRedevelopment.municipalityAuditSummary.fullyAuditedJurisdictions)}곳 · 확인 필요 {numberFormat.format(dashboard.localRedevelopment.municipalityAuditSummary.needsSourceAudit)}곳. 사업목록 {numberFormat.format(dashboard.localRedevelopment.municipalityAuditSummary.unverifiedProjectInventories)}곳 · 고시/공고 {numberFormat.format(dashboard.localRedevelopment.municipalityAuditSummary.unverifiedNoticeSources)}곳 · 구역 경계 {numberFormat.format(dashboard.localRedevelopment.municipalityAuditSummary.unverifiedBoundaries)}곳 미검증.<p className="mt-1 text-slate-700">관할지 기준은 {dashboard.localRedevelopment.municipalityAuditSummary.jurisdictionRosterSource}에서 시작한 점검용 목록입니다. 공식 행정구역 명부와 대조하기 전에는 누락 없는 전국 자료로 간주하지 않습니다.</p></div>}
                {dashboard.localRedevelopment.municipalityCoverage.length > 0 && <>
                  <h4 className="mt-5 text-sm font-bold">원문에서 관측된 시군구</h4>
                  <div className="mt-2 max-h-56 overflow-auto rounded-xl border border-slate-100">
                    {dashboard.localRedevelopment.municipalityCoverage.slice(0, 100).map((unit) => <div key={`${unit.province}-${unit.municipality}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-xs last:border-b-0"><span className="font-semibold">{unit.province} {unit.municipality}</span><span>후보 {numberFormat.format(unit.candidateCount)} · 검수 {numberFormat.format(unit.needsReviewCount)} · 출처 {unit.sourceIds.join(", ")}</span></div>)}
                  </div>
                </>}
                {dashboard.localRedevelopment.database.recentChanges.length > 0 && <>
                  <h4 className="mt-5 text-sm font-bold">최근 사업 변경 감지</h4>
                  <div className="mt-2 space-y-2">{dashboard.localRedevelopment.database.recentChanges.slice(0, 8).map((change) => <div key={change.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"><span className="font-semibold">{change.municipality} · {change.projectName}</span><span>{change.type === "stage_changed" ? `${change.previousStage || "단계 미확인"} → ${change.currentStage || "단계 미확인"}` : change.type === "record_added" ? "새 원문 확인" : change.type === "source_record_removed" ? "원문에서 제외됨 · 사업 해제로 단정하지 않음" : "사업 정보 변경"} · {new Date(change.observedAt).toLocaleString("ko-KR")}</span></div>)}</div>
                </>}
              </div>
            </>
          )}
        </section>

        <section className={panelStyle}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-xl font-black">전국 정비사업 기준 데이터</h2><p className="mt-1 text-sm text-slate-500">국토교통부 전국 목록과 현재 지도 마스터의 이름 매칭을 비교합니다.</p></div>
            <div className="flex gap-2"><a href="/api/admin/redevelopment/review?status=unmatched" target="_blank" rel="noreferrer" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800">미매칭 검수 목록 ↗</a><a href="https://github.com/lst914-create/findnow/actions/workflows/redevelopment-sync.yml" target="_blank" rel="noreferrer" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">적재 실행 내역 ↗</a></div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">기준 목록</p><p className="mt-2 text-2xl font-black">{dashboard?.redevelopment?.loaded ? numberFormat.format(dashboard.redevelopment.receivedCount) : "미적재"}</p><p className="text-xs text-slate-500">{dashboard?.redevelopment?.expectedCount ? "API 전체 " + numberFormat.format(dashboard.redevelopment.expectedCount) + "건" : "국토교통부 15160169"}</p></div>
            <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">기존 지도구역 이름 매칭</p><p className="mt-2 font-bold text-emerald-700">일치 {numberFormat.format(dashboard?.redevelopment?.matchCounts.matched || 0)}</p><p className="text-xs text-amber-700">검수 후보 {numberFormat.format((dashboard?.redevelopment?.matchCounts.ambiguous || 0) + (dashboard?.redevelopment?.matchCounts.unmatched || 0))}</p></div>
            <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">필수 식별값 누락</p><p className="mt-2 text-2xl font-black">{numberFormat.format(dashboard?.redevelopment?.missingRequired || 0)}</p><p className="text-xs text-slate-500">시도·시군구·구역명 확인</p></div>
            <div className="rounded-2xl bg-amber-50 p-4"><p className="text-xs font-semibold text-amber-800">지도 좌표/경계</p><p className="mt-2 font-bold text-amber-900">공식 기준 데이터에 없음</p><p className="text-xs text-amber-800">미매칭 사업은 위치 검증 후 지도 반영</p></div>
          </div>
          {dashboard?.redevelopment?.loaded && <>
            <p className="mt-4 text-xs text-slate-500">최근 적재: {dashboard.redevelopment.fetchedAt ? new Date(dashboard.redevelopment.fetchedAt).toLocaleString("ko-KR") : "—"}</p>
            <div className="mt-3 flex flex-wrap gap-2">{Object.entries(dashboard.redevelopment.provinceCounts).map(([province, count]) => <span key={province} className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">{province} {numberFormat.format(count)}</span>)}</div>
          </>}
          {!dashboard?.redevelopment?.loaded && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">R2에 전국 기준 데이터가 아직 없습니다. Actions에서 최초 수동 실행 후 적재 여부를 확인할 수 있습니다.</p>}
        </section>

        <section className={panelStyle}>
          <h2 className="text-xl font-black">운영 준비 항목</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 p-4"><p className="font-bold">실거래 데이터 경로</p><p className="mt-1 text-sm text-slate-500">공공데이터 API → GitHub Actions → R2 → 사이트 조회</p><p className="mt-2 text-xs font-semibold text-emerald-700">현재 관리자 현황에서 R2 커버리지 조회</p></div>
            <div className="rounded-2xl border border-slate-200 p-4"><p className="font-bold">요금·결제 및 유료 기능</p><p className="mt-1 text-sm text-slate-500">결제 연동 여부와 과금 상태를 확인할 운영 지표가 아직 없습니다.</p><p className="mt-2 text-xs font-semibold text-amber-700">운영 전 수동 확인 필요</p></div>
            <div className="rounded-2xl border border-slate-200 p-4"><p className="font-bold">법적 고지·개인정보</p><p className="mt-1 text-sm text-slate-500">고지 페이지의 내용과 실제 기능 범위가 일치하는지 정기 확인합니다.</p><a href="/data" className="mt-2 inline-block text-xs font-bold text-blue-700">데이터 안내 보기 →</a></div>
            <div className="rounded-2xl border border-slate-200 p-4"><p className="font-bold">검색·카드·지도 표시 일관성</p><p className="mt-1 text-sm text-slate-500">단지 매칭과 가격 표시 오류 사례를 확인해 품질 기준에 반영합니다.</p><p className="mt-2 text-xs font-semibold text-amber-700">샘플 검수 및 전국 집계 지표 필요</p></div>
          </div>
          <p className="mt-5 text-xs text-slate-400">{updatedAt ? `마지막 조회: ${updatedAt}` : "조회 시각 대기 중"}</p>
        </section>
        </>}
      </div>
    </main>
  );
}
