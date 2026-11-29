const fs = require('fs');
const RAW_KEY = 'w9iCzz0a9bHCdvlFLmOvVtA78NPktsoY3YIcAeQSSMbh%2FKpkxYz0AOokaJxZaO%2BMICURNdUrUpFznmKtumOvOA%3D%3D';
const API_KEY = encodeURIComponent(decodeURIComponent(RAW_KEY));

function normalizeJibun(raw) {
  if (!raw) return '';
  let s = raw.trim().replace(/\s+/g, '');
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

function isTransactionMatch(target, candidate) {
  const candUmd = candidate.umdNm || '';
  const targetDist = target.umd_nm || target.district || '';
  let isDongMatch = false;
  if (!targetDist || !candUmd) isDongMatch = true;
  else {
    const cleanDist = targetDist.replace(/[\s0-9]/g, '').replace(/(동|읍|면|리)$/, '');
    const cleanUmd = candUmd.replace(/[\s0-9]/g, '').replace(/(동|읍|면|리)$/, '');
    if (cleanDist.length >= 1 && cleanUmd.length >= 1) {
      isDongMatch = candUmd.includes(cleanDist) || targetDist.includes(cleanUmd);
    } else isDongMatch = true;
  }

  const normTargetJibun = normalizeJibun(target.jibun || '');
  const normCandJibun = normalizeJibun(candidate.jibun || '');

  if (isDongMatch && normTargetJibun && normCandJibun && normTargetJibun === normCandJibun) {
    const tYear = target.built_year || 0;
    const cYear = candidate.buildYear || 0;
    if (tYear > 0 && cYear > 0 && Math.abs(tYear - cYear) > 4) {
      return false;
    }
    return true;
  }
  return false;
}

async function verify() {
  const master = JSON.parse(fs.readFileSync('src/lib/apartments-master.json', 'utf8'));
  const targets = master.filter(a => a.name && (a.name.includes('덕소주공1') || a.name.includes('덕소동부') || a.name.includes('덕소코오롱')));

  const url = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=${API_KEY}&numOfRows=1000&pageNo=1&LAWD_CD=41360&DEAL_YMD=202403`;
  const res = await fetch(url);
  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];

  for (const t of targets) {
    const matched = [];
    for (const item of items) {
      const aptNm = item.match(/<aptNm>([^<]*)<\/aptNm>/)?.[1] || '';
      const jibun = item.match(/<jibun>([^<]*)<\/jibun>/)?.[1] || '';
      const buildYear = parseInt(item.match(/<buildYear>([^<]*)<\/buildYear>/)?.[1] || '0', 10);
      const umdNm = item.match(/<umdNm>([^<]*)<\/umdNm>/)?.[1] || '';
      const dealAmount = item.match(/<dealAmount>([^<]*)<\/dealAmount>/)?.[1] || '';

      if (isTransactionMatch(t, { aptNm, jibun, buildYear, umdNm })) {
        matched.push({ aptNm, jibun, dealAmount, umdNm });
      }
    }
    console.log(`[검증 성공] 단지: ${t.name} (지번: ${t.jibun}) ➜ 매칭된 거래: ${matched.length}건`);
    if (matched.length > 0) {
      console.log('   국토부 원본 항목:', matched);
    }
  }
}
verify();
