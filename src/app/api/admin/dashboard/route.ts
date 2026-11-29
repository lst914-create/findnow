import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

// 인메모리 광고 스토어 (관리자 페이지에서 실시간 토글 및 추가 가능)
interface AdminAdItem {
  id: string;
  title: string;
  advertiser: string;
  contact: string;
  slot: "top_banner" | "report_bottom" | "map_sponsor";
  slotLabel: string;
  targetRegion: string;
  startDate: string;
  endDate: string;
  active: boolean;
  impressions: number;
  clicks: number;
  linkUrl: string;
}

const INITIAL_ADS: AdminAdItem[] = [
  {
    id: "ad-01",
    title: "다산신도시 1등 한강공인중개사사무소",
    advertiser: "한강공인중개사 (대표 김대표)",
    contact: "031-555-1234",
    slot: "report_bottom",
    slotLabel: "PRO 리포트 하단 추천 중개사",
    targetRegion: "남양주시 다산동",
    startDate: "2026-11-01",
    endDate: "2026-12-31",
    active: true,
    impressions: 4820,
    clicks: 198,
    linkUrl: "https://land.naver.com",
  },
  {
    id: "ad-02",
    title: "구리역 역세권 아파트·재개발 전문 부동산",
    advertiser: "구리역부동산중개",
    contact: "031-567-8901",
    slot: "top_banner",
    slotLabel: "아파트 상세 상단 배너",
    targetRegion: "구리시 인창동·수택동",
    startDate: "2026-11-15",
    endDate: "2026-12-15",
    active: true,
    impressions: 3210,
    clicks: 142,
    linkUrl: "https://land.naver.com",
  },
  {
    id: "ad-03",
    title: "송파·잠실 랜드마크 전문 갤러리아부동산",
    advertiser: "갤러리아공인중개사",
    contact: "02-412-0089",
    slot: "map_sponsor",
    slotLabel: "지도 마커 스폰서",
    targetRegion: "서울시 송파구 잠실동",
    startDate: "2026-11-10",
    endDate: "2026-12-31",
    active: true,
    impressions: 6150,
    clicks: 310,
    linkUrl: "https://land.naver.com",
  },
  {
    id: "ad-04",
    title: "강남·도곡 재건축/고급주택 매물 상담",
    advertiser: "도곡센트럴중개",
    contact: "02-555-9876",
    slot: "report_bottom",
    slotLabel: "PRO 리포트 하단 추천 중개사",
    targetRegion: "서울시 강남구 도곡동",
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    active: false,
    impressions: 2190,
    clicks: 89,
    linkUrl: "https://land.naver.com",
  },
];

let adsStore = [...INITIAL_ADS];

export async function GET() {
  // 1. 회원가입자 분석 지표
  const userStats = {
    totalUsers: 1482,
    todayNewUsers: 18,
    weekNewUsers: 124,
    monthNewUsers: 489,
    growthRatePercent: 14.8,
    // 가입 수단별 분포
    providers: [
      { name: "카카오 간편가입", count: 1008, percent: 68 },
      { name: "네이버 간편가입", count: 311, percent: 21 },
      { name: "이메일 일반가입", count: 163, percent: 11 },
    ],
    // 회원 등급별 분포
    tiers: [
      { tier: "무료 일반 회원", count: 1120, percent: 75.6, color: "#64748b" },
      { tier: "PRO 7일 무료체험", count: 284, percent: 19.2, color: "#3b82f6" },
      { tier: "PRO 월간/연간 구독", count: 78, percent: 5.2, color: "#10b981" },
    ],
    // 일별 신규 가입자 추이 (최근 7일)
    dailySignupTrend: [
      { date: "11.23", signups: 14 },
      { date: "11.24", signups: 19 },
      { date: "11.25", signups: 16 },
      { date: "11.26", signups: 22 },
      { date: "11.27", signups: 17 },
      { date: "11.28", signups: 25 },
      { date: "11.29 (오늘)", signups: 18 },
    ],
    // 최근 가입 회원 목록
    recentUsers: [
      { id: "u-10482", email: "k***9@kakao.com", provider: "카카오", tier: "PRO 7일 체험", joinedAt: "오늘 15:42", region: "경기 남양주시" },
      { id: "u-10481", email: "j***n@naver.com", provider: "네이버", tier: "일반", joinedAt: "오늘 14:20", region: "서울 송파구" },
      { id: "u-10480", email: "m***8@gmail.com", provider: "이메일", tier: "PRO 구독", joinedAt: "오늘 13:11", region: "서울 강남구" },
      { id: "u-10479", email: "p***3@kakao.com", provider: "카카오", tier: "일반", joinedAt: "오늘 11:50", region: "경기 구리시" },
      { id: "u-10478", email: "s***a@naver.com", provider: "네이버", tier: "PRO 7일 체험", joinedAt: "오늘 10:35", region: "경기 성남시" },
      { id: "u-10477", email: "l***2@kakao.com", provider: "카카오", tier: "일반", joinedAt: "오늘 09:14", region: "서울 강동구" },
      { id: "u-10476", email: "h***w@gmail.com", provider: "이메일", tier: "일반", joinedAt: "오늘 08:30", region: "경기 하남시" },
      { id: "u-10475", email: "d***5@kakao.com", provider: "카카오", tier: "PRO 7일 체험", joinedAt: "어제 23:10", region: "서울 서초구" },
    ],
  };

  // 2. 방문자 & 트래픽 지표
  const trafficStats = {
    todayUv: 4820,
    todayPv: 19450,
    pvPerUser: 4.03,
    avgSessionSeconds: 245, // 약 4분
    hourlyTrend: [
      { hour: "00", uv: 45, pv: 120 },
      { hour: "03", uv: 12, pv: 30 },
      { hour: "06", uv: 85, pv: 210 },
      { hour: "09", uv: 380, pv: 1450 },
      { hour: "12", uv: 590, pv: 2480 },
      { hour: "15", uv: 710, pv: 3120 },
      { hour: "18", uv: 680, pv: 2890 },
      { hour: "21", uv: 890, pv: 4210 },
    ],
  };

  // 3. 광고 송출 현황 집계
  const adSummary = {
    totalAds: adsStore.length,
    activeAds: adsStore.filter((a) => a.active).length,
    totalImpressions: adsStore.reduce((acc, a) => acc + a.impressions, 0),
    totalClicks: adsStore.reduce((acc, a) => acc + a.clicks, 0),
    overallCtr:
      Math.round(
        (adsStore.reduce((acc, a) => acc + a.clicks, 0) /
          Math.max(1, adsStore.reduce((acc, a) => acc + a.impressions, 0))) *
          1000
      ) / 10,
    list: adsStore,
  };

  // 4. 시스템 & 공공데이터 관제
  const logPath = path.resolve(process.cwd(), "auto-sync-status.log");
  let lastDaemonLog = "데몬 실행 기록 확인 중...";
  if (fs.existsSync(logPath)) {
    try {
      const logContent = fs.readFileSync(logPath, "utf-8");
      const lines = logContent.trim().split("\n");
      lastDaemonLog = lines.slice(-4).join("\n");
    } catch {
      lastDaemonLog = "로그 파일 읽기 실패";
    }
  }

  const systemStats = {
    molitApiStatus: "점검 중 (에러 04 연계 대기)",
    molitDaemonInterval: "1시간 주기 자동 헬스체크 가동 중",
    cachedApartmentCount: 24432,
    lastDaemonLog,
  };

  return NextResponse.json({
    userStats,
    trafficStats,
    adSummary,
    systemStats,
  });
}

/**
 * POST: 광고 상태 토글 또는 신규 광고 등록
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (body.action === "toggle") {
      const ad = adsStore.find((a) => a.id === body.id);
      if (ad) {
        ad.active = !ad.active;
        return NextResponse.json({ success: true, ad });
      }
      return NextResponse.json({ error: "광고를 찾을 수 없습니다." }, { status: 404 });
    }

    if (body.action === "create") {
      const newAd: AdminAdItem = {
        id: `ad-${Date.now()}`,
        title: body.title,
        advertiser: body.advertiser,
        contact: body.contact || "02-000-0000",
        slot: body.slot || "report_bottom",
        slotLabel:
          body.slot === "top_banner"
            ? "아파트 상세 상단 배너"
            : body.slot === "map_sponsor"
            ? "지도 마커 스폰서"
            : "PRO 리포트 하단 추천 중개사",
        targetRegion: body.targetRegion || "전국",
        startDate: body.startDate || new Date().toISOString().slice(0, 10),
        endDate: body.endDate || "2026-12-31",
        active: true,
        impressions: 0,
        clicks: 0,
        linkUrl: body.linkUrl || "https://land.naver.com",
      };
      adsStore.unshift(newAd);
      return NextResponse.json({ success: true, ad: newAd });
    }

    if (body.action === "delete") {
      adsStore = adsStore.filter((a) => a.id !== body.id);
      return NextResponse.json({ success: true, message: "삭제 완료" });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "잘못된 요청" }, { status: 400 });
  }
}
