const fs = require('fs');

// transactionsCache.ts를 require하기 위해 임시 js로 내보내기
let content = fs.readFileSync('./src/lib/transactionsCache.ts', 'utf8');
// export interface 등을 제거하고 PRESET_TRADES만 추출
const startIdx = content.indexOf('const PRESET_TRADES');
const endIdx = content.indexOf('const PRESET_RENTS');
const code = content.slice(startIdx, endIdx);
const sandbox = {};
eval(code.replace('const PRESET_TRADES: Record<string, CachedTrade[]> =', 'sandbox.PRESET_TRADES ='));

for (const [id, list] of Object.entries(sandbox.PRESET_TRADES)) {
  const years = list.map(t => t.dealYear);
  const minY = Math.min(...years);
  const maxY = Math.max(...years);
  const y23 = list.filter(t => t.dealYear === 2023).length;
  const y24 = list.filter(t => t.dealYear === 2024).length;
  const y25 = list.filter(t => t.dealYear === 2025).length;
  const y26 = list.filter(t => t.dealYear === 2026).length;
  console.log(id, list[0]?.aptName, 'total:', list.length, 'minY:', minY, '2023:', y23, '2024:', y24, '2025:', y25, '2026:', y26);
}
