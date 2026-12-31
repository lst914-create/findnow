"use client";

import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from "recharts";
import type { RedevelopmentTransaction } from "@/lib/redevelopment";

type Metric = "대지지분" | "매매가" | "전용면적";

interface Props {
  transactions?: RedevelopmentTransaction[];
  currentStageName?: string;
  loading?: boolean;
}

interface TrendPoint {
  label: string;
  villaPrice: number | null;
  housePrice: number | null;
  aptPrice: number | null;
  volume: number;
  event?: string;
}

export default function RedevelopmentPriceTrendChart({
  transactions = [],
  currentStageName, loading }: Props) {
  const [picked, setPicked] = useState<Metric | null>(null);
  const [periodTab, setPeriodTab] = useState<"최근 6개월" | "최근 1년">("최근 1년");
  // 아파트 거래에는 대지지분이 신고되지 않아 매매가부터 보여 준다
  const isApt = transactions.some((t) => t.type === "아파트");
  const metrics: Metric[] = isApt ? ["매매가", "전용면적"] : ["대지지분", "매매가", "전용면적"];
  const metricTab = picked && metrics.includes(picked) ? picked : metrics[0];

  // 실제 transactions 기반 연도별/월별 집계
  const chartData = useMemo(() => {
    if (!transactions || transactions.length === 0) return [];

    // 유효한 날짜가 있는 거래만 필터링
    const validTrades = transactions
      .filter((t) => t.date && t.date.length >= 7)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (validTrades.length === 0) return [];

    // 월별로 묶는다
    const groups = new Map<string, RedevelopmentTransaction[]>();
    for (const t of validTrades) {
      const key = t.date.slice(2, 7);
      const arr = groups.get(key) || [];
      arr.push(t);
      groups.set(key, arr);
    }

    const points: TrendPoint[] = [];

    for (const [key, group] of groups.entries()) {
      const villaTrades = group.filter((t) => t.type === "다세대" || t.type === "연립");
      const houseTrades = group.filter((t) => t.type === "단독" || t.type === "다가구");

      const getVal = (t: RedevelopmentTransaction) => {
        if (metricTab === "대지지분") return t.landPricePerPyeongManwon;
        if (metricTab === "매매가") return t.tradePriceManwon;
        return t.exclusivePyeong > 0 ? Math.round(t.tradePriceManwon / t.exclusivePyeong) : 0;
      };

      const average = (list: RedevelopmentTransaction[]) => {
        const values = list.map(getVal).filter((v) => v > 0);
        return values.length ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length) : null;
      };

      points.push({
        label: key,
        villaPrice: average(villaTrades),
        housePrice: average(houseTrades),
        aptPrice: average(group.filter((t) => t.type === "아파트")),
        volume: group.length,
      });
    }

    // 기간 필터 적용
    if (periodTab === "최근 6개월") {
      return points.slice(-6);
    }
    return points;
  }, [transactions, metricTab, periodTab]);

  return (
    <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
      {/* 차트 상단 탭 필터 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* 지표 선택 필터 */}
        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs font-bold">
          {metrics.map((tab) => (
            <button
              key={tab}
              onClick={() => setPicked(tab)}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                metricTab === tab
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* 기간 필터 */}
        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs font-bold text-[11px]">
          {(["최근 6개월", "최근 1년"] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPeriodTab(p)}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                periodTab === p
                  ? "bg-blue-50 text-blue-700 font-extrabold"
                  : "text-slate-400 hover:text-slate-700"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* 범례 및 단위 표시 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[11px] text-slate-500 pt-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {(isApt ? [["아파트", "bg-blue-600"]] : [["다세대·연립", "bg-blue-600"], ["단독·다가구", "bg-emerald-500"]]).map(([name, color]) => (
            <div key={name} className="flex items-center gap-1.5 shrink-0">
              <span className={`w-3 h-0.5 inline-block rounded-full ${color}`}></span>
              <span className="font-semibold text-slate-700">{name}</span>
            </div>
          ))}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-2.5 h-2 bg-blue-200 inline-block rounded-xs"></span>
            <span className="font-medium text-slate-500">거래량</span>
          </div>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[10px] text-slate-400">
            단위: {metricTab === "매매가" ? "만원" : "만원/평"}, 건수
          </span>
        </div>
      </div>

      {/* 차트 영역 또는 데이터 부재 안내 */}
      {chartData.length === 0 ? (
        <div className="w-full h-40 flex flex-col items-center justify-center text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl bg-white/60">
          <span className="text-lg mb-1">📊</span>
          <span>{loading ? "실거래를 불러오는 중입니다." : "최근 1년 동안 신고된 거래가 없어 그래프를 그릴 수 없습니다."}</span>
        </div>
      ) : (
        <div className="w-full h-48 sm:h-52 text-xs">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 15, right: 10, left: -15, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={{ stroke: "#cbd5e1" }}
                tick={{ fontSize: 10, fill: "#64748b" }}
              />
              {/* 좌측 Y축: 가격 */}
              <YAxis
                yAxisId="price"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 9, fill: "#94a3b8" }}
                tickFormatter={(v) => (v >= 10000 ? `${(v / 10000).toFixed(1)}억` : v ? `${Math.round(v / 1000)}천` : "0")}
              />
              {/* 우측 Y축: 거래량 */}
              <YAxis
                yAxisId="volume"
                orientation="right"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 9, fill: "#cbd5e1" }}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length) {
                    const lines = ([["아파트", "aptPrice", "text-blue-300"], ["다세대·연립", "villaPrice", "text-blue-300"], ["단독·다가구", "housePrice", "text-emerald-300"]] as const)
                      .flatMap(([name, key, color]) => { const value = payload.find((p) => p.dataKey === key)?.value; return value ? [{ name, color, value: Number(value) }] : []; });
                    const vol = payload.find((p) => p.dataKey === "volume")?.value;
                    return (
                      <div className="bg-slate-900/95 backdrop-blur-xs text-white p-2.5 rounded-xl text-xs shadow-xl border border-slate-700">
                        <div className="font-bold border-b border-slate-700 pb-1 mb-1.5">
                          {label} 평균
                        </div>
                        <div className="space-y-1">
                          {lines.map((l) => (
                            <div key={l.name} className={`${l.color} flex justify-between gap-3`}>
                              <span>{l.name}:</span>
                              <span className="font-bold">{l.value.toLocaleString()}만원</span>
                            </div>
                          ))}
                          <div className="text-slate-300 flex justify-between gap-3">
                            <span>거래 건수:</span>
                            <span className="font-bold">{vol ?? 0}건</span>
                          </div>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />

              {currentStageName && (
                <ReferenceLine
                  yAxisId="price"
                  x={chartData[chartData.length - 1]?.label}
                  stroke="#6366f1"
                  strokeDasharray="3 3"
                  label={{ value: currentStageName, position: "top", fill: "#4f46e5", fontSize: 9 }}
                />
              )}

              {/* 거래량 막대 */}
              <Bar
                yAxisId="volume"
                dataKey="volume"
                fill="#bfdbfe"
                radius={[3, 3, 0, 0]}
                barSize={12}
              />

              {/* 다세대 평당가 선 */}
              <Line
                yAxisId="price"
                type="monotone"
                dataKey={isApt ? "aptPrice" : "villaPrice"}
                stroke="#2563eb"
                strokeWidth={2.5}
                dot={{ r: 3, fill: "#2563eb" }}
                activeDot={{ r: 5 }}
                connectNulls
              />

              {/* 단독/다가구 평당가 선 */}
              <Line
                yAxisId="price"
                type="monotone"
                dataKey="housePrice"
                stroke="#10b981"
                strokeWidth={2}
                dot={{ r: 2.5, fill: "#10b981" }}
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
