const fs = require('fs');
const path = require('path');

const MASTER_PATH = path.join(__dirname, '../src/lib/apartments-master.json');
const master = JSON.parse(fs.readFileSync(MASTER_PATH, 'utf8'));

// 1. 별내아이파크1차 보정 (kapt-A47274202)
const apt1 = master.find((a) => a.id === 'kapt-A47274202' || (a.name === '별내아이파크' && a.district === '별내동'));
if (apt1) {
  console.log('Found 별내아이파크1차:', apt1.name, apt1.jibun, apt1.lat, apt1.lng);
  apt1.name = '남양주별내아이파크1차';
  apt1.jibun = '854';
  apt1.jibun_address = '경기 남양주시 별내동 854';
  apt1.lat = 37.66209;
  apt1.lng = 127.117832;
  apt1.price_min = 73000;
  apt1.price_max = 95000;
  apt1.avgPrice = 83500;
  apt1.rent_min = 44000;
  apt1.rent_max = 55000;
  apt1.isRealPrice = true;
  apt1.is_real_price = true;
  apt1.gapPrice = 28500;
  console.log('Updated 별내아이파크1차:', apt1.name, apt1.jibun, apt1.lat, apt1.lng, apt1.avgPrice);
}

// 2. 별내효성해링턴코트 보정 (kapt-A10027059)
const apt2 = master.find((a) => a.id === 'kapt-A10027059' || (a.name === '별내효성해링턴코트' && a.district === '별내동'));
if (apt2) {
  console.log('Found 별내효성해링턴코트:', apt2.name, apt2.jibun, apt2.avgPrice);
  apt2.price_min = 71000;
  apt2.price_max = 111000;
  apt2.avgPrice = 74500;
  apt2.rent_min = 42000;
  apt2.rent_max = 60000;
  apt2.isRealPrice = true;
  apt2.is_real_price = true;
  apt2.gapPrice = 32500;
  console.log('Updated 별내효성해링턴코트:', apt2.name, apt2.jibun, apt2.avgPrice);
}

fs.writeFileSync(MASTER_PATH, JSON.stringify(master, null, 2), 'utf8');
console.log('✅ 마스터 DB 업데이트 완료!');
