"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { REPORT_SECTIONS } from "@/types/report";
import type { UserProfile } from "@/types/auth";
import { getStoredUser } from "@/lib/authStore";
import { claimOneTimeProTrial, hasProAccess, hasProTrialAvailable } from "@/lib/planAccess";
import ProPaywallModal from "@/components/ProPaywallModal";
import type { Rent, Trade } from "@/lib/proReport";
import type { ReportApt } from "./ProReports";

const ProReportModal = dynamic(() => import("./ProReports"), { ssr: false });

interface Props {
  aptId: string;
  aptName: string;
  apt?: ReportApt;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  infraData?: any;
  infraLoading?: boolean;
  trades?: Trade[];
  rents?: Rent[];
  dealsLoading?: boolean;
}

export function ProReportPreviewSection({ aptId, aptName, apt, infraData, infraLoading = false, trades = [], rents = [], dealsLoading = false }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [locked, setLocked] = useState<{ id: string; title: string } | null>(null);
  const close = useCallback(() => setActive(null), []);

  useEffect(() => {
    const syncUser = () => setUser(getStoredUser());
    syncUser();
    window.addEventListener("chajwo-auth-change", syncUser);
    window.addEventListener("storage", syncUser);
    return () => {
      window.removeEventListener("chajwo-auth-change", syncUser);
      window.removeEventListener("storage", syncUser);
    };
  }, []);

  return (
    <>
      <ProPaywallModal
        open={Boolean(locked)}
        feature={locked?.title || ""}
        trialAvailable={hasProTrialAvailable()}
        onTry={() => {
          if (locked && claimOneTimeProTrial()) {
            setActive(locked.id);
            setLocked(null);
          }
        }}
        onClose={() => setLocked(null)}
      />
      <section className="rounded-3xl border border-slate-800 bg-slate-900 p-5 text-white shadow-xl sm:p-8">
        <h3 className="break-keep text-xl font-black sm:text-2xl">{aptName} 심층 분석</h3>
        <p className="mt-1 break-keep text-sm leading-relaxed text-slate-300">신고된 실거래와 공공자료로만 계산합니다. 자료가 없는 항목은 없다고 표시합니다.</p>
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {REPORT_SECTIONS.map((sec) => (
            <button key={sec.id} type="button"
              onClick={() => (sec.isPreview || hasProAccess(user) ? setActive(sec.id) : setLocked({ id: sec.id, title: sec.title }))}
              className="flex flex-col rounded-2xl border border-slate-700 bg-slate-800/80 p-4 text-left hover:border-slate-400">
              <span className="flex w-full items-start justify-between gap-2">
                <b className="break-keep text-sm leading-snug">{sec.title}</b>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${sec.isPreview ? "bg-slate-700 text-slate-200" : "bg-blue-600 text-white"}`}>{sec.isPreview ? "무료" : "PRO"}</span>
              </span>
              <span className="mt-1 break-keep text-xs leading-relaxed text-slate-400">{sec.description}</span>
            </button>
          ))}
        </div>
      </section>
      {active && (
        <ProReportModal key={active} id={active} apt={apt || { id: aptId, name: aptName }} infra={infraData ?? null} infraLoading={infraLoading}
          trades={trades} rents={rents} dealsLoading={dealsLoading} onClose={close} />
      )}
    </>
  );
}
export default ProReportPreviewSection;
