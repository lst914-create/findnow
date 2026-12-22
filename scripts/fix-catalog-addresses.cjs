#!/usr/bin/env node
/**
 * 단지 목록(apartments-master.json) 주소 표기 정리. 국토부 실거래와 법정동 기준으로 연결되려면
 * 표기가 K-apt 방식과 같아야 하는데, 카카오 출처 단지는 형식이 달라 거래가 붙지 않았다.
 *   1) "하남시 신장동" → "신장동" (시·군 접두어 제거)
 *   2) 읍·면 지역: district "화도읍", umd_nm "화도읍 창현리" (K-apt 표기와 동일하게)
 *   3) "창현리 산" 처럼 산 지번이 동 이름에 붙은 경우 분리
 *   4) 세종: region "세종", api_region "세종 세종시"
 *   5) 시·군·구가 틀린 단지: 1.5km 안 같은 법정동의 K-apt 단지 2곳 이상이 모두 다른 구라면 그 구로 바로잡음
 *   6) 비어 있는 sgg_cd/bjd_code를 지역 코드로 채움
 * 사용: node scripts/fix-catalog-addresses.cjs [--write]
 */
const fs = require("fs");
const path = require("path");
const FILE = path.join(__dirname, "../src/lib/apartments-master.json");
const write = process.argv.includes("--write");
const rows = JSON.parse(fs.readFileSync(FILE, "utf8"));

const SIGUNGU_CODE = {};
for (const r of rows) if (r.sgg_cd && r.region) (SIGUNGU_CODE[r.region] ||= {})[r.sgg_cd] = ((SIGUNGU_CODE[r.region] || {})[r.sgg_cd] || 0) + 1;
const codeForRegion = (region) => {
  const counts = SIGUNGU_CODE[region];
  if (!counts) return "";
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
};
const dongKey = (v) => String(v || "").trim().replace(/^\S+[읍면]\s+(\S+리)$/, "$1").replace(/\s+/g, "");
const sido = (region) => String(region || "").split(" ")[0];
const stats = { cityPrefix: 0, eupMyeon: 0, mountain: 0, sejong: 0, district: 0, code: 0 };
const changed = [];

for (const r of rows) {
  const before = JSON.stringify([r.region, r.api_region, r.district, r.umd_nm, r.jibun, r.sgg_cd, r.bjd_code]);
  let tokens = String(r.district || "").trim().split(/\s+/).filter(Boolean);
  // 3) "창현리 산" → 동 "창현리", 지번 "산…"
  if (tokens.length === 2 && tokens[1] === "산") {
    tokens = [tokens[0]];
    r.umd_nm = tokens[0];
    if (r.jibun && !String(r.jibun).startsWith("산")) r.jibun = `산${r.jibun}`;
    stats.mountain++;
  }
  // 1) 시·군 접두어
  if (tokens.length === 2 && /[시군]$/.test(tokens[0]) && !/[읍면]$/.test(tokens[0])) {
    tokens = [tokens[1]];
    r.umd_nm = tokens[0];
    stats.cityPrefix++;
  }
  // 2) 읍·면 + 리
  if (tokens.length === 2 && /[읍면]$/.test(tokens[0]) && /리$/.test(tokens[1])) {
    r.umd_nm = `${tokens[0]} ${tokens[1]}`;
    tokens = [tokens[0]];
    stats.eupMyeon++;
  }
  r.district = tokens.join(" ");
  // 4) 세종
  if (/^세종/.test(r.region || "")) {
    if (r.region !== "세종" || r.api_region !== "세종 세종시") stats.sejong++;
    r.region = "세종";
    r.api_region = "세종 세종시";
    if (!r.sgg_cd) r.sgg_cd = "36110";
    if (!r.bjd_code) r.bjd_code = "36110";
  }
  if (JSON.stringify([r.region, r.api_region, r.district, r.umd_nm, r.jibun, r.sgg_cd, r.bjd_code]) !== before) changed.push(r.id);
}

// 5) 시·군·구 바로잡기
const kapt = rows.filter((r) => r.id.startsWith("kapt-") && r.lat && r.lng);
const byDong = new Map();
for (const r of kapt) {
  const k = `${sido(r.region)}|${dongKey(r.umd_nm || r.district)}`;
  (byDong.get(k) || byDong.set(k, []).get(k)).push(r);
}
const meters = (a, b) => Math.hypot((a.lat - b.lat) * 111000, (a.lng - b.lng) * 88000);
const fixes = [];
for (const r of rows) {
  if (!r.lat || !r.lng) continue;
  const peers = (byDong.get(`${sido(r.region)}|${dongKey(r.umd_nm || r.district)}`) || [])
    .filter((p) => p.id !== r.id && meters(p, r) <= 1500);
  if (peers.length < 2) continue;
  const regions = new Set(peers.map((p) => p.region));
  if (regions.size !== 1) continue;
  const [region] = regions;
  if (region === r.region) continue;
  const peer = peers[0];
  fixes.push(`${r.id} ${r.name}: ${r.region} → ${region} (${r.umd_nm})`);
  r.region = region;
  r.api_region = peer.api_region || region;
  r.sgg_cd = peer.sgg_cd || r.sgg_cd;
  r.bjd_code = peer.bjd_code || r.bjd_code;
  stats.district++;
  if (!changed.includes(r.id)) changed.push(r.id);
}

// 6) 빈 코드
for (const r of rows) {
  if (r.sgg_cd) continue;
  const code = codeForRegion(r.region);
  if (!code) continue;
  r.sgg_cd = code;
  r.bjd_code ||= code;
  stats.code++;
  if (!changed.includes(r.id)) changed.push(r.id);
}

console.log(stats, "changed", changed.length);
console.log(fixes.join("\n"));
if (fixes.length > 40) console.log(`… 외 ${fixes.length - 40}곳`);
if (write) {
  fs.writeFileSync(FILE, JSON.stringify(rows));
  console.log("written");
}
