"use client";

import ListingRegisterFill from "@/components/ListingRegisterFill";
import { manwonText } from "@/lib/aptSummaryTypes";
import { listingSpecLabel, type ListingDetail } from "@/lib/partnerListing";
import { checkoutEnabled } from "@/lib/tossCheckout";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PRICING_PLANS, UserProfile } from "@/types/auth";
import PartnerTools from "@/components/PartnerTools";
import MembershipApplyModal from "@/components/MembershipApplyModal";
import { useMembership } from "@/lib/membershipClient";
import { ApartmentPicker, PhotoUploader, RegionSelect } from "@/components/PartnerFormPickers";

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
  const [login, setLogin] = useState({ email: "", password: "" });
  const [loggingIn, setLoggingIn] = useState(false);
  // 비밀번호 없이 접수된 예전 신청이면 고객센터 대신 바로 다시 신청하게 안내한다
  const [legacyEmail, setLegacyEmail] = useState("");
  const [signupOpen, setSignupOpen] = useState(false);
  const [newPassword, setNewPassword] = useState({ value: "", confirm: "" });
  const [saving, setSaving] = useState(false);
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
  const [photos, setPhotos] = useState<string[]>([]);
  const [pickedApt, setPickedApt] = useState<{ id: string; name: string; region: string; district: string } | null>(null);
  const emptyListing = { deal: "매매", price: "", rent: "", area_m2: "", type_label: "", dong: "", floor: "" };
  const [listingForm, setListingForm] = useState(emptyListing);
  const [postForm, setPostForm] = useState({ kind: role === "realtor" ? "listing" : "coupon", title: "", body: "", region: "", apartmentId: "", renewalId:"", priceText: "", contactUrl: "", endsAt: "" });

  // 수정 중인 게시물 (없으면 새로 등록)
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [postFilter, setPostFilter] = useState("");
  // 가게 회원은 등록 양식을 '새로 등록'을 누를 때만 펼친다 (목록과 질문이 먼저 보이게)
  const [formOpen, setFormOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  // 결제를 받고 있는지: 받지 않는 동안에는 입금·결제 안내 대신 '운영자가 이용을 열어 준다'고 알린다
  const [payOpen, setPayOpen] = useState(false);
  useEffect(() => { void checkoutEnabled().then(setPayOpen); }, []);

  const { member } = useMembership();
  // 로그인한 계정의 중개사·로컬 멤버십(관리자 무료 부여 포함)으로 파트너 센터에 바로 들어온다
  const [accountPlan, setAccountPlan] = useState<{ period_end: string | null; name: string; email: string; test: boolean } | null>(null);
  const [profileForm, setProfileForm] = useState({ displayName: "", ownerName: "", email: "", phone: "", region: "", address: "", category: "", licenseNumber: "", businessNumber: "", tagline: "" });
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    let saved: { id: string; secret: string } | null = null;
    try {
      const raw = localStorage.getItem(credentialKey);
      if (raw) saved = JSON.parse(raw);
    } catch { /* Ignore malformed browser state. */ }
    let alive = true;
    const known = saved;
    Promise.resolve()
      .then(() => {
        if (known) { if (alive) setCredentials(known); return null; }
        return fetch("/api/partners/account", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ action: "connect", role }) }).then((r) => r.json());
      })
      .then((data) => {
        if (!alive || !data) return;
        if (data.connected && data.id && data.secret) {
          const next = { id: data.id, secret: data.secret };
          localStorage.setItem(credentialKey, JSON.stringify(next));
          setCredentials(next);
        } else if (data.reason === "needs_profile") {
          setAccountPlan({ period_end: data.membership?.period_end ?? null, name: data.account?.name || "", email: data.account?.email || "", test: Boolean(data.test) });
          setProfileForm((f) => ({ ...f, ownerName: f.ownerName || data.account?.name || "", email: f.email || data.account?.email || "" }));
        }
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [credentialKey, role]);

  async function registerProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRegistering(true); setMessage("");
    try {
      const response = await fetch("/api/partners/account", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ action: "register", role, partner: profileForm }) });
      const data = await response.json();
      if (!response.ok || !data.connected) throw new Error(data.error || "정보를 저장하지 못했습니다.");
      const next = { id: data.id, secret: data.secret };
      localStorage.setItem(credentialKey, JSON.stringify(next));
      setAccountPlan(null);
      setCredentials(next);
      setMessage("등록했습니다. 운영자 검수(승인) 뒤 프로필과 매물이 공개됩니다.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "정보를 저장하지 못했습니다."); }
    finally { setRegistering(false); }
  }

  useEffect(() => {
    if (!credentials) return;
    fetch(`/api/partners?id=${encodeURIComponent(credentials.id)}`, { headers: { "x-partner-secret": credentials.secret }, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (response.status === 401 || response.status === 404) {
          // 잘못된 ID·키가 저장되면 신청·불러오기 양식이 모두 숨어 버리므로, 지우고 처음 화면으로 돌린다.
          localStorage.removeItem(credentialKey);
          setCredentials(null); setPartnerData(null);
          setMessage("로그인이 만료됐습니다. 신청 때 쓴 이메일과 비밀번호로 다시 로그인해 주세요.");
          return;
        }
        if (!response.ok) throw new Error(data.error || "파트너 정보를 불러오지 못했습니다.");
        setPartnerData(data);
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "파트너 정보를 불러오지 못했습니다."));
  }, [credentials, credentialKey]);

  function disconnect() {
    localStorage.removeItem(credentialKey);
    setCredentials(null); setPartnerData(null);
    setMessage("로그아웃했습니다.");
  }



  const verified = Boolean(partnerData?.profile.verified);
  const formShown = role === "realtor" || formOpen || Boolean(editing);
  const businessCategory = String(partnerData?.profile.category || user?.businessInfo?.category || "업종 미등록");



  function resetPostForm() {
    setEditing(null); setPickedApt(null); setPhotos([]); setListingForm(emptyListing); setSearchZone(""); setZoneOptions([]);
    setPostForm((old) => ({ ...old, title: "", body: "", apartmentId: "", renewalId: "", priceText: "", contactUrl: "", endsAt: "" }));
  }

  function showForm() {
    setFormOpen(true);
    window.setTimeout(() => document.getElementById("post-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  function openNewPost() {
    // 노출 지역은 가게가 있는 시·군·구로 미리 골라 둔다
    const [sido = "", city = "", gu = ""] = String(partnerData?.profile.region || "").split(" ");
    const near = [sido, city, /시$/.test(city) && /구$/.test(gu) ? gu : ""].filter(Boolean).join(" ");
    setMessage("");
    setPostForm((old) => ({ ...old, kind: "coupon", region: near }));
    showForm();
  }

  function startEdit(post: Record<string, unknown>) {
    const text = (key: string) => String(post[key] ?? "");
    const detail = post.listing as ListingDetail | null | undefined;
    const name = text("target_name") || text("title");
    setEditing({ id: text("id"), title: text("title") });
    setTarget(post.renewal_id ? "renewal" : "apartment");
    setSearchZone("");
    setZoneOptions(post.renewal_id ? [{ id: text("renewal_id"), name, region: text("region"), type: "선택한 사업" }] : []);
    setPickedApt(post.apartment_id ? { id: text("apartment_id"), name, region: text("region"), district: "" } : null);
    setPhotos(Array.isArray(post.photos) ? post.photos as string[] : []);
    setListingForm(detail ? { deal: detail.deal, price: String(detail.price), rent: String(detail.rent ?? ""), area_m2: String(detail.area_m2 ?? ""), type_label: detail.type_label ?? "", dong: detail.dong ?? "", floor: detail.floor ?? "" } : emptyListing);
    setPostForm({ kind: text("kind"), title: text("title"), body: text("body"), region: text("region"), apartmentId: text("apartment_id"), renewalId: text("renewal_id"), priceText: text("price_text"), contactUrl: text("contact_url"), endsAt: post.ends_at ? new Date(Date.parse(text("ends_at")) + 9 * 3600_000).toISOString().slice(0, 10) : "" });
    setMessage("");
    showForm();
  }

  async function submitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!credentials) return;
    const needsApartment = (role === "realtor" && target === "apartment") || (role === "business" && postForm.kind === "banner");
    if (!postForm.region) { setMessage("노출 지역(시·도)을 골라 주세요."); return; }
    if (needsApartment && !postForm.apartmentId) { setMessage("대상 아파트 단지를 검색해서 골라 주세요."); return; }
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/partner-posts", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json", "x-partner-secret": credentials.secret }, body: JSON.stringify({ ...postForm, photos, partnerId: credentials.id, ...(editing ? { action: "edit", postId: editing.id } : {}), ...(role === "realtor" && target === "apartment" ? { listing: listingForm } : {}) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "콘텐츠를 저장하지 못했습니다.");
      setMessage(data.message); resetPostForm(); setFormOpen(false);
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

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoggingIn(true); setMessage("");
    try {
      const response = await fetch("/api/partners/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: login.email, password: login.password, role }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setLegacyEmail(data.reapply ? login.email.trim() : ""); throw new Error(data.error || "로그인하지 못했습니다."); }
      setLegacyEmail("");
      const saved = { id: data.id as string, secret: data.secret as string };
      localStorage.setItem(credentialKey, JSON.stringify(saved)); setCredentials(saved);
      setLogin({ email: "", password: "" });
    } catch (error) { setMessage(error instanceof Error ? error.message : "로그인하지 못했습니다."); }
    finally { setLoggingIn(false); }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!credentials) return;
    if (newPassword.value !== newPassword.confirm) { setMessage("비밀번호 확인이 일치하지 않습니다."); return; }
    const response = await fetch("/api/partners", { method: "PATCH", headers: { "Content-Type": "application/json", "x-partner-secret": credentials.secret }, body: JSON.stringify({ partnerId: credentials.id, newPassword: newPassword.value }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setMessage(data.error || "비밀번호를 저장하지 못했습니다."); return; }
    setPartnerData((prev) => (prev ? { ...prev, profile: data.profile } : prev));
    setNewPassword({ value: "", confirm: "" });
    setMessage(`비밀번호를 정했습니다. 이제 다른 기기에서도 ${String(data.profile.email)}과 이 비밀번호로 로그인할 수 있습니다.`);
  }

  const planActive = Boolean(accountPlan) || Boolean(member && member.plan === role && (member.status === "active" || member.status === "grace"));
  const planEnd = member && member.plan === role ? member.period_end : accountPlan?.period_end;
  const planFree = Boolean(member && member.plan === role && member.payments.length > 0 && member.payments.every((p) => p.amount === 0));
  const status = String(partnerData?.profile.status || "");
  const membershipActive = partnerData?.profile.membership_status === "active";
  const statusLabel = ({ pending: "검수 대기", approved: "승인 완료", rejected: "반려", suspended: "이용 정지" } as Record<string, string>)[status] || (accountPlan ? "정보 등록 전" : "신청 전");

  const postExtras = <>
            <input placeholder="문의 링크 또는 전화 링크 (선택)" value={postForm.contactUrl} onChange={(e) => setPostForm({ ...postForm, contactUrl: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
            {credentials && <PhotoUploader partnerId={credentials.id} secret={credentials.secret} photos={photos} onChange={setPhotos} />}
  </>;

  return (
    <main className="press-scope min-h-screen bg-[#f4f7fb] px-4 py-6 text-slate-900 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-xl font-black text-white">F</Link>
            <div><p className="text-xs font-bold uppercase tracking-widest text-blue-600">{config.eyebrow}</p><h1 className="mt-1 text-2xl font-black sm:text-3xl">{config.title}</h1></div>
          </div>
          {!partnerData?.live && <Link href="/pricing" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700">요금제 안내</Link>}
        </header>

        {!partnerData?.live && <div className="rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-sm leading-6 text-blue-950"><strong>이용 순서</strong> · {payOpen ? "① 파트너 가입 (가입 정보 + 요금제를 한 번에, 이메일이 로그인 아이디) → ② 결제 → ③ 운영자 검수 → ④ 게시·노출 시작." : "① 파트너 가입 (이메일이 로그인 아이디) → ② 운영자 자격 검수 → ③ 이용 시작 → ④ 게시·노출 시작."} 진행 상황은 이 화면에 로그인하면 언제든 볼 수 있어요.</div>}

        <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-5 text-white shadow-lg sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 sm:gap-6">
            <div className="w-full min-w-0 sm:w-auto">
              <span className="inline-flex rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">{role === "realtor" ? "공인중개사 파트너" : `상권 파트너 · ${businessCategory || "업종 미등록"}`}</span>
              <h2 className="mt-3 break-keep text-2xl font-black sm:text-3xl">{String(partnerData?.profile.display_name || getPartnerName(user, role))}</h2>
              {/* 사무소·사업장 정보: 예전 오른쪽 카드 내용을 소개 카드 안으로 */}
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm lg:grid-cols-4">
                {[
                  ["대표자", String(partnerData?.profile.owner_name || user?.name || "미등록")],
                  [role === "realtor" ? "영업 지역" : "사업장 주소", String(partnerData?.profile.region || getPartnerAddress(user, role))],
                  role === "realtor"
                    ? ["중개등록번호", String(partnerData?.profile.license_number || user?.realtorInfo?.licenseNumber || "미등록")]
                    : ["업종", businessCategory || "미등록"],
                  ["인증 상태", verified ? "✓ 운영자 확인됨" : "확인 전"],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0 border-l-2 border-white/15 pl-3">
                    <dt className="text-[11px] font-bold tracking-wide text-slate-400">{label}</dt>
                    <dd className={`mt-0.5 break-words text-[13px] font-bold leading-snug sm:text-sm ${label === "인증 상태" && verified ? "text-emerald-300" : "text-white"}`}>{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs"><Link href={role === "realtor" ? config.profilePath : "/local-partners"} className="font-bold text-blue-300 underline-offset-2 hover:underline">{role === "realtor" ? "공개 매물은 아파트 상세에서 보기" : "공개 로컬 파트너 보기"} →</Link></p>
            </div>
            <div className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 sm:block sm:w-auto sm:min-w-56 sm:p-5"><div>
              {planActive ? <>
                <p className="text-xs font-semibold text-slate-300">{role === "realtor" ? "공인중개사" : "학원·식당"} 회원 이용 중</p>
                <p className="mt-0.5 text-lg font-black sm:text-2xl">~ {String(planEnd || "").slice(0, 10).replaceAll("-", ".")}</p>
                <p className="mt-0.5 text-xs text-slate-300">{planFree ? "관리자 무료 제공 기간" : "결제 확인된 이용 기간"}</p>
              </> : membershipActive ? <><p className="text-xs font-semibold text-slate-300">이용 상태</p><p className="mt-0.5 text-lg font-black sm:text-2xl">이용 중</p></> : <>
              <p className="text-xs font-semibold text-slate-300">{payOpen ? "요금 · 결제 확인 후 이용 기간 시작" : "요금 안내 · 지금은 결제를 받지 않아요"}</p>
              <p className="mt-0.5 text-lg font-black sm:text-2xl">월 ₩{plan.monthlyPrice.toLocaleString()}</p>
              <p className="mt-0.5 text-xs text-slate-300">연간 결제 시 월 ₩{plan.yearlyPricePerMonth.toLocaleString()}</p>
              </>}</div>
              <span className="inline-flex shrink-0 rounded-full sm:mt-3 bg-amber-300/15 px-3 py-1 text-xs font-bold text-amber-200">{statusLabel}{verified ? " · 인증 배지" : ""}</span>
            </div>
          </div>
        </section>

        <dl className={`grid ${role === "business" ? "grid-cols-4" : "grid-cols-3"} divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-white py-3 text-center shadow-sm`}>
          {([
            [role === "realtor" ? "노출 중 매물" : "노출 중", partnerData?.posts.filter((post) => post.status === "approved").length ?? 0],
            ["30일 조회", partnerData?.stats.views ?? 0],
            ["30일 문의", partnerData?.stats.leads ?? 0],
            ...(role === "business" ? [["새 질문", unread]] : []),
          ] as [string, number][]).map(([label, value]) => (
            <div key={label} className="px-1"><dt className="whitespace-nowrap text-xs font-bold text-slate-500">{label}</dt><dd className="mt-0.5 text-xl font-black">{label === "새 질문" && unread > 0 ? <a href="#partner-tools" className="text-rose-600 underline underline-offset-4">{unread}</a> : Number(value).toLocaleString()}</dd></div>
          ))}
        </dl>

        {credentials && <div data-flat className="flex items-center justify-between gap-3 px-1 text-xs text-slate-500"><span className="min-w-0 truncate"><strong className="text-slate-700">{String(partnerData?.profile.email || "파트너")}</strong> 로그인 중</span><button type="button" onClick={disconnect} className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700">로그아웃</button></div>}

        {partnerData && <StatusPanel payOpen={payOpen} note={partnerData.profile.review_note ? String(partnerData.profile.review_note) : ""} status={status} membershipActive={membershipActive} verified={verified} expiresAt={partnerData.profile.membership_expires_at ? String(partnerData.profile.membership_expires_at) : null} reviewedAt={partnerData.profile.reviewed_at ? String(partnerData.profile.reviewed_at) : null} />}

        {partnerData && partnerData.profile.has_login_password === false && <form onSubmit={savePassword} className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-bold">로그인 비밀번호를 정해 주세요</p><p className="mt-1">이 신청은 비밀번호 없이 접수됐습니다. 지금 정해 두면 다른 기기에서도 <strong>{String(partnerData.profile.email)}</strong>과 비밀번호로 로그인할 수 있어요. (8자 이상, 영문·숫자 포함)</p><div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input required type="password" autoComplete="new-password" minLength={8} placeholder="새 비밀번호" value={newPassword.value} onChange={(e) => setNewPassword({ ...newPassword, value: e.target.value })} className="rounded-xl border border-amber-300 bg-white px-3 py-2" /><input required type="password" autoComplete="new-password" placeholder="비밀번호 확인" value={newPassword.confirm} onChange={(e) => setNewPassword({ ...newPassword, confirm: e.target.value })} className="rounded-xl border border-amber-300 bg-white px-3 py-2" /><button className="rounded-xl bg-amber-500 px-4 py-2 font-bold text-white">저장</button></div></form>}
        {message && !legacyEmail && partnerData?.profile.status !== "approved" && <p role="status" className="rounded-xl border border-blue-200 bg-white px-4 py-3 text-sm text-blue-900">{message}</p>}
        {legacyEmail && !credentials && <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-black">로그인하지 못했습니다</p>
          <p className="mt-1 leading-6">이메일 또는 비밀번호를 다시 확인해 주세요. <strong>비밀번호를 정하기 전에 접수된 예전 신청</strong>이었다면 같은 이메일로 다시 신청할 수 있어요. 새 신청은 운영자가 본인 여부를 확인한 뒤 승인하며, 그때 예전 신청의 이용 기간도 함께 옮겨집니다.</p>
          <button type="button" onClick={() => { setLegacyEmail(""); setSignupOpen(true); }} className="mt-3 rounded-xl bg-amber-500 px-4 py-2.5 font-black text-white transition active:scale-95">예전 신청이었다면 · 다시 신청하기</button>
        </div>}

        {accountPlan && !credentials && <form onSubmit={registerProfile} className="rounded-3xl border-2 border-violet-200 bg-white p-5 shadow-sm sm:p-7">
          <p className="inline-flex rounded-full bg-violet-100 px-3 py-1 text-xs font-black text-violet-800">✅ {role === "realtor" ? "공인중개사" : "학원·식당"} 회원 이용 중{accountPlan.period_end ? ` · ~${accountPlan.period_end.slice(0, 10).replaceAll("-", ".")}` : ""}</p>
          <h2 className="mt-3 text-xl font-black">{role === "realtor" ? "중개사무소" : "사업장"} 정보만 등록하면 바로 시작해요</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">요금제는 이미 열려 있어 결제·비밀번호 없이 지금 로그인한 계정으로 파트너 센터를 씁니다. 운영자가 {role === "realtor" ? "등록번호" : "사업자 정보"}를 확인(승인)하면 프로필과 {role === "realtor" ? "매물" : "쿠폰·이벤트"}이 공개됩니다.</p>
          {accountPlan.test && <button type="button" onClick={() => setProfileForm((f) => ({
            ...f, displayName: role === "realtor" ? "테스트 공인중개사사무소" : "테스트 상점", ownerName: f.ownerName || "테스트", email: f.email || "test@example.com", phone: "010-0000-0000", region: "서울 송파구 잠실동",
            category: role === "business" ? "식당/카페" : "", licenseNumber: role === "realtor" ? "00000-0000-00000" : "", businessNumber: role === "business" ? "000-00-00000" : "", tagline: "등록 과정을 확인하는 테스트입니다.",
          }))} className="mt-4 rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-bold text-violet-800">예시 정보 채우기</button>}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {([
              ["displayName", role === "realtor" ? "중개사무소명" : "사업장명", true],
              ["ownerName", "담당자명", true],
              ["email", "업무 이메일", true],
              ["phone", "연락처", true],
              ["region", "활동 지역 (예: 서울 송파구 잠실동)", true],
              ["address", "사무소·사업장 주소 (선택)", false],
              ...(role === "realtor" ? [["licenseNumber", "중개사무소 등록번호", true]] : [["businessNumber", "사업자등록번호", true], ["category", "업종 (예: 한식, 수학학원)", false]]),
            ] as [keyof typeof profileForm, string, boolean][]).map(([key, label, required]) => (
              <input key={key} required={required} type={key === "email" ? "email" : "text"} placeholder={label} aria-label={label} value={profileForm[key]} onChange={(e) => setProfileForm({ ...profileForm, [key]: e.target.value })} className="rounded-xl border border-slate-200 px-4 py-3" />
            ))}
          </div>
          <textarea required placeholder="소개 (예: 잠실 엘스·리센츠 전문, 20년 경력)" aria-label="소개" value={profileForm.tagline} onChange={(e) => setProfileForm({ ...profileForm, tagline: e.target.value })} className="mt-3 min-h-20 w-full rounded-xl border border-slate-200 px-4 py-3" />
          <p className="mt-2 text-xs text-slate-500">등록하면 검수 후 연락처·사업장 정보가 공개되는 데 동의하는 것으로 봅니다.</p>
          <button disabled={registering} className="mt-4 w-full rounded-xl bg-violet-600 px-5 py-3.5 font-black text-white transition active:scale-[0.99] disabled:opacity-50">{registering ? "저장 중…" : "정보 등록하고 파트너 센터 시작"}</button>
        </form>}

        {!credentials && !accountPlan && <form id="partner-login" onSubmit={signIn} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="font-bold">이미 신청했다면 · 파트너 로그인</p><p className="mt-1 text-xs text-slate-500">파트너 신청 때 입력한 <strong>업무 이메일</strong>과 <strong>직접 정한 비밀번호</strong>로 로그인하면 검수 결과와 이용 상태를 볼 수 있어요.</p><div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input required type="email" autoComplete="username" placeholder="업무 이메일" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} className="rounded-xl border px-3 py-2" /><input required type="password" autoComplete="current-password" placeholder="비밀번호" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} className="rounded-xl border px-3 py-2" /><button disabled={loggingIn} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{loggingIn ? "확인 중…" : "로그인"}</button></div></form>}

        {!partnerData && !credentials && !accountPlan && <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-xl font-black">처음이라면 · 파트너 가입</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">{payOpen ? "요금제 결제 신청과 " : ""}{role === "realtor" ? "중개사무소" : "사업장"} {payOpen ? "자격 검수를 한 번에 접수해요." : "자격 검수를 접수해요. 지금은 결제 없이 신청할 수 있어요."} 업무 이메일과 직접 정한 비밀번호가 이 파트너 센터의 로그인 정보가 됩니다.</p>
          <ol className="mt-4 grid gap-2 text-sm sm:grid-cols-4">
            {(payOpen ? ["가입 정보 입력 + 요금제 선택", "결제", "운영자 검수", "프로필·게시물 노출 시작"] : ["가입 정보 입력", "운영자 자격 검수", "이용 시작", "프로필·게시물 노출 시작"]).map((label, index) => <li key={label} className="rounded-xl bg-slate-50 px-3 py-2.5 font-bold text-slate-700"><span className="mr-1 text-blue-600">{index + 1}</span>{label}</li>)}
          </ol>
          <button type="button" onClick={() => setSignupOpen(true)} className="mt-5 w-full rounded-xl bg-blue-600 px-5 py-3.5 font-black text-white shadow-[0_4px_0_0_#1d4ed8] transition active:translate-y-1 active:shadow-none">{role === "realtor" ? "공인중개사" : "로컬 비즈니스"} 파트너 가입하기{payOpen ? ` · 월 ₩${plan.monthlyPrice.toLocaleString()}부터` : ""}</button>
        </section>}
        {signupOpen && <MembershipApplyModal plan={role} cycle="yearly" open onClose={() => {
          setSignupOpen(false);
          try { const saved = localStorage.getItem(credentialKey); if (saved) setCredentials(JSON.parse(saved)); } catch { /* 저장된 값이 없으면 그대로 */ }
        }} />}

        {partnerData?.profile.status === "approved" && <section className={`grid grid-cols-1 gap-6 ${formShown ? "lg:grid-cols-2" : ""}`}>
          {formShown && <form id="post-form" data-flat={role === "business" ? true : undefined} onSubmit={submitPost} className="scroll-mt-6 space-y-3 self-start rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-xl font-black">{editing ? `${role === "realtor" ? "매물" : "게시물"} 수정` : role === "realtor" ? "매물 등록 요청" : "새로 등록"}{role === "business" && !editing && <button type="button" onClick={() => setFormOpen(false)} className="float-right rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600">닫기</button>}</h2>
            {editing && <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900"><span className="min-w-0">&lsquo;{editing.title}&rsquo; 수정 중 · 저장하면 검수가 끝날 때까지 노출이 멈춰요.</span><button type="button" onClick={() => { resetPostForm(); setFormOpen(false); }} className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-bold">취소</button></div>}
            {!partnerData.live && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">아직 이용이 시작되지 않아 등록할 수 없어요. 이용이 열리면 바로 등록할 수 있습니다.</p>}
            {role === "business" && <div data-flat role="group" aria-label="게시물 유형" className="grid grid-cols-3 gap-2">
              {([["coupon", "쿠폰"], ["event", "이벤트"], ["banner", "오픈 배너"]] as const).map(([kind, label]) => <button key={kind} type="button" disabled={Boolean(editing)} aria-pressed={postForm.kind === kind} onClick={() => setPostForm({ ...postForm, kind })} className={`rounded-xl border py-2.5 text-sm font-bold disabled:opacity-60 ${postForm.kind === kind ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>{label}</button>)}
            </div>}
            <input required placeholder="제목" value={postForm.title} onChange={(e) => setPostForm({ ...postForm, title: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
            <textarea required placeholder="상세 설명" value={postForm.body} onChange={(e) => setPostForm({ ...postForm, body: e.target.value })} className="min-h-24 w-full rounded-xl border border-slate-200 px-4 py-3" />
            <RegionSelect value={postForm.region} onChange={(region) => { setPostForm({ ...postForm, region }); if (pickedApt && !pickedApt.region.replace(/\s+/g, "").startsWith(region.replace(/\s+/g, ""))) { setPickedApt(null); setPostForm({ ...postForm, region, apartmentId: "" }); } }} />
            {role === "realtor" && <>
            <select aria-label="매물 대상" value={target} onChange={e=>{setTarget(e.target.value);setPostForm({...postForm,renewalId:"",apartmentId:""})}} className="w-full rounded-xl border border-slate-200 p-3">
             <option value="apartment">아파트 매물</option><option value="renewal">정비구역 매물</option>
            </select>
            {target==="renewal"?<>
            <input placeholder="사업명 또는 지역 검색 (두 글자 이상)" value={searchZone} onChange={e=>{setSearchZone(e.target.value);setZoneOptions([]);setPostForm({...postForm,renewalId:""})}} className="w-full rounded-xl border border-slate-200 p-3"/>
            <select required aria-label="정비사업 선택" value={postForm.renewalId} onChange={e=>setPostForm({...postForm,renewalId:e.target.value})} className="w-full rounded-xl border border-slate-200 p-3">
             <option value="">정비사업 선택</option>{zoneOptions.map(t=><option key={t.id} value={t.id}>{t.region} · {t.name} ({t.type})</option>)}
            </select></>:<><ApartmentPicker region={postForm.region} value={pickedApt} onPick={(apt) => { setPickedApt(apt); setPostForm({ ...postForm, apartmentId: apt?.id || "", region: postForm.region || (apt ? apt.region : "") }); }} />
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-xs font-bold text-slate-500">단지 상세의 &apos;이 단지 매물&apos; 카드에 이대로 표시됩니다</p>
              <div className="grid grid-cols-3 gap-2">{(["매매", "전세", "월세"] as const).map((deal) => <button key={deal} type="button" onClick={() => setListingForm({ ...listingForm, deal })} className={`rounded-xl py-2.5 text-sm font-bold ${listingForm.deal === deal ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>{deal}</button>)}</div>
              <div className={`grid gap-2 ${listingForm.deal === "월세" ? "grid-cols-2" : "grid-cols-1"}`}>
                <label className="text-xs text-slate-500">{listingForm.deal === "매매" ? "매매가" : listingForm.deal === "전세" ? "전세가" : "보증금"} (만원)<input required inputMode="numeric" placeholder="예: 105000" value={listingForm.price} onChange={(e) => setListingForm({ ...listingForm, price: e.target.value.replace(/[^\d]/g, "") })} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900" />{Number(listingForm.price) > 0 && <span className="mt-1 block font-bold text-blue-700">{manwonText(Number(listingForm.price))}</span>}</label>
                {listingForm.deal === "월세" && <label className="text-xs text-slate-500">월세 (만원)<input required inputMode="numeric" placeholder="예: 100" value={listingForm.rent} onChange={(e) => setListingForm({ ...listingForm, rent: e.target.value.replace(/[^\d]/g, "") })} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900" /></label>}
              </div>
              {pickedApt && partnerData.live && <ListingRegisterFill key={pickedApt.id} aptId={pickedApt.id} onFill={(v) => setListingForm((old) => ({ ...old, ...v }))} onDescribe={(info) => setPostForm((old) => ({ ...old, body: old.body.trim() ? `${old.body.trimEnd()}\n\n${info}` : info }))} />}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <input inputMode="decimal" placeholder="전용 ㎡ (예: 84)" value={listingForm.area_m2} onChange={(e) => setListingForm({ ...listingForm, area_m2: e.target.value.replace(/[^\d.]/g, "") })} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" />
                <input placeholder="타입 (예: 111A)" value={listingForm.type_label} onChange={(e) => setListingForm({ ...listingForm, type_label: e.target.value })} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" />
                <input placeholder="동 (예: 7409)" value={listingForm.dong} onChange={(e) => setListingForm({ ...listingForm, dong: e.target.value })} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" />
                <input placeholder="층 (예: 10)" value={listingForm.floor} onChange={(e) => setListingForm({ ...listingForm, floor: e.target.value })} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" />
              </div>
            </div></>}{target === "renewal" && <input placeholder="가격 표시" value={postForm.priceText} onChange={(e) => setPostForm({ ...postForm, priceText: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3" />}</>}
            {role === "business" && postForm.kind === "banner" && <>
            <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">최근 3년 안에 입주했거나 입주 예정인 단지의 상세페이지 상단에 배너가 걸립니다. 아래에서 단지 이름으로 검색해 고르고, 종료일은 60일 이내로 정해 주세요.</p>
            <ApartmentPicker region={postForm.region} value={pickedApt} placeholder="신규 입주 단지 이름 검색" hint="고른 단지의 상세 페이지 위쪽에 배너가 걸립니다." onPick={(apt) => { setPickedApt(apt); setPostForm({ ...postForm, apartmentId: apt?.id || "", region: postForm.region || (apt ? apt.region : "") }); }} />
            <label className="block text-xs text-slate-500">배너 종료일<input required type="date" value={postForm.endsAt} onChange={(e) => setPostForm({ ...postForm, endsAt: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900" /></label></>}
            {role === "realtor" ? postExtras : <details key={editing?.id || "new"} open={Boolean(editing && (photos.length || postForm.contactUrl))} className="rounded-xl border border-slate-200 px-4 py-3">
              <summary className="cursor-pointer text-sm font-bold text-slate-600">사진·문의 링크 넣기 (선택){photos.length ? ` · 사진 ${photos.length}장` : ""}</summary>
              <div className="mt-3 space-y-3">{postExtras}</div>
            </details>}
            {message && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{message}</p>}
            <button disabled={saving || !partnerData.live} className="rounded-xl bg-blue-600 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? "저장 중…" : editing ? "수정하고 검수 요청" : "검수 요청"}</button>
          </form>}
          <PostList role={role} message={formShown ? "" : message} onNew={role === "business" && !formShown && partnerData.live ? openNewPost : undefined} posts={partnerData.posts} filter={postFilter} onFilter={setPostFilter} busy={saving} live={Boolean(partnerData.live)} onEdit={startEdit} onArchive={(id) => void archivePost(id)} />
        </section>}

        {credentials && partnerData?.profile.status === "approved" && <PartnerTools role={role} credentials={credentials} profile={partnerData.profile} live={Boolean(partnerData.live)} onUnread={setUnread} onProfile={(profile) => setPartnerData((prev) => (prev ? { ...prev, profile } : prev))} />}

        {/* 이미 이용 중인 파트너에게는 요금제 소개를 되풀이하지 않는다 */}
        {!partnerData?.live && <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold text-blue-600">PARTNER TOOLS</p><h2 className="mt-1 text-xl font-black">혜택 및 운영 도구</h2></div><span className="text-xs text-slate-400">요금 안내 기준</span></div>
          <div className={`mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${config.highlights.length === 5 ? "xl:grid-cols-5" : config.highlights.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
            {config.highlights.map((item) => <article key={item.title} className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-start justify-between gap-2"><span className="text-2xl">{item.icon}</span><span className="rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600">{item.state}</span></div>
              <h3 className="mt-3 font-extrabold">{item.title}</h3><p className="mt-1 text-sm leading-5 text-slate-500">{item.description}</p>
            </article>)}
          </div>
        </section>}

        <footer className="flex flex-wrap justify-between gap-3 px-1 text-xs text-slate-400"><span>등록한 콘텐츠는 운영자 확인 후 공개됩니다.</span><Link href="/terms" className="underline">서비스 이용 안내</Link></footer>
      </div>
    </main>
  );
}

const POST_STATUS: Record<string, { label: string; cls: string }> = {
  approved: { label: "노출 중", cls: "bg-emerald-100 text-emerald-800" },
  pending: { label: "검수 대기", cls: "bg-amber-100 text-amber-800" },
  rejected: { label: "반려", cls: "bg-rose-100 text-rose-700" },
  archived: { label: "노출 중지", cls: "bg-slate-200 text-slate-700" },
};
const POST_KIND: Record<string, string> = { listing: "매물", coupon: "쿠폰", event: "이벤트", banner: "오픈 배너" };


/** 내가 올린 게시물: 상태별로 걸러 보고 수정·노출 중지·다시 올리기를 한다. */
function PostList({ role, message, onNew, posts, filter, onFilter, busy, live, onEdit, onArchive }: { role: PartnerRole; message: string; onNew?: () => void; posts: Record<string, unknown>[]; filter: string; onFilter: (status: string) => void; busy: boolean; live: boolean; onEdit: (post: Record<string, unknown>) => void; onArchive: (id: string) => void }) {
  const shop = role === "business";
  const POSTS_PER_PAGE = shop ? 5 : 10;
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(POSTS_PER_PAGE);
  const word = query.replace(/\s+/g, "").toLowerCase();
  const count = (status: string) => posts.filter((post) => post.status === status).length;
  const specOf = (post: Record<string, unknown>) => (post.listing ? listingSpecLabel(post.listing as ListingDetail) : "");
  const found = posts.filter((post) => (!filter || post.status === filter)
    && (!word || [post.title, post.target_name, post.price_text, post.region, shop ? POST_KIND[String(post.kind)] : "", specOf(post)].join("").replace(/\s+/g, "").toLowerCase().includes(word)));
  return (
    <section data-flat className="min-w-0 self-start rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-black">{shop ? "쿠폰·이벤트" : "게시물·검수 현황"}</h2>
        {onNew && <button type="button" onClick={onNew} className="shrink-0 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white">+ 새로 등록</button>}
      </div>
      {message && <p role="status" className="mt-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{message}</p>}
      {posts.length > 0 && <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <input type="search" aria-label="내 게시물 검색" placeholder={shop ? "제목·종류 검색" : "단지·동·가격 검색"} value={query} onChange={(e) => { setQuery(e.target.value); setLimit(POSTS_PER_PAGE); }} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
        <select aria-label="검수 상태" value={filter} onChange={(e) => { onFilter(e.target.value); setLimit(POSTS_PER_PAGE); }} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold">
          <option value="">전체 {posts.length}</option>
          {Object.keys(POST_STATUS).map((key) => <option key={key} value={key}>{POST_STATUS[key].label} {count(key)}</option>)}
        </select>
      </div>}
      {found.length ? <ul className="mt-3 divide-y divide-slate-100 border-y border-slate-100">
        {found.slice(0, limit).map((post) => {
          const status = POST_STATUS[String(post.status)] || { label: String(post.status), cls: "bg-slate-100 text-slate-600" };
          const photos = Array.isArray(post.photos) ? post.photos as string[] : [];
          const closed = post.status === "archived" || post.status === "rejected";
          const headline = String(post.price_text || post.title);
          const place = post.listing as ListingDetail | null;
          // 같은 단지 매물이 많아도 구분되게 동·층을 앞에 둔다
          const until = post.ends_at ? `${new Date(String(post.ends_at)).toLocaleDateString("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" })}까지` : "";
          const sub = shop ? [POST_KIND[String(post.kind)], post.target_name || post.region, until].filter(Boolean).join(" · ") : [[place?.dong && `${place.dong}동`, place?.floor && `${place.floor}층`].filter(Boolean).join(" "), post.target_name].filter(Boolean).join(" · ") || (post.price_text ? String(post.title) : String(post.region || ""));
          return (
            <li key={String(post.id)}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
                  {photos[0]
                    ? <img src={`/api/partner-photos?p=${encodeURIComponent(photos[0])}`} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                    : shop ? null : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-[10px] font-bold text-slate-400">{POST_KIND[String(post.kind)] || "글"}</span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-black text-slate-900">{headline}</span>
                    <span className="block truncate text-xs text-slate-500">{sub}</span>
                  </span>
                  <span className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-bold ${status.cls}`}>{status.label}</span>
                  <span aria-hidden="true" className="text-slate-400 transition group-open:rotate-180">⌄</span>
                </summary>
                <div className="space-y-2 pb-4 text-sm">
                  <p className="break-words font-bold">{String(post.title)}</p>
                  {post.body ? <p className="line-clamp-3 whitespace-pre-wrap break-words text-slate-600">{String(post.body)}</p> : null}
                  <p className="text-xs text-slate-500">{[specOf(post) || POST_KIND[String(post.kind)] || "게시물", post.region].filter(Boolean).join(" · ")} · {new Date(String(post.created_at)).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })} 등록</p>
                  {post.review_note ? <p className="rounded-lg bg-rose-50 p-2.5 text-rose-800"><b>반려 사유</b> {String(post.review_note)}</p> : null}
                  {photos.length > 1 && <div className="flex gap-1.5 overflow-x-auto">{photos.map((ref) => <img key={ref} src={`/api/partner-photos?p=${encodeURIComponent(ref)}`} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg object-cover" />)}</div>}
                  <div className="flex gap-2">
                    <button type="button" disabled={busy || !live} onClick={() => onEdit(post)} className="flex-1 rounded-lg border border-slate-300 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-50">{closed ? "고쳐서 다시 올리기" : "수정"}</button>
                    {!closed && <button type="button" disabled={busy} onClick={() => { if (window.confirm(`'${String(post.title)}' ${post.status === "pending" ? "등록 요청을 취소할까요?" : "노출을 중지할까요? 나중에 다시 올릴 수 있어요."}`)) onArchive(String(post.id)); }} className="flex-1 rounded-lg border border-rose-200 py-2.5 text-xs font-bold text-rose-700 disabled:opacity-50">{post.status === "pending" ? "등록 취소" : "노출 중지"}</button>}
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul> : <p className="mt-4 text-sm text-slate-500">{posts.length ? "조건에 맞는 게시물이 없습니다." : shop ? "아직 올린 쿠폰·이벤트가 없어요. 새로 등록을 눌러 첫 혜택을 올려 보세요." : "등록된 게시물이 없습니다."}</p>}
      {found.length > limit && <button type="button" onClick={() => setLimit(limit + POSTS_PER_PAGE)} className="mt-3 w-full rounded-xl bg-slate-100 py-3 text-sm font-bold text-slate-700">더보기 ({limit}/{found.length})</button>}
    </section>
  );
}

function StatusPanel({ payOpen, note, status, membershipActive, verified, expiresAt, reviewedAt }: { payOpen: boolean; note: string; status: string; membershipActive: boolean; verified: boolean; expiresAt: string | null; reviewedAt: string | null }) {
  const date = (value: string | null) => (value ? new Date(value).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }) : "");
  const expired = status === "approved" && !membershipActive && Boolean(expiresAt);
  const steps = [
    { label: "신청 접수", done: true },
    { label: "운영자 승인", done: status === "approved" },
    { label: payOpen ? "결제 완료" : "이용 시작", done: membershipActive },
    { label: "게시·노출 중", done: status === "approved" && membershipActive },
  ];
  const view = status === "pending"
    ? { tone: "border-amber-300 bg-amber-50 text-amber-950", icon: "⏳", title: "검수 대기 중이에요", body: "운영자가 자격과 사업자 정보를 확인하고 있어요. 승인되면 이 화면에 바로 반영되고, 승인 전에는 프로필이 공개되지 않아요. 결제하셨는데 승인되지 않으면 환불해 드려요." }
    : status === "rejected"
    ? { tone: "border-rose-300 bg-rose-50 text-rose-950", icon: "✖", title: "신청이 반려됐어요", body: `${note ? `사유: ${note} · ` : "제출한 정보로는 승인하기 어려웠어요. 같은 파트너의 중복 신청도 자동으로 반려돼요. "}결제하셨다면 환불해 드려요. 정보를 고쳐 다시 가입하려면 로그아웃한 뒤 새로 가입하거나 고객센터로 문의해 주세요.` }
    : status === "suspended"
    ? { tone: "border-slate-300 bg-slate-100 text-slate-800", icon: "⏸", title: "이용이 정지됐어요", body: "운영자가 이용을 멈췄어요. 자세한 내용은 고객센터로 문의해 주세요." }
    : membershipActive
    ? { tone: "border-emerald-300 bg-emerald-50 text-emerald-950", icon: "✅", title: "승인 완료 · 이용 중이에요", body: expiresAt ? `이용 기간은 ${date(expiresAt)}까지예요.` : "" }
    : expired
    ? { tone: "border-amber-300 bg-amber-50 text-amber-950", icon: "⌛", title: "이용 기간이 끝났어요", body: `${date(expiresAt)}에 이용 기간이 끝나 노출이 멈췄어요. 요금제 페이지에서 연장 결제를 신청하면 다시 열려요.` }
    : !payOpen ? { tone: "border-blue-300 bg-blue-50 text-blue-950", icon: "🎉", title: "승인 완료! 이용 시작을 기다리고 있어요", body: "운영자가 자격을 확인했어요. 이용을 열어 드리면 바로 매물·게시물을 등록할 수 있어요." }
    : { tone: "border-blue-300 bg-blue-50 text-blue-950", icon: "🎉", title: "승인 완료! 결제만 남았어요", body: `${reviewedAt ? `${date(reviewedAt)}에 ` : ""}운영자가 신청을 승인했어요${verified ? " (인증 배지 포함)" : ""}. 마이페이지의 '결제하기'에서 결제를 마치면 바로 게시·노출이 시작돼요.` };
  return (
    <section className={`rounded-2xl border p-4 ${view.tone}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-black">{view.icon} {view.title}</p>
          {view.body && <p className="mt-1 text-sm leading-6">{view.body}</p>}
        </div>
        {expired && <Link href="/pricing" className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-[0_4px_0_0_#1d4ed8] active:translate-y-1 active:shadow-none">연장 결제 신청 →</Link>}
      </div>
      {status !== "rejected" && status !== "suspended" && (
        <ol className="-mx-2 mt-3 grid grid-cols-[auto_auto_auto_auto] gap-1 text-center text-[11px] font-bold tracking-tight sm:mx-0 sm:grid-cols-4 sm:text-xs">
          {steps.map((step, index) => <li key={step.label} className={`whitespace-nowrap rounded-lg px-1 py-2 ${step.done ? "bg-white/80 text-slate-900" : "bg-white/30 text-slate-400"}`}>{step.done ? "✓" : index + 1} {step.label}</li>)}
        </ol>
      )}
    </section>
  );
}

export function PartnerDashboardPage({ role }: { role: PartnerRole }) {
  return <PartnerDashboard role={role} />;
}

export type { PartnerRole };
