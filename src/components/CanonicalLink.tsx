"use client";

import { usePathname } from "next/navigation";
import { SITE_URL } from "@/lib/site";

/**
 * 홈 화면의 canonical. 홈은 "use client" 페이지라 메타데이터를 선언할 수 없어 여기서만 단다.
 * 다른 페이지는 각자 메타데이터(alternates.canonical 또는 pageMetadata)로 하나씩 선언한다.
 */
export default function CanonicalLink() {
  return usePathname() === "/" ? <link rel="canonical" href={`${SITE_URL}/`} /> : null;
}
