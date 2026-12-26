import type { Metadata } from "next";
import { Suspense } from "react";
import VisitPaymentResult from "./VisitPaymentResult";

export const metadata: Metadata = { title: "임장 결제 확인", robots: { index: false, follow: false } };

export default function FieldVisitPaymentPage() {
  return (
    <main className="min-h-[70vh] bg-slate-50 px-4 py-10">
      <Suspense fallback={<p className="text-center text-sm text-slate-500">결제를 확인하고 있어요…</p>}>
        <VisitPaymentResult />
      </Suspense>
    </main>
  );
}
