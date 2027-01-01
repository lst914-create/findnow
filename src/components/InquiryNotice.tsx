"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { refreshInquiries, useUnreadInquiries } from "@/lib/inquiryClient";

/** 메뉴 옆 새 답변 수. 없으면 아무것도 그리지 않는다. */
export function InquiryBadge({ className = "" }: { className?: string }) {
  const unread = useUnreadInquiries();
  if (!unread) return null;
  return <span aria-label={`새 답변 ${unread}개`} className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-black leading-none text-white ${className}`}>{unread > 99 ? "99+" : unread}</span>;
}

/** 모든 화면: 보낸 문의에 새 답변이 있으면 화면 아래에 알려 준다. */
export default function InquiryNotice() {
  const pathname = usePathname();
  const unread = useUnreadInquiries();
  const [hiddenAt, setHiddenAt] = useState(0); // 닫은 때의 답변 수. 답변이 더 오면 다시 보인다
  useEffect(() => { void refreshInquiries(); }, [pathname]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") void refreshInquiries(); };
    const onAuth = () => { void refreshInquiries({ force: true }); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("chajwo-auth-change", onAuth);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("chajwo-auth-change", onAuth); };
  }, []);

  if (!unread || unread <= hiddenAt || /^\/(admin|dashboard|inquiries)/.test(pathname)) return null;
  return (
    <div role="status" className={`fixed inset-x-4 ${pathname === "/" ? "bottom-[calc(8.5rem+env(safe-area-inset-bottom))]" : "bottom-[calc(5rem+env(safe-area-inset-bottom))]"} z-[45] mx-auto flex max-w-sm items-center gap-2 rounded-2xl bg-slate-900 py-2 pl-4 pr-2 text-white shadow-xl md:bottom-6`}>
      <Link href="/inquiries" className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-sm font-bold">
        <InquiryBadge /> <span className="truncate">문의에 새 답변이 왔어요</span> <span className="ml-auto shrink-0 text-blue-300">보기 →</span>
      </Link>
      <button type="button" onClick={() => setHiddenAt(unread)} aria-label="알림 닫기" className="h-9 w-9 shrink-0 rounded-xl text-slate-400 hover:text-white">✕</button>
    </div>
  );
}
