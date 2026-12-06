"use client";

import React, { useEffect, useState } from "react";
import { REPORT_SECTIONS } from "@/types/report";
import type { UserProfile } from "@/types/auth";
import { getStoredUser } from "@/lib/authStore";
import { claimOneTimeProTrial, hasProAccess, hasProTrialAvailable } from "@/lib/planAccess";
import ProPaywallModal from "@/components/ProPaywallModal";
import FairValueProReportModal from "./FairValueProReport";
import HoldingTaxProReportModal from "./HoldingTaxProReport";
import GapRiskProReportModal from "./GapRiskProReport";
import SchoolDistrictProReportModal from "./SchoolDistrictProReport";
import RedevelopmentSimProReportModal from "./RedevelopmentSimProReport";
import SupplyVolumeProReportModal from "./SupplyVolumeProReport";
import HistoricalPriceProReportModal from "./HistoricalPriceProReport";
import LocationScoreProReportModal from "./LocationScoreProReport";

interface Props {
  aptId: string;
  aptName: string;
  apt?: any;
  infraSchools?: any[];
  infraData?: any;
  trades?: any[];
}

export function ProReportPreviewSection({
  aptId,
  aptName,
  apt,
  infraSchools,
  infraData,
  trades = [],
}: Props) {
  const [downloading, setDownloading] = useState(false);
  const [activeModalSection, setActiveModalSection] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [paywallFeature, setPaywallFeature] = useState<string | null>(null);
  const [pendingTrialSection, setPendingTrialSection] = useState<string | null>(null);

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

  const handleOpenReport = (tier: "free" | "pro") => {
    // 기본 열람 시 08번 AI 적정 가치 평가 모델 모달 오픈
    setActiveModalSection("fair_value_model");
  };

  const handleCardClick = (secId: string) => {
    const section = REPORT_SECTIONS.find((item) => item.id === secId);
    if (section && !section.isPreview && !hasProAccess(user)) {
      setPaywallFeature(section.title);
      setPendingTrialSection(secId);
      return;
    }
    if (secId === "location_score") {
      setActiveModalSection("location_score");
    } else if (secId === "price_trend_20y") {
      setActiveModalSection("price_trend_20y");
    } else if (secId === "supply_1km") {
      setActiveModalSection("supply_1km");
    } else if (secId === "redevelopment_sim") {
      setActiveModalSection("redevelopment_sim");
    } else if (secId === "school_district_detail") {
      setActiveModalSection("school_district_detail");
    } else if (secId === "gap_investment_risk") {
      setActiveModalSection("gap_investment_risk");
    } else if (secId === "holding_tax_calculator") {
      setActiveModalSection("holding_tax_calculator");
    } else if (secId === "fair_value_model") {
      setActiveModalSection("fair_value_model");
    } else {
      setActiveModalSection("fair_value_model");
    }
  };

  return (
    <>
      <ProPaywallModal
        open={Boolean(paywallFeature)}
        feature={paywallFeature || ""}
        trialAvailable={hasProTrialAvailable()}
        onTry={() => {
          if (claimOneTimeProTrial()) {
            setActiveModalSection(pendingTrialSection || "fair_value_model");
            setPaywallFeature(null);
            setPendingTrialSection(null);
          }
        }}
        onClose={() => {
          setPaywallFeature(null);
          setPendingTrialSection(null);
        }}
      />
      <div className="bg-slate-900 rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden shadow-xl border border-slate-800">
        {/* Background Glow */}
        <div className="absolute -top-24 -right-24 w-80 h-80 bg-blue-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-indigo-600/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black tracking-wider uppercase px-2.5 py-0.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 text-white shadow-sm">
                  심층 분석 리포트
                </span>
                <span className="text-xs text-slate-400">데이터 기반 정밀 분석</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-white mt-2 break-keep">
                {aptName} 심층 가치 분석
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl break-keep leading-relaxed">
                입지 점수 산출 근거, 저장된 실거래 이력, 정비사업 분담금, 세금 시뮬레이션과 적정 매수가를 종합 분석합니다.
              </p>
            </div>


          </div>

          {/* Section Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {REPORT_SECTIONS.map((sec, idx) => {
              const isTarget08 = sec.id === "fair_value_model";
              const isTarget07 = sec.id === "holding_tax_calculator";
              const isTarget06 = sec.id === "gap_investment_risk";
              const isTarget05 = sec.id === "school_district_detail";
              const isTarget04 = sec.id === "redevelopment_sim";
              const isTarget03 = sec.id === "supply_1km";
              const isTarget02 = sec.id === "price_trend_20y";
              const isTarget01 = sec.id === "location_score";

              return (
                <div
                  key={sec.id}
                  onClick={() => handleCardClick(sec.id)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer break-keep ${
                    isTarget01
                      ? "bg-gradient-to-b from-blue-950/50 to-slate-800/90 border-blue-500/50 hover:border-blue-400 shadow-md ring-1 ring-blue-500/20"
                      : isTarget02
                      ? "bg-gradient-to-b from-rose-950/40 to-slate-800/90 border-rose-500/50 hover:border-rose-400 shadow-md ring-1 ring-rose-500/20"
                      : isTarget03
                      ? "bg-gradient-to-b from-cyan-950/40 to-slate-800/90 border-cyan-500/50 hover:border-cyan-400 shadow-md ring-1 ring-cyan-500/20"
                      : isTarget04
                      ? "bg-gradient-to-b from-purple-950/40 to-slate-800/90 border-purple-500/50 hover:border-purple-400 shadow-md ring-1 ring-purple-500/20"
                      : isTarget05
                      ? "bg-gradient-to-b from-teal-950/40 to-slate-800/90 border-teal-500/50 hover:border-teal-400 shadow-md ring-1 ring-teal-500/20"
                      : isTarget06
                      ? "bg-gradient-to-b from-amber-950/40 to-slate-800/90 border-amber-500/50 hover:border-amber-400 shadow-md ring-1 ring-amber-500/20"
                      : isTarget07
                      ? "bg-gradient-to-b from-emerald-950/40 to-slate-800/90 border-emerald-500/50 hover:border-emerald-400 shadow-md ring-1 ring-emerald-500/20"
                      : isTarget08
                      ? "bg-gradient-to-b from-blue-900/30 to-slate-800/80 border-blue-500/50 hover:border-blue-400 shadow-md ring-1 ring-blue-500/20"
                      : !sec.isPreview
                      ? "bg-slate-800/60 border-slate-700/60 hover:border-slate-500"
                      : "bg-slate-800/90 border-slate-700 hover:border-slate-500"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-bold text-slate-400">0{idx + 1}</span>
                    {isTarget01 ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-500 text-white shadow-sm">
                        입지 종합
                      </span>
                    ) : isTarget02 ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-500 text-white shadow-sm">
                        실거래 흐름
                      </span>
                    ) : isTarget03 ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-cyan-500 text-white shadow-sm">
                        공급 충격
                      </span>
                    ) : isTarget04 ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-purple-500 text-white shadow-sm">
                        분담금 분석
                      </span>
                    ) : isTarget05 ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-teal-500 text-white shadow-sm">
                        학군 상세
                      </span>
                    ) : isTarget06 ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-white shadow-sm">
                        리스크 진단
                      </span>
                    ) : isTarget07 ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500 text-white shadow-sm">
                        세금 계산
                      </span>
                    ) : isTarget08 ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-500 text-white shadow-sm animate-pulse">
                        적정가 판정
                      </span>
                    ) : !sec.isPreview ? (
                      <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-400/30">
                        🔒 PRO
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">
                        FREE
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-sm text-white flex items-center justify-between break-keep leading-snug">
                    <span>{sec.title}</span>
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed break-keep">
                    {sec.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 08번 모달 팝업 */}
      {activeModalSection === "fair_value_model" && (
        <FairValueProReportModal
          apt={apt || { id: aptId, name: aptName }}
          onClose={() => setActiveModalSection(null)}
        />
      )}

      {/* 07번 모달 팝업 */}
      {activeModalSection === "holding_tax_calculator" && (
        <HoldingTaxProReportModal
          apt={apt || { id: aptId, name: aptName }}
          onClose={() => setActiveModalSection(null)}
        />
      )}

      {/* 06번 모달 팝업 */}
      {activeModalSection === "gap_investment_risk" && (
        <GapRiskProReportModal
          apt={apt || { id: aptId, name: aptName }}
          onClose={() => setActiveModalSection(null)}
        />
      )}

      {/* 05번 모달 팝업 */}
      {activeModalSection === "school_district_detail" && (
        <SchoolDistrictProReportModal
          apt={apt || { id: aptId, name: aptName }}
          infraSchools={infraSchools}
          onClose={() => setActiveModalSection(null)}
        />
      )}

      {/* 04번 모달 팝업 */}
      {activeModalSection === "redevelopment_sim" && (
        <RedevelopmentSimProReportModal
          apt={apt || { id: aptId, name: aptName }}
          onClose={() => setActiveModalSection(null)}
        />
      )}

      {/* 03번 모달 팝업 */}
      {activeModalSection === "supply_1km" && (
        <SupplyVolumeProReportModal
          apt={apt || { id: aptId, name: aptName }}
          onClose={() => setActiveModalSection(null)}
        />
      )}

      {/* 02번 모달 팝업 */}
      {activeModalSection === "price_trend_20y" && (
        <HistoricalPriceProReportModal
          apt={apt || { id: aptId, name: aptName }}
          trades={trades}
          onClose={() => setActiveModalSection(null)}
        />
      )}

      {/* 01번 모달 팝업 */}
      {activeModalSection === "location_score" && (
        <LocationScoreProReportModal
          apt={apt || { id: aptId, name: aptName }}
          infraData={infraData}
          onClose={() => setActiveModalSection(null)}
        />
      )}
    </>
  );
}
export default ProReportPreviewSection;
