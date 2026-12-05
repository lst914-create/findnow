"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Dashboard = {
  generatedAt: string;
  storage: { configured: boolean; reachable: boolean; coverageObjects: number | null; markerIndexes: number | null };
  coverage: { regions: number; completeRegionTypes: number; expectedRegionTypes: number; transactions: number; latestMonth: string | null; windowMonths: number };
  automation: { workflowUrl: string; schedule: string; lastRun: string | null };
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
            <p className="mt-2 text-sm text-slate-500">계정은 서버 환경변수로 설정된 관리자 한 명만 사용할 수 있습니다.</p>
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
            <p className="mt-2 text-sm text-slate-500">운영에 필요한 실제 데이터와 실행 경로만 표시합니다. 사용자·방문자 통계는 아직 수집하지 않습니다.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void loadDashboard()} disabled={loading} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">{loading ? "새로고침 중…" : "현황 새로고침"}</button>
            <button onClick={signOut} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">로그아웃</button>
          </div>
        </header>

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
          <h2 className="text-xl font-black">운영 준비 항목</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 p-4"><p className="font-bold">실거래 데이터 경로</p><p className="mt-1 text-sm text-slate-500">공공데이터 API → GitHub Actions → R2 → 사이트 조회</p><p className="mt-2 text-xs font-semibold text-emerald-700">현재 관리자 현황에서 R2 커버리지 조회</p></div>
            <div className="rounded-2xl border border-slate-200 p-4"><p className="font-bold">요금·결제 및 유료 기능</p><p className="mt-1 text-sm text-slate-500">결제 연동 여부와 과금 상태를 확인할 운영 지표가 아직 없습니다.</p><p className="mt-2 text-xs font-semibold text-amber-700">운영 전 수동 확인 필요</p></div>
            <div className="rounded-2xl border border-slate-200 p-4"><p className="font-bold">법적 고지·개인정보</p><p className="mt-1 text-sm text-slate-500">고지 페이지의 내용과 실제 기능 범위가 일치하는지 정기 확인합니다.</p><a href="/data" className="mt-2 inline-block text-xs font-bold text-blue-700">데이터 안내 보기 →</a></div>
            <div className="rounded-2xl border border-slate-200 p-4"><p className="font-bold">검색·카드·지도 표시 일관성</p><p className="mt-1 text-sm text-slate-500">단지 매칭과 가격 표시 오류 사례를 확인해 품질 기준에 반영합니다.</p><p className="mt-2 text-xs font-semibold text-amber-700">샘플 검수 및 전국 집계 지표 필요</p></div>
          </div>
          <p className="mt-5 text-xs text-slate-400">{updatedAt ? `마지막 조회: ${updatedAt}` : "조회 시각 대기 중"}</p>
        </section>
      </div>
    </main>
  );
}
