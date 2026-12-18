"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** 페이지를 옮길 때마다 자체 방문 집계로 조회 1건을 보낸다. 임의 방문자 ID만 쓰고 개인정보는 보내지 않는다. */
export default function VisitTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    try {
      let vid = localStorage.getItem("findnow_vid");
      const isNew = !vid;
      if (!vid) { vid = crypto.randomUUID().replace(/-/g, "").slice(0, 16); localStorage.setItem("findnow_vid", vid); }
      const body = JSON.stringify({ vid, path: pathname, referrer: document.referrer, isNew });
      if (!navigator.sendBeacon?.("/api/analytics/collect", new Blob([body], { type: "text/plain" }))) {
        void fetch("/api/analytics/collect", { method: "POST", body, keepalive: true });
      }
    } catch { /* 저장소를 쓸 수 없는 브라우저는 집계하지 않는다 */ }
  }, [pathname]);
  return null;
}
