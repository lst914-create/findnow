/**
 * 가격대별 단지 이미지. 실제 단지 사진이 아니라 가격대를 나타내는 그림이라 화면에 "참고 이미지"라고 적는다.
 * 5억 이하 · 5억 초과~10억 · 10억 초과~20억 · 20억 초과~30억 미만 · 30억 이상. 매매가를 모르면 첫 단계를 쓴다.
 */
export function aptPriceImage(manwon: number | null | undefined): string {
  const price = Number(manwon) || 0;
  const tier = price >= 300000 ? 5 : price > 200000 ? 4 : price > 100000 ? 3 : price > 50000 ? 2 : 1;
  return `/apt-price-${tier}.webp`;
}
