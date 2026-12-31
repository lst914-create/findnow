"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

type Item = { href: string; label: string; icon: string };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "매일 보는 일", items: [
    { href: "/admin", label: "운영 홈", icon: "🏠" },
    { href: "/admin/members", label: "회원·결제", icon: "💳" },
    { href: "/admin/partners", label: "파트너 검수", icon: "🤝" },
    { href: "/admin/support", label: "고객 문의", icon: "💬" },
    { href: "/admin/field-visits", label: "임장 요청", icon: "📋" },
  ] },
  { title: "현황", items: [
    { href: "/admin?tab=visitors", label: "방문자", icon: "📈" },
    { href: "/admin?tab=members", label: "가입·등급", icon: "👥" },
    { href: "/admin?tab=seo", label: "검색 노출", icon: "🔎" },
    { href: "/admin?tab=data", label: "데이터 수집", icon: "🗄️" },
  ] },
  { title: "콘텐츠", items: [
    { href: "/admin/insights", label: "가이드 글쓰기", icon: "✏️" },
    { href: "/admin/floor-plans", label: "평면도 관리", icon: "📐" },
    { href: "/admin/redevelopment/audit", label: "재개발 자료 대조", icon: "🏗️" },
    { href: "/admin/redevelopment/boundaries", label: "정비구역 경계", icon: "🗺️" },
  ] },
  { title: "설정", items: [
    { href: "/admin?tab=security", label: "계정·보안", icon: "🔒" },
    { href: "/", label: "사이트 보기", icon: "↗️" },
  ] },
];
const BOTTOM: Item[] = [
  { href: "/admin", label: "홈", icon: "🏠" },
  { href: "/admin/members", label: "회원·결제", icon: "💳" },
  { href: "/admin/partners", label: "파트너", icon: "🤝" },
  { href: "/admin/support", label: "문의", icon: "💬" },
];

const TODO_KEY = "admin_todo_counts";
/** 운영 홈이 읽은 할 일 건수를 메뉴 배지에 쓴다. 메뉴가 따로 조회하면 저장소 읽기만 늘어난다. */
export function publishTodos(todos: { href: string; count: number }[]) {
  const counts: Record<string, number> = {};
  for (const t of todos) counts[t.href] = (counts[t.href] || 0) + t.count;
  try { sessionStorage.setItem(TODO_KEY, JSON.stringify(counts)); } catch { /* 저장이 막힌 브라우저 */ }
  window.dispatchEvent(new Event("admin-todos"));
}
/** 검수·답변을 마친 화면이 자기 메뉴의 배지를 바로 맞춘다. */
export function publishTodoCount(href: string, count: number) {
  try { sessionStorage.setItem(TODO_KEY, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(TODO_KEY) || "{}"), [href]: count })); } catch { /* 저장이 막힌 브라우저 */ }
  window.dispatchEvent(new Event("admin-todos"));
}
/** 로그인·로그아웃 뒤 메뉴를 켜고 끈다. */
export const publishAdminAuth = (on: boolean) => window.dispatchEvent(new CustomEvent("admin-auth", { detail: on }));

function Badge({ count }: { count?: number }) {
  return count ? <span className="rounded-full bg-rose-600 px-1.5 text-[11px] font-bold leading-[18px] text-white">{count > 99 ? "99+" : count}</span> : null;
}

function AdminNav() {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const [signedIn, setSignedIn] = useState(false);
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const readCounts = () => { try { setCounts(JSON.parse(sessionStorage.getItem(TODO_KEY) || "{}")); } catch { /* 없으면 배지 없음 */ } };
    const onAuth = (e: Event) => setSignedIn((e as CustomEvent<boolean>).detail);
    window.addEventListener("admin-todos", readCounts);
    window.addEventListener("admin-auth", onAuth);
    const timer = window.setTimeout(readCounts, 0);
    fetch("/api/admin/auth", { cache: "no-store" }).then((r) => setSignedIn(r.ok)).catch(() => undefined);
    return () => { window.clearTimeout(timer); window.removeEventListener("admin-todos", readCounts); window.removeEventListener("admin-auth", onAuth); };
  }, []);

  if (!signedIn) return null;
  const here = pathname === "/admin" && tab ? `/admin?tab=${tab}` : pathname;
  const menu = GROUPS.map((g) => (
    <div key={g.title}>
      <p className="px-3 pb-1 text-xs font-bold text-slate-500">{g.title}</p>
      <ul className="grid grid-cols-2 gap-1 lg:grid-cols-1 lg:gap-0.5">
        {g.items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} onClick={() => setOpen(false)} aria-current={here === i.href ? "page" : undefined}
              className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold lg:min-h-9 ${here === i.href ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              <span aria-hidden>{i.icon}</span><span className="flex-1">{i.label}</span><Badge count={counts[i.href]} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  ));

  return (
    <>
      <aside data-flat className="sticky top-0 hidden h-screen w-52 shrink-0 space-y-4 overflow-y-auto border-r border-slate-200 bg-white px-2 py-5 lg:block">
        <p className="px-3 text-base font-black text-slate-900">찾아줘 운영자</p>
        <nav aria-label="운영자 메뉴" className="space-y-4">{menu}</nav>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" onClick={() => setOpen(false)}>
          <nav data-flat id="admin-menu" aria-label="운영자 전체 메뉴" onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 max-h-[85vh] space-y-3 overflow-y-auto rounded-t-2xl bg-white px-3 pb-24 pt-4">{menu}</nav>
        </div>
      )}
      <nav data-flat aria-label="운영자 바로가기" className="pb-safe fixed inset-x-0 bottom-0 z-50 flex border-t border-slate-200 bg-white lg:hidden">
        {BOTTOM.map((i) => {
          const on = !open && here === i.href;
          return (
            <Link key={i.href} href={i.href} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined}
              className={`relative flex min-h-14 flex-1 flex-col items-center justify-center text-xs ${on ? "font-black text-blue-700" : "font-semibold text-slate-600"}`}>
              <span className="text-lg leading-tight" aria-hidden>{i.icon}</span>{i.label}
              <span className="absolute left-1/2 top-1 ml-2"><Badge count={counts[i.href]} /></span>
            </Link>
          );
        })}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="admin-menu"
          className={`flex min-h-14 flex-1 flex-col items-center justify-center text-xs ${open ? "font-black text-blue-700" : "font-semibold text-slate-600"}`}>
          <span className="text-lg leading-tight" aria-hidden>{open ? "✕" : "☰"}</span>{open ? "닫기" : "전체"}
        </button>
      </nav>
    </>
  );
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="press-scope bg-slate-50 lg:flex">
      <Suspense fallback={null}><AdminNav /></Suspense>
      <div className="min-w-0 flex-1 pb-16 lg:pb-0">{children}</div>
    </div>
  );
}

/** 운영자 화면 공통 제목 줄. */
export function AdminHeader({ title, desc, children }: { title: string; desc?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <h1 className="text-xl font-black sm:text-2xl">{title}</h1>
      {children && <div className="flex items-center gap-2">{children}</div>}
      {desc && <p className="w-full text-sm leading-6 text-slate-600">{desc}</p>}
    </header>
  );
}
