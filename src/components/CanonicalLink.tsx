"use client";

import { usePathname } from "next/navigation";
import { SELF_CANONICAL_PREFIXES, SITE_URL } from "@/lib/site";

/**
 * 모든 페이지에 현재 경로(쿼리 제외) 기준 canonical을 단다. 서버 렌더 때도 경로를 알 수 있어
 * 초기 HTML <head>에 들어간다 (React가 <link>를 head로 올려 준다).
 * 메타데이터로 canonical을 직접 정하는 페이지는 건너뛴다.
 */
export default function CanonicalLink() {
  const pathname = usePathname() || "/";
  if (pathname.startsWith("/admin") || pathname.startsWith("/dashboard")) return null;
  if (SELF_CANONICAL_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`))) return null;
  const path = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  return <link rel="canonical" href={`${SITE_URL}${path}`} />;
}
