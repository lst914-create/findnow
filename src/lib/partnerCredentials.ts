"use client";

// 파트너 센터에서 발급·보관한 관리 키 (이 브라우저에만 저장). 커뮤니티 인증 뱃지 등에 쓴다.
export type PartnerCredential = { id: string; secret: string; role: "realtor" | "business" };

export function storedPartnerCredential(): PartnerCredential | null {
  if (typeof window === "undefined") return null;
  for (const role of ["business", "realtor"] as const) {
    try {
      const saved = JSON.parse(localStorage.getItem(`chajwo_partner_manager_${role}`) || "null");
      if (saved?.id && saved?.secret) return { id: saved.id, secret: saved.secret, role };
    } catch { /* 손상된 값은 무시 */ }
  }
  return null;
}

/** 커뮤니티 글쓰기 요청에 붙일 파트너 인증 (서버가 승인·이용 기간을 확인해 뱃지를 붙인다). */
export function partnerAuthFor(body: Record<string, unknown>) {
  const credential = storedPartnerCredential();
  return {
    headers: { "Content-Type": "application/json", ...(credential ? { "x-partner-secret": credential.secret } : {}) },
    body: JSON.stringify(credential ? { ...body, partnerId: credential.id } : body),
  };
}
