import type { Metadata } from "next";

export const metadata: Metadata = { title: "내 문의함", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
