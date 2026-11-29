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
  console.log('📡 [남양주시 41360] 지번 4중 복합 키 실거래가 싱크 테스트 시작...');
  const master = JSON.parse(fs.readFileSync(MASTER_PATH, 'utf8'));

  // 남양주시 아파트들 필터링
  const namyangjuApts = master.filter((a) => a.sgg_cd === '41360' || (a.region && a.region.includes('남양주')));
  console.log(`📍 남양주시 마스터 단지 수: ${namyangjuApts.length}개`);

  // 지번 기반 맵 생성: cleanUmd + "__" + normJibun
  const jibunMap = new Map();
  for (const apt of namyangjuApts) {
    const umd = apt.umd_nm || apt.district || '';
    const cUmd = cleanUmd(umd);
    const nJibun = normalizeJibun(apt.jibun || '');
    if (cUmd && nJibun) {
      const key = `${cUmd}__${nJibun}`;
      if (!jibunMap.has(key)) {
        jibunMap.set(key, []);
      }
      jibunMap.get(key).push(apt);
    }
  }
  console.log(`🔑 지번 색인 생성 완료: 총 ${jibunMap.size}개 지번 엔트리`);

  // 최근 12개월 스캔
  const months = ['202403', '202404', '202405', '202406', '202407', '202408', '202409', '202410', '202411', '202412'];
  const aptPrices = new Map();

  for (const ym of months) {
    process.stdout.write(`  월별 조회 중: ${ym}... `);
    const trades = await fetchMolitTrades('41360', ym);
    let matchedCount = 0;

    for (const trade of trades) {
      const key = `${trade.cleanUmd}__${trade.jibun}`;
      const candidates = jibunMap.get(key);
      if (candidates && candidates.length > 0) {
        // 단지 1개 매칭 or 건축년도로 세부 매칭
        let matchedApt = candidates[0];
        if (candidates.length > 1 && trade.buildYear > 0) {
          const close = candidates.find((c) => c.built_year && Math.abs(c.built_year - trade.buildYear) <= 3);
          if (close) matchedApt = close;
        }

        if (!aptPrices.has(matchedApt.id)) {
          aptPrices.set(matchedApt.id, {
            apt: matchedApt,
            trades: [],
          });
        }
        aptPrices.get(matchedApt.id).trades.push(trade);
        matchedCount++;
      }
    }
    console.log(`완료 (${trades.length}건 중 ${matchedCount}건 매칭)`);
  }

  console.log(`\n🎉 매칭 완료 단지 수: ${aptPrices.size}개`);

  // 사용자 관심 단지 확인
  const checkNames = ['덕소주공1', '덕소동부', '덕소코오롱'];
  for (const [id, data] of aptPrices.entries()) {
    if (checkNames.some((c) => data.apt.name.includes(c))) {
      const prices = data.trades.map((t) => t.dealAmount).sort((a, b) => a - b);
      const min = prices[0];
      const max = prices[prices.length - 1];
      const avg = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
      console.log(`✨ [성공] ${data.apt.name} (지번: ${data.apt.jibun}) ➜ 총 ${data.trades.length}건 거래 수집!`);
      console.log(`     최저가: ${min}만, 최고가: ${max}만, 평균가: ${avg}만 (${Math.round(avg / 1000) / 10}억)`);
    }
  }
}

run();
