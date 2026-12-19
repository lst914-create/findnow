"use client";
import { useEffect, useState } from "react";

type Plan = { area: number; type: string; image: string; redrawn?: boolean };
export default function FloorPlans({ id, onRemove, name, place }: { id: string; onRemove?: (data: FormData) => void; name?: string; place?: string }) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [index, select] = useState(0);
  const url = "/api/floor-plans?aptId=" + encodeURIComponent(id);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal }).then(async res => {
      setPlans(res.ok ? await res.json() : []);
    }).catch(() => { if (!controller.signal.aborted) setPlans([]); });
    return () => controller.abort();
  }, [url]);
  const plan = plans?.[index];
  if (!plan) {
    // 직접 검수해 올린 평면도가 없는 단지: 빈칸으로 숨기지 말고, 평면도를 볼 수 있는 곳을 안내한다.
    if (!name || plans === null) return null;
    const query = encodeURIComponent(`${place ? place + " " : ""}${name}`);
    return <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-lg">주택형별 평면도</h3>
      <p className="mt-1 text-sm text-slate-500">이 단지는 아직 검수된 평면도가 없습니다. 평면도는 건설사·관리주체의 저작물이라 허락받은 자료만 직접 게시하고, 그 전에는 아래에서 확인할 수 있어요.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <a href={`https://m.land.naver.com/search/result/${query}`} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm hover:bg-slate-50">
          <span className="text-lg">🏢</span><span><span className="block font-bold text-slate-800">네이버 부동산에서 평면도 보기 ↗</span><span className="block text-xs text-slate-500">단지 정보 → 평면도 탭</span></span>
        </a>
        <a href={`https://www.google.com/search?q=${query}+%ED%8F%89%EB%A9%B4%EB%8F%84`} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm hover:bg-slate-50">
          <span className="text-lg">🔎</span><span><span className="block font-bold text-slate-800">평면도 검색하기 ↗</span><span className="block text-xs text-slate-500">분양 당시 홈페이지·카탈로그</span></span>
        </a>
      </div>
    </section>;
  }
  const src = url + "&image=" + plan.image;
  return <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
    <h3 className="font-bold text-lg">주택형별 평면도</h3>
    <div className="flex flex-wrap gap-2 my-3">
      {plans!.map((p,i) => <button key={i} aria-pressed={index === i} onClick={() => select(i)}
        className="px-3 py-2 rounded-xl text-sm bg-slate-100 aria-pressed:bg-blue-600 aria-pressed:text-white">
        {p.type} · 전용 {p.area}㎡
      </button>)}
    </div>
    <a href={src} target="_blank" rel="noopener noreferrer">
      <img src={src} loading="lazy" alt={plan.type + " 평면도 확대"} className="mx-auto max-h-[65vh] object-contain" />
    </a>
    {plan.redrawn && <p className="mt-2 text-center text-xs text-slate-400">건설사 평면도를 참고해 찾아줘가 방 배치를 다시 그린 참고용 그림입니다. 벽 두께·문·수납 위치는 실제와 다를 수 있어요.</p>}
    {onRemove && <button className="text-red-600" onClick={() => {
      if (!confirm(plan.type + " 평면도를 내릴까요?")) return;
      const data = new FormData();
      data.set("remove", plan.image);
      data.set("area", String(plan.area));
      data.set("type", plan.type);
      onRemove(data);
    }}>게시 중지</button>}
  </section>;
}
