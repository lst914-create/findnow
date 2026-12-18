"use client";

import { useEffect } from "react";
import { refreshMembership } from "@/lib/membershipClient";

/** 페이지를 열 때 서버에서 멤버십 권한을 한 번 받아 둔다 (첫 클릭부터 정확한 잠금 판단). */
export default function MembershipBootstrap() {
  useEffect(() => {
    void refreshMembership();
    const onFocus = () => { void refreshMembership(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  return null;
}
