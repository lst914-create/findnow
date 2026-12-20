"use client";

import { useMemo, useState } from "react";

type Range = "all" | "3y" | "1y";

const RANGE_WEEKS: Record<Range, number> = { all: Infinity, "3y": 156, "1y": 52 };
const W = 720;
const H = 300;
const PAD = { top: 20, right: 44, bottom: 28, left: 8 };

export default function SentimentChart({
  dates,
  values,
  color,
  label,
}: {
  dates: string[];
  values: (number | null)[];
  color: string;
  label: string;
}) {
  const [range, setRange] = useState<Range>("all");
  const [hover, setHover] = useState<number | null>(null);

  const points = useMemo(() => {
    const all = dates.map((date, i) => ({ date, value: values[i] })).filter((p): p is { date: string; value: number } => p.value != null);
    return range === "all" ? all : all.slice(-RANGE_WEEKS[range]);
  }, [dates, values, range]);

  if (points.length < 2) return <p className="py-10 text-center text-sm text-slate-500">표시할 자료가 없어요.</p>;

  const max = Math.max(110, ...points.map((p) => p.value));
  const min = Math.min(90, ...points.map((p) => p.value));
  const top = Math.ceil(max / 20) * 20;
  const bottom = Math.max(0, Math.floor(min / 20) * 20);
  const x = (i: number) => PAD.left + (i / (points.length - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((top - v) / (top - bottom)) * (H - PAD.top - PAD.bottom);

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const area = `${line}L${x(points.length - 1).toFixed(1)},${y(bottom)}L${x(0)},${y(bottom)}Z`;
  const ticks: number[] = [];
  for (let v = bottom; v <= top; v += 20) ticks.push(v);

  // 가로축 날짜 라벨 5개
  const labelIdx = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(r * (points.length - 1)));

  const maxPoint = points.reduce((a, b) => (b.value > a.value ? b : a));
  const minPoint = points.reduce((a, b) => (b.value < a.value ? b : a));
  const last = points[points.length - 1];
  const active = hover != null ? points[hover] : null;

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * W;
    const ratio = (px - PAD.left) / (W - PAD.left - PAD.right);
    setHover(Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))));
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-500">
          {points[0].date.slice(0, 7).replace("-", ".")} ~ {last.date.slice(0, 7).replace("-", ".")}
        </p>
        <div className="flex gap-1">
          {(
            [
              ["1y", "1년"],
              ["3y", "3년"],
              ["all", "전체"],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setRange(key);
                setHover(null);
              }}
              className={`rounded-full px-3 py-1 text-xs font-bold ${range === key ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={`${label} 추이`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth={1} />
              <text x={W - PAD.right + 6} y={y(v) + 4} fontSize={12} fill="#94a3b8">
                {v}
              </text>
            </g>
          ))}
          <line x1={PAD.left} x2={W - PAD.right} y1={y(100)} y2={y(100)} stroke="#f97316" strokeWidth={1.5} strokeDasharray="6 5" />
          <path d={area} fill={color} opacity={0.12} />
          <path d={line} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
          {[maxPoint, minPoint].map((p) => {
            const i = points.indexOf(p);
            return (
              <text key={`${p.date}-${p.value}`} x={Math.min(Math.max(x(i), 20), W - PAD.right - 20)} y={p === maxPoint ? y(p.value) - 6 : y(p.value) + 16} fontSize={12} fontWeight={700} fill="#334155" textAnchor="middle">
                {p.value.toFixed(1)}
              </text>
            );
          })}
          <circle cx={x(points.length - 1)} cy={y(last.value)} r={3.5} fill={color} />
          {labelIdx.map((i) => (
            <text key={i} x={x(i)} y={H - 8} fontSize={11} fill="#94a3b8" textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}>
              {points[i].date.slice(0, 7).replace("-", ".")}
            </text>
          ))}
          {active && hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="#94a3b8" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(active.value)} r={4} fill="white" stroke={color} strokeWidth={2} />
            </g>
          )}
        </svg>
        {active && hover != null && (
          <div
            className="pointer-events-none absolute top-0 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white shadow"
            style={{ left: `${Math.min(80, Math.max(0, (x(hover) / W) * 100 - 8))}%` }}
          >
            {active.date.replace(/-/g, ".")} · {active.value.toFixed(1)}
          </div>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        <span className="mr-1 inline-block h-0.5 w-4 bg-orange-500 align-middle" /> 기준선 100 — 위쪽이면 수요 우위, 아래쪽이면 공급 우위
      </p>
    </div>
  );
}
