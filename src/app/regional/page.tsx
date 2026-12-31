"use client";

import { withTestView } from "@/lib/testView";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import { RegionalPlace, RegionalCategory, getCategoryLabel } from "@/lib/regionalApi";
import { distanceMeters, formatDistance, openStateNow, walkMinutes, type LatLng } from "@/lib/regionalNearby";
import { loadKakaoMap } from "@/lib/kakaoMapLoader";
import RegionalPlacesMap, { type MapPartner } from "@/components/RegionalPlacesMap";
import { locate } from "@/lib/savedLocation";

type Station = { name: string; distance: number } | null;
type FoundItem = { id: string; name: string; kind: string; date: string; keeper: string; image?: string };
type PartnerEvent = MapPartner & { region: string; tagline?: string; posts: { id: string; kind: string; title: string; ends_at?: string | null }[] };

const STATION_CACHE = "findnow_regional_station_v1";
function readStationCache(): Record<string, Station> {
  try { return JSON.parse(sessionStorage.getItem(STATION_CACHE) || "{}"); } catch { return {}; }
}
const stationKey = (p: { lat: number; lng: number }) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;

// 아파트 찾기와 동일한 전국 17개 시·도 및 시·군·구 매핑
const NATIONWIDE_REGIONS: Record<string, { fullName: string; sigungus: string[] }> = {
  "서울": {
    fullName: "서울특별시",
    sigungus: [
      "강남구", "강동구", "강북구", "강서구", "관악구", "광진구", "구로구", "금천구",
      "노원구", "도봉구", "동대문구", "동작구", "마포구", "서대문구", "서초구", "성동구",
      "성북구", "송파구", "양천구", "영등포구", "용산구", "은평구", "종로구", "중구", "중랑구"
    ]
  },
  "경기": {
    fullName: "경기도",
    sigungus: [
      "수원영통구", "수원팔달구", "수원장안구", "수원권선구",
      "성남분당구", "성남수정구", "성남중원구",
      "고양일산동구", "고양일산서구", "고양덕양구",
      "용인수지구", "용인기흥구", "용인처인구",
      "안양동안구", "안양만안구",
      "부천원미구", "부천소사구", "부천오정구",
      "안산단원구", "안산상록구",
      "화성동탄구", "화성병점구", "화성만세구", "화성효행구",
      "남양주시", "평택시", "시흥시", "파주시", "의정부시", "김포시", "광명시",
      "광주시", "군포시", "이천시", "오산시", "하남시", "양주시", "구리시",
      "안성시", "포천시", "의왕시", "여주시", "양평군", "동두천시", "과천시", "가평군", "연천군"
    ]
  },
  "인천": {
    fullName: "인천광역시",
    sigungus: ["연수구", "남동구", "부평구", "서해구", "검단구", "미추홀구", "계양구", "중구", "동구", "영종구", "제물포구", "강화군", "옹진군"]
  },
  "부산": {
    fullName: "부산광역시",
    sigungus: [
      "해운대구", "수영구", "동래구", "남구", "연제구", "부산진구", "금정구", "북구",
      "강서구", "사상구", "사하구", "영도구", "중구", "서구", "동구", "기장군"
    ]
  },
  "대구": {
    fullName: "대구광역시",
    sigungus: ["수성구", "달서구", "중구", "동구", "서구", "남구", "북구", "달성군", "군위군"]
  },
  "대전": {
    fullName: "대전광역시",
    sigungus: ["유성구", "서구", "중구", "동구", "대덕구"]
  },
  "광주": {
    fullName: "광주광역시",
    sigungus: ["광산구", "서구", "남구", "북구", "동구"]
  },
  "울산": {
    fullName: "울산광역시",
    sigungus: ["남구", "중구", "북구", "동구", "울주군"]
  },
  "세종": {
    fullName: "세종특별자치시",
    sigungus: ["세종시 전체"]
  },
  "강원": {
    fullName: "강원특별자치도",
    sigungus: [
      "춘천시", "원주시", "강릉시", "속초시", "동해시", "삼척시", "태백시",
      "홍천군", "횡성군", "영월군", "평창군", "정선군", "철원군", "화천군", "양구군", "인제군", "고성군", "양양군"
    ]
  },
  "충북": {
    fullName: "충청북도",
    sigungus: [
      "청주흥덕구", "청주상당구", "청주청원구", "청주서원구",
      "충주시", "제천시", "보은군", "옥천군", "영동군", "증평군", "진천군", "괴산군", "음성군", "단양군"
    ]
  },
  "충남": {
    fullName: "충청남도",
    sigungus: [
      "천안서북구", "천안동남구", "아산시", "서산시", "당진시", "공주시", "논산시",
      "보령시", "계룡시", "홍성군", "예산군", "부여군", "서천군", "청양군", "태안군", "금산군"
    ]
  },
  "전북": {
    fullName: "전북특별자치도",
    sigungus: [
      "전주완산구", "전주덕진구", "익산시", "군산시", "정읍시", "남원시", "김제시",
      "완주군", "진안군", "무주군", "장수군", "임실군", "순창군", "고창군", "부안군"
    ]
  },
  "전남": {
    fullName: "전라남도",
    sigungus: [
      "순천시", "여수시", "목포시", "나주시", "광양시", "담양군", "곡성군", "구례군",
      "고흥군", "보성군", "화순군", "장흥군", "강진군", "해남군", "영암군", "무안군", "함평군", "영광군", "장성군", "완도군", "진도군", "신안군"
    ]
  },
  "경북": {
    fullName: "경상북도",
    sigungus: [
      "포항남구", "포항북구", "구미시", "경주시", "경산시", "안동시", "김천시", "영주시",
      "영천시", "상주시", "문경시", "의성군", "청송군", "영양군", "영덕군", "청도군", "고령군", "성주군", "칠곡군", "예천군", "봉화군", "울진군", "울릉군"
    ]
  },
  "경남": {
    fullName: "경상남도",
    sigungus: [
      "창원의창구", "창원성산구", "창원마산합포구", "창원마산회원구", "창원진해구",
      "김해시", "양산시", "진주시", "거제시", "통영시", "사천시", "밀양시",
      "함안군", "거창군", "창녕군", "고성군", "하동군", "합천군", "남해군", "산청군", "함양군", "의령군"
    ]
  },
  "제주": {
    fullName: "제주특별자치도",
    sigungus: ["제주시", "서귀포시"]
  }
};

const CATEGORY_TABS = [
  { label: "전체 모아보기", value: "all", icon: "🌟" },
  { label: "관광지 / 명소", value: "tourist", icon: "🏞️" },
  { label: "관광·문화시설", value: "facility", icon: "🏛️" },
  { label: "지역 대표 맛집", value: "food", icon: "🍽️" },
  { label: "특수·복합시설", value: "special", icon: "🛍️" },
];

export default function RegionalInfoPage() {
  const [sido, setSido] = useState("서울");
  const [sigungu, setSigungu] = useState("강남구");
  const [selectedCategory, setSelectedCategory] = useState<RegionalCategory | "all">("all");
  const [searchOpen, setSearchOpen] = useState(false); // 휴대폰에서 검색창을 펼쳤는지
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (searchOpen) searchInputRef.current?.focus(); }, [searchOpen]);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [places, setPlaces] = useState<RegionalPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    touristCount: 0,
    facilityCount: 0,
    specialCount: 0,
    foodCount: 0,
  });

  // 근처 보기: 기준 위치(아파트·내 위치), 지도/목록, 가까운 역, 습득물, 파트너 이벤트
  const [view, setView] = useState<"list" | "map">("list");
  const [origin, setOrigin] = useState<(LatLng & { label: string }) | null>(null);
  const [locating, setLocating] = useState(false);
  const [stations, setStations] = useState<Record<string, Station>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const [found, setFound] = useState<{ kept: number; items: FoundItem[] } | null>(null);
  const [partnerEvents, setPartnerEvents] = useState<PartnerEvent[]>([]);

  // 현재 선택된 지역 문자열 (API 호출용)
  const selectedRegion = sigungu === "전체" ? sido : `${sido} ${sigungu}`;
  const lostFoundQuery = new URLSearchParams({ sido, ...(sigungu !== "전체" ? { district: sigungu } : {}) }).toString();

  // 아파트 상세에서 넘어온 경우: ?region=서울 성동구&lat=..&lng=..&from=단지명
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const timer = window.setTimeout(() => {
      const [qSido, ...qRest] = (q.get("region") || "").trim().split(/\s+/);
      if (qSido && NATIONWIDE_REGIONS[qSido]) {
        setSido(qSido);
        const sg = qRest.join("");
        setSigungu(NATIONWIDE_REGIONS[qSido].sigungus.find((x) => x.replace(/\s/g, "") === sg) || "전체");
      }
      const lat = Number(q.get("lat")), lng = Number(q.get("lng"));
      if (lat > 0 && lng > 0) setOrigin({ lat, lng, label: q.get("from") || "선택한 아파트" });
      if (q.get("view") === "map") setView("map");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);


  const nearRef = useRef<LatLng | null>(null);

  const useMyLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    void locate({ enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }).then((pos) => {
      if (pos) setOrigin({ ...pos, label: "내 위치" });
      setLocating(false);
    });
  };

  // 기준 위치가 있으면 가까운 순, 영업 중만 보기 필터
  const shownPlaces = useMemo(() => {
    let list = places.map((p) => ({ ...p, distanceMeters: origin && p.lat > 0 ? distanceMeters(origin, p) : undefined }));
    if (openOnly) list = list.filter((p) => p.category === "food" && openStateNow(p.openTime, p.restDate).state === "open");
    if (origin) list = [...list].sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
    return list;
  }, [places, origin, openOnly]);
  const openNowCount = useMemo(() => places.filter((p) => p.category === "food" && openStateNow(p.openTime, p.restDate).state === "open").length, [places]);

  // 가까운 지하철역: 방문자 브라우저의 카카오 지도 SDK로 찾는다 (사이트 서버를 쓰지 않음). 세션 동안 저장.
  useEffect(() => {
    const targets = places.filter((p) => p.lat > 0 && p.lng > 0).slice(0, 48);
    if (!targets.length) return;
    let cancelled = false;
    const cached = readStationCache();
    const timer = window.setTimeout(() => setStations((old) => ({ ...old, ...cached })), 0);
    const missing = targets.filter((p) => !(stationKey(p) in cached));
    if (!missing.length) return () => { cancelled = true; window.clearTimeout(timer); };
    loadKakaoMap().then(async (kakao) => {
      if (!kakao.services) return;
      const ps = new kakao.services.Places();
      for (const p of missing) {
        if (cancelled) return;
        const station = await new Promise<Station>((resolve) => {
          ps.categorySearch("SW8", (data: { place_name: string; distance: string }[], status: string) => {
            if (status !== kakao.services.Status.OK || !data.length) return resolve(null);
            resolve({ name: data[0].place_name.replace(/\s*\(.*\)$/, "").replace(/(수도권|서울|부산|대구|광주|대전)\s*\S*선\s*/, "").trim(), distance: Number(data[0].distance) });
          }, { location: new kakao.LatLng(p.lat, p.lng), radius: 2000, sort: kakao.services.SortBy.DISTANCE });
        });
        cached[stationKey(p)] = station;
        if (!cancelled) setStations((old) => ({ ...old, [stationKey(p)]: station }));
      }
      try { sessionStorage.setItem(STATION_CACHE, JSON.stringify(cached)); } catch { /* 저장 못 해도 다음에 다시 찾는다 */ }
    }).catch(() => undefined);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [places]);

  // 우리 동네 습득물(경찰청)과 로컬 파트너 이벤트
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { setFound(null); setPartnerEvents([]); }, 0);
    fetch(`/api/lost-found?${lostFoundQuery}&limit=6`)
      .then((r) => r.json()).then((d) => { if (active) setFound({ kept: d.kept || 0, items: d.items || [] }); }).catch(() => { if (active) setFound({ kept: 0, items: [] }); });
    const regionWord = sigungu === "전체" ? sido : sigungu.replace(/(시|군|구)$/, "");
    fetch(withTestView(`/api/partners?role=business&region=${encodeURIComponent(regionWord)}`))
      .then((r) => r.json())
      .then((d: { partners?: { id: string; display_name: string; category?: string | null; lat?: number | null; lng?: number | null; region: string; tagline?: string }[]; posts?: { id: string; partner_id: string; kind: string; title: string; ends_at?: string | null }[] }) => {
        if (!active) return;
        setPartnerEvents((d.partners || []).map((pt) => {
          const posts = (d.posts || []).filter((post) => post.partner_id === pt.id && ["coupon", "event", "banner"].includes(post.kind));
          return { id: pt.id, name: pt.display_name, category: pt.category, lat: Number(pt.lat) || 0, lng: Number(pt.lng) || 0, region: pt.region, tagline: pt.tagline, posts, eventTitle: posts[0]?.title };
        }));
      }).catch(() => undefined);
    return () => { active = false; window.clearTimeout(timer); };
  }, [selectedRegion, sido, sigungu, lostFoundQuery]);

  const mapPartners = useMemo(() => partnerEvents.filter((p) => p.lat > 0 && p.lng > 0), [partnerEvents]);
  const focusCard = useCallback((id: string) => {
    setSelectedId(id);
    const el = document.getElementById(id.startsWith("partner-") ? id : `place-${id}`);
    if (el) {
      if (view === "map") window.setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
      else el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [view]);

  // 시·도 변경 시 시·군·구 초기화
  const handleSidoChange = (newSido: string) => {
    setSido(newSido);
    setSigungu("전체");
  };

  // 데이터 조회 함수
  const fetchPlaces = async (region: string, category: string, keyword: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        region,
        category,
        keyword,
        perPage: "120",
        ...(nearRef.current ? { near: `${nearRef.current.lat.toFixed(5)},${nearRef.current.lng.toFixed(5)}` } : {}),
      });
      const res = await fetch(`/api/regional?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setPlaces(data.places || []);
        if (data.stats) setStats(data.stats);
      }
    } catch (err) {
      console.error("Failed to fetch regional places:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPlaces(selectedRegion, selectedCategory, searchKeyword);
  }, [selectedRegion, selectedCategory]);

  // 기준 위치가 바뀌면 그 위치 근처부터 다시 받는다 (fetchPlaces는 ref로 읽음)
  useEffect(() => {
    const changed = (nearRef.current?.lat ?? 0) !== (origin?.lat ?? 0) || (nearRef.current?.lng ?? 0) !== (origin?.lng ?? 0);
    nearRef.current = origin ? { lat: origin.lat, lng: origin.lng } : null;
    if (changed) fetchPlaces(selectedRegion, selectedCategory, searchKeyword);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchPlaces(selectedRegion, selectedCategory, searchKeyword);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-800">
      {/* 1. GNB 헤더 */}
      <header className="h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2 group">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center shadow-lg shadow-brand-500/25 group-hover:shadow-brand-500/40 transition-shadow">
                <span className="text-white text-base sm:text-lg font-bold">F</span>
              </div>
              <span className="text-lg sm:text-xl font-bold gradient-text">찾아줘</span>
            </Link>

            {/* 네비게이션 */}
            <nav className="hidden md:flex items-center gap-1 text-sm font-semibold">
              <Link
                href="/search"
                className="px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                🏢 아파트 찾기
              </Link>
              <Link
                href="/redevelopment"
                className="px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                🔨 재개발·정비사업
              </Link>
              <Link
                href="/subscriptions"
                className="px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                🏗️ 분양
              </Link>
              <Link
                href="/regional"
                className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 font-bold border border-blue-200"
              >
                📍 지역정보
              </Link>
              <Link
                href="/community"
                className="px-3 py-1.5 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 transition-colors flex items-center gap-1 font-bold"
              >
                <span>💬 커뮤니티</span>
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              </Link>
            </nav>
          </div>
        </div>
      </header>

      {/* 2. 히어로 배너 */}
      <section className="bg-gradient-to-b from-sky-900 via-indigo-950 to-slate-950 text-white py-10 px-4 sm:px-6 relative overflow-hidden">
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto relative z-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/30 text-xs font-bold mb-3">
                <span>📍 지역 인프라 & 라이프스타일 탐색</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                우리동네 관광ㆍ문화ㆍ특수시설ㆍ맛집
              </h1>
              <p className="text-sm sm:text-base text-slate-300 mt-2 max-w-2xl leading-relaxed">
                거주지 주변의 주요 명소부터 박물관·미술관, 대형 복합쇼핑몰(스타필드·아울렛) 및 종합병원, 지역 대표 맛집까지 한눈에 확인하세요.
              </p>
              <Link href="/local-partners" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-black text-white hover:bg-emerald-400">
                📍 우리 동네 인증 파트너 · 학원·맛집 혜택과 주민 Q&A →
              </Link>
            </div>

            {/* 통계 요약 칩 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0 bg-white/5 p-3 rounded-2xl border border-white/10 backdrop-blur-md">
              <div className="px-3 py-2 bg-white/5 rounded-xl text-center">
                <div className="text-[11px] font-medium text-sky-300">🏞️ 관광지</div>
                <div className="text-xl font-black text-white">{stats.touristCount}곳</div>
              </div>
              <div className="px-3 py-2 bg-white/5 rounded-xl text-center">
                <div className="text-[11px] font-medium text-indigo-300">🏛️ 문화시설</div>
                <div className="text-xl font-black text-white">{stats.facilityCount}곳</div>
              </div>
              <div className="px-3 py-2 bg-white/5 rounded-xl text-center">
                <div className="text-[11px] font-medium text-amber-300">🍽️ 맛집</div>
                <div className="text-xl font-black text-white">{stats.foodCount}곳</div>
              </div>
              <div className="px-3 py-2 bg-white/5 rounded-xl text-center">
                <div className="text-[11px] font-medium text-emerald-300">🛍️ 특수시설</div>
                <div className="text-xl font-black text-white">{stats.specialCount}곳</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. 컨트롤 바 (지역 선택, 카테고리 탭, 검색바) */}
      <section className="bg-white border-b border-slate-200/80 sticky top-16 z-20 shadow-2xs">
        {/* 스크롤해도 따라오는 영역이라 휴대폰에서는 두 줄(지역+돋보기 / 분류)로 낮게 둔다. 넓은 화면은 한 줄 */}
        <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-2 px-4 py-2 sm:px-6 lg:flex-nowrap lg:gap-3 lg:py-2.5">
          {/* 지역 선택: 시·도 → 시·군·구 */}
          <div className="order-1 flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
            <select
              aria-label="시·도 선택"
              value={sido}
              onChange={(e) => handleSidoChange(e.target.value)}
              className="min-w-0 flex-1 sm:flex-none truncate bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all cursor-pointer"
            >
              {Object.keys(NATIONWIDE_REGIONS).map((s) => (
                <option key={s} value={s}>{NATIONWIDE_REGIONS[s].fullName}</option>
              ))}
            </select>
            <select
              aria-label="시·군·구 선택"
              value={sigungu}
              onChange={(e) => setSigungu(e.target.value)}
              className="min-w-0 flex-1 sm:flex-none truncate bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all cursor-pointer"
            >
              <option value="전체">시·군·구 전체</option>
              {NATIONWIDE_REGIONS[sido]?.sigungus.map((sg) => (
                <option key={sg} value={sg}>{sg}</option>
              ))}
            </select>
          </div>

          {/* 휴대폰: 돋보기를 누르면 검색창이 펼쳐진다 */}
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-expanded={searchOpen}
            aria-controls="regional-search"
            aria-label={searchOpen ? "장소 검색 닫기" : "장소 검색 열기"}
            className={`order-2 flex h-9 w-10 shrink-0 items-center justify-center rounded-xl border text-sm sm:hidden ${searchOpen || searchKeyword ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-slate-50"}`}
          >
            {searchOpen ? "✕" : "🔍"}
          </button>

          {/* 검색 폼 */}
          <form id="regional-search" onSubmit={(e) => { handleSearchSubmit(e); setSearchOpen(false); }} className={`relative order-3 w-full sm:ml-auto sm:block sm:w-64 lg:order-4 lg:shrink-0 ${searchOpen ? "" : "hidden"}`}>
            <input
              ref={searchInputRef}
              type="text"
              aria-label="장소 검색"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="장소명, 호수공원, 카페 검색..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-14 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all placeholder:text-slate-400"
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
              🔍
            </span>
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 bg-slate-900 hover:bg-blue-600 text-white text-xs px-2.5 py-1 rounded-lg transition-colors cursor-pointer font-semibold"
            >
              검색
            </button>
          </form>

          {/* 카테고리 탭 */}
          <div className="order-4 flex w-full min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] text-xs font-bold lg:order-2 lg:w-auto lg:flex-1">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setSelectedCategory(tab.value as any)}
                className={`shrink-0 px-3 py-1.5 rounded-xl whitespace-nowrap border transition-all cursor-pointer flex items-center gap-1.5 ${
                  selectedCategory === tab.value
                    ? "bg-blue-50 border-blue-300 text-blue-700 shadow-2xs font-extrabold"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. 장소 리스트 메인 */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full">
        {/* 근처 보기 도구: 기준 위치 · 영업 중만 · 지도/목록 */}
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
          {origin ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">
              📍 {origin.label} 기준 가까운 순
              <button type="button" onClick={() => setOrigin(null)} className="ml-1 rounded-md px-1 text-blue-500 hover:bg-blue-100" aria-label="기준 위치 해제">✕</button>
            </span>
          ) : (
            <span className="text-xs font-semibold text-slate-500">기준 위치를 정하면 가까운 순으로 보여드려요</span>
          )}
          <button type="button" onClick={useMyLocation} disabled={locating} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            {locating ? "위치 확인 중…" : "🎯 내 위치 기준"}
          </button>
          <button type="button" onClick={() => setOpenOnly((v) => !v)} className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${openOnly ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
            🟢 지금 영업 중인 맛집{openNowCount ? ` ${openNowCount}` : ""}
          </button>
          <div className="ml-auto flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            {(["list", "map"] as const).map((v) => (
              <button key={v} type="button" onClick={() => setView(v)} className={`rounded-lg px-3 py-1.5 ${view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
                {v === "list" ? "☰ 목록" : "🗺️ 지도"}
              </button>
            ))}
          </div>
        </div>

        {view === "map" && !loading && (
          <div className="mb-6">
            <RegionalPlacesMap places={shownPlaces} partners={mapPartners} origin={origin} originLabel={origin?.label} selectedId={selectedId} onSelect={focusCard} />
            <p className="mt-2 text-[11px] text-slate-400">핀을 누르면 아래 목록의 해당 장소로 이동합니다. 🎁 초록 핀은 동네 인증 파트너의 쿠폰·이벤트입니다.</p>
          </div>
        )}

        <div className="flex items-center justify-between mb-5">
          <div className="text-xs sm:text-sm text-slate-500 font-medium">
            <span className="font-bold text-slate-900">{selectedRegion}</span> 기준{" "}
            <span className="font-extrabold text-blue-600">{shownPlaces.length}</span>개의 주요 장소
          </div>
          {searchKeyword && (
            <button
              onClick={() => {
                setSearchKeyword("");
                fetchPlaces(selectedRegion, selectedCategory, "");
              }}
              className="text-xs text-blue-600 hover:underline font-semibold cursor-pointer"
            >
              검색어 초기화 ↺
            </button>
          )}
        </div>

        {/* 로딩 인디케이터 */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="bg-white rounded-3xl p-5 border border-slate-200 shadow-2xs animate-pulse space-y-4"
              >
                <div className="h-40 bg-slate-200 rounded-2xl" />
                <div className="h-6 w-3/4 bg-slate-200 rounded-lg" />
                <div className="h-4 w-full bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : shownPlaces.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {shownPlaces.map((place) => {
              const station = place.lat > 0 ? stations[stationKey(place)] : undefined;
              const open = place.category === "food" ? openStateNow(place.openTime, place.restDate) : null;
              const categoryBadge = (() => {
                switch (place.category) {
                  case "tourist":
                    return "bg-sky-50 text-sky-700 border-sky-200";
                  case "facility":
                    return "bg-indigo-50 text-indigo-700 border-indigo-200";
                  case "food":
                    return "bg-amber-50 text-amber-700 border-amber-200";
                  case "special":
                    return "bg-emerald-50 text-emerald-700 border-emerald-200";
                }
              })();

              return (
                <div
                  key={place.id}
                  id={`place-${place.id}`}
                  className={`bg-white rounded-3xl overflow-hidden border hover:border-blue-400 hover:shadow-lg transition-all duration-200 flex flex-col justify-between group hover:-translate-y-0.5 scroll-mt-40 ${selectedId === place.id ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200"}`}
                >
                  <div>
                    {/* 대표 썸네일 이미지 */}
                    {place.imageUrl && (
                      <div className="relative h-44 w-full overflow-hidden bg-slate-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={place.imageUrl}
                          alt={place.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-1.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold border backdrop-blur-md shadow-xs truncate ${categoryBadge}`}
                          >
                            {getCategoryLabel(place.category).split(" ")[0]}{" "}
                            {place.categoryDetail || getCategoryLabel(place.category)}
                          </span>
                          {place.source === "tourapi" && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-900/75 text-white backdrop-blur-md">
                              공식 관광정보
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="p-5">
                      {/* 장소명 */}
                      <h3 className="text-lg font-black text-slate-900 group-hover:text-blue-600 transition-colors tracking-tight line-clamp-1 mb-1">
                        {place.title}
                      </h3>

                      {/* 세부 분류 */}
                      <div className="text-xs font-semibold text-slate-500 mb-2 truncate">
                        {place.categoryDetail}
                      </div>

                      {/* 거리 · 가까운 역 · 영업 상태 */}
                      {(place.distanceMeters != null || station || (open && open.state !== "unknown")) && (
                        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                          {place.distanceMeters != null && (
                            <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-blue-700">
                              📍 {formatDistance(place.distanceMeters)}{place.distanceMeters < 2500 ? ` · 도보 ${walkMinutes(place.distanceMeters)}분` : ""}
                            </span>
                          )}
                          {station && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-700">🚇 {station.name} · {formatDistance(station.distance)}</span>}
                          {open && open.state !== "unknown" && (
                            <span className={`rounded-md px-1.5 py-0.5 ${open.state === "open" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600"}`}>
                              {open.state === "open" ? "🟢" : "⏸️"} {open.label}
                            </span>
                          )}
                        </div>
                      )}
                      {place.openTime && (
                        <p className="mb-1.5 line-clamp-2 text-[11px] leading-4 text-slate-500" title={place.openTime}>
                          🕒 {place.openTime}{place.restDate ? ` · 휴무 ${place.restDate}` : ""}
                        </p>
                      )}

                      {/* 주소 */}
                      <p className="text-xs text-slate-600 line-clamp-1 mb-1.5 flex items-start gap-1">
                        <span className="shrink-0 text-slate-400">📍</span>
                        <span className="truncate">{place.roadAddress || place.address}</span>
                      </p>

                      {/* 전화번호 */}
                      {place.tel && (
                        <p className="text-xs text-slate-500 mb-3 flex items-center gap-1">
                          <span className="shrink-0 text-slate-400">📞</span>
                          <a
                            href={`tel:${place.tel.replace(/[^0-9]/g, "")}`}
                            className="hover:text-blue-600 transition-colors"
                          >
                            {place.tel}
                          </a>
                        </p>
                      )}

                      {/* 설명/개요 (있는 경우) */}
                      {place.description && (
                        <p className="text-xs text-slate-500 line-clamp-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 mb-3 leading-relaxed">
                          {place.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* 하단 버튼 액션 */}
                  <div className="p-5 pt-0 flex items-center gap-2">
                    <a
                      href={place.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer text-center"
                    >
                      {place.source === "tourapi" ? "한국관광공사 공식 상세 ↗" : "카카오맵 상세 정보 ↗"}
                    </a>
                    {place.lat > 0 && place.lng > 0 && (
                      <a
                        href={`https://map.kakao.com/link/to/${encodeURIComponent(
                          place.title
                        )},${place.lat},${place.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer text-center whitespace-nowrap"
                        title="카카오맵 길찾기"
                      >
                        🚗 길찾기
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-xs max-w-lg mx-auto">
            <span className="text-4xl block mb-3">📍</span>
            <h3 className="text-base font-bold text-slate-800 mb-1">
              해당 조건의 장소를 찾을 수 없습니다.
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              지역명을 변경하거나 다른 카테고리를 선택해 보세요.
            </p>
            <button
              onClick={() => {
                setSelectedCategory("all");
                setSearchKeyword("");
                fetchPlaces(selectedRegion, "all", "");
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors cursor-pointer"
            >
              전체 장소 보기
            </button>
          </div>
        )}

        {/* 동네 이벤트·혜택 (로컬 파트너) */}
        {partnerEvents.length > 0 && (
          <section className="mt-12">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-slate-900">🎁 우리 동네 이벤트·혜택</h2>
                <p className="text-xs text-slate-500">운영자가 확인한 동네 인증 파트너의 쿠폰과 이벤트입니다.</p>
              </div>
              <Link href={`/local-partners?region=${encodeURIComponent(sigungu === "전체" ? sido : sigungu)}`} className="shrink-0 text-xs font-bold text-emerald-700 hover:underline">전체 보기 →</Link>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {partnerEvents.map((pt) => (
                <div key={pt.id} id={`partner-${pt.id}`} className={`scroll-mt-40 rounded-2xl border bg-white p-4 ${selectedId === `partner-${pt.id}` ? "border-emerald-500 ring-2 ring-emerald-200" : "border-emerald-100"}`}>
                  <p className="text-[11px] font-bold text-emerald-700">{pt.category || "로컬 파트너"} · {pt.region}</p>
                  <p className="mt-1 font-black text-slate-900">{pt.name}</p>
                  {pt.tagline && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{pt.tagline}</p>}
                  {pt.posts.slice(0, 2).map((post) => (
                    <p key={post.id} className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800">
                      {post.kind === "coupon" ? "🎟️" : "🎉"} {post.title}{post.ends_at ? <span className="font-normal text-emerald-600"> · ~{post.ends_at.slice(5, 10).replace("-", ".")}</span> : null}
                    </p>
                  ))}
                  {origin && pt.lat > 0 && <p className="mt-2 text-[11px] font-bold text-blue-700">📍 {formatDistance(distanceMeters(origin, pt))}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 우리 동네 습득물 → 분실물 찾기 페이지 */}
        <section className="mt-12 rounded-3xl border border-emerald-100 bg-gradient-to-br from-white to-emerald-50/60 p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-slate-900">🔎 우리 동네 분실물 찾기</h2>
              <p className="text-xs text-slate-500">버스·택시·지하철·매장에 맡겨진 습득물, 이웃이 올린 분실·발견 글을 한곳에서 찾아보세요.</p>
            </div>
            <Link href={`/lost-found?${lostFoundQuery}`} className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700">
              분실물 찾기{found?.kept ? ` · ${found.kept.toLocaleString()}건 보관 중` : ""} →
            </Link>
          </div>
          {!found && <div className="mt-4 h-16 animate-pulse rounded-2xl bg-white" />}
          {found && found.items.length === 0 && (
            <p className="mt-4 rounded-2xl bg-white p-4 text-xs leading-5 text-slate-600">
              {selectedRegion} 습득물은 아직 없습니다. 분실물 찾기에서 물품·지역을 바꿔 검색하거나, 단지 커뮤니티에 <b>🔎 분실·발견</b> 말머리로 이웃에게 물어보세요.
            </p>
          )}
          {found && found.items.length > 0 && (
            <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {found.items.map((it) => (
                <li key={it.id}>
                  <Link href={`/lost-found?id=${encodeURIComponent(it.id)}`} className="flex gap-3 rounded-2xl border border-slate-100 bg-white p-3 hover:border-emerald-300">
                    {it.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.image} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" />
                    ) : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-xl">📦</span>}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-slate-900">{it.name}</span>
                      <span className="block text-[11px] text-slate-500">{it.kind} · {it.date.slice(5).replace("-", ".")} 습득</span>
                      <span className="block truncate text-[11px] font-semibold text-slate-600">보관: {it.keeper}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 5. 지역 인프라 가이드 안내 */}
        <section className="mt-14 bg-gradient-to-br from-slate-900 to-sky-950 rounded-3xl p-6 sm:p-8 text-white">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xl">💡</span>
            <h2 className="text-lg font-bold">부동산 가치를 결정하는 핵심 지역 인프라</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-300">
            <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
              <div className="font-bold text-white mb-1.5 flex items-center gap-1">
                <span>🛍️</span> 특수시설(스타필드·대형마트)
              </div>
              <p className="leading-relaxed">
                스타필드, 롯데몰 등 대형 복합쇼핑몰과 종합병원은 도보·차량 10분 내 거주 선호도를 극대화하여 아파트 가치를 견인하는 핵심 몰세권 인프라입니다.
              </p>
            </div>
            <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
              <div className="font-bold text-white mb-1.5 flex items-center gap-1">
                <span>🏞️</span> 자연환경 및 힐링 관광명소
              </div>
              <p className="leading-relaxed">
                호수공원, 수목원, 도립공원 등 대형 녹지와 명소는 입주민의 삶의 질(숲세권·공세권 프리미엄)을 높여 매매 및 전세 수요를 탄탄하게 유지합니다.
              </p>
            </div>
            <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
              <div className="font-bold text-white mb-1.5 flex items-center gap-1">
                <span>🍽️</span> 상권 활성화 및 중심 맛집거리
              </div>
              <p className="leading-relaxed">
                전통시장, 대표 맛집 골목, 카페거리가 형성된 지역은 유동인구가 풍부하여 상권과 교통망이 지속적으로 발전하는 선순환 구조를 가집니다.
              </p>
            </div>
          </div>
        </section>
        <Link href="/apt" className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-bold text-slate-800 hover:border-blue-300 hover:text-blue-600">
          <span>🏢 지역별 아파트 단지와 실거래가 보기</span>
          <span aria-hidden="true">→</span>
        </Link>
      </main>

      {/* 푸터 */}
      <footer className="bg-white border-t border-slate-200 py-6 px-4 text-center text-xs text-slate-400 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>찾아줘 — 카카오 로컬 REST API 및 한국관광공사 TourAPI 연동 지역정보 서비스</div>
          <div>영업 중 표시는 한국관광공사에 등록된 영업시간 글로 추정한 것입니다. 실제 영업 여부는 각 매장 및 카카오맵을 확인하시기 바랍니다.</div>
        </div>
      </footer>
    </div>
  );
}
