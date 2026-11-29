const fs = require('fs');

const dasanPast = JSON.parse(fs.readFileSync('scripts/dasan_2023_2024.json', 'utf8'));
console.log('Past trades to merge:', dasanPast.length);

// transactionsCache.ts 읽기
let content = fs.readFileSync('src/lib/transactionsCache.ts', 'utf8');

// "kapt-A10025596": [ ... ] 찾기
const targetKey = '"kapt-A10025596": [';
const keyIdx = content.indexOf(targetKey);
if (keyIdx === -1) {
  console.error('Cannot find kapt-A10025596');
  process.exit(1);
}

const listStart = keyIdx + targetKey.length;
// 다음 단지 키 찾기
const nextKey = '"kapt-A13822003": [';
const nextKeyIdx = content.indexOf(nextKey);
// 그 전의 '],' 위치 찾기
const listEnd = content.lastIndexOf('],', nextKeyIdx);

const currentListJson = '[' + content.slice(listStart, listEnd) + ']';
const currentList = JSON.parse(currentListJson);
console.log('Current trades count:', currentList.length);

// 중복 제거 및 병합
const seen = new Set();
const merged = [];

// 둘 다 합치고
for (const t of [...currentList, ...dasanPast]) {
  const key = `${t.dealYear}_${t.dealMonth}_${t.dealDay}_${t.dealAmount}_${t.floor}_${t.excluUseAr}`;
  if (!seen.has(key)) {
    seen.add(key);
    merged.push(t);
  }
}

// 최신 계약일자 순 정렬
merged.sort((a, b) => b.dealYear - a.dealYear || b.dealMonth - a.dealMonth || b.dealDay - a.dealDay);

console.log('Merged trades count:', merged.length);
const years = {};
merged.forEach(t => { years[t.dealYear] = (years[t.dealYear] || 0) + 1; });
console.log('Merged years distribution:', years);

// 새로운 JSON 문자열 생성 (2칸 들여쓰기)
const newTradesBlock = '\n' + merged.map(t => '    ' + JSON.stringify(t)).join(',\n') + '\n  ';

// 교체
const newContent = content.slice(0, listStart) + newTradesBlock + content.slice(listEnd);
fs.writeFileSync('src/lib/transactionsCache.ts', newContent, 'utf8');
console.log('Successfully updated src/lib/transactionsCache.ts for Dasan Bando!');
