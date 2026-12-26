import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA, getCanonicalApartmentId } from "@/lib/apartments";
import { masterRow, pricesFor } from "@/lib/commuteSearch";
import { resolveLawdCode } from "@/lib/markerPriceLogic";
import { buyingCosts, isMetro, loanLimit } from "@/lib/upgradeCalc";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RADIUS_KM = 25;
const num = (value: unknown, max: number) => Math.min(max, Math.max(0, Number(value) || 0));

/**
 * 지금 집 근처(25km)에서, 전용면적당 가격이 지금 집보다 10% 이상 비싸면서 자금으로 살 수 있는 단지를 찾는다.
 * 금액은 저장하지 않는다. 주소 기록에 남지 않도록 POST로 받는다.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const home = APARTMENTS_DATA.find((a) => a.id === getCanonicalApartmentId(String(body?.aptId || "")));
  if (!body || !home?.lat || !home.lng) return NextResponse.json({ error: "지금 사는 단지를 골라 주세요." }, { status: 400 });
  const areaSqm = num(body.areaSqm, 500), price = num(body.price, 10_000_000);
  const own = Number(body.own) || 0, income = num(body.income, 1_000_000), otherYearly = num(body.otherYearly, 1_000_000);
  const ratePct = num(body.ratePct, 20), moving = num(body.moving, 100_000);
  if (!areaSqm || !price) return NextResponse.json({ error: "지금 집의 평형과 시세를 확인해 주세요." }, { status: 400 });
  const homePer = price / areaSqm;

  const cos = Math.cos((home.lat * Math.PI) / 180);
  const nearby = APARTMENTS_DATA.flatMap((apt) => {
    if (!apt.lat || !apt.lng || apt.isRentalOnly || apt.id === home.id || (apt.household_count || 0) < 300) return [];
    if (isMetro(home.region) !== isMetro(apt.region)) return [];
    const km = Math.hypot((apt.lat - home.lat!) * 111, (apt.lng - home.lng!) * 111 * cos);
    const row = km <= RADIUS_KM ? masterRow(apt.id) : undefined;
    return row ? [{ apt, km, id: String(row.id), lawd: resolveLawdCode(row) }] : [];
  });
  const codes = [...new Set(nearby.map((r) => r.lawd).filter(Boolean))];
  const indexes = new Map(await Promise.all(codes.map(async (code) => [code, await pricesFor(code)] as const)));
  if (codes.length && ![...indexes.values()].some(Boolean)) return NextResponse.json({ error: "실거래가를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요." }, { status: 503 });

  const yearAgo = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const items = nearby.flatMap(({ apt, km, id, lawd }) => {
    const sale = indexes.get(lawd)?.[id]?.sale;
    if (!sale?.amount || !sale.areaSqm || sale.rightsOnly || sale.dealDate < yearAgo) return [];
    if (Math.abs(sale.areaSqm - areaSqm) > 10) return [];
    const per = sale.amount / sale.areaSqm;
    if (per < homePer * 1.1) return [];
    const gap = sale.amount + buyingCosts(sale.amount, sale.areaSqm).total + moving - own;
    if (gap > loanLimit(sale.amount, apt.region, income, otherYearly, ratePct).limit) return [];
    return [{
      id: apt.id, name: apt.name, region: apt.region, district: apt.district, km: Math.round(km * 10) / 10,
      price: sale.amount, areaSqm: sale.areaSqm, pyeong: sale.pyeong, dealDate: sale.dealDate, builtYear: apt.built_year ?? null,
      households: apt.household_count || 0, perSqm: Math.round(per), morePct: Math.round((per / homePer - 1) * 100), newLoan: Math.max(0, Math.round(gap)),
    }];
  }).sort((a, b) => b.perSqm - a.perSqm);
  return NextResponse.json({ items: items.slice(0, 20), total: items.length }, { headers: { "Cache-Control": "no-store" } });
}
