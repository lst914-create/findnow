"use client";

import { useEffect, useState } from "react";
import { REDEVELOPMENT_DATA, type RedevelopmentZone } from "./redevelopment";

let pending: Promise<RedevelopmentZone[] | null> | undefined;
const load = () => (pending ??= fetch("/api/redevelopment")
  .then((res) => (res.ok ? res.json() : null))
  .then((data) => (Array.isArray(data?.zones) && data.zones.length ? (data.zones as RedevelopmentZone[]) : null))
  .catch(() => null)
  .then((zones) => { if (!zones) pending = undefined; return zones; }));

/** 정비구역 목록. 먼저 기본 자료를 보여 주고, 서버의 공식 단계·고시·최근 1년 시세가 오면 바꾼다. */
export function useZones(): RedevelopmentZone[] {
  const [zones, setZones] = useState(REDEVELOPMENT_DATA);
  useEffect(() => {
    let alive = true;
    load().then((latest) => { if (alive && latest) setZones(latest); });
    return () => { alive = false; };
  }, []);
  return zones;
}
