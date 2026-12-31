import type { Metadata } from "next";
import AdminShell from "@/components/admin/AdminShell";

export const metadata: Metadata = { title: "관리자", robots: { index: false } };

/** 운영자 메뉴와, 화면 전체 버튼의 눌림 효과(.press-scope, globals.css)는 AdminShell에 있다. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
