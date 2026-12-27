"use client";

import { firstSource } from "@/lib/acquisition";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const QUEUE_KEY = "findnow_visit_queue";
const FLUSH_AT = 10;          // 10건이 쌓이면 바로 보낸다
const FLUSH_EVERY_MS = 60000; // 아니면 1분마다, 그리고 탭을 숨기거나 닫을 때 보낸다

type QueuedView = { path: string; referrer: string; isNew: boolean; at: number };

function readQueue(): QueuedView[] {
  try { return JSON.parse(sessionStorage.getItem(QUEUE_KEY) || "[]") as QueuedView[]; } catch { return []; }
}

function flush() {
  try {
    const views = readQueue();
    const vid = localStorage.getItem("findnow_vid");
    if (!views.length || !vid) return;
    sessionStorage.removeItem(QUEUE_KEY);
    const body = JSON.stringify({ vid, views: views.slice(-30) });
    if (!navigator.sendBeacon?.("/api/analytics/collect", new Blob([body], { type: "text/plain" }))) {
      void fetch("/api/analytics/collect", { method: "POST", body, keepalive: true });
    }
  } catch { /* 저장소를 쓸 수 없는 브라우저는 집계하지 않는다 */ }
}

/**
 * 페이지 조회를 브라우저에 모아 두었다가 한 번에 보낸다 (서버 함수 실행 횟수를 줄이기 위해).
 * 임의 방문자 ID만 쓰고 개인정보는 보내지 않는다.
 */
export default function VisitTracker() {
  const pathname = usePathname();

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    const timer = window.setInterval(flush, FLUSH_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    try {
      let vid = localStorage.getItem("findnow_vid");
      const isNew = !vid;
      if (!vid) { vid = crypto.randomUUID().replace(/-/g, "").slice(0, 16); localStorage.setItem("findnow_vid", vid); }
      const queue = readQueue();
      // 유입처는 이번 방문의 첫 페이지에서만 기록한다 (그 뒤는 사이트 안 이동).
      const firstOfVisit = !sessionStorage.getItem("findnow_visit_started");
      if (firstOfVisit && !document.cookie.split("; ").some(c => c.startsWith("findnow_acq="))) {
        document.cookie = "findnow_acq=" + firstSource(document.referrer) + "; Path=/; Max-Age=86400; SameSite=Lax; Secure";
      }
      queue.push({ path: pathname, referrer: firstOfVisit && /^https?:/.test(document.referrer) ? new URL(document.referrer).origin : "", isNew, at: Date.now() });
      sessionStorage.setItem("findnow_visit_started", "1");
      sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-30)));
      if (queue.length >= FLUSH_AT) flush();
    } catch { /* 저장소를 쓸 수 없는 브라우저는 집계하지 않는다 */ }
  }, [pathname]);

  return null;
}
