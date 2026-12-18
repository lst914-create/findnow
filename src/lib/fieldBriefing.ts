// PRO '추천 임장 루트 및 정비구역 분석 브리핑': 고른 구역들을 가까운 순서로 잇는 동선과 구역별 현장 체크포인트.
import { REDEVELOPMENT_STAGES_ORDER, type RedevelopmentZone } from "@/lib/redevelopment";

export const distanceM = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
};

/** 가장 가까운 곳부터 차례로 들르는 순서 (출발 구역 고정) + 2-opt 개선. */
export function planRoute<T extends { lat: number; lng: number }>(points: T[]): T[] {
  if (points.length <= 2) return points;
  const left = points.slice(1);
  const order = [points[0]];
  while (left.length) {
    const last = order[order.length - 1];
    let best = 0;
    for (let i = 1; i < left.length; i++) if (distanceM(last, left[i]) < distanceM(last, left[best])) best = i;
    order.push(left.splice(best, 1)[0]);
  }
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < order.length - 1; i++) for (let j = i + 1; j < order.length; j++) {
      const before = distanceM(order[i - 1], order[i]) + (j + 1 < order.length ? distanceM(order[j], order[j + 1]) : 0);
      const after = distanceM(order[i - 1], order[j]) + (j + 1 < order.length ? distanceM(order[i], order[j + 1]) : 0);
      if (after + 1 < before) { order.splice(i, j - i + 1, ...order.slice(i, j + 1).reverse()); improved = true; }
    }
  }
  return order;
}

/** 직선거리 기준 이동 시간 추정 (도보 4km/h·도로 우회 1.3배, 차량 도심 20km/h). */
export function legEstimate(meters: number) {
  const road = meters * 1.3;
  return { meters: Math.round(meters), walkMin: Math.round(road / 67), driveMin: Math.max(3, Math.round(road / 333)), mode: road <= 1800 ? "도보" : "차량·대중교통" };
}

export function kakaoRouteLink(points: { name: string; lat: number; lng: number }[], mode: "walk" | "car" | "traffic" = "car") {
  return `https://map.kakao.com/link/by/${mode}/${points.map((p) => `${encodeURIComponent(p.name.replace(/[,/]/g, " "))},${p.lat},${p.lng}`).join("/")}`;
}

export function stageProgress(status: string) {
  const index = (REDEVELOPMENT_STAGES_ORDER as readonly string[]).indexOf(status);
  return { index, total: REDEVELOPMENT_STAGES_ORDER.length, next: index >= 0 ? REDEVELOPMENT_STAGES_ORDER[index + 1] || null : null };
}

/** 단계·규제·노후도·입지로 정한 현장 확인 항목. 자료가 있는 항목만 낸다. */
export function fieldChecklist(zone: RedevelopmentZone): { title: string; detail: string; level: "중요" | "확인" }[] {
  const items: { title: string; detail: string; level: "중요" | "확인" }[] = [];
  const { index } = stageProgress(zone.status);
  const stage = (name: string) => (REDEVELOPMENT_STAGES_ORDER as readonly string[]).indexOf(name);
  if (index >= 0 && index < stage("조합설립인가")) items.push({ level: "중요", title: "동의율·추진 주체", detail: "조합설립 전입니다. 추진위·추진준비위 사무실에서 토지등소유자 동의율과 반대 의견(상가·종교시설 등)을 확인하세요." });
  if (index >= stage("조합설립인가") && index < stage("관리처분인가")) items.push({ level: "중요", title: "조합원 지위 양도 제한", detail: "투기과열지구라면 조합설립인가 이후 매수 시 조합원 지위 승계가 제한될 수 있습니다. 매물의 승계 가능 여부(10년 보유·5년 거주 등 예외)를 중개사에게 서면으로 확인하세요." });
  if (index >= stage("사업시행인가") && index <= stage("관리처분인가")) items.push({ level: "중요", title: "감정평가·분양신청", detail: "종전자산 감정평가와 분양신청 일정을 조합에서 확인하고, 매물의 권리가액·추정 분담금 자료를 요청하세요." });
  if (index >= stage("관리처분인가") && index <= stage("이주철거")) items.push({ level: "중요", title: "이주 일정·이주비 대출", detail: "이주 개시일, 이주비 대출 한도·금리, 잔여 세입자 현황을 확인하세요. 이주 지연은 사업 기간에 직접 영향을 줍니다." });
  if (zone.landPermit && Object.values(zone.landPermit).some((v) => v === true || v === "예정")) items.push({ level: "중요", title: "토지거래허가", detail: `허가구역(${[zone.landPermit.apartment && "아파트", zone.landPermit.villa && "빌라", zone.landPermit.land && "토지"].filter(Boolean).join("·")})입니다. 실거주 의무와 허가 소요 기간을 계약 일정에 반영하세요.` });
  if (zone.regulation && (zone.regulation.overheatedArea || zone.regulation.adjustedArea)) items.push({ level: "확인", title: "규제지역 세금·대출", detail: `${zone.regulation.overheatedArea ? "투기과열지구" : "조정대상지역"}입니다. 취득세 중과·LTV 한도를 본인 주택 수 기준으로 계산해 두세요.` });
  if (zone.zoneStatus) items.push({ level: "확인", title: "노후도 체감", detail: `노후 건축물 ${zone.zoneStatus.deteriorationRate}% · 평균 ${zone.zoneStatus.avgBuildingAge}년. 신축 빌라(지분 쪼개기) 밀집 골목이 있는지 걸으며 확인하세요.` });
  if (zone.nearestStation) items.push({ level: "확인", title: "역까지 실제 동선", detail: `${stationText(zone)}. 경사·횡단보도·출퇴근 시간 혼잡을 직접 걸어서 확인하세요.` });
  if (zone.generalRatio) items.push({ level: "확인", title: "사업성", detail: `일반분양 비율 ${zone.generalRatio}%${zone.totalUnits ? ` · 계획 ${zone.totalUnits.toLocaleString()}세대` : ""}. 비율이 낮을수록 분담금이 커질 수 있으니 조합 추정 비례율을 받아 보세요.` });
  items.push({ level: "확인", title: "현장 중개사 시세", detail: `대지지분 평당가${zone.avgLandPricePerPyeongManwon ? `(실거래 평균 ${zone.avgLandPricePerPyeongManwon.toLocaleString()}만원)` : ""}와 호가 차이, 급매·입주권 매물 수를 2곳 이상 중개사무소에서 비교하세요.` });
  return items;
}

/** "상월곡역 (6호선) 도보 7분"처럼 이미 도보 시간이 들어 있으면 다시 붙이지 않는다. */
export function stationText(zone: Pick<RedevelopmentZone, "nearestStation" | "walkMinutes">) {
  if (!zone.nearestStation) return "";
  return /\d+\s*분/.test(zone.nearestStation) || !zone.walkMinutes ? zone.nearestStation : `${zone.nearestStation} 도보 ${zone.walkMinutes}분`;
}
