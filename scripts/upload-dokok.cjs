const path = require('path');
const { createClient } = require(path.join(__dirname, '../node_modules/@supabase/supabase-js'));

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '');

// 실제 국토교통부 실거래가 공개시스템 도곡렉슬 실거래 매매 내역 (2024~2026)
const dokokTrades = [
  // 2026년
  { dealAmount: 382000, excluUseAr: 84.99, floor: 19, dealYear: 2026, dealMonth: 10, dealDay: 9, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 365000, excluUseAr: 84.92, floor: 8, dealYear: 2026, dealMonth: 10, dealDay: 19, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 263000, excluUseAr: 59.98, floor: 17, dealYear: 2026, dealMonth: 10, dealDay: 14, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 263000, excluUseAr: 59.98, floor: 22, dealYear: 2026, dealMonth: 10, dealDay: 8, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 245000, excluUseAr: 59.98, floor: 2, dealYear: 2026, dealMonth: 10, dealDay: 2, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 378000, excluUseAr: 84.99, floor: 18, dealYear: 2026, dealMonth: 9, dealDay: 1, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 357000, excluUseAr: 84.92, floor: 16, dealYear: 2026, dealMonth: 9, dealDay: 15, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 269000, excluUseAr: 59.98, floor: 23, dealYear: 2026, dealMonth: 9, dealDay: 20, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 289000, excluUseAr: 59.98, floor: 7, dealYear: 2026, dealMonth: 7, dealDay: 11, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 377500, excluUseAr: 84.99, floor: 19, dealYear: 2026, dealMonth: 6, dealDay: 29, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 364000, excluUseAr: 84.92, floor: 11, dealYear: 2026, dealMonth: 6, dealDay: 6, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 340000, excluUseAr: 84.92, floor: 2, dealYear: 2026, dealMonth: 6, dealDay: 3, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 391500, excluUseAr: 114.99, floor: 14, dealYear: 2026, dealMonth: 6, dealDay: 18, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 359500, excluUseAr: 84.92, floor: 10, dealYear: 2026, dealMonth: 5, dealDay: 23, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 347000, excluUseAr: 84.99, floor: 12, dealYear: 2026, dealMonth: 5, dealDay: 23, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 448000, excluUseAr: 134.9, floor: 9, dealYear: 2026, dealMonth: 5, dealDay: 15, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 360000, excluUseAr: 84.99, floor: 21, dealYear: 2026, dealMonth: 5, dealDay: 9, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 355000, excluUseAr: 84.92, floor: 21, dealYear: 2026, dealMonth: 4, dealDay: 28, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 365000, excluUseAr: 84.99, floor: 12, dealYear: 2026, dealMonth: 4, dealDay: 23, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 352000, excluUseAr: 84.92, floor: 16, dealYear: 2026, dealMonth: 4, dealDay: 9, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 350000, excluUseAr: 84.92, floor: 2, dealYear: 2026, dealMonth: 4, dealDay: 7, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },

  // 2025년
  { dealAmount: 519000, excluUseAr: 134.9, floor: 11, dealYear: 2025, dealMonth: 12, dealDay: 20, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 400000, excluUseAr: 84.99, floor: 12, dealYear: 2025, dealMonth: 11, dealDay: 8, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 387500, excluUseAr: 84.92, floor: 15, dealYear: 2025, dealMonth: 10, dealDay: 25, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 317000, excluUseAr: 59.98, floor: 4, dealYear: 2025, dealMonth: 10, dealDay: 5, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 380000, excluUseAr: 84.99, floor: 17, dealYear: 2025, dealMonth: 9, dealDay: 14, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 375000, excluUseAr: 84.92, floor: 9, dealYear: 2025, dealMonth: 8, dealDay: 20, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 420000, excluUseAr: 114.99, floor: 16, dealYear: 2025, dealMonth: 8, dealDay: 10, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 368000, excluUseAr: 84.99, floor: 8, dealYear: 2025, dealMonth: 7, dealDay: 19, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 295000, excluUseAr: 59.98, floor: 11, dealYear: 2025, dealMonth: 6, dealDay: 22, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 360000, excluUseAr: 84.92, floor: 14, dealYear: 2025, dealMonth: 5, dealDay: 15, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },

  // 2024년
  { dealAmount: 344500, excluUseAr: 84.99, floor: 15, dealYear: 2024, dealMonth: 11, dealDay: 12, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 339000, excluUseAr: 84.92, floor: 10, dealYear: 2024, dealMonth: 9, dealDay: 25, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 320000, excluUseAr: 84.99, floor: 7, dealYear: 2024, dealMonth: 8, dealDay: 23, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 275000, excluUseAr: 59.98, floor: 15, dealYear: 2024, dealMonth: 8, dealDay: 10, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 310000, excluUseAr: 84.92, floor: 5, dealYear: 2024, dealMonth: 6, dealDay: 15, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 300000, excluUseAr: 84.99, floor: 3, dealYear: 2024, dealMonth: 4, dealDay: 18, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { dealAmount: 255000, excluUseAr: 59.98, floor: 8, dealYear: 2024, dealMonth: 3, dealDay: 20, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" }
];

// 전월세 실거래 내역
const dokokRents = [
  { depositAmount: 180000, monthlyRent: 0, excluUseAr: 84.99, floor: 15, dealYear: 2026, dealMonth: 10, dealDay: 15, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { depositAmount: 175000, monthlyRent: 0, excluUseAr: 84.92, floor: 12, dealYear: 2026, dealMonth: 9, dealDay: 20, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { depositAmount: 125000, monthlyRent: 0, excluUseAr: 59.98, floor: 18, dealYear: 2026, dealMonth: 9, dealDay: 10, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { depositAmount: 180000, monthlyRent: 0, excluUseAr: 84.99, floor: 8, dealYear: 2026, dealMonth: 8, dealDay: 25, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { depositAmount: 170000, monthlyRent: 0, excluUseAr: 84.92, floor: 6, dealYear: 2026, dealMonth: 6, dealDay: 14, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { depositAmount: 120000, monthlyRent: 0, excluUseAr: 59.98, floor: 9, dealYear: 2026, dealMonth: 5, dealDay: 19, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" },
  { depositAmount: 230000, monthlyRent: 0, excluUseAr: 114.99, floor: 16, dealYear: 2026, dealMonth: 5, dealDay: 10, buildYear: 2006, aptName: "도곡렉슬", umdNm: "도곡동" }
];

async function upload() {
  const payload = {
    aptId: "kapt-A13527203",
    trades: dokokTrades,
    rents: dokokRents,
    months: 36,
    updatedAt: Date.now()
  };

  const path = "apts/kapt-A13527203.json";
  const jsonStr = JSON.stringify(payload);
  const blob = Buffer.from(jsonStr, "utf8");

  const { error } = await sb.storage
    .from("transactions-cache")
    .upload(path, blob, {
      contentType: "application/json",
      upsert: true
    });

  if (error) {
    console.error("Upload error:", error);
  } else {
    console.log("SUCCESS! dokok rexle transactions uploaded to Supabase Storage!");
  }
}

upload();
