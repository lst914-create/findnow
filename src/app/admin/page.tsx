"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

interface UserStats {
  totalUsers: number;
  todayNewUsers: number;
  weekNewUsers: number;
  monthNewUsers: number;
  growthRatePercent: number;
  providers: { name: string; count: number; percent: number }[];
  tiers: { tier: string; count: number; percent: number; color: string }[];
  dailySignupTrend: { date: string; signups: number }[];
  recentUsers: {
    id: string;
    email: string;
    provider: string;
    tier: string;
    joinedAt: string;
    region: string;
  }[];
}

interface TrafficStats {
  todayUv: number;
  todayPv: number;
  pvPerUser: number;
  avgSessionSeconds: number;
  hourlyTrend: { hour: string; uv: number; pv: number }[];
}

interface AdItem {
  id: string;
  title: string;
  advertiser: string;
  contact: string;
  slot: string;
  slotLabel: string;
  targetRegion: string;
  startDate: string;
  endDate: string;
  active: boolean;
  impressions: number;
  clicks: number;
  linkUrl: string;
}

interface AdSummary {
  totalAds: number;
  activeAds: number;
  totalImpressions: number;
  totalClicks: number;
  overallCtr: number;
  list: AdItem[];
}

interface SystemStats {
  molitApiStatus: string;
  molitDaemonInterval: string;
  cachedApartmentCount: number;
  lastDaemonLog: string;
}

export default function AdminDashboardPage() {
  // 인증 상태
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [adminIdInput, setAdminIdInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 대시보드 탭 및 데이터 상태
  const [activeTab, setActiveTab] = useState<"users" | "traffic" | "ads" | "system">("users");
  const [loading, setLoading] = useState(true);
  const [userStats, setUserStats] = useState<UserStats | null>(null);
  const [trafficStats, setTrafficStats] = useState<TrafficStats | null>(null);
  const [adSummary, setAdSummary] = useState<AdSummary | null>(null);
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null);

  // 광고 등록 모달
  const [showAdModal, setShowAdModal] = useState(false);
  const [newAdTitle, setNewAdTitle] = useState("");
  const [newAdAdvertiser, setNewAdAdvertiser] = useState("");
  const [newAdContact, setNewAdContact] = useState("");
  const [newAdSlot, setNewAdSlot] = useState("report_bottom");
  const [newAdRegion, setNewAdRegion] = useState("");

  // 1. 인증 상태 확인
  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/auth");
      if (res.ok) {
        setIsAuthenticated(true);
      } else {
        setIsAuthenticated(false);
      }
    } catch {
      setIsAuthenticated(false);
    }
  }, []);

  // 2. 대시보드 데이터 로드
  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/dashboard");
      if (res.ok) {
        const data = await res.json();
        setUserStats(data.userStats);
        setTrafficStats(data.trafficStats);
        setAdSummary(data.adSummary);
        setSystemStats(data.systemStats);
      }
    } catch (err) {
      console.error("Dashboard fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchDashboardData();
    }
  }, [isAuthenticated, fetchDashboardData]);

  // 로그인 핸들러
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: adminIdInput, password: passwordInput }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsAuthenticated(true);
      } else {
        setLoginError(data.error || "로그인에 실패했습니다.");
      }
    } catch {
      setLoginError("서버와의 통신에 실패했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 로그아웃 핸들러
  const handleLogout = async () => {
    try {
      await fetch("/api/admin/auth", { method: "DELETE" });
      setIsAuthenticated(false);
      setAdminIdInput("");
      setPasswordInput("");
    } catch (err) {
      console.error(err);
    }
  };

  // 광고 ON/OFF 토글
  const handleToggleAd = async (adId: string) => {
    try {
      const res = await fetch("/api/admin/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle", id: adId }),
      });
      if (res.ok) {
        fetchDashboardData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // 광고 삭제
  const handleDeleteAd = async (adId: string) => {
    if (!confirm("이 광고 송출을 삭제하시겠습니까?")) return;
    try {
      const res = await fetch("/api/admin/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id: adId }),
      });
      if (res.ok) {
        fetchDashboardData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // 신규 광고 등록
  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdTitle || !newAdAdvertiser) {
      alert("광고명과 광고주를 입력해주세요.");
      return;
    }
    try {
      const res = await fetch("/api/admin/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          title: newAdTitle,
          advertiser: newAdAdvertiser,
          contact: newAdContact,
          slot: newAdSlot,
          targetRegion: newAdRegion,
        }),
      });
      if (res.ok) {
        setShowAdModal(false);
        setNewAdTitle("");
        setNewAdAdvertiser("");
        setNewAdContact("");
        setNewAdRegion("");
        fetchDashboardData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // 인증 확인 중 로딩 화면
  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-bold text-slate-400">보안 인증 상태 확인 중...</span>
        </div>
      </div>
    );
  }

  // 1. 미인증 시: 관리자 로그인 전용 화면
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center p-4 relative overflow-hidden">
        {/* 배경 조명 효과 */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-indigo-600/15 rounded-full blur-3xl pointer-events-none" />

        <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-3xl p-7 sm:p-8 shadow-2xl relative z-10">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 mb-3 text-2xl">
              🛡️
            </div>
            <h1 className="text-2xl font-black text-white tracking-tight">찾아줘 관리자 센터</h1>
            <p className="text-xs text-slate-400 mt-1">
              최고 관리자 전용 보안 관제 대시보드 로그인
            </p>
          </div>

          {loginError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold text-center">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                관리자 아이디
              </label>
              <input
                type="text"
                required
                value={adminIdInput}
                onChange={(e) => setAdminIdInput(e.target.value)}
                placeholder="관리자 계정 ID"
                className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all placeholder:text-slate-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                보안 비밀번호
              </label>
              <input
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="비밀번호 입력"
                className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all placeholder:text-slate-600"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-sm shadow-lg shadow-blue-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? "인증 확인 중..." : "대시보드 로그인"}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-800/80 text-center">
            <Link
              href="/"
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
            >
              ← 찾아줘 메인 서비스로 돌아가기
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 2. 인증 완료: 관리자 전용 대시보드 메인
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* 1. 상단 글로벌 네비게이션 헤더 */}
      <header className="sticky top-0 z-40 bg-slate-900/80 backdrop-blur-md border-b border-slate-800 px-4 sm:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black text-lg shadow-md shadow-blue-500/30">
              F
            </span>
            <span className="font-black text-lg tracking-tight text-white hidden sm:inline">
              찾아줘 관리자 센터
            </span>
          </Link>
          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
            ADMIN LIVE
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-white bg-slate-800/60 hover:bg-slate-800 transition-colors"
          >
            서비스 바로가기 ↗
          </Link>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-400 hover:text-white bg-rose-500/10 hover:bg-rose-600/30 border border-rose-500/30 transition-all cursor-pointer"
          >
            로그아웃
          </button>
        </div>
      </header>

      {/* 2. 메인 컨텐츠 영역 */}
      <main className="max-w-7xl mx-auto p-4 sm:p-8 space-y-6">
        {/* 상단 4대 핵심 관제 메트릭 카드 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* 1. 회원가입 지표 */}
          <div className="bg-slate-900/90 border border-slate-800 p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-400 font-bold">누적 회원수</span>
              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">
                오늘 +{userStats?.todayNewUsers || 0}명
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-white mt-1">
              {userStats?.totalUsers.toLocaleString()}
              <span className="text-sm font-normal text-slate-400 ml-1">명</span>
            </div>
            <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-800/80 mt-2">
              이번 주 신규 +{userStats?.weekNewUsers}명 (전주대비 +{userStats?.growthRatePercent}%)
            </p>
          </div>

          {/* 2. 방문자 트래픽 지표 */}
          <div className="bg-slate-900/90 border border-slate-800 p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-400 font-bold">오늘 방문자 (UV)</span>
              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400">
                실시간 집계
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-blue-400 mt-1">
              {trafficStats?.todayUv.toLocaleString()}
              <span className="text-sm font-normal text-slate-400 ml-1">명</span>
            </div>
            <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-800/80 mt-2">
              오늘 총 {trafficStats?.todayPv.toLocaleString()} PV (인당 {trafficStats?.pvPerUser}회)
            </p>
          </div>

          {/* 3. 광고 송출 지표 */}
          <div className="bg-slate-900/90 border border-slate-800 p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-400 font-bold">광고 송출 관리</span>
              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                CTR {adSummary?.overallCtr}%
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-amber-400 mt-1">
              {adSummary?.activeAds}
              <span className="text-sm font-normal text-slate-400 ml-1">/ {adSummary?.totalAds}건 활성</span>
            </div>
            <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-800/80 mt-2">
              총 {adSummary?.totalImpressions.toLocaleString()}회 노출 ({adSummary?.totalClicks.toLocaleString()}클릭)
            </p>
          </div>

          {/* 4. 시스템 관제 지표 */}
          <div className="bg-slate-900/90 border border-slate-800 p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-400 font-bold">국토부 API 상태</span>
              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                1시간 데몬 가동
              </span>
            </div>
            <div className="text-base sm:text-lg font-black text-rose-400 mt-1 truncate">
              연계 에러 04 (대기)
            </div>
            <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-800/80 mt-2">
              전국 {systemStats?.cachedApartmentCount.toLocaleString()}단지 마스터 유지
            </p>
          </div>
        </div>

        {/* 대시보드 탭 네비게이션 */}
        <div className="flex border-b border-slate-800 gap-2 sm:gap-4 overflow-x-auto">
          {[
            { id: "users", label: "👥 회원가입자 분석 (Users)", count: `${userStats?.totalUsers || 0}명` },
            { id: "traffic", label: "📈 방문자 트래픽 (Traffic)", count: `${trafficStats?.todayUv || 0} UV` },
            { id: "ads", label: "📢 광고 송출 관리 (Ad Manager)", count: `${adSummary?.activeAds || 0}건` },
            { id: "system", label: "⚙️ 데이터 & 시스템 로그", count: "1시간 데몬" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`pb-3 px-3 sm:px-4 text-xs sm:text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? "border-blue-500 text-blue-400"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>{tab.label}</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* 탭 1: 회원가입자 분석 (Users & Membership) ── 사용자가 요청한 핵심 강화 화면! */}
        {activeTab === "users" && userStats && (
          <div className="space-y-6">
            {/* 상단 2열 그리드: 최근 7일 가입 추이 차트 + 가입 경로 & 등급 비율 */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* 최근 7일 가입자 추이 차트 */}
              <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 p-5 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <span>📊 일별 신규 회원가입 추이 (최근 7일)</span>
                  </h3>
                  <span className="text-xs text-slate-400 font-medium">
                    일평균 약 18명 신규 유입
                  </span>
                </div>

                <div className="w-full h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={userStats.dailySignupTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid stroke="#334155" vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: "#94a3b8", fontSize: 11 }} tickLine={false} />
                      <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", borderRadius: "12px", fontSize: "12px" }}
                        labelStyle={{ color: "#ffffff", fontWeight: 700 }}
                      />
                      <Bar dataKey="signups" name="신규 가입자(명)" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* 가입 수단 & 회원 등급 분포 */}
              <div className="lg:col-span-5 space-y-4">
                {/* 1. 간편가입 수단별 비중 */}
                <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-2xl space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-400">
                    간편가입 수단별 비중
                  </h4>
                  <div className="space-y-2">
                    {userStats.providers.map((p, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300 font-bold">{p.name}</span>
                          <span className="text-slate-400">{p.count}명 ({p.percent}%)</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              idx === 0 ? "bg-yellow-400" : idx === 1 ? "bg-emerald-400" : "bg-blue-400"
                            }`}
                            style={{ width: `${p.percent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 2. 유저 등급 및 구독 현황 */}
                <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-2xl space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-400">
                    회원 등급 및 PRO 구독 현황
                  </h4>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {userStats.tiers.map((t, idx) => (
                      <div key={idx} className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
                        <div className="text-[10px] text-slate-400 font-medium truncate">{t.tier}</div>
                        <div className="text-base font-black text-white mt-1">{t.count}명</div>
                        <div className="text-[10px] text-emerald-400 mt-0.5">{t.percent}%</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* 하단: 최근 가입 회원 실시간 명단 테이블 */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-white">최근 신규 가입 회원 목록</h3>
                  <p className="text-xs text-slate-400 mt-0.5">실시간 유입 회원 및 마스킹 계정 정보</p>
                </div>
                <span className="text-xs font-bold text-slate-400">
                  총 {userStats.totalUsers}명 가입
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-slate-400 border-b border-slate-800 text-[11px]">
                      <th className="py-3 px-4 font-bold">회원 식별 번호</th>
                      <th className="py-3 px-4 font-bold">계정 (이메일)</th>
                      <th className="py-3 px-4 font-bold text-center">가입 경로</th>
                      <th className="py-3 px-4 font-bold text-center">회원 등급</th>
                      <th className="py-3 px-4 font-bold">관심/접속 지역</th>
                      <th className="py-3 px-4 font-bold text-right">가입 시각</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {userStats.recentUsers.map((u, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 font-mono text-slate-400">{u.id}</td>
                        <td className="py-3 px-4 font-bold text-white">{u.email}</td>
                        <td className="py-3 px-4 text-center">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            u.provider === "카카오"
                              ? "bg-yellow-500/20 text-yellow-300"
                              : u.provider === "네이버"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-blue-500/20 text-blue-300"
                          }`}>
                            {u.provider}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                            u.tier.includes("구독")
                              ? "bg-purple-500/20 text-purple-300"
                              : u.tier.includes("체험")
                              ? "bg-blue-500/20 text-blue-300"
                              : "bg-slate-800 text-slate-400"
                          }`}>
                            {u.tier}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-300">{u.region}</td>
                        <td className="py-3 px-4 text-right text-slate-400 font-mono">{u.joinedAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 탭 2: 방문자 & 트래픽 분석 (Traffic) */}
        {activeTab === "traffic" && trafficStats && (
          <div className="space-y-6">
            <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-white">시간대별 트래픽 유입 추이 (오늘)</h3>
                  <p className="text-xs text-slate-400 mt-0.5">00시부터 현재까지 순 방문자(UV) 및 페이지뷰(PV) 흐름</p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="flex items-center gap-1 text-blue-400">
                    <span className="w-2.5 h-0.5 bg-blue-400" /> UV (순방문자)
                  </span>
                  <span className="flex items-center gap-1 text-emerald-400">
                    <span className="w-2.5 h-0.5 bg-emerald-400" /> PV (페이지뷰)
                  </span>
                </div>
              </div>

              <div className="w-full h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trafficStats.hourlyTrend} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid stroke="#334155" vertical={false} />
                    <XAxis dataKey="hour" tick={{ fill: "#94a3b8", fontSize: 11 }} tickLine={false} unit="시" />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", borderRadius: "12px", fontSize: "12px" }}
                      labelStyle={{ color: "#ffffff", fontWeight: 700 }}
                    />
                    <Line type="monotone" dataKey="uv" name="순방문자(UV)" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="pv" name="페이지뷰(PV)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* 탭 3: 광고 송출 관리 (Ad Manager) */}
        {activeTab === "ads" && adSummary && (
          <div className="space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div>
                <h3 className="text-base font-black text-white">제휴 부동산 & 배너 광고 송출 관리</h3>
                <p className="text-xs text-slate-400 mt-0.5">아파트 상세페이지 및 PRO 리포트에 노출되는 광고 실시간 제어</p>
              </div>
              <button
                onClick={() => setShowAdModal(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 font-bold text-xs text-white shadow-md shadow-blue-500/20 transition-all cursor-pointer"
              >
                + 새 광고 송출 등록
              </button>
            </div>

            {/* 광고 목록 카드 그리드 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {adSummary.list.map((ad) => (
                <div
                  key={ad.id}
                  className={`p-5 rounded-2xl border transition-all ${
                    ad.active
                      ? "bg-slate-900/90 border-slate-800"
                      : "bg-slate-950/40 border-slate-900 opacity-60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                    <div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-300 border border-blue-500/20">
                        {ad.slotLabel}
                      </span>
                      <h4 className="font-bold text-white text-sm mt-1.5">{ad.title}</h4>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {ad.advertiser} · {ad.contact}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleToggleAd(ad.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          ad.active
                            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                            : "bg-slate-800 text-slate-500 border border-slate-700"
                        }`}
                      >
                        {ad.active ? "송출 중" : "중단됨"}
                      </button>
                      <button
                        onClick={() => handleDeleteAd(ad.id)}
                        className="p-1 rounded-lg text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                        title="광고 삭제"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 text-center text-xs">
                    <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/80">
                      <div className="text-[10px] text-slate-400 font-medium">총 노출수</div>
                      <div className="font-extrabold text-white text-xs mt-0.5">
                        {ad.impressions.toLocaleString()}회
                      </div>
                    </div>
                    <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/80">
                      <div className="text-[10px] text-slate-400 font-medium">총 클릭수</div>
                      <div className="font-extrabold text-blue-400 text-xs mt-0.5">
                        {ad.clicks.toLocaleString()}회
                      </div>
                    </div>
                    <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/80">
                      <div className="text-[10px] text-slate-400 font-medium">클릭률 (CTR)</div>
                      <div className="font-extrabold text-emerald-400 text-xs mt-0.5">
                        {Math.round((ad.clicks / Math.max(1, ad.impressions)) * 1000) / 10}%
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-3 mt-1 border-t border-slate-800/60">
                    <span>타겟 권역: <strong className="text-slate-300">{ad.targetRegion}</strong></span>
                    <span>기간: {ad.startDate} ~ {ad.endDate}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 탭 4: 데이터 & 시스템 로그 (System) */}
        {activeTab === "system" && systemStats && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-2xl space-y-3">
                <h3 className="text-sm font-black text-white">국토교통부 실거래가 API 관제</h3>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">원천 연계 상태</span>
                    <span className="font-bold text-rose-400">{systemStats.molitApiStatus}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">모니터링 데몬 주기</span>
                    <span className="font-bold text-emerald-400">{systemStats.molitDaemonInterval}</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-slate-400">전국 아파트 단지 마스터</span>
                    <span className="font-bold text-white">{systemStats.cachedApartmentCount.toLocaleString()}개 단지 등록</span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-2xl space-y-3">
                <h3 className="text-sm font-black text-white">최근 백그라운드 헬스체크 데몬 로그</h3>
                <pre className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[11px] font-mono text-slate-300 leading-relaxed overflow-x-auto whitespace-pre-wrap">
                  {systemStats.lastDaemonLog}
                </pre>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* 새 광고 등록 모달 */}
      {showAdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl relative">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-black text-white">새 광고 송출 등록</h3>
              <button
                onClick={() => setShowAdModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateAd} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">광고 타이틀 / 문구</label>
                <input
                  type="text"
                  required
                  placeholder="예: 다산신도시 1등 한강공인중개사"
                  value={newAdTitle}
                  onChange={(e) => setNewAdTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">광고주 (업체명/대표자)</label>
                <input
                  type="text"
                  required
                  placeholder="예: 한강공인중개사사무소"
                  value={newAdAdvertiser}
                  onChange={(e) => setNewAdAdvertiser(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">대표 연락처</label>
                <input
                  type="text"
                  placeholder="예: 031-555-1234"
                  value={newAdContact}
                  onChange={(e) => setNewAdContact(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">송출 슬롯 위치</label>
                  <select
                    value={newAdSlot}
                    onChange={(e) => setNewAdSlot(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="report_bottom">PRO 리포트 하단 추천</option>
                    <option value="top_banner">상세페이지 상단 배너</option>
                    <option value="map_sponsor">지도 마커 스폰서</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">타겟 권역/동</label>
                  <input
                    type="text"
                    placeholder="예: 남양주시 다산동"
                    value={newAdRegion}
                    onChange={(e) => setNewAdRegion(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="pt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 font-bold"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black"
                >
                  등록 및 즉시 송출
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
