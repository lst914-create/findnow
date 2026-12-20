import type { Metadata } from "next";
import { Suspense } from "react";
import PaymentRetry from "./PaymentRetry";

export const metadata: Metadata = { title: "멤버십 결제", robots: { index: false, follow: false } };

export default function MembershipPaymentPage() {
  return (
    <main className="min-h-[70vh] bg-slate-50 px-4 py-10">
      <Suspense fallback={null}>
        <PaymentRetry />
      </Suspense>
    </main>
  );
}
