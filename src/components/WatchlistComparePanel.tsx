/**
 * 관심단지 플로팅 버튼과 목록 패널. 비교 하단 바(CompareTray)도 함께 띄운다.
 * 로그인한 회원에게는 관심 단지에 새로 나온 매매 거래를 알려 준다.
 * 비교 결과는 /compare 페이지에서 보여 준다.
 */

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWatchlist, getWatchNews, markWatchNewsRead, OPEN_WATCHLIST, removeFromWatchlist, setAlertEnabled, syncWatchlist, WATCH_ADDED, updateWatchlistPriceBaseline } from "@/lib/watchlistStore";
import { useUnreadInquiries } from "@/lib/inquiryClient";
import { formatPriceToKorean } from "@/lib/representativePrice";
import { enablePush, isPushOn, keepPushAlive, pushSupport } from "@/lib/pushClient";
import UnifiedAuthModal from "@/components/UnifiedAuthModal";
import WatchPushSwitch from "@/components/WatchPushSwitch";
import type { NewSale } from "@/types/watchlist";
import { resolveApartments } from "@/lib/aptCatalog";
import { getStoredUser, isRealAccount } from "@/lib/authStore";
import { hasProAccess } from "@/lib/planAccess";
import { onMapCard } from "@/lib/compareFlow";
import CompareTray from "@/components/compare/CompareTray";

const HIDDEN_KEY = "findnow_watch_notice_hidden";
/** 저장한 뒤 알림을 권하는 안내는 한 번 닫으면 다시 띄우지 않는다 */
const ASKED_KEY = "findnow_push_asked";
/** 오른쪽 아래 관심단지 버튼을 숨겼다. 다시 보이게 할 때까지 이 브라우저에서 유지한다 */
const BUTTON_HIDDEN_KEY = "findnow_watch_button_hidden";

function NewSaleRow({ sale }: { sale: NewSale }) {
  const [, month, day] = sale.date.split("-");
  return (
    <li className="flex items-baseline gap-2 text-xs text-slate-600">
      <span className="shrink-0 tabular-nums text-slate-500">{Number(month)}.{Number(day)} 계약</span>
      <b className="text-sm font-extrabold text-slate-900">{formatPriceToKorean(sale.price)}</b>
      <span className="min-w-0 truncate">전용 {Number(sale.areaSqm.toFixed(1))}㎡{sale.floor ? ` · ${sale.floor}층` : ""}{sale.type !== "매매" ? ` · ${sale.type}` : ""}</span>
    </li>
  );
}

export default function WatchlistComparePanel() {
  const {
    watchlist,
    newsCount,
    watchlistCount,
    compareCount,
  } = useWatchlist();

  const [panelOpen, setPanelOpen] = useState(false);
  const [mapCard, setMapCard] = useState(false);
  const pathname = usePathname();
  const [proAccess, setProAccess] = useState(false);
  const [alertMessage, setAlertMessage] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  // 패널을 여는 동안 보여 줄 새 거래. 보여 준 뒤에는 확인한 것으로 적으므로 따로 들고 있는다
  const [shownNews, setShownNews] = useState<Record<string, NewSale[]>>({});
  const [hiddenCount, setHiddenCount] = useState(() => { try { return Number(sessionStorage.getItem(HIDDEN_KEY)) || 0; } catch { return 0; } });
  const unreadInquiries = useUnreadInquiries();
  const [askPush, setAskPush] = useState(false);
  const [buttonHidden, setButtonHidden] = useState(() => { try { return localStorage.getItem(BUTTON_HIDDEN_KEY) === "1"; } catch { return false; } });
  const [hiddenTip, setHiddenTip] = useState(false);
  const [askMessage, setAskMessage] = useState("");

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
    const syncPlan = () => { setProAccess(hasProAccess(getStoredUser())); setLoggedIn(isRealAccount(getStoredUser())); };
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

  const openPanel = () => {
    const fresh = getWatchNews();
    setShownNews(fresh);
    setPanelOpen(true);
    markWatchNewsRead(fresh);
  };
  // 화면을 옮기거나 다시 돌아올 때 계정과 맞춘다 (서버에는 10분에 한 번까지만 묻는다)
  useEffect(() => { void syncWatchlist(); }, [pathname]);
  useEffect(() => {
    const onAuth = () => { void syncWatchlist(); };
    const onVisible = () => { if (document.visibilityState === "visible") void syncWatchlist(); };
    const onOpen = () => openPanel();
    const onAdded = () => {
      try { if (localStorage.getItem(ASKED_KEY)) return; } catch { return; }
      if (!isPushOn() && ["ok", "ios", "inapp"].includes(pushSupport())) { setAskMessage(""); setAskPush(true); }
    };
    void keepPushAlive();
    // 알림을 누르고 들어왔으면 관심 단지 창을 바로 연다
    const url = new URL(window.location.href);
    if (url.searchParams.get("watch") === "1") {
      url.searchParams.delete("watch");
      window.history.replaceState(window.history.state, "", url);
      void syncWatchlist({ force: true }).then(openPanel);
    }
    window.addEventListener(WATCH_ADDED, onAdded);
    window.addEventListener("chajwo-auth-change", onAuth);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(OPEN_WATCHLIST, onOpen);
    return () => {
      window.removeEventListener("chajwo-auth-change", onAuth);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(OPEN_WATCHLIST, onOpen);
      window.removeEventListener(WATCH_ADDED, onAdded);
    };
  }, []);

  const closePanel = () => { setPanelOpen(false); setShownNews({}); };
  const hideNotice = () => {
    setHiddenCount(newsCount);
    try { sessionStorage.setItem(HIDDEN_KEY, String(newsCount)); } catch { /* 저장소를 쓸 수 없는 브라우저 */ }
  };
  const toggleButton = (hide: boolean) => {
    setButtonHidden(hide);
    setHiddenTip(hide);
    try { if (hide) localStorage.setItem(BUTTON_HIDDEN_KEY, "1"); else localStorage.removeItem(BUTTON_HIDDEN_KEY); } catch { /* 저장소를 쓸 수 없는 브라우저 */ }
  };
  useEffect(() => {
    if (!hiddenTip) return;
    const timer = setTimeout(() => setHiddenTip(false), 6000);
    return () => clearTimeout(timer);
  }, [hiddenTip]);
  const closeAsk = () => {
    setAskPush(false);
    try { localStorage.setItem(ASKED_KEY, "1"); } catch { /* 저장소를 쓸 수 없는 브라우저 */ }
  };
  const acceptAsk = async () => {
    if (!loggedIn) { setAskPush(false); setLoginOpen(true); return; }
    if (pushSupport() !== "ok") { closeAsk(); openPanel(); return; }
    const problem = await enablePush();
    if (problem) { setAskMessage(problem); return; }
    closeAsk();
  };
  // 알림을 쓸 수 없는 화면에서는 눌러도 안 되는 가격 알림 버튼을 숨긴다 (안내는 위쪽 새 거래 알림 칸이 한다)
  const canPriceAlert = proAccess && panelOpen && "Notification" in window && pushSupport() !== "inapp";
  const showNotice = !askPush && newsCount > hiddenCount && !panelOpen && !unreadInquiries && !/^\/(admin|dashboard)/.test(pathname);
  // 새 거래가 있는 단지를 위로 올린다
  const rows = [...watchlist].sort((a, b) => Number(Boolean(shownNews[b.aptId])) - Number(Boolean(shownNews[a.aptId])));

  // 지도 화면에는 아래쪽에 '목록 | 지도 보기'와 비교 바가 있어 그 위로 올린다
  const onMap = pathname === "/" || pathname === "/search";
  const compareBar = compareCount > 0 && (onMap || pathname.startsWith("/apt/"));
  const bottom = onMap ? (compareBar ? "bottom-48 md:bottom-20" : "bottom-[8.25rem] md:bottom-20") : compareBar ? "bottom-36 md:bottom-20" : "bottom-20";

  return (
    <>
      <CompareTray />
      {watchlistCount > 0 && !buttonHidden && !(onMap && mapCard) && (
      <div className={`fixed right-4 z-40 flex items-center rounded-full bg-rose-500 text-white shadow-lg ${bottom}`}>
        {/* 관심단지 FAB */}
        <button
          onClick={openPanel}
          className="flex items-center gap-2 rounded-l-full py-2.5 pl-4 pr-1 text-sm font-bold"
        >
          <span>❤️ 관심단지</span>
          <span className="bg-white text-rose-500 rounded-full w-5 h-5 flex items-center justify-center text-xs font-extrabold">
            {watchlistCount}
          </span>
          {newsCount > 0 && <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[11px] font-black leading-none text-slate-900">새 거래 {newsCount}</span>}
        </button>
        <button type="button" onClick={() => toggleButton(true)} aria-label="관심단지 버튼 숨기기" className="flex h-10 w-9 items-center justify-center rounded-r-full pr-1 text-white/80 hover:text-white">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      )}
      {hiddenTip && !panelOpen && (
        <div role="status" className={`fixed inset-x-4 z-40 mx-auto flex max-w-sm items-center gap-2 rounded-2xl bg-slate-900 py-2.5 pl-4 pr-2 text-xs leading-relaxed text-white shadow-xl ${bottom}`}>
          <span className="flex-1">버튼을 숨겼어요. 홈 화면 메뉴의 &lsquo;관심 단지&rsquo;에서 볼 수 있어요.</span>
          <button type="button" onClick={() => toggleButton(false)} className="h-9 shrink-0 rounded-xl px-3 font-bold text-blue-300 hover:text-white">되돌리기</button>
        </div>
      )}

      {showNotice && (
        <div role="status" className={`fixed inset-x-4 ${pathname === "/" ? "bottom-[calc(8.5rem+env(safe-area-inset-bottom))]" : "bottom-[calc(5rem+env(safe-area-inset-bottom))]"} z-[45] mx-auto flex max-w-sm items-center gap-2 rounded-2xl bg-slate-900 py-2 pl-4 pr-2 text-white shadow-xl md:bottom-6`}>
          <button type="button" onClick={openPanel} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-sm font-bold">
            <span className="truncate">❤️ 관심 단지에 새 매매 거래 {newsCount}건</span> <span className="ml-auto shrink-0 text-blue-300">보기 →</span>
          </button>
          <button type="button" onClick={hideNotice} aria-label="알림 닫기" className="h-9 w-9 shrink-0 rounded-xl text-slate-400 hover:text-white">✕</button>
        </div>
      )}
      {askPush && !panelOpen && (
        <div role="dialog" aria-label="새 거래 알림" className={`fixed inset-x-4 ${pathname === "/" ? "bottom-[calc(8.5rem+env(safe-area-inset-bottom))]" : "bottom-[calc(5rem+env(safe-area-inset-bottom))]"} z-[46] mx-auto max-w-sm rounded-2xl bg-slate-900 p-4 text-white shadow-xl md:bottom-6`}>
          <p className="text-sm font-extrabold">❤️ 저장했어요. 새 거래가 나오면 알려 드릴까요?</p>
          <p role="status" className="mt-1 text-xs leading-relaxed text-slate-300">{askMessage || "사이트를 닫아 두어도 하루 한 번, 낮 12시쯤 이 기기로 알려 드려요."}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={closeAsk} className="h-10 flex-1 rounded-xl bg-slate-700 text-sm font-bold text-slate-200 hover:bg-slate-600">괜찮아요</button>
            <button type="button" onClick={() => void acceptAsk()} className="h-10 flex-[2] rounded-xl bg-blue-600 text-sm font-extrabold hover:bg-blue-500">{loggedIn ? "알림 받기" : "로그인하고 알림 받기"}</button>
          </div>
        </div>
      )}
      {loginOpen && <UnifiedAuthModal isOpen initialMode="login" onClose={() => setLoginOpen(false)} />}

      {/* 슬라이드업 패널 */}
      {panelOpen && (
        <>
          {/* 배경 오버레이 */}
          <div
            className="fixed inset-0 bg-black/30 z-40 backdrop-blur-sm"
            onClick={closePanel}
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
                onClick={closePanel}
                aria-label="닫기"
                className="text-slate-400 hover:text-slate-600 text-xl leading-none"
              >
                ✕
              </button>
            </div>

            {/* 콘텐츠 */}
            <div className="flex-1 overflow-y-auto px-5 pb-6">

              <div className="space-y-3">
                {buttonHidden && watchlistCount > 0 && (
                  <button type="button" onClick={() => toggleButton(false)} className="flex w-full items-center justify-between rounded-2xl border border-slate-200 px-4 py-2.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50">
                    오른쪽 아래 관심단지 버튼을 숨긴 상태예요. <span className="shrink-0 font-black text-blue-700">다시 보이기</span>
                  </button>
                )}
                {loggedIn ? (
                  <WatchPushSwitch />
                ) : (
                  <button type="button" onClick={() => { closePanel(); setLoginOpen(true); }} className="flex w-full items-center gap-2 rounded-2xl bg-blue-50 px-4 py-3 text-left text-xs font-semibold leading-relaxed text-blue-900 hover:bg-blue-100">
                    <span className="flex-1">지금은 이 브라우저에만 저장돼요. 로그인하면 다른 기기에서도 보이고, 새 거래가 나오면 알려 드려요.</span>
                    <span className="shrink-0 font-black text-blue-700">로그인 →</span>
                  </button>
                )}
                {canPriceAlert && watchlist.length > 0 && <p className="text-xs text-slate-500">가격 알림: 사이트에 들어왔을 때 저장할 때 가격과 달라졌으면 알려 드립니다.</p>}
                {alertMessage && <p role="status" className="text-xs font-medium text-indigo-600">{alertMessage}</p>}
                {watchlist.length === 0 ? (
                  <div className="text-center text-slate-400 py-10 text-sm">
                    <div className="text-3xl mb-2">💔</div>
                    관심 단지가 없습니다.<br />단지 카드의 ❤️ 버튼으로 추가하세요.
                  </div>
                ) : (
                  rows.map((item) => (
                    <div key={item.aptId} className={`rounded-2xl border px-4 py-3 ${shownNews[item.aptId] ? "border-amber-200 bg-amber-50" : "border-slate-100 bg-slate-50"}`}>
                    <div className="flex items-center justify-between">
                      <Link
                        href={`/apt/${item.aptId}`}
                        onClick={closePanel}
                        className="flex-1 min-w-0"
                      >
                        <div className="font-bold text-slate-800 text-sm truncate">{item.aptName}</div>
                        <div className="text-xs text-slate-400 mt-0.5">{item.region.endsWith(item.district) ? item.region : `${item.region} ${item.district}`}</div>
                        {item.priceAtSave && (
                          <div className="text-xs text-rose-500 font-medium mt-0.5">
                            저장 시 시세 {(item.priceAtSave / 10000).toFixed(1)}억
                          </div>
                        )}
                      </Link>
                      <div className="ml-3 flex items-center gap-2">
                        {canPriceAlert && <button type="button" onClick={() => void togglePriceAlert(item)} className={`rounded-lg px-2 py-1 text-[11px] font-bold ${item.alertEnabled ? "bg-indigo-100 text-indigo-700" : "bg-white text-slate-500 border border-slate-200"}`} aria-pressed={item.alertEnabled}>{item.alertEnabled ? "가격 알림 켬" : "가격 알림"}</button>}
                        <button onClick={() => removeFromWatchlist(item.aptId)} className="text-slate-300 hover:text-red-400 transition-colors text-lg" title="관심단지 삭제">×</button>
                      </div>
                    </div>
                    {shownNews[item.aptId] && (
                      <div className="mt-2 border-t border-amber-200 pt-2">
                        <p className="mb-1 text-[11px] font-black text-amber-800">새로 신고된 매매 {shownNews[item.aptId].length}건</p>
                        <ul className="space-y-1">{shownNews[item.aptId].slice(0, 5).map((sale) => <NewSaleRow key={sale.id} sale={sale} />)}</ul>
                        {shownNews[item.aptId].length > 5 && <p className="mt-1 text-[11px] text-slate-500">외 {shownNews[item.aptId].length - 5}건은 단지 화면의 실거래 내역에서 볼 수 있습니다.</p>}
                      </div>
                    )}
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
