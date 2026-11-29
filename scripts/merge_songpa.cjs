const fs = require('fs');

const collected = JSON.parse(fs.readFileSync('scripts/songpa_2023_2024.json', 'utf8'));

// transactionsCache.ts 로드
let content = fs.readFileSync('src/lib/transactionsCache.ts', 'utf8');

for (const [aptId, newTrades] of Object.entries(collected)) {
  if (newTrades.length === 0) continue;

  const targetKey = `"${aptId}": [`;
  const keyIdx = content.indexOf(targetKey);
  if (keyIdx === -1) {
    console.warn('Cannot find key:', aptId);
    continue;
  }

  const listStart = keyIdx + targetKey.length;
  // 단지 리스트의 끝 괄호 ']' 찾기
  // 다음 단지 키 또는 PRESET_RENTS 이전의 ']'
  const nextSectionIdx = content.indexOf('\n  "', listStart);
  const endSectionIdx = nextSectionIdx === -1 ? content.indexOf('\n};', listStart) : nextSectionIdx;
  const listEnd = content.lastIndexOf(']', endSectionIdx);

  const currentListJson = '[' + content.slice(listStart, listEnd) + ']';
  const currentList = JSON.parse(currentListJson);

  // 중복 제거 및 병합
  const seen = new Set();
  const merged = [];

  for (const t of [...currentList, ...newTrades]) {
    const key = `${t.dealYear}_${t.dealMonth}_${t.dealDay}_${t.dealAmount}_${t.floor}_${t.excluUseAr}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(t);
    }
  }

  merged.sort((a, b) => b.dealYear - a.dealYear || b.dealMonth - a.dealMonth || b.dealDay - a.dealDay);

  const newTradesBlock = '\n' + merged.map(t => '    ' + JSON.stringify(t)).join(',\n') + '\n  ';
  content = content.slice(0, listStart) + newTradesBlock + content.slice(listEnd);
  console.log(`Merged ${aptId}: ${currentList.length} -> ${merged.length}`);
}

fs.writeFileSync('src/lib/transactionsCache.ts', content, 'utf8');
console.log('All Songpa presets successfully updated in transactionsCache.ts!');
