"use client";

import AddressSearchField, { joinAddress } from "@/components/AddressSearchField";

export type PartnerSignupRole = "realtor" | "business";

export type PartnerSignupValue = {
  displayName: string; ownerName: string; email: string; phone: string;
  roadAddress: string; addressDetail: string; region: string;
  category: string; licenseNumber: string; businessNumber: string; tagline: string;
  password: string; passwordConfirm: string; publicContact: boolean;
};

export const emptyPartnerSignup = (prefill?: { name?: string; email?: string; phone?: string }): PartnerSignupValue => ({
  displayName: "", ownerName: prefill?.name || "", email: prefill?.email || "", phone: prefill?.phone || "",
  roadAddress: "", addressDetail: "", region: "", category: "학원/교육", licenseNumber: "", businessNumber: "", tagline: "",
  password: "", passwordConfirm: "", publicContact: false,
});

/** 서버(/api/membership/apply 의 partner, /api/partners)가 받는 형태로 바꾼다. */
export function partnerSignupPayload(value: PartnerSignupValue) {
  return {
    displayName: value.displayName, ownerName: value.ownerName, email: value.email, phone: value.phone,
    address: joinAddress(value.roadAddress, value.addressDetail), region: value.region,
    category: value.category, licenseNumber: value.licenseNumber, businessNumber: value.businessNumber, tagline: value.tagline,
    password: value.password, publicContact: value.publicContact,
  };
}

/** 제출 전에 화면에서 먼저 막을 문제 */
export function partnerSignupProblem(value: PartnerSignupValue) {
  if (value.password.length < 8 || !/[A-Za-z]/.test(value.password) || !/\d/.test(value.password)) return "비밀번호는 8자 이상, 영문과 숫자를 함께 넣어 주세요.";
  if (value.password !== value.passwordConfirm) return "비밀번호 확인이 일치하지 않습니다.";
  if (!value.publicContact) return "검수 후 연락처·사업장 정보 공개에 동의해 주세요.";
  return null;
}

/** 파트너(중개사·학원·식당) 가입 정보 입력 칸. 요금제 가입 창과 파트너 센터가 함께 쓴다. */
export default function PartnerSignupFields({ role, value, onChange }: { role: PartnerSignupRole; value: PartnerSignupValue; onChange: (next: PartnerSignupValue) => void }) {
  const set = (patch: Partial<PartnerSignupValue>) => onChange({ ...value, ...patch });
  const field = "w-full min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400";
  const mismatch = Boolean(value.passwordConfirm) && value.passwordConfirm !== value.password;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
      <p className="text-xs font-black text-slate-500 sm:col-span-2">① {role === "realtor" ? "중개사무소" : "사업장"} 정보</p>
      <input required maxLength={120} placeholder={role === "realtor" ? "중개사무소명" : "사업장명"} value={value.displayName} onChange={(e) => set({ displayName: e.target.value })} className={field} />
      <input required maxLength={80} placeholder="담당자명" value={value.ownerName} onChange={(e) => set({ ownerName: e.target.value })} className={field} />
      <input required type="tel" placeholder="연락처" value={value.phone} onChange={(e) => set({ phone: e.target.value })} className={field} />
      {role === "realtor"
        ? <input required placeholder="중개사무소 등록번호" value={value.licenseNumber} onChange={(e) => set({ licenseNumber: e.target.value })} className={field} />
        : <input required placeholder="사업자등록번호" value={value.businessNumber} onChange={(e) => set({ businessNumber: e.target.value })} className={field} />}
      {role === "business" && (
        <select value={value.category} onChange={(e) => set({ category: e.target.value })} className={`${field} sm:col-span-2`}>
          <option>학원/교육</option><option>식당/카페</option><option>병원/약국</option><option>생활/편의</option><option>이사/청소</option><option>설치/수리</option><option>인테리어</option>
        </select>
      )}
      <div className="space-y-2 sm:col-span-2">
        <p className="text-xs text-slate-500">{role === "realtor" ? "사무소 주소" : "사업장 주소"} · 주소 일부를 입력하고 검색하면 목록에서 고를 수 있어요</p>
        <AddressSearchField
          roadAddress={value.roadAddress}
          detail={value.addressDetail}
          onChange={({ roadAddress, detail, picked }) => onChange({ ...value, roadAddress, addressDetail: detail, region: value.region || picked?.area || value.region })}
        />
      </div>
      <input required placeholder="활동 지역 (예: 서울 강남구 대치동)" value={value.region} onChange={(e) => set({ region: e.target.value })} className={`${field} sm:col-span-2`} />
      <textarea required maxLength={500} placeholder={role === "realtor" ? "사무소 소개 (주력 단지, 경력 등)" : "사업장 소개 (대표 메뉴·과목, 영업시간 등)"} value={value.tagline} onChange={(e) => set({ tagline: e.target.value })} className={`${field} min-h-20 sm:col-span-2`} />

      <p className="mt-2 text-xs font-black text-slate-500 sm:col-span-2">② 파트너 센터 로그인 정보 <span className="font-normal">· 다른 기기에서도 이 이메일과 비밀번호로 로그인해요</span></p>
      <input required type="email" autoComplete="username" placeholder="업무 이메일 (로그인 아이디)" value={value.email} onChange={(e) => set({ email: e.target.value })} className={`${field} sm:col-span-2`} />
      <input required type="password" autoComplete="new-password" minLength={8} placeholder="비밀번호 (8자 이상, 영문·숫자)" value={value.password} onChange={(e) => set({ password: e.target.value })} className={field} />
      <input required type="password" autoComplete="new-password" placeholder="비밀번호 확인" value={value.passwordConfirm} onChange={(e) => set({ passwordConfirm: e.target.value })} className={`${field} ${mismatch ? "border-rose-400" : ""}`} />
      {mismatch && <p className="-mt-1 text-xs font-bold text-rose-600 sm:col-span-2">비밀번호 확인이 일치하지 않습니다.</p>}

      <label className="flex items-start gap-2 text-sm leading-5 text-slate-600 sm:col-span-2">
        <input type="checkbox" checked={value.publicContact} onChange={(e) => set({ publicContact: e.target.checked })} className="mt-1" />
        관리자 검수 후 연락처와 사업장 정보가 사이트에 공개되는 것에 동의합니다.
      </label>
    </div>
  );
}
