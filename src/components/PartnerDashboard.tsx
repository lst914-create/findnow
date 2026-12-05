"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { PRICING_PLANS, UserProfile } from "@/types/auth";

type PartnerRole = "realtor" | "business";
const AUTH_STORAGE_KEY = "chajwo_auth_user_v1";

function subscribeToAuth(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("chajwo-auth-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("chajwo-auth-change", callback);
  };
}

function getAuthSnapshot() {
  return window.localStorage.getItem(AUTH_STORAGE_KEY) || "";
}

function getServerAuthSnapshot() {
  return "";
}

const panels: Record<PartnerRole, {
  title: string;
  eyebrow: string;
  icon: string;
  profilePath: string;
  profileHeading: string;
  highlights: { icon: string; title: string; description: string; state: string }[];
}> = {
  realtor: {
    title: "공인중개사 파트너 센터",
    eyebrow: "REALTOR PARTNER",
    icon: "🏢",
    profilePath: "/search",
    profileHeading: "사무소 파트너 정보",
    highlights: [
      { icon: "🪪", title: "공식 인증 프로필", description: "중개사무소 정보와 등록번호 확인 후 인증 배지를 표시합니다.", state: "인증 연동 대기" },
      { icon: "🏘️", title: "대표 중개사 노출", description: "선택한 아파트·정비사업 상세 페이지에 사무소를 소개합니다.", state: "노출 기능 준비 중" },
      { icon: "📋", title: "매물 관리", description: "등록 매물, 노출 상태, 수정 이력을 한 곳에서 관리합니다.", state: "매물 저장소 미연결" },
      { icon: "💬", title: "1:1 상담함", description: "입주민과 잠재 매수자가 보낸 문의를 모아 확인합니다.", state: "상담 기능 미연결" },
      { icon: "📊", title: "지역 주간 리포트", description: "관심 지역 실거래 흐름과 시장 요약을 확인합니다.", state: "리포트 제공 준비 중" },
    ],
  },
  business: {
    title: "상권 파트너 센터",
    eyebrow: "LOCAL BUSINESS PARTNER",
    icon: "📍",
    profilePath: "/regional",
    profileHeading: "브랜드·사업장 정보",
    highlights: [
      { icon: "📌", title: "브랜드 핀과 소개", description: "지도와 지역정보에 상호, 소개, 메뉴·커리큘럼을 노출합니다.", state: "지도 노출 기능 준비 중" },
      { icon: "🏷️", title: "쿠폰·체험 이벤트", description: "입주민 대상 할인 쿠폰과 체험 프로모션을 등록합니다.", state: "쿠폰 발행 기능 미연결" },
      { icon: "📈", title: "월간 유입 통계", description: "파트너 페이지 조회와 지역별 유입 성과를 확인합니다.", state: "분석 수집 미연결" },
      { icon: "🏅", title: "동네 인증 상점", description: "사업장 정보 확인 후 커뮤니티 인증 배지를 표시합니다.", state: "사업자 검증 연동 대기" },
      { icon: "💬", title: "주민 Q&A", description: "지역 주민 질문과 사업장 답변을 모아 관리합니다.", state: "소통 기능 미연결" },
      { icon: "🎉", title: "신규 입주 이벤트", description: "신규 입주 단지 대상 오픈 이벤트 안내를 준비합니다.", state: "캠페인 운영 준비 중" },
    ],
  },
};

function getPartnerName(user: UserProfile, role: PartnerRole): string {
  return role === "realtor"
    ? user.realtorInfo?.agencyName || "사무소명 미등록"
    : user.businessInfo?.businessName || "사업장명 미등록";
}

function getPartnerAddress(user: UserProfile, role: PartnerRole): string {
  return role === "realtor"
    ? user.realtorInfo?.targetRegion || "활동 지역 미등록"
    : user.businessInfo?.location || "사업장 주소 미등록";
}

export default function PartnerDashboard({ role }: { role: PartnerRole }) {
  const rawUser = useSyncExternalStore(subscribeToAuth, getAuthSnapshot, getServerAuthSnapshot);
  const user = useMemo<UserProfile | null>(() => {
    try {
      return rawUser ? JSON.parse(rawUser) as UserProfile : null;
    } catch {
      return null;
    }
  }, [rawUser]);
  const config = panels[role];
  const plan = PRICING_PLANS.find((item) => item.id === role)!;

  if (user?.role !== role) return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="text-5xl">{config.icon}</div>
        <p className="mt-5 text-sm font-bold text-blue-600">파트너 전용 메뉴</p>
        <h1 className="mt-2 text-2xl font-black text-slate-900">{config.title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-500">이 화면은 해당 파트너 유형으로 로그인한 계정에 연결됩니다. 데모 계정 선택은 홈 화면에서 할 수 있습니다.</p>
        <Link href="/" className="mt-6 inline-flex rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white">홈으로 이동</Link>
      </section>
    </main>
  );

  const verified = role === "realtor" ? user.realtorInfo?.isVerified : user.businessInfo?.isVerified;
  const businessCategory = user.businessInfo?.category;

  return (
    <main className="min-h-screen bg-[#f4f7fb] px-4 py-6 text-slate-900 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-xl font-black text-white">F</Link>
            <div><p className="text-xs font-bold uppercase tracking-widest text-blue-600">{config.eyebrow}</p><h1 className="mt-1 text-2xl font-black sm:text-3xl">{config.title}</h1></div>
          </div>
          <Link href="/pricing" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700">요금제 안내</Link>
        </header>

        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-900">
          <strong>파트너 대시보드 미리보기</strong> · 현재 유료 결제, 사업자·중개사 인증, 게시·상담·통계 저장 기능은 연결 전입니다. 아래 상태를 실제 운영 실적으로 오해하지 않도록 준비 상태를 표시합니다.
        </div>

        <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-6 text-white shadow-lg sm:p-9">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <span className="inline-flex rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">{role === "realtor" ? "공인중개사 파트너" : `상권 파트너 · ${businessCategory || "업종 미등록"}`}</span>
              <h2 className="mt-4 text-2xl font-black sm:text-4xl">{getPartnerName(user, role)}</h2>
              <p className="mt-2 text-sm text-slate-300">{getPartnerAddress(user, role)}</p>
              <p className="mt-5 text-sm text-slate-300">반갑습니다, {user.name}님. 파트너 운영 현황을 확인하세요.</p>
            </div>
            <div className="min-w-56 rounded-2xl border border-white/15 bg-white/10 p-5">
              <p className="text-xs font-semibold text-slate-300">예정 요금 · 실제 청구 없음</p>
              <p className="mt-2 text-2xl font-black">월 ₩{plan.monthlyPrice.toLocaleString()}</p>
              <p className="mt-1 text-sm text-slate-300">연간 결제 예정 월 ₩{plan.yearlyPricePerMonth.toLocaleString()}</p>
              <span className="mt-4 inline-flex rounded-full bg-amber-300/15 px-3 py-1 text-xs font-bold text-amber-200">{verified ? "인증 완료" : "인증 전"} · 유료 이용 전</span>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard icon="🪪" label="파트너 인증" value={verified ? "확인됨" : "미인증"} detail="신원·사업자 확인 상태" />
          <SummaryCard icon={role === "realtor" ? "🏘️" : "📌"} label={role === "realtor" ? "등록 매물" : "브랜드 노출"} value="연동 전" detail={role === "realtor" ? "매물 저장소가 연결되면 표시" : "지도 게시가 연결되면 표시"} />
          <SummaryCard icon={role === "realtor" ? "💬" : "🏷️"} label={role === "realtor" ? "상담 문의" : "쿠폰·이벤트"} value="연동 전" detail={role === "realtor" ? "상담함 연결 후 집계" : "발행 기능 연결 후 집계"} />
          <SummaryCard icon="📊" label={role === "realtor" ? "지역 리포트" : "월간 유입"} value="준비 중" detail="측정 데이터를 수집하지 않습니다" />
        </section>

        <section className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold text-blue-600">PARTNER TOOLS</p><h2 className="mt-1 text-xl font-black">혜택 및 운영 도구</h2></div><span className="text-xs text-slate-400">요금 안내 기준</span></div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {config.highlights.map((item) => <article key={item.title} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-start justify-between gap-2"><span className="text-2xl">{item.icon}</span><span className="rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600">{item.state}</span></div>
                <h3 className="mt-3 font-extrabold">{item.title}</h3><p className="mt-1 text-sm leading-5 text-slate-500">{item.description}</p>
              </article>)}
            </div>
          </div>

          <aside className="space-y-6">
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-black">{config.profileHeading}</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <ProfileRow label="대표자" value={user.name} />
                <ProfileRow label={role === "realtor" ? "중개사무소" : "사업장"} value={getPartnerName(user, role)} />
                <ProfileRow label={role === "realtor" ? "영업 지역" : "사업장 주소"} value={getPartnerAddress(user, role)} />
                <ProfileRow label="인증 상태" value={verified ? "확인됨" : "확인 전"} />
                {role === "realtor" && <ProfileRow label="중개등록번호" value={user.realtorInfo?.licenseNumber || "미등록"} />}
                {role === "business" && <ProfileRow label="업종" value={businessCategory || "미등록"} />}
              </dl>
              <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">프로필은 현재 이 브라우저에 저장된 데모 정보입니다. 서버에 저장되거나 인증된 정보가 아닙니다.</p>
            </section>
            <section className="rounded-3xl border border-blue-100 bg-blue-50 p-5 sm:p-6">
              <h2 className="font-black text-blue-950">다음 단계</h2>
              <p className="mt-2 text-sm leading-6 text-blue-900">{role === "realtor" ? "중개사 자격 확인과 결제 기능이 연결되면 인증 신청, 매물 등록, 상담 응대를 이곳에서 관리할 수 있습니다." : "사업자 확인과 결제 기능이 연결되면 브랜드 프로필, 지도 노출, 쿠폰과 고객 통계를 이곳에서 관리할 수 있습니다."}</p>
              <Link href={config.profilePath} className="mt-4 inline-flex text-sm font-bold text-blue-700">{role === "realtor" ? "아파트 정보 둘러보기" : "지역 정보 둘러보기"} →</Link>
            </section>
          </aside>
        </section>

        <footer className="flex flex-wrap justify-between gap-3 px-1 text-xs text-slate-400"><span>계정: {user.email} · 브라우저 데모 프로필</span><Link href="/terms" className="underline">서비스 이용 안내</Link></footer>
      </div>
    </main>
  );
}

function SummaryCard({ icon, label, value, detail }: { icon: string; label: string; value: string; detail: string }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-bold text-slate-500">{label}</span><span>{icon}</span></div><p className="mt-3 text-xl font-black">{value}</p><p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p></article>;
}

function ProfileRow({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 last:border-0"><dt className="shrink-0 text-slate-500">{label}</dt><dd className="text-right font-semibold text-slate-800">{value}</dd></div>;
}

export function PartnerDashboardPage({ role }: { role: PartnerRole }) {
  return <PartnerDashboard role={role} />;
}

export type { PartnerRole };
