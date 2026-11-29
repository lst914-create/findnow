const fs = require("fs");
const master = JSON.parse(fs.readFileSync("src/lib/apartments-master.json", "utf8"));

const total = master.length;
const withPrice = master.filter(a => a.price_max > 0 || a.avgPrice > 0);
const zeroPrice = master.filter(a => !a.price_max && !a.avgPrice);
const withJibun = master.filter(a => a.jibun && a.jibun.trim().length > 0);
const withSgg = master.filter(a => a.sgg_cd || a.bjd_code);

console.log("=== 전국 마스터 DB 현황 ===");
console.log("전체 단지 수:", total);
console.log("가격 보유 단지 수:", withPrice.length);
console.log("가격 0 (거래없음) 단지 수:", zeroPrice.length);
console.log("지번(jibun) 보유 단지 수:", withJibun.length, `(${(withJibun.length / total * 100).toFixed(1)}%)`);
console.log("법정동코드(sgg_cd/bjd_code) 보유 단지 수:", withSgg.length, `(${(withSgg.length / total * 100).toFixed(1)}%)`);

// 시도별 가격 0 단지 분포
const zeroByRegion = {};
zeroPrice.forEach(a => {
  const sido = a.region ? a.region.split(" ")[0] : "기타";
  zeroByRegion[sido] = (zeroByRegion[sido] || 0) + 1;
});
console.log("지역별 가격 0 (거래없음) 현황:", zeroByRegion);
