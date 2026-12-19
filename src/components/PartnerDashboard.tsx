"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PRICING_PLANS, UserProfile } from "@/types/auth";
import PartnerTools from "@/components/PartnerTools";
import AddressSearchField, { joinAddress } from "@/components/AddressSearchField";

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
      { icon: "🪪", title: "검수 프로필", description: "사무소·등록번호를 운영자가 확인한 뒤 공개 프로필을 제공합니다.", state: "운영자 검수" },
      { icon: "🏘️", title: "단지별 매물 소개", description: "단지를 지정한 매물 소개를 승인·결제 활성화 후 상세 페이지에 노출합니다.", state: "승인 후 공개" },
      { icon: "💬", title: "1:1 안심 채팅·고객 DB", description: "매물 카드의 채팅 문의가 상담함과 고객 DB에 자동으로 쌓이고, 단계·메모·다음 연락일을 관리합니다.", state: "제공 중" },
      { icon: "📰", title: "지역 실거래 주간 리포트", description: "활동 지역의 최근 30일·7일 거래량, 평당가 변화, 신고가, 거래 많은 단지를 매주 정리합니다.", state: "제공 중" },
      { icon: "📊", title: "노출·문의 클릭 통계", description: "최근 30일 프로필 노출과 연락 버튼 클릭 수를 확인합니다.", state: "제공 중" },
    ],
  },
  business: {
    title: "상권 파트너 센터",
    eyebrow: "LOCAL BUSINESS PARTNER",
    icon: "📍",
    profilePath: "/regional",
    profileHeading: "브랜드·사업장 정보",
    highlights: [
      { icon: "📌", title: "사업장 소개", description: "업종·지역·소개·연락처를 승인된 로컬 파트너 디렉터리에 노출합니다.", state: "승인 후 공개" },
      { icon: "🏷️", title: "쿠폰·이벤트·오픈 배너", description: "입주민 혜택과 신규 입주 단지 상세페이지 배너를 등록하고 운영자 검수 후 공개합니다.", state: "승인 후 공개" },
      { icon: "🗺️", title: "지도 브랜드 핀·주민 Q&A", description: "로컬 파트너 지도와 인근 단지 상세에 핀·약력·메뉴판을 보여 주고, 주민 질문에 답합니다.", state: "제공 중" },
      { icon: "📈", title: "조회·전화 문의 통계", description: "최근 30일 페이지 조회와 연락 버튼 클릭을 확인합니다.", state: "제공 중" },
      { icon: "🏅", title: "정보 확인 배지", description: "사업자 정보를 운영자가 확인한 경우에만 배지를 표시합니다.", state: "운영자 검수" },
    ],
  },
};

function getPartnerName(user: UserProfile | null, role: PartnerRole): string {
  return role === "realtor"
    ? user?.realtorInfo?.agencyName || "사무소명 미등록"
    : user?.businessInfo?.businessName || "사업장명 미등록";
}

function getPartnerAddress(user: UserProfile | null, role: PartnerRole): string {
  return role === "realtor"
    ? user?.realtorInfo?.targetRegion || "활동 지역 미등록"
    : user?.businessInfo?.location || "사업장 주소 미등록";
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
  const credentialKey = `chajwo_partner_manager_${role}`;
  const [credentials, setCredentials] = useState<{ id: string; secret: string } | null>(null);
  const [partnerData, setPartnerData] = useState<{ profile: Record<string, unknown>; posts: Record<string, unknown>[]; stats: { views: number; clicks: number; leads: number }; live?: boolean } | null>(null);
  const [message, setMessage] = useState("");
  const [issuedSecret, setIssuedSecret] = useState<{ id: string; secret: string } | null>(null);
  const [recovery, setRecovery] = useState({ id: "", secret: "" });
  const [saving, setSaving] = useState(false);
  const [publicContact, setPublicContact] = useState(false);
  const [form, setForm] = useState({ displayName: "", ownerName: "", email: "", phone: "", region: "", address: "", category: "학원/교육", licenseNumber: "", businessNumber: "", tagline: "" });
  const [addressParts, setAddressParts] = useState({ roadAddress: "", detail: "" });
  const [target,setTarget]=useState("apartment");
  const [searchZone,setSearchZone]=useState("");
  const [zoneOptions,setZoneOptions]=useState<{id:string;name:string;region:string;type:string}[]>([]);
  useEffect(()=>{
    if(target!=="renewal"||searchZone.trim().length<2)return;
    const abort=new AbortController();
    const timer=setTimeout(()=>{fetch("/api/redevelopment/market?q="+encodeURIComponent(searchZone),{signal:abort.signal})
      .then(r=>r.ok?r.json():[]).then(rows=>{if(!abort.signal.aborted)setZoneOptions(rows)})
      .catch(()=>{if(!abort.signal.aborted)setMessage("사업 검색에 실패했습니다.")});},300);
    return ()=>{clearTimeout(timer);abort.abort()};
  },[searchZone,target]);
  const [postForm, setPostForm] = useState({ kind: role === "realtor" ? "listing" : "coupon", title: "", body: "", region: "", apartmentId: "", renewalId:"", priceText: "", contactUrl: "", endsAt: "" });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(credentialKey);
      if (saved) setCredentials(JSON.parse(saved));
    } catch { /* Ignore malformed browser state. */ }
  }, [credentialKey]);

  useEffect(() => {
    if (!credentials) return;
    fetch(`/api/partners?id=${encodeURIComponent(credentials.id)}`, { headers: { "x-partner-secret": credentials.secret }, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (response.status === 401 || response.status === 404) {
          // 잘못된 ID·키가 저장되면 신청·불러오기 양식이 모두 숨어 버리므로, 지우고 처음 화면으로 돌린다.
          localStorage.removeItem(credentialKey);
          setCredentials(null); setPartnerData(null);
          setMessage("파트너 신청을 찾지 못했습니다. 일반 회원 ID·이용 키가 아니라, 파트너 신청 때 받은 신청 ID와 관리 비밀번호를 입력해 주세요. 신청한 적이 없다면 아래에서 새로 신청하세요.");
          return;
        }
        if (!response.ok) throw new Error(data.error || "파트너 정보를 불러오지 못했습니다.");
        setPartnerData(data);
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "파트너 정보를 불러오지 못했습니다."));
  }, [credentials, credentialKey]);

  function disconnect() {
    localStorage.removeItem(credentialKey);
    setCredentials(null); setPartnerData(null); setIssuedSecret(null);
    setMessage("이 브라우저에서 파트너 연결을 해제했습니다. 다른 신청 ID로 불러오거나 새로 신청할 수 있습니다.");
  }

  useEffect(() => {
    if (partnerData?.profile.status === "pending") setMessage("파트너 신청이 검수 대기 중입니다. 승인 전에는 프로필과 게시물이 공개되지 않습니다.");
    else if (partnerData?.profile.status === "approved" && partnerData.profile.membership_status !== "active") setMessage(partnerData.profile.membership_expires_at
      ? `유료 이용 기간이 ${String(partnerData.profile.membership_expires_at).slice(0, 10)}에 끝났습니다. 요금제 페이지에서 연장 결제를 신청하면 노출이 다시 열립니다.`
      : "프로필은 승인되었습니다. 요금제 페이지에서 이 파트너 ID와 관리 키로 결제를 신청하고, 운영자가 결제를 확인하면 게시와 노출이 열립니다.");
  }, [partnerData]);


  const verified = Boolean(partnerData?.profile.verified);
  const businessCategory = String(partnerData?.profile.category || user?.businessInfo?.category || "업종 미등록");

  async function submitApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/partners", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, role, publicContact }) });
      const data = await response.json();
      if (response.status === 409 && data.duplicate) {
        setMessage(data.error);
        document.getElementById("partner-reconnect")?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      if (!response.ok) throw new Error(data.error || "신청을 저장하지 못했습니다.");
      const saved = { id: data.id as string, secret: data.managementSecret as string };
      setIssuedSecret(saved);
      localStorage.setItem(credentialKey, JSON.stringify(saved)); setCredentials(saved);
      setMessage("신청을 접수했습니다. 관리용 비밀번호를 보관해 주세요. 관리자 검수 전에는 공개되지 않습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "신청을 저장하지 못했습니다."); }
    finally { setSaving(false); }
  }

  async function submitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!credentials) return; setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/partner-posts", { method: "POST", headers: { "Content-Type": "application/json", "x-partner-secret": credentials.secret }, body: JSON.stringify({ ...postForm, partnerId: credentials.id }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "콘텐츠를 저장하지 못했습니다.");
      setMessage(data.message); setPostForm((old) => ({ ...old, title: "", body: "", apartmentId: "", renewalId:"", priceText: "", contactUrl: "", endsAt: "" }));
      const refreshed = await fetch(`/api/partners?id=${encodeURIComponent(credentials.id)}`, { headers: { "x-partner-secret": credentials.secret }, cache: "no-store" });
      if (refreshed.ok) setPartnerData(await refreshed.json());
    } catch (error) { setMessage(error instanceof Error ? error.message : "콘텐츠를 저장하지 못했습니다."); }
    finally { setSaving(false); }
  }

  async function archivePost(postId: string) {
    if (!credentials) return;
    setSaving(true);
    try {
      const response = await fetch("/api/partner-posts", { method: "PATCH", headers: { "Content-Type": "application/json", "x-partner-secret": credentials.secret }, body: JSON.stringify({ partnerId: credentials.id, postId, status: "archived" }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "게시물을 중지하지 못했습니다.");
      const refreshed = await fetch(`/api/partners?id=${encodeURIComponent(credentials.id)}`, { headers: { "x-partner-secret": credentials.secret }, cache: "no-store" });
      if (refreshed.ok) setPartnerData(await refreshed.json());
    } catch (error) { setMessage(error instanceof Error ? error.message : "게시물을 중지하지 못했습니다."); }
    finally { setSaving(false); }
  }

  async function reconnect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const restored = { id: recovery.id.trim(), secret: recovery.secret.trim() };
    setMessage("파트너 신청을 확인하고 있습니다.");
    // 맞는 신청 ID·관리 비밀번호인지 먼저 확인하고, 맞을 때만 이 브라우저에 저장한다.
    const response = await fetch(`/api/partners?id=${encodeURIComponent(restored.id)}`, { headers: { "x-partner-secret": restored.secret }, cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      setMessage(response && (response.status === 401 || response.status === 404)
        ? "일치하는 파트너 신청이 없습니다. 요금제 구독 때 받은 회원 ID·이용 키가 아니라, 파트너 신청 때 받은 신청 ID와 관리 비밀번호를 넣어 주세요. 아직 신청하지 않았다면 아래 '파트너 프로필 신청'으로 먼저 신청하세요."
        : "파트너 신청을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      return;
    }
    localStorage.setItem(credentialKey, JSON.stringify(restored)); setCredentials(restored); setMessage("");
  }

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

        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-sm leading-6 text-blue-950"><strong>파트너 운영 안내</strong> · 프로필과 매물·쿠폰은 관리자 확인 후 공개됩니다. 자격·사업자 확인은 운영자가 직접 검수합니다. 승인 후 요금제 페이지에서 이 파트너 ID와 관리 키로 구독을 신청하고, 결제가 확인되면 이용 기간 동안 게시·노출이 열립니다.</div>

        <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-6 text-white shadow-lg sm:p-9">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <span className="inline-flex rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">{role === "realtor" ? "공인중개사 파트너" : `상권 파트너 · ${businessCategory || "업종 미등록"}`}</span>
              <h2 className="mt-4 text-2xl font-black sm:text-4xl">{String(partnerData?.profile.display_name || getPartnerName(user, role))}</h2>
              <p className="mt-2 text-sm text-slate-300">{String(partnerData?.profile.region || getPartnerAddress(user, role))}</p>
              <p className="mt-5 text-sm text-slate-300">반갑습니다, {String(partnerData?.profile.owner_name || user?.name || "파트너")}님. 파트너 운영 현황을 확인하세요.</p>
            </div>
            <div className="min-w-56 rounded-2xl border border-white/15 bg-white/10 p-5">
              <p className="text-xs font-semibold text-slate-300">요금 · 결제 확인 후 이용 기간 시작</p>
              <p className="mt-2 text-2xl font-black">월 ₩{plan.monthlyPrice.toLocaleString()}</p>
              <p className="mt-1 text-sm text-slate-300">연간 결제 시 월 ₩{plan.yearlyPricePerMonth.toLocaleString()}</p>
              <span className="mt-4 inline-flex rounded-full bg-amber-300/15 px-3 py-1 text-xs font-bold text-amber-200">{verified ? "운영자 확인" : String(partnerData?.profile.status || "파트너 신청 전")}</span>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard icon="🪪" label="파트너 심사" value={String(partnerData?.profile.status || "신청 전")} detail={verified ? "운영자가 자격을 확인했습니다" : "승인 전 공개·인증 배지는 표시되지 않습니다"} />
          <SummaryCard icon={role === "realtor" ? "🏘️" : "📌"} label={role === "realtor" ? "등록 매물" : "브랜드 게시물"} value={String(partnerData?.posts.filter((post) => post.status === "approved").length ?? 0)} detail="공개 승인된 게시물" />
          <SummaryCard icon="👀" label="최근 30일 조회" value={String(partnerData?.stats.views ?? 0)} detail="파트너 소개·혜택 노출 기록" />
          <SummaryCard icon="☎️" label="문의 클릭" value={String(partnerData?.stats.leads ?? 0)} detail="연락하기 버튼 클릭 기록" />
        </section>

        {credentials && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600"><span>연결된 파트너 신청 ID: <span className="font-mono">{credentials.id}</span></span><button type="button" onClick={disconnect} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700">연결 해제 · 다른 신청 불러오기</button></div>}
        {message && <p role="status" className="rounded-xl border border-blue-200 bg-white px-4 py-3 text-sm text-blue-900">{message}</p>}
        {issuedSecret && <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><strong>파트너 관리용 복구 정보</strong><p className="mt-1">브라우저를 바꾸거나 저장 정보를 지우면 필요합니다. 안전한 곳에 보관하세요.</p><p className="mt-2 break-all font-mono">신청 ID: {issuedSecret.id}</p><p className="break-all font-mono">관리 비밀번호: {issuedSecret.secret}</p><button type="button" onClick={() => void navigator.clipboard?.writeText(`신청 ID: ${issuedSecret.id}\n관리 비밀번호: ${issuedSecret.secret}`)} className="mt-2 rounded-lg bg-amber-200 px-3 py-1.5 text-xs font-bold">복구 정보 복사</button></div>}

        {!credentials && <form id="partner-reconnect" onSubmit={reconnect} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="font-bold">기존 파트너 신청 불러오기</p><p className="mt-1 text-xs text-slate-500">파트너 신청 때 받은 신청 ID와 관리 비밀번호를 넣으세요. 요금제 구독 신청 때 받은 회원 ID·이용 키와는 다릅니다.</p><div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input required placeholder="파트너 신청 ID" value={recovery.id} onChange={(e) => setRecovery({ ...recovery, id: e.target.value })} className="rounded-xl border px-3 py-2" /><input required type="password" placeholder="관리 비밀번호" value={recovery.secret} onChange={(e) => setRecovery({ ...recovery, secret: e.target.value })} className="rounded-xl border px-3 py-2" /><button className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">불러오기</button></div></form>}

        {!partnerData && !credentials && <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-xl font-black">파트너 프로필 신청</h2><p className="mt-1 text-sm text-slate-500">필수 정보를 제출하면 운영자가 확인합니다. 승인 후 공개 프로필과 게시 기능을 사용할 수 있습니다.</p>
          <form onSubmit={submitApplication} className="mt-5 grid gap-3 sm:grid-cols-2">
            <input required maxLength={120} placeholder={role === "realtor" ? "중개사무소명" : "사업장명"} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3" />
            <input required maxLength={80} placeholder="담당자명" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3" />
            <input required type="email" placeholder="업무 이메일" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3" />
            <input required type="tel" placeholder="연락처" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3" />
            <div className="space-y-2 sm:col-span-2">
              <p className="text-xs font-bold text-slate-500">{role === "realtor" ? "사무소 주소" : "사업장 주소"} <span className="font-normal">· 주소 일부를 입력하고 검색하면 목록에서 고를 수 있어요</span></p>
              <AddressSearchField
                roadAddress={addressParts.roadAddress}
                detail={addressParts.detail}
                onChange={({ roadAddress, detail, picked }) => {
                  setAddressParts({ roadAddress, detail });
                  setForm((prev) => ({ ...prev, address: joinAddress(roadAddress, detail), region: prev.region || picked?.area || prev.region }));
                }}
              />
            </div>
            <input required placeholder="활동 지역 (예: 서울 강남구 대치동)" value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3 sm:col-span-2" />
            {role === "realtor" ? <input required placeholder="중개사무소 등록번호" value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3" /> : <><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3"><option>학원/교육</option><option>식당/카페</option><option>병원/약국</option><option>생활/편의</option></select><input required placeholder="사업자등록번호" value={form.businessNumber} onChange={(e) => setForm({ ...form, businessNumber: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3" /></>}
            <textarea required maxLength={500} placeholder="사무소·사업장 소개" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="min-h-24 rounded-xl border border-slate-200 px-4 py-3 sm:col-span-2" />
            <label className="flex items-start gap-2 text-sm leading-5 text-slate-600 sm:col-span-2"><input type="checkbox" required checked={publicContact} onChange={(e) => setPublicContact(e.target.checked)} className="mt-1" />관리자 검수 후 연락처와 사업장 정보가 사이트에 공개되는 것에 동의합니다.</label>
            <button disabled={saving} className="rounded-xl bg-blue-600 px-5 py-3 font-bold text-white disabled:opacity-50 sm:col-span-2">{saving ? "접수 중…" : "검수 신청하기"}</button>
          </form>
        </section>}

        {partnerData?.profile.status === "approved" && <section className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={submitPost} className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-xl font-black">{role === "realtor" ? "매물 등록 요청" : "쿠폰·이벤트 등록"}</h2>
            <select value={postForm.kind} onChange={(e) => setPostForm({ ...postForm, kind: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3">{role === "realtor" ? <option value="listing">매물</option> : <><option value="coupon">쿠폰</option><option value="event">이벤트</option><option value="banner">신규 입주 단지 오픈 이벤트 배너</option></>}</select>
            <input required placeholder="제목" value={postForm.title} onChange={(e) => setPostForm({ ...postForm, title: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
            <textarea required placeholder="상세 설명" value={postForm.body} onChange={(e) => setPostForm({ ...postForm, body: e.target.value })} className="min-h-24 w-full rounded-xl border border-slate-200 px-4 py-3" />
            <input required placeholder="노출 지역" value={postForm.region} onChange={(e) => setPostForm({ ...postForm, region: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
            {role === "realtor" && <>
            <select aria-label="매물 대상" value={target} onChange={e=>{setTarget(e.target.value);setPostForm({...postForm,renewalId:"",apartmentId:""})}} className="w-full rounded-xl border border-slate-200 p-3">
             <option value="apartment">아파트 매물</option><option value="renewal">정비구역 매물</option>
            </select>
            {target==="renewal"?<>
            <input placeholder="사업명 또는 지역 검색 (두 글자 이상)" value={searchZone} onChange={e=>{setSearchZone(e.target.value);setZoneOptions([]);setPostForm({...postForm,renewalId:""})}} className="w-full rounded-xl border border-slate-200 p-3"/>
            <select required aria-label="정비사업 선택" value={postForm.renewalId} onChange={e=>setPostForm({...postForm,renewalId:e.target.value})} className="w-full rounded-xl border border-slate-200 p-3">
             <option value="">정비사업 선택</option>{zoneOptions.map(t=><option key={t.id} value={t.id}>{t.region} · {t.name} ({t.type})</option>)}
            </select></>:<input required placeholder="대상 아파트 ID (아파트 상세 URL에서 확인)" value={postForm.apartmentId} onChange={(e) => setPostForm({ ...postForm, apartmentId: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" />}<input placeholder="가격 표시" value={postForm.priceText} onChange={(e) => setPostForm({ ...postForm, priceText: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" /></>}
            {role === "business" && postForm.kind === "banner" && <>
            <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">최근 3년 안에 입주했거나 입주 예정인 단지의 상세페이지 상단에 배너가 걸립니다. 단지 상세 주소창의 ID(예: kapt-A1234)를 입력하고, 종료일은 60일 이내로 정해 주세요.</p>
            <input required placeholder="대상 신규 단지 ID" value={postForm.apartmentId} onChange={(e) => setPostForm({ ...postForm, apartmentId: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
            <label className="block text-xs text-slate-500">배너 종료일<input required type="date" value={postForm.endsAt} onChange={(e) => setPostForm({ ...postForm, endsAt: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900" /></label></>}
            <input placeholder="문의 링크 또는 전화 링크 (선택)" value={postForm.contactUrl} onChange={(e) => setPostForm({ ...postForm, contactUrl: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
            <button disabled={saving} className="rounded-xl bg-blue-600 px-5 py-3 font-bold text-white disabled:opacity-50">검수 요청</button>
          </form>
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><h2 className="text-xl font-black">게시물·검수 현황</h2><div className="mt-4 space-y-3">{partnerData.posts.length ? partnerData.posts.map((post) => <article key={String(post.id)} className="rounded-xl border border-slate-200 p-4"><div className="flex justify-between gap-3"><strong>{String(post.title)}</strong><span className="text-xs font-bold text-slate-500">{String(post.status)}</span></div><p className="mt-1 text-sm text-slate-500">{String(post.kind)} · {String(post.region)}</p>{post.status === "approved" && <button type="button" disabled={saving} onClick={() => void archivePost(String(post.id))} className="mt-3 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700">노출 중지</button>}</article>) : <p className="text-sm text-slate-500">등록된 게시물이 없습니다.</p>}</div></section>
        </section>}

        {credentials && partnerData?.profile.status === "approved" && <PartnerTools role={role} credentials={credentials} profile={partnerData.profile} live={Boolean(partnerData.live)} />}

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
                <ProfileRow label="대표자" value={String(partnerData?.profile.owner_name || user?.name || "미등록")} />
                <ProfileRow label={role === "realtor" ? "중개사무소" : "사업장"} value={String(partnerData?.profile.display_name || getPartnerName(user, role))} />
                <ProfileRow label={role === "realtor" ? "영업 지역" : "사업장 주소"} value={String(partnerData?.profile.region || getPartnerAddress(user, role))} />
                <ProfileRow label="인증 상태" value={verified ? "확인됨" : "확인 전"} />
                {role === "realtor" && <ProfileRow label="중개등록번호" value={String(partnerData?.profile.license_number || user?.realtorInfo?.licenseNumber || "미등록")} />}
                {role === "business" && <ProfileRow label="업종" value={businessCategory || "미등록"} />}
              </dl>
              <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">운영자 확인 배지는 외부 기관 인증 API가 아니라 제출 서류를 확인한 수동 검수 결과입니다.</p>
            </section>
            <section className="rounded-3xl border border-blue-100 bg-blue-50 p-5 sm:p-6">
              <h2 className="font-black text-blue-950">공개 페이지</h2>
              <p className="mt-2 text-sm leading-6 text-blue-900">{role === "realtor" ? "승인된 단지별 매물은 해당 아파트 상세분석에서 확인할 수 있습니다." : "승인된 사업장과 쿠폰·이벤트가 로컬 파트너 목록에 표시됩니다."}</p>
              <Link href={role === "realtor" ? config.profilePath : "/local-partners"} className="mt-4 inline-flex text-sm font-bold text-blue-700">{role === "realtor" ? "아파트 정보 둘러보기" : "공개 로컬 파트너 보기"} →</Link>
            </section>
          </aside>
        </section>

        <footer className="flex flex-wrap justify-between gap-3 px-1 text-xs text-slate-400"><span>결제·자동 자격 검증은 아직 연결되지 않았습니다. 등록 콘텐츠는 관리자 승인 후 공개됩니다.</span><Link href="/terms" className="underline">서비스 이용 안내</Link></footer>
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
