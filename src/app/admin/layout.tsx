import type { Metadata } from "next";

export const metadata: Metadata = { title: "관리자", robots: { index: false } };

/** 관리자 화면 전체의 버튼에 눌림 효과(.press-scope, globals.css)를 준다. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="press-scope">{children}</div>;
}
