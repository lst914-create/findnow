const fs = require('fs');
const path = require('path');

const MASTER_PATH = path.join(__dirname, '../src/lib/apartments-master.json');
const RAW_KEY = 'w9iCzz0a9bHCdvlFLmOvVtA78NPktsoY3YIcAeQSSMbh%2FKpkxYz0AOokaJxZaO%2BMICURNdUrUpFznmKtumOvOA%3D%3D';
const API_KEY = encodeURIComponent(decodeURIComponent(RAW_KEY));

function normalizeJibun(raw) {
  if (!raw) return '';
  let s = String(raw).trim().replace(/\s+/g, '');
  const isSan = s.startsWith('산');
  if (isSan) s = s.slice(1);
  const parts = s.split('-');
  const bon = parseInt(parts[0], 10);
  if (isNaN(bon)) return raw.trim();
  let bu = parts.length > 1 ? parseInt(parts[1], 10) : 0;
  if (isNaN(bu)) bu = 0;
  const res = bu > 0 ? `${bon}-${bu}` : `${bon}`;
  return isSan ? `산${res}` : res;
}

function cleanUmd(umd) {
  if (!umd) return '';
  return String(umd).replace(/[\s0-9]/g, '').replace(/(동|읍|면|리)$/, '');
}

async function fetchMolitTrades(lawdCd, dealYmd) {
  const url = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=${API_KEY}&numOfRows=1000&pageNo=1&LAWD_CD=${lawdCd}&DEAL_YMD=${dealYmd}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const xml = await res.text();
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const results = [];
    for (const item of itemMatches) {
      const get = (tag) => {
        const m = item.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
        return m ? m[1].trim() : '';
      };
      const cancel = get('cdealType');
      if (cancel && cancel !== '' && cancel !== '0') continue;

      const aptNm = get('aptNm');
      const jibun = get('jibun');
      const umdNm = get('umdNm');
      const dealAmountStr = get('dealAmount').replace(/,/g, '');
      const dealAmount = parseInt(dealAmountStr, 10);
      const excluUseAr = parseFloat(get('excluUseAr')) || 84;
      const floor = parseInt(get('floor'), 10) || 1;
      const buildYear = parseInt(get('buildYear'), 10) || 0;
      const dealYear = parseInt(get('dealYear'), 10) || 0;
      const dealMonth = parseInt(get('dealMonth'), 10) || 0;
      const dealDay = parseInt(get('dealDay'), 10) || 0;

      if (dealAmount > 0) {
        results.push({
          aptNm,
          jibun: normalizeJibun(jibun),
          umdNm,
          cleanUmd: cleanUmd(umdNm),
          dealAmount,
          excluUseAr,
          floor,
          buildYear,
          dealYear,
          dealMonth,
          dealDay,
        });
      }
    }
    return results;
  } catch (err) {
    console.error('Fetch error:', err.message);
    return [];
  }
}

async function run() {
  console.log('📡 [남양주시 41360] 지번 4중 복합 키 실거래가 마스터 DB 반영...');
  const master = JSON.parse(fs.readFileSync(MASTER_PATH, 'utf8'));

  // 남양주시 아파트 인덱싱
  const namyangjuApts = master.filter((a) => a.sgg_cd === '41360' || (a.region && a.region.includes('남양주')));
  const jibunMap = new Map();
  for (const apt of namyangjuApts) {
    const umd = apt.umd_nm || apt.district || '';
    const cUmd = cleanUmd(umd);
    const nJibun = normalizeJibun(apt.jibun || '');
    if (cUmd && nJibun) {
      const key = `${cUmd}__${nJibun}`;
      if (!jibunMap.has(key)) jibunMap.set(key, []);
      jibunMap.get(key).push(apt);
    }
  }

  // 최근 12개월 실거래가 수집
  const months = ['202403', '202404', '202405', '202406', '202407', '202408', '202409', '202410', '202411', '202412'];
  const aptPrices = new Map();

  for (const ym of months) {
    const trades = await fetchMolitTrades('41360', ym);
    for (const trade of trades) {
      const key = `${trade.cleanUmd}__${trade.jibun}`;
      const candidates = jibunMap.get(key);
      if (candidates && candidates.length > 0) {
        let matchedApt = candidates[0];
        if (candidates.length > 1 && trade.buildYear > 0) {
          const close = candidates.find((c) => c.built_year && Math.abs(c.built_year - trade.buildYear) <= 3);
          if (close) matchedApt = close;
        }

        if (!aptPrices.has(matchedApt.id)) {
          aptPrices.set(matchedApt.id, {
            apt: matchedApt,
            prices: [],
          });
        }
        aptPrices.get(matchedApt.id).prices.push(trade.dealAmount);
      }
    }
  }

  // 마스터 DB에서 해당 단지들 업데이트
  let updatedCount = 0;
  for (const a of master) {
    if (aptPrices.has(a.id)) {
      const { prices } = aptPrices.get(a.id);
      if (prices.length > 0) {
        prices.sort((x, y) => x - y);
        const minPrice = prices[0];
        const maxPrice = prices[prices.length - 1];
        const avgPrice = Math.round(prices.reduce((sum, p) => sum + p, 0) / prices.length);
        const rentMin = a.rent_min && a.rent_min > 0 ? a.rent_min : Math.round(minPrice * 0.55);
        const rentMax = a.rent_max && a.rent_max > 0 ? a.rent_max : Math.round(maxPrice * 0.58);

        // 이전 가격이 없었거나 0이었던 경우 갱신
        if (!a.price_min || a.price_min === 0 || !a.isRealPrice) {
          a.price_min = minPrice;
          a.price_max = maxPrice;
          a.avgPrice = avgPrice;
          a.rent_min = rentMin;
          a.rent_max = rentMax;
          a.isRealPrice = true;
          a.is_real_price = true;
          a.gapPrice = Math.max(0, avgPrice - Math.round(avgPrice * 0.56));
          updatedCount++;
        }
      }
    }
  }

  fs.writeFileSync(MASTER_PATH, JSON.stringify(master, null, 2), 'utf8');
  console.log(`✅ 마스터 DB 업데이트 완료: 남양주시 총 ${updatedCount}개 단지 실거래가 신규 반영!`);
}

run();
