"use client";

import { useEffect } from "react";

export default function ReportPrintButton() {
  useEffect(() => {
    const clear = () => document.body.classList.remove("pro-report-print-mode");
    window.addEventListener("afterprint", clear);
    return () => window.removeEventListener("afterprint", clear);
  }, []);

  return (
    <button
      type="button"
      className="pro-report-print-control rounded-xl border border-slate-600 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
      title="인쇄 창에서 PDF로 저장할 수 있습니다."
      onClick={() => {
        document.body.classList.add("pro-report-print-mode");
        window.setTimeout(() => window.print(), 80);
      }}
    >
      PDF 저장 · 인쇄
    </button>
  );
}
