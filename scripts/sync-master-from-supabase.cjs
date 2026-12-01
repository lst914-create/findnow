/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * 1. apartments-master.json 내 시군구(region) vs jibun_address 불일치(좌표 오매핑) 단지 카카오 API 보정
 * 2. Supabase Storage(transactions-cache) 60개월 원본 실거래가 기준으로
 *    apartments-master.json의 price_min, price_max, rent_min, rent_max, gapPrice, is_real_price 전수 동기화
 *    -> 지도 마커 / 검색 카드 / 팝업 / 상세페이지 가격 100% 단일 출처 일치
 */
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const envPath = path.resolve(__dirname, '../.env.local');
const env = fs.readFileSync(envPath, 'utf8');
const supaUrl = env.match(/NEXT_PUBLIC_SUPABASE_URL=([^\r\n]+)/)[1].trim();
const supaKey = env.match(/SUPABASE_SERVICE_ROLE_KEY=([^\r\n]+)/)[1].trim();
const kakaoKey = (
  env.match(/KAKAO_REST_API_KEY=([^\r\n]+)/)?.[1] ||
  env.match(/NEXT_PUBLIC_KAKAO_REST_KEY=([^\r\n]+)/)?.[1] ||
  ''
).trim();

const sb = createClient(supaUrl, supaKey, { auth: { persistSession: false } });
const masterPath = path.resolve(__dirname, '../src/lib/apartments-master.json');

function computeRepTradePrice(trades) {
  if (!Array.isArray(trades) || trades.length === 0) return null;
  const valid = trades.filter((t) => !t.isCanceled && t.cdealType !== 'O' && !t.cdealDay && t.dealAmount > 0);
  if (valid.length === 0) return null;

  const non1F = valid.filter((t) => Number(t.floor) > 1);
  const pool = non1F.length > 0 ? non1F : valid;

  pool.sort((a, b) => (b.dealYear - a.dealYear) || (b.dealMonth - a.dealMonth) || (b.dealDay - a.dealDay));
  const latest = pool[0];
  const latestTime = new Date(latest.dealYear, latest.dealMonth - 1, latest.dealDay || 1).getTime();
  const ONE_MONTH_MS = 31 * 24 * 60 * 60 * 1000;

  const recent = pool.filter((t) => {
    const tt = new Date(t.dealYear, t.dealMonth - 1, t.dealDay || 1).getTime();
    return latestTime - tt <= ONE_MONTH_MS;
  });

  const price = recent.length >= 2
    ? Math.round(recent.reduce((s, t) => s + t.dealAmount, 0) / recent.length)
    : latest.dealAmount;

  return { price, latest };
}

function computeRepRentPrice(rents) {
  if (!Array.isArray(rents) || rents.length === 0) return null;
  const valid = rents.filter((r) => r.depositAmount > 0 && (!r.monthlyRent || r.monthlyRent === 0));
  if (valid.length === 0) return null;

  const non1F = valid.filter((r) => Number(r.floor) > 1);
  const pool = non1F.length > 0 ? non1F : valid;

  pool.sort((a, b) => (b.dealYear - a.dealYear) || (b.dealMonth - a.dealMonth) || (b.dealDay - a.dealDay));
  const latest = pool[0];
  const latestTime = new Date(latest.dealYear, latest.dealMonth - 1, latest.dealDay || 1).getTime();
  const ONE_MONTH_MS = 31 * 24 * 60 * 60 * 1000;

  const recent = pool.filter((r) => {
    const tt = new Date(r.dealYear, r.dealMonth - 1, r.dealDay || 1).getTime();
    return latestTime - tt <= ONE_MONTH_MS;
  });

  return recent.length >= 2
    ? Math.round(recent.reduce((s, r) => s + r.depositAmount, 0) / recent.length)
    : latest.depositAmount;
}

async function fixMismatchedCoords(master) {
  if (!kakaoKey) {
    console.log('⚠️ Kakao 키 없음: 좌표 보정 스킵');
    return 0;
  }

  let fixed = 0;
  for (const apt of master) {
    if (!apt.jibun_address || !apt.region || apt.region.startsWith('세종')) continue;
    const rClean = apt.region.replace(/\s+/g, '');
    const jParts = apt.jibun_address.trim().split(/\s+/);
    const jGu = jParts[1] ? jParts[1].replace(/(시|구|군)$/, '') : '';
    const jSubGu = jParts[2] && jParts[2].endsWith('구') ? jParts[2].replace(/구$/, '') : '';

    if (jGu.length >= 2 && !rClean.includes(jGu) && (!jSubGu || !rClean.includes(jSubGu))) {
      const queries = [
        `${apt.region} ${apt.district || ''} ${apt.name}`.trim(),
        `${apt.region} ${apt.district || ''} ${apt.jibun || ''}`.trim(),
      ];
      let matchedDoc = null;
      const expectedGu = apt.region.split(/\s+/).pop().replace(/(시|구|군)$/, '');

      for (const q of queries) {
        try {
          const res = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(q)}`, {
            headers: { Authorization: `KakaoAK ${kakaoKey}` },
          });
          const data = await res.json();
          const doc = (data.documents || []).find((d) =>
            d.address_name && d.address_name.includes(expectedGu)
          );
          if (doc) {
            matchedDoc = doc;
            break;
          }
        } catch {}
      }

      if (matchedDoc) {
        console.log(`📍 좌표 보정: [${apt.name}] (${apt.region}) ${apt.jibun_address} -> ${matchedDoc.address_name} (${matchedDoc.y}, ${matchedDoc.x})`);
        apt.lat = Number(parseFloat(matchedDoc.y).toFixed(6));
        apt.lng = Number(parseFloat(matchedDoc.x).toFixed(6));
        apt.jibun_address = matchedDoc.address_name;
        const mJibun = matchedDoc.address_name.match(/(\d+(?:-\d+)?)$/);
        if (mJibun) apt.jibun = mJibun[1];
        fixed++;
      }
    }
  }
  console.log(`✅ 좌표 오매핑 보정 완료: ${fixed}건`);
  return fixed;
}

async function run() {
  console.log('🚀 마스터 데이터(apartments-master.json) 전수 동기화 시작...');
  const master = JSON.parse(fs.readFileSync(masterPath, 'utf8'));
  console.log(`총 마스터 단지 수: ${master.length}개`);

  // 1. 좌표 오매핑 보정
  await fixMismatchedCoords(master);

  // 2. Supabase Storage 전체 파일 목록 색인
  console.log('📦 Supabase Storage 캐시 목록 색인 중...');
  const existingFiles = new Set();
  let offset = 0;
  while (true) {
    const { data, error } = await sb.storage.from('transactions-cache').list('apts', { limit: 1000, offset });
    if (error || !data || data.length === 0) break;
    for (const f of data) existingFiles.add(f.name);
    if (data.length < 1000) break;
    offset += 1000;
  }
  console.log(`색인된 Storage 파일: ${existingFiles.size}개`);

  const targetApts = master.filter((a) => a.id && existingFiles.has(`${encodeURIComponent(a.id.trim())}.json`));
  console.log(`동기화 대상 단지: ${targetApts.length}개`);

  let updatedPrice = 0;
  let updatedRent = 0;
  let processed = 0;
  const CONCURRENCY = 60;
  const cacheBucket = Math.floor(Date.now() / 60000);

  for (let i = 0; i < targetApts.length; i += CONCURRENCY) {
    const batch = targetApts.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (apt) => {
        const fileName = `${encodeURIComponent(apt.id.trim())}.json`;
        const url = `${supaUrl.replace(/\/$/, '')}/storage/v1/object/public/transactions-cache/apts/${fileName}?v=${cacheBucket}`;
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const payload = await res.json();

          const repTrade = computeRepTradePrice(payload.trades);
          if (repTrade && repTrade.price > 0) {
            if (apt.price_min !== repTrade.price || apt.price_max !== repTrade.price || !apt.is_real_price) {
              apt.price_min = repTrade.price;
              apt.price_max = repTrade.price;
              apt.is_real_price = true;
              updatedPrice++;
            }
            if (apt.avgPrice !== undefined) {
              apt.avgPrice = repTrade.price;
            }
          }

          const repRent = computeRepRentPrice(payload.rents);
          if (repRent && repRent > 0) {
            if (apt.rent_min !== repRent || apt.rent_max !== repRent) {
              apt.rent_min = repRent;
              apt.rent_max = repRent;
              updatedRent++;
            }
          }

          if (apt.price_max > 0 && apt.rent_max > 0) {
            apt.gapPrice = Math.max(0, apt.price_max - apt.rent_max);
          }
        } catch {}
      })
    );
    processed += batch.length;
    if (processed % 2400 === 0 || processed === targetApts.length) {
      console.log(`진행: ${processed}/${targetApts.length} (매매갱신: ${updatedPrice}, 전세갱신: ${updatedRent})`);
    }
  }

  fs.writeFileSync(masterPath, JSON.stringify(master, null, 2), 'utf8');
  console.log(`🎉 완료! 매매 시세 갱신: ${updatedPrice}건, 전세 시세 갱신: ${updatedRent}건 -> apartments-master.json 저장됨`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
