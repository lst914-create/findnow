"use client";
import { useEffect, useState } from "react";

type Plan = { area: number; type: string; image: string };
export default function FloorPlans({ id, onRemove }: { id: string; onRemove?: (data: FormData) => void }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [index, select] = useState(0);
  const url = "/api/floor-plans?aptId=" + encodeURIComponent(id);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal }).then(async res => {
      if (res.ok) setPlans(await res.json());
    }).catch(() => {});
    return () => controller.abort();
  }, [url]);
  const plan = plans[index];
  if (!plan) return null;
  const src = url + "&image=" + plan.image;
  return <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
    <h3 className="font-bold text-lg">주택형별 평면도</h3>
    <div className="flex flex-wrap gap-2 my-3">
      {plans.map((p,i) => <button key={i} aria-pressed={index === i} onClick={() => select(i)}
        className="px-3 py-2 rounded-xl text-sm bg-slate-100 aria-pressed:bg-blue-600 aria-pressed:text-white">
        {p.type} · 전용 {p.area}㎡
      </button>)}
    </div>
    <a href={src} target="_blank" rel="noopener noreferrer">
      <img src={src} loading="lazy" alt={plan.type + " 평면도 확대"} className="mx-auto max-h-[65vh] object-contain" />
    </a>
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
