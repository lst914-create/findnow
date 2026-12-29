"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

type Place = { id: string; name: string; category: string; address: string; lat: number; lng: number };
type Result = {
  id: string; name: string; region: string; district: string;
  price: number; pyeong: number; areaSqm: number; dealDate: string; floor: number | null; tradeCount: number;
  builtYear: number | null; households: number;
  distanceKm: number; estMinutes: number; carMinutes: number | null; carKm: number | null;
};
type Stats = { nearby: number; priced: number; matched: number; radiusKm: number; cheapest: number | null };

const POPULAR = ["삼성전자 수원사업장", "삼성전자 평택캠퍼스", "SK하이닉스 이천", "현대자동차 본사 양재사옥", "네이버 본사", "카카오판교아지트", "LG디스플레이 파주공장", "여의도 IFC", "정부서울청사", "정부세종청사"];
const MINUTES = [15, 20, 30, 40, 60];
const PYEONG = [
  { key: "all", label: "전체", min: 0, max: 100 },
  { key: "small", label: "20평 미만", min: 0, max: 19 },
  { key: "20", label: "20평대", min: 20, max: 29 },
  { key: "30", label: "30평대", min: 30, max: 39 },
  { key: "40", label: "40평 이상", min: 40, max: 100 },
] as const;
const HOUSEHOLDS = [0, 300, 500, 1000];
const AGES = [0, 5, 10, 20];
const SORTS = [
  { key: "commute", label: "통근 짧은 순" },
  { key: "price", label: "가격 낮은 순" },
  { key: "size", label: "넓은 순" },
  { key: "new", label: "신축 순" },
  { key: "big", label: "대단지 순" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

/** 만원 → "5억 7,250만" */
export function formatManwon(value: number) {
  const eok = Math.floor(value / 10000), rest = Math.round(value % 10000);
  if (!eok) return `${rest.toLocaleString()}만`;
  return rest ? `${eok}억 ${rest.toLocaleString()}만` : `${eok}억`;
}
const minutesOf = (r: Result) => r.carMinutes ?? r.estMinutes;
/** "경기 수원영통구" → "경기 수원시 영통구" (광역시의 구는 그대로) */
const regionLabel = (region: string) =>
  /^(서울|부산|대구|인천|광주|대전|울산|세종)/.test(region) ? region : region.replace(/^(\S+) (\S{2})(\S+구)$/, "$1 $2시 $3");

export default function CommuteFinderClient() {
  const router = useRouter();
  const params = useSearchParams();

  // 회사 (URL에 저장해 공유할 수 있게)
  const [company, setCompany] = useState<Place | null>(() => {
    const lat = Number(params.get("lat")), lng = Number(params.get("lng"));
    return lat && lng ? { id: "url", name: params.get("c") || "선택한 회사", category: "", address: params.get("addr") || "", lat, lng } : null;
  });
  const [query, setQuery] = useState(params.get("c") || "");
  const [places, setPlaces] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);

  // 조건
  const [mode, setMode] = useState<"sale" | "jeonse">(params.get("mode") === "jeonse" ? "jeonse" : "sale");
  const [budgetEok, setBudgetEok] = useState(() => Number(params.get("budget")) / 10000 || 6);
  const [minutes, setMinutes] = useState(() => Number(params.get("minutes")) || 30);
  const [pyeong, setPyeong] = useState<(typeof PYEONG)[number]["key"]>(() => (PYEONG.find((p) => p.key === params.get("py"))?.key ?? "all"));
  const [households, setHouseholds] = useState(() => Number(params.get("hh")) || 0);
  const [age, setAge] = useState(() => Number(params.get("age")) || 0);
  const [sort, setSort] = useState<SortKey>("commute");

  // 대출 포함 계산기 (매매)
  const [showLoan, setShowLoan] = useState(false);
  const [cashEok, setCashEok] = useState(3);
  const [ltv, setLtv] = useState(0.7);

  const [results, setResults] = useState<Result[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(24);

  const budget = Math.round(budgetEok * 10000);
  const py = PYEONG.find((p) => p.key === pyeong)!;

  // 대출 포함 살 수 있는 최대 가격(대략): 보유 현금 + 대출(가격×비율, 최대 6억) - 취득세 등 부대비용 1.5%
  const loanMax = useMemo(() => {
    const cash = cashEok * 10000, cost = 0.015, cap = 60000;
    let price = cash / (1 - ltv + cost);
    if (price * ltv > cap) price = (cash + cap) / (1 + cost);
    return Math.floor(price / 500) * 500;
  }, [cashEok, ltv]);

  const findPlaces = async (text: string, pickFirst = false) => {
    const q = text.trim();
    if (q.length < 2) return;
    setSearching(true);
    setPlaceError(null);
    try {
      const response = await fetch(`/api/commute/company?q=${encodeURIComponent(q)}`);
      const data = (await response.json()) as { places?: Place[]; error?: string };
      const list = data.places || [];
      if (!response.ok) setPlaceError(data.error || "회사 위치를 찾지 못했습니다.");
      else if (!list.length) setPlaceError("검색 결과가 없습니다. 회사 이름과 지역을 함께 넣어 보세요 (예: 삼성전자 수원).");
      if (pickFirst && list[0]) choose(list[0]);
      else setPlaces(list);
    } catch {
      setPlaceError("네트워크 연결을 확인해 주세요.");
    } finally {
      setSearching(false);
    }
  };

  const choose = (place: Place) => {
    setCompany(place);
    setQuery(place.name);
    setPlaces([]);
  };

  const firstLoad = useRef(true);
  const savedScroll = useRef<number | null>(null);
  const resultKey = useRef("");

  function rememberList() {
    if (!company || !results || !resultKey.current) return;
    try {
      sessionStorage.setItem("commute:list", JSON.stringify({
        path: resultKey.current, results, stats, sort, shown, y: window.scrollY, at: Date.now(),
      }));
    } catch { /* 저장 공간이 부족해도 상세 화면으로 이동한다. */ }
  }

  useEffect(() => {
    if (savedScroll.current === null || !results) return;
    const y = savedScroll.current;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: "instant" });
      savedScroll.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [results]);

  // 회사·조건이 바뀌면 다시 찾는다.
  useEffect(() => {
    if (!company) return;
    const search = new URLSearchParams({
      lat: company.lat.toFixed(5), lng: company.lng.toFixed(5), mode, budget: String(budget), minutes: String(minutes),
      minPy: String(py.min), maxPy: String(py.max), hh: String(households), age: String(age),
    });
    const share = new URLSearchParams({ c: company.name, addr: company.address, lat: company.lat.toFixed(5), lng: company.lng.toFixed(5), mode, budget: String(budget), minutes: String(minutes), py: pyeong, hh: String(households), age: String(age) });
    const path = `/commute?${share.toString()}`;
    if (location.pathname + location.search !== path) router.replace(path, { scroll: false });
    if (firstLoad.current) {
      try {
        const saved = JSON.parse(sessionStorage.getItem("commute:list") || "null");
        if (saved?.path === path && Array.isArray(saved.results) && Date.now() - saved.at < 30 * 60_000) {
          resultKey.current = path;
          savedScroll.current = saved.y;
          setResults(saved.results);
          setStats(saved.stats);
          setShown(saved.shown);
          setSort(saved.sort);
          setLoading(false);
          return;
        }
      } catch { /* 저장된 목록을 읽지 못하면 다시 조회한다. */ }
    }
    firstLoad.current = false;
    let alive = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      fetch(`/api/commute/search?${search.toString()}`)
        .then(async (response) => {
          const data = (await response.json()) as { results?: Result[]; stats?: Stats; error?: string };
          if (!alive) return;
          if (!response.ok) { setError(data.error || "검색하지 못했습니다."); return; }
          resultKey.current = path;
          setResults(data.results || []);
          setStats(data.stats || null);
          setShown(24);
        })
        .catch(() => alive && setError("네트워크 연결을 확인해 주세요."))
        .finally(() => alive && setLoading(false));
    }, 350);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [company, mode, budget, minutes, py.min, py.max, pyeong, households, age, router]);

  const sorted = useMemo(() => {
    const list = [...(results || [])];
    if (sort === "price") list.sort((a, b) => a.price - b.price);
    else if (sort === "size") list.sort((a, b) => b.pyeong - a.pyeong || a.price - b.price);
    else if (sort === "new") list.sort((a, b) => (b.builtYear || 0) - (a.builtYear || 0));
    else if (sort === "big") list.sort((a, b) => b.households - a.households);
    return list;
  }, [results, sort]);

  const best = useMemo(() => {
    if (!results?.length) return null;
    const fastest = results.reduce((a, b) => (minutesOf(b) < minutesOf(a) ? b : a));
    const cheapest = results.reduce((a, b) => (b.price < a.price ? b : a));
    const newest = results.filter((r) => r.builtYear).reduce<Result | null>((a, b) => (!a || (b.builtYear || 0) > (a.builtYear || 0) ? b : a), null);
    return { fastest, cheapest, newest };
  }, [results]);

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${active ? "border-violet-600 bg-violet-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`;

  return (
    <>
    <div className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
        <Link href="/" aria-label="찾아줘 홈으로" className="flex items-center gap-2 rounded-xl transition active:scale-95">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white shadow-sm">F</span>
          <span className="text-lg font-black text-blue-700">찾아줘</span>
        </Link>
        <span className="text-sm font-semibold text-slate-400">직장 근처 찾기</span>
        <Link href="/" className="ml-auto text-sm font-semibold text-slate-500 hover:text-slate-900">홈 →</Link>
      </div>
    </div>
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <header className="mb-6">
        <p className="text-xs font-black tracking-wide text-violet-600">NEW · 직장 기준 아파트 찾기</p>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">회사까지 가깝고, 내 예산에 맞는 아파트</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">다니는 회사를 고르고 예산과 통근 시간을 정하면, 최근 실거래가로 조건에 맞는 단지를 찾아 실제 자동차 통근 시간 순으로 보여 드려요.</p>
      </header>

      {/* 1. 회사 */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-sm font-black text-slate-900">① 다니는 회사</h2>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void findPlaces(query); }}>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="회사 이름 (예: 삼성전자 수원, 판교 카카오)" aria-label="회사 이름"
            className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-200" />
          <button type="submit" disabled={searching} className="shrink-0 rounded-2xl bg-violet-600 px-5 py-3 text-sm font-black text-white shadow-sm transition-all hover:bg-violet-500 active:scale-95 disabled:opacity-60">
            {searching ? "찾는 중" : "회사 찾기"}
          </button>
        </form>
        {placeError && <p className="mt-2 text-xs font-bold text-rose-600">{placeError}</p>}
        {places.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
            {places.map((place) => (
              <li key={place.id}>
                <button type="button" onClick={() => choose(place)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-violet-50 active:bg-violet-100">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-900">{place.name}</span>
                    <span className="block truncate text-xs text-slate-500">{place.address}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">{place.category}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {company ? (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-violet-50 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-black text-violet-900">🏢 {company.name}</p>
              {company.address && <p className="truncate text-xs text-violet-700">{company.address}</p>}
            </div>
            <button type="button" onClick={() => { router.replace("/commute", { scroll: false }); setCompany(null); setResults(null); setStats(null); setQuery(""); }} className="shrink-0 text-xs font-bold text-violet-700 underline">바꾸기</button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="mr-1 self-center text-[11px] font-bold text-slate-400">많이 찾는 회사</span>
            {POPULAR.map((name) => (
              <button key={name} type="button" onClick={() => { setQuery(name); void findPlaces(name, true); }} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-600 transition-all hover:border-violet-300 hover:text-violet-700 active:scale-95">
                {name}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 2. 조건 */}
      <section className="mt-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-sm font-black text-slate-900">② 내 예산과 조건</h2>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold text-slate-500">거래</p>
            <div className="mt-2 flex gap-1.5">
              <button type="button" className={chip(mode === "sale")} onClick={() => setMode("sale")}>매매</button>
              <button type="button" className={chip(mode === "jeonse")} onClick={() => setMode("jeonse")}>전세</button>
            </div>
          </div>
          <div>
            <label htmlFor="budget" className="text-xs font-bold text-slate-500">{mode === "sale" ? "매매가" : "전세금"} 상한 <span className="text-violet-700">{formatManwon(budget)}</span> 이하</label>
            <div className="mt-2 flex items-center gap-3">
              <input id="budget" type="range" min={1} max={30} step={0.5} value={budgetEok} onChange={(e) => setBudgetEok(Number(e.target.value))} className="flex-1 accent-violet-600" />
              <input type="number" min={0.5} max={100} step={0.5} value={budgetEok} onChange={(e) => setBudgetEok(Math.max(0.5, Number(e.target.value) || 0.5))} aria-label="예산(억)" className="w-20 rounded-xl border border-slate-200 px-2 py-1.5 text-right text-sm font-bold" />
              <span className="text-xs font-bold text-slate-500">억</span>
            </div>
            {mode === "sale" && (
              <button type="button" onClick={() => setShowLoan((v) => !v)} className="mt-2 text-xs font-bold text-violet-700 underline">
                {showLoan ? "대출 계산 닫기" : "💰 보유 현금 + 대출로 살 수 있는 금액 계산"}
              </button>
            )}
          </div>
        </div>

        {mode === "sale" && showLoan && (
          <div className="mt-4 rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600">보유 현금
                <span className="mt-1.5 flex items-center gap-2">
                  <input type="number" min={0} step={0.5} value={cashEok} onChange={(e) => setCashEok(Math.max(0, Number(e.target.value) || 0))} className="w-24 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-right text-sm font-bold" />
                  <span>억</span>
                </span>
              </label>
              <div className="text-xs font-bold text-slate-600">주택담보대출 비율(LTV)
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[{ v: 0.8, l: "생애최초 80%" }, { v: 0.7, l: "일반 70%" }, { v: 0.4, l: "규제지역 40%" }].map((o) => (
                    <button key={o.v} type="button" className={chip(ltv === o.v)} onClick={() => setLtv(o.v)}>{o.l}</button>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-3">
              <p className="text-sm text-slate-700">대략 <b className="text-lg font-black text-violet-700">{formatManwon(loanMax)}</b>까지 살 수 있어요</p>
              <button type="button" onClick={() => setBudgetEok(Math.round(loanMax / 5000) / 2)} className="rounded-xl bg-violet-600 px-3 py-2 text-xs font-black text-white transition-all hover:bg-violet-500 active:scale-95">이 금액으로 찾기</button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">대출은 집값×비율, 최대 6억으로 계산하고 취득세 등 부대비용 1.5%를 뺐어요. 실제 한도는 소득(DSR)·주택 수·지역 규제에 따라 달라지니 은행에서 꼭 확인하세요.</p>
          </div>
        )}

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold text-slate-500">자동차 통근 시간</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {MINUTES.map((m) => <button key={m} type="button" className={chip(minutes === m)} onClick={() => setMinutes(m)}>{m}분 이내</button>)}
            </div>
          </div>
          <div>
            <p className="text-xs font-bold text-slate-500">평형 (최근 거래 기준)</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PYEONG.map((p) => <button key={p.key} type="button" className={chip(pyeong === p.key)} onClick={() => setPyeong(p.key)}>{p.label}</button>)}
            </div>
          </div>
          <div>
            <p className="text-xs font-bold text-slate-500">단지 규모</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {HOUSEHOLDS.map((h) => <button key={h} type="button" className={chip(households === h)} onClick={() => setHouseholds(h)}>{h ? `${h.toLocaleString()}세대 이상` : "전체"}</button>)}
            </div>
          </div>
          <div>
            <p className="text-xs font-bold text-slate-500">연식</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AGES.map((a) => <button key={a} type="button" className={chip(age === a)} onClick={() => setAge(a)}>{a ? `${a}년 이내` : "전체"}</button>)}
            </div>
          </div>
        </div>
      </section>

      {/* 3. 결과 */}
      <section className="mt-6" aria-live="polite">
        {!company && (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center text-sm text-slate-500">회사를 고르면 조건에 맞는 아파트가 여기에 나와요.</div>
        )}
        {company && error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{error}</p>}
        {company && loading && !results && <div className="rounded-3xl bg-slate-50 px-6 py-10 text-center text-sm font-bold text-slate-500">실거래가와 통근 시간을 계산하고 있어요…</div>}

        {company && results && stats && (
          <>
            <div className="rounded-3xl bg-gradient-to-br from-violet-600 to-indigo-600 p-5 text-white shadow-lg sm:p-6">
              <p className="text-xs font-bold text-violet-100">조건 분석</p>
              <p className="mt-1 text-lg font-black leading-snug sm:text-xl">
                {company.name}에서 차로 {minutes}분 안, {mode === "sale" ? "매매" : "전세"} {formatManwon(budget)} 이하{py.key !== "all" ? ` · ${py.label}` : ""}
                {" "}단지 <span className="text-amber-300">{stats.matched.toLocaleString()}곳</span>
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-white/10 px-2 py-3"><p className="text-[11px] text-violet-100">반경 {stats.radiusKm}km 단지</p><p className="text-lg font-black tabular-nums">{stats.nearby.toLocaleString()}</p></div>
                <div className="rounded-2xl bg-white/10 px-2 py-3"><p className="text-[11px] text-violet-100">최근 {mode === "sale" ? "매매" : "전세"} 거래</p><p className="text-lg font-black tabular-nums">{stats.priced.toLocaleString()}</p></div>
                <div className="rounded-2xl bg-white/20 px-2 py-3"><p className="text-[11px] text-violet-50">모든 조건 충족</p><p className="text-lg font-black tabular-nums">{stats.matched.toLocaleString()}</p></div>
              </div>
              {best && (
                <ul className="mt-4 space-y-1.5 text-sm">
                  <li>🚗 가장 가까운 곳: <Link onNavigate={rememberList} href={`/apt/${best.fastest.id}?from=commute`} className="font-black underline">{best.fastest.name}</Link> · {best.fastest.carMinutes != null ? `${best.fastest.carMinutes}분` : `약 ${best.fastest.estMinutes}분`} · {formatManwon(best.fastest.price)}</li>
                  <li>💸 가장 저렴한 곳: <Link onNavigate={rememberList} href={`/apt/${best.cheapest.id}?from=commute`} className="font-black underline">{best.cheapest.name}</Link> · {formatManwon(best.cheapest.price)} · {best.cheapest.pyeong}평</li>
                  {best.newest && <li>✨ 가장 새 아파트: <Link onNavigate={rememberList} href={`/apt/${best.newest.id}?from=commute`} className="font-black underline">{best.newest.name}</Link> · {best.newest.builtYear}년 · {formatManwon(best.newest.price)}</li>}
                </ul>
              )}
              {!results.length && (
                <p className="mt-4 rounded-2xl bg-white/15 px-4 py-3 text-sm leading-relaxed">
                  조건에 맞는 단지가 없어요.{" "}
                  {stats.cheapest ? <>같은 조건에서 가장 낮은 실거래가는 <b>{formatManwon(stats.cheapest)}</b>이에요. 예산을 올리거나 </> : null}
                  통근 시간을 늘려 보세요.
                </p>
              )}
            </div>

            {results.length > 0 && (
              <>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {SORTS.map((s) => <button key={s.key} type="button" className={chip(sort === s.key)} onClick={() => setSort(s.key)}>{s.label}</button>)}
                  </div>
                  {loading && <span className="text-xs font-bold text-slate-400">다시 계산 중…</span>}
                </div>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                  {sorted.slice(0, shown).map((r) => (
                    <li key={r.id}>
                      <Link onNavigate={rememberList} href={`/apt/${r.id}?from=commute`} className="block h-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md active:scale-[0.99]">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-base font-black text-slate-900">{r.name}</p>
                            <p className="truncate text-xs text-slate-500">{regionLabel(r.region)} {r.district}</p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black ${r.carMinutes != null ? "bg-violet-100 text-violet-800" : "bg-slate-100 text-slate-600"}`}>
                            🚗 {r.carMinutes != null ? `${r.carMinutes}분` : `약 ${r.estMinutes}분`}
                          </span>
                        </div>
                        <p className="mt-3 text-xl font-black tabular-nums text-slate-900">{formatManwon(r.price)}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{r.pyeong}평({r.areaSqm}㎡) · {r.dealDate.replaceAll("-", ".")}{r.floor ? ` · ${r.floor}층` : ""}</p>
                        <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold text-slate-600">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5">{r.carKm != null ? `도로 ${r.carKm}km` : `직선 ${r.distanceKm}km`}</span>
                          {r.builtYear ? <span className="rounded-full bg-slate-100 px-2 py-0.5">{r.builtYear}년 준공</span> : null}
                          {r.households ? <span className="rounded-full bg-slate-100 px-2 py-0.5">{r.households.toLocaleString()}세대</span> : null}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
                {sorted.length > shown && (
                  <button type="button" onClick={() => setShown((n) => n + 24)} className="mt-4 w-full rounded-2xl bg-slate-100 py-3 text-sm font-bold text-slate-600 transition-all hover:bg-slate-200 active:scale-[0.99]">
                    더 보기 ({shown} / {sorted.length})
                  </button>
                )}
                <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
                  가격은 국토교통부 실거래가 중 단지의 최근 대표 거래예요. 통근 시간은 가까운 단지부터 카카오 길찾기로 계산한 자동차 시간이고, &lsquo;약&rsquo;이 붙은 곳은 거리로 어림한 값이에요. 출퇴근 시간대 교통 상황에 따라 달라질 수 있어요.
                </p>
              </>
            )}
          </>
        )}
      </section>
    </main>
    </>
  );
}
