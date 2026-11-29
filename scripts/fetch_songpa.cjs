const https = require('https');
const fs = require('fs');

const apiKey = 'w9iCzz0a9bHCdvlFLmOvVtA78NPktsoY3YIcAeQSSMbh%2FKpkxYz0AOokaJxZaO%2BMICURNdUrUpFznmKtumOvOA%3D%3D';
const lawdCd = '11710'; // 송파구

const TARGETS = [
  { id: 'kapt-A13803001', name: '잠실엘스', matchName: '잠실엘스' },
  { id: 'kapt-A13822003', name: '리센츠', matchName: '리센츠' },
  { id: 'kapt-A13808001', name: '트리지움', matchName: '트리지움' },
  { id: 'kapt-A13809001', name: '레이크팰리스', matchName: '레이크팰리스' },
  { id: 'kapt-A13875301', name: '파크리오', matchName: '파크리오' },
];

function fetchMonth(ymd) {
  return new Promise(resolve => {
    const url = 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=' + apiKey + '&LAWD_CD=' + lawdCd + '&DEAL_YMD=' + ymd + '&numOfRows=2000';
    https.get(url, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        const result = {};
        TARGETS.forEach(t => result[t.id] = []);
        const itemRegex = /<item>([\s\S]*?)<\/item>/g;
        let m;
        while ((m = itemRegex.exec(data)) !== null) {
          const item = m[1];
          const aptNm = item.match(/<aptNm>([^<]*)<\/aptNm>/)?.[1]?.trim() || '';
          const umdNm = item.match(/<umdNm>([^<]*)<\/umdNm>/)?.[1]?.trim() || '';
          for (const target of TARGETS) {
            if (aptNm === target.matchName || aptNm.replace(/\s+/g, '') === target.matchName.replace(/\s+/g, '')) {
              const dealAmount = parseInt(item.match(/<dealAmount>([^<]*)<\/dealAmount>/)?.[1]?.replace(/,/g, '').trim() || '0', 10);
              const dealYear = parseInt(item.match(/<dealYear>([^<]*)<\/dealYear>/)?.[1]?.trim() || '0', 10);
              const dealMonth = parseInt(item.match(/<dealMonth>([^<]*)<\/dealMonth>/)?.[1]?.trim() || '0', 10);
              const dealDay = parseInt(item.match(/<dealDay>([^<]*)<\/dealDay>/)?.[1]?.trim() || '1', 10);
              const floor = parseInt(item.match(/<floor>([^<]*)<\/floor>/)?.[1]?.trim() || '1', 10);
              const excluUseAr = parseFloat(item.match(/<excluUseAr>([^<]*)<\/excluUseAr>/)?.[1]?.trim() || '0');
              const buildYear = parseInt(item.match(/<buildYear>([^<]*)<\/buildYear>/)?.[1]?.trim() || '2008', 10);
              if (dealAmount > 0) {
                result[target.id].push({ aptName: aptNm, dealAmount, dealYear, dealMonth, dealDay, excluUseAr, floor, buildYear, umdNm, isRight: false });
              }
            }
          }
        }
        resolve(result);
      });
    }).on('error', () => resolve({}));
  });
}

async function run() {
  const months = [];
  for (let m = 11; m <= 12; m++) months.push('2023' + String(m).padStart(2, '0'));
  for (let m = 1; m <= 12; m++) months.push('2024' + String(m).padStart(2, '0'));

  const collected = {};
  TARGETS.forEach(t => collected[t.id] = []);

  for (const ymd of months) {
    const monthRes = await fetchMonth(ymd);
    for (const [id, list] of Object.entries(monthRes)) {
      if (collected[id]) collected[id].push(...list);
    }
    console.log(ymd, 'done');
    await new Promise(r => setTimeout(r, 80));
  }

  for (const t of TARGETS) {
    console.log(t.name, '2023.11~2024.12 collected:', collected[t.id].length);
  }

  fs.writeFileSync('scripts/songpa_2023_2024.json', JSON.stringify(collected, null, 2));
}
run();
