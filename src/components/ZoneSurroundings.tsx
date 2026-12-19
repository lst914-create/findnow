"use client";

import { useEffect, useState } from "react";
import type { RedevelopmentZone, SchoolInfo, TransitInfo } from "@/lib/redevelopment";

/**
 * 재개발 구역 주변 학군·대중교통.
 * 구역 자료에 목록이 있으면 그대로 쓰고, 없으면(대부분) 구역 중심 좌표로 주변 학교·역을 찾아 채운다.
 */
const SCHOOL_STYLE: Record<SchoolInfo["type"], string> = {
  초등학교: "bg-emerald-50 text-emerald-700",
  중학교: "bg-sky-50 text-sky-700",
  고등학교: "bg-violet-50 text-violet-700",
};

function Row({ badge, badgeClass, name, walk, distance }: { badge: string; badgeClass: string; name: string; walk: number; distance: string }) {
  return (
    <li className="flex min-w-0 items-center gap-2 py-2">
      <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${badgeClass}`}>{badge}</span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-slate-800">{name}</span>
      <span className="shrink-0 text-right text-[11px] leading-tight text-slate-500">
        <b className="font-bold text-slate-700">도보 {walk}분</b>
        <br />
        {distance}
      </span>
    </li>
  );
}

function Card({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 pt-3 pb-1">
      <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
        <span>{icon}</span> {title}
      </h4>
      {children}
    </div>
  );
}

const Empty = ({ text }: { text: string }) => <p className="py-4 text-center text-[12px] text-slate-400">{text}</p>;

export default function ZoneSurroundings({ zone }: { zone: RedevelopmentZone }) {
  const given = { schools: zone.schools || [], transit: zone.transit || [] };
  const needFetch = (!given.schools.length || !given.transit.length) && Number.isFinite(zone.lat) && Number.isFinite(zone.lng);
  const [found, setFound] = useState<{ key: string; schools: SchoolInfo[]; transit: TransitInfo[] } | null>(null);
  const key = `${zone.lat},${zone.lng}`;

  useEffect(() => {
    if (!needFetch) return;
    let alive = true;
    fetch(`/api/redevelopment/surroundings?lat=${zone.lat.toFixed(5)}&lng=${zone.lng.toFixed(5)}`)
      .then((r) => (r.ok ? r.json() : { schools: [], transit: [] }))
      .catch(() => ({ schools: [], transit: [] }))
      .then((d) => { if (alive) setFound({ key, schools: d.schools || [], transit: d.transit || [] }); });
    return () => { alive = false; };
  }, [needFetch, key, zone.lat, zone.lng]);

  const loading = needFetch && found?.key !== key;
  const schools = given.schools.length ? given.schools : found?.key === key ? found.schools : [];
  const transit = given.transit.length ? given.transit : found?.key === key ? found.transit : [];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Card icon="🎓" title="학군 정보">
        {loading && !schools.length ? <Empty text="주변 학교를 찾는 중…" /> : schools.length ? (
          <ul className="divide-y divide-slate-100">
            {schools.map((s, i) => (
              <Row key={`${s.name}-${i}`} badge={s.type.replace("학교", "")} badgeClass={SCHOOL_STYLE[s.type] || "bg-slate-100 text-slate-600"} name={s.name} walk={s.walkMinutes} distance={s.distance} />
            ))}
          </ul>
        ) : <Empty text="반경 2km 안에 학교 정보가 없습니다." />}
      </Card>
      <Card icon="🚇" title="대중교통">
        {loading && !transit.length ? <Empty text="주변 역을 찾는 중…" /> : transit.length ? (
          <ul className="divide-y divide-slate-100">
            {transit.map((t, i) => (
              <Row key={`${t.name}-${i}`} badge={t.line || t.type} badgeClass={t.type === "지하철" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"} name={t.type === "지하철" && !t.name.endsWith("역") ? `${t.name}역` : t.name} walk={t.walkMinutes} distance={t.distance} />
            ))}
          </ul>
        ) : <Empty text="반경 2km 안에 지하철역이 없습니다." />}
      </Card>
    </div>
  );
}
