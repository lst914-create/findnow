/**
 * 관심단지 플로팅 버튼과 목록 패널. 비교 하단 바(CompareTray)도 함께 띄운다.
 * 비교 결과는 /compare 페이지에서 보여 준다.
 */

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWatchlist, removeFromWatchlist, setAlertEnabled, updateWatchlistPriceBaseline } from "@/lib/watchlistStore";
import { resolveApartments } from "@/lib/aptCatalog";
import { getStoredUser } from "@/lib/authStore";
import { hasProAccess } from "@/lib/planAccess";
import { onMapCard } from "@/lib/compareFlow";
import CompareTray from "@/components/compare/CompareTray";

export default function WatchlistComparePanel() {
  const {
    watchlist,
    watchlistCount,
    compareCount,
  } = useWatchlist();

  const [panelOpen, setPanelOpen] = useState(false);
  const [mapCard, setMapCard] = useState(false);
  const pathname = usePathname();
  const [proAccess, setProAccess] = useState(false);
  const [alertMessage, setAlertMessage] = useState("");

  const togglePriceAlert = async (item: (typeof watchlist)[number]) => {
    if (!proAccess) return;
    if (item.alertEnabled) {
      setAlertEnabled(item.aptId, false);
      setAlertMessage("가격 변동 알림을 껐습니다.");
      return;
    }
    if (!("Notification" in window)) {
      setAlertMessage("이 브라우저는 알림을 지원하지 않습니다.");
      return;
    }
    const permission = Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
    if (permission !== "granted") {
      setAlertMessage("브라우저 알림 권한을 허용해야 사용할 수 있습니다.");
      return;
    }
    setAlertEnabled(item.aptId, true);
    const apt = (await resolveApartments([item.aptId]).catch(() => null))?.get(item.aptId);
    const currentPrice = apt ? Math.round(((apt.price_min || 0) + (apt.price_max || 0)) / 2) : 0;
    if (currentPrice && item.priceAtSave && currentPrice !== item.priceAtSave) {
      const delta = currentPrice - item.priceAtSave;
      new Notification(`${item.aptName} 가격 정보 변경`, {
        body: `저장 시점 대비 ${delta > 0 ? "상승" : "하락"}했습니다. 현재 기준 ${(currentPrice / 10000).toFixed(1)}억`,
      });
    }
    if (currentPrice) updateWatchlistPriceBaseline(item.aptId, currentPrice);
    setAlertMessage("알림을 켰습니다. 앱에 다시 방문하면 저장 시점 대비 가격 변화를 확인합니다.");
  };

  useEffect(() => {
    const syncPlan = () => setProAccess(hasProAccess(getStoredUser()));
    syncPlan();
    window.addEventListener("chajwo-auth-change", syncPlan);
    window.addEventListener("storage", syncPlan);
    return () => {
      window.removeEventListener("chajwo-auth-change", syncPlan);
      window.removeEventListener("storage", syncPlan);
    };
  }, []);

  useEffect(() => {
    if (!panelOpen || !proAccess || !watchlist.length || !("Notification" in window) || Notification.permission !== "granted") return;
    const items = watchlist.filter((item) => item.alertEnabled);
    if (!items.length) return;
    let alive = true;
    void resolveApartments(items.map((item) => item.aptId)).then((found) => { if (alive) for (const item of items) {
      const apt = found.get(item.aptId);
      const currentPrice = apt ? Math.round(((apt.price_min || 0) + (apt.price_max || 0)) / 2) : 0;
      if (!currentPrice || !item.priceAtSave || currentPrice === item.priceAtSave) continue;
      const delta = currentPrice - item.priceAtSave;
      new Notification(`${item.aptName} 가격 정보 변경`, {
        body: `저장 시점 대비 ${delta > 0 ? "상승" : "하락"}했습니다. 현재 기준 ${(currentPrice / 10000).toFixed(1)}억`,
      });
      updateWatchlistPriceBaseline(item.aptId, currentPrice);
    } }).catch(() => undefined);
    return () => { alive = false; };
  }, [panelOpen, proAccess, watchlist]);

  useEffect(() => onMapCard(setMapCard), []);

  // 지도 화면에는 아래쪽에 '목록 | 지도 보기'와 비교 바가 있어 그 위로 올린다
  const onMap = pathname === "/" || pathname === "/search";
  const compareBar = compareCount > 0 && (onMap || pathname.startsWith("/apt/"));
  const bottom = onMap ? (compareBar ? "bottom-48 md:bottom-20" : "bottom-[8.25rem] md:bottom-20") : compareBar ? "bottom-36 md:bottom-20" : "bottom-20";

  return (
    <>
      <CompareTray />
      {watchlistCount > 0 && !(onMap && mapCard) && (
      <div className={`fixed right-4 z-40 ${bottom}`}>
        {/* 관심단지 FAB */}
        <button
          onClick={() => setPanelOpen(true)}
          className="flex items-center gap-2 bg-rose-500 text-white text-sm font-bold px-4 py-2.5 rounded-full shadow-lg hover:bg-rose-600 transition-all active:scale-95"
        >
          <span>❤️ 관심단지</span>
          <span className="bg-white text-rose-500 rounded-full w-5 h-5 flex items-center justify-center text-xs font-extrabold">
            {watchlistCount}
          </span>
        </button>
      </div>
      )}

      {/* 슬라이드업 패널 */}
      {panelOpen && (
        <>
          {/* 배경 오버레이 */}
          <div
            className="fixed inset-0 bg-black/30 z-40 backdrop-blur-sm"
            onClick={() => setPanelOpen(false)}
          />

          <div className="fixed bottom-0 left-0 right-0 md:left-1/2 md:-translate-x-1/2 md:w-full md:max-w-4xl z-50 bg-white rounded-t-3xl shadow-2xl max-h-[82vh] flex flex-col">
            {/* 핸들 */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-200" />
            </div>

            {/* 헤더 + 탭 */}
            <div className="px-5 pb-3 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">❤️ 관심단지 {watchlistCount}</h2>
              <button
                onClick={() => setPanelOpen(false)}
                className="text-slate-300 hover:text-slate-500 text-xl leading-none"
              >
                ✕
              </button>
            </div>

            {/* 콘텐츠 */}
            <div className="flex-1 overflow-y-auto px-5 pb-6">

              <div className="space-y-3">
                {proAccess && <p className="text-xs text-slate-500">브라우저 알림 · 앱 방문 시 저장 기준가와 현재 표시 가격을 비교합니다. 실시간·카카오톡 알림은 제공하지 않습니다.</p>}
                {alertMessage && <p role="status" className="text-xs font-medium text-indigo-600">{alertMessage}</p>}
                {watchlist.length === 0 ? (
                  <div className="text-center text-slate-400 py-10 text-sm">
                    <div className="text-3xl mb-2">💔</div>
                    관심 단지가 없습니다.<br />단지 카드의 ❤️ 버튼으로 추가하세요.
                  </div>
                ) : (
                  watchlist.map((item) => (
                    <div
                      key={item.aptId}
                      className="flex items-center justify-between bg-slate-50 rounded-2xl px-4 py-3 border border-slate-100"
                    >
                      <Link
                        href={`/apt/${item.aptId}`}
                        onClick={() => setPanelOpen(false)}
                        className="flex-1 min-w-0"
                      >
                        <div className="font-bold text-slate-800 text-sm truncate">{item.aptName}</div>
                        <div className="text-xs text-slate-400 mt-0.5">{item.region} {item.district}</div>
                        {item.priceAtSave && (
                          <div className="text-xs text-rose-500 font-medium mt-0.5">
                            저장 시 시세 {(item.priceAtSave / 10000).toFixed(1)}억
                          </div>
                        )}
                      </Link>
                      <div className="ml-3 flex items-center gap-2">
                        {proAccess && <button type="button" onClick={() => void togglePriceAlert(item)} className={`rounded-lg px-2 py-1 text-[11px] font-bold ${item.alertEnabled ? "bg-indigo-100 text-indigo-700" : "bg-white text-slate-500 border border-slate-200"}`} aria-pressed={item.alertEnabled}>{item.alertEnabled ? "🔔 알림 켬" : "알림 켜기"}</button>}
                        <button onClick={() => removeFromWatchlist(item.aptId)} className="text-slate-300 hover:text-red-400 transition-colors text-lg" title="관심단지 삭제">×</button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
