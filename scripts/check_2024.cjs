const https = require('https');
const fs = require('fs');

const apiKey = 'w9iCzz0a9bHCdvlFLmOvVtA78NPktsoY3YIcAeQSSMbh%2FKpkxYz0AOokaJxZaO%2BMICURNdUrUpFznmKtumOvOA%3D%3D';
const lawdCd = '41360'; // 남양주시

function fetchMonth(ymd) {
  return new Promise(resolve => {
    const url = 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=' + apiKey + '&LAWD_CD=' + lawdCd + '&DEAL_YMD=' + ymd + '&numOfRows=1000';
    https.get(url, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        const matches = [];
        const itemRegex = /<item>([\s\S]*?)<\/item>/g;
        let m;
        while ((m = itemRegex.exec(data)) !== null) {
          const item = m[1];
          const aptNm = item.match(/<aptNm>([^<]*)<\/aptNm>/)?.[1]?.trim() || '';
          const umdNm = item.match(/<umdNm>([^<]*)<\/umdNm>/)?.[1]?.trim() || '';
          if (aptNm === '다산한강반도유보라' || (aptNm.includes('반도유보라') && umdNm === '다산동')) {
            const dealAmount = parseInt(item.match(/<dealAmount>([^<]*)<\/dealAmount>/)?.[1]?.replace(/,/g, '').trim() || '0', 10);
            const dealYear = parseInt(item.match(/<dealYear>([^<]*)<\/dealYear>/)?.[1]?.trim() || '0', 10);
            const dealMonth = parseInt(item.match(/<dealMonth>([^<]*)<\/dealMonth>/)?.[1]?.trim() || '0', 10);
            const dealDay = parseInt(item.match(/<dealDay>([^<]*)<\/dealDay>/)?.[1]?.trim() || '1', 10);
            const floor = parseInt(item.match(/<floor>([^<]*)<\/floor>/)?.[1]?.trim() || '1', 10);
            const excluUseAr = parseFloat(item.match(/<excluUseAr>([^<]*)<\/excluUseAr>/)?.[1]?.trim() || '0');
            const buildYear = parseInt(item.match(/<buildYear>([^<]*)<\/buildYear>/)?.[1]?.trim() || '2019', 10);
            if (dealAmount > 0) {
              matches.push({ aptName: aptNm, dealAmount, dealYear, dealMonth, dealDay, excluUseAr, floor, buildYear, umdNm, isRight: false });
            }
          }
        }
        resolve(matches);
      });
    }).on('error', (e) => {
      console.error(ymd, e.message);
      resolve([]);
    });
  });
}

async function run() {
  const months = [];
  // 2023년 11월 ~ 2024년 12월
  for (let m = 11; m <= 12; m++) months.push('2023' + String(m).padStart(2, '0'));
  for (let m = 1; m <= 12; m++) months.push('2024' + String(m).padStart(2, '0'));

  const allTrades = [];
  for (const ymd of months) {
    const res = await fetchMonth(ymd);
    console.log(ymd, 'found:', res.length);
    allTrades.push(...res);
    await new Promise(r => setTimeout(r, 100));
  }
  console.log('Total 2023.11~2024.12 trades found:', allTrades.length);
  fs.writeFileSync('scripts/dasan_2023_2024.json', JSON.stringify(allTrades, null, 2));
}
run();
