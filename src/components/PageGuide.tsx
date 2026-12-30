import Link from "next/link";

type Guide = {
  title: string;
  intro: string;
  items: Array<{ heading: string; text: string }>;
  links: Array<{ href: string; label: string }>;
};

/**
 * 조작 위주 화면의 맨 아래에 두는 이용 방법과 자료 기준.
 * 화면이 실제로 하는 일만 적는다. 계산 방식이 바뀌면 여기도 함께 고친다.
 */
const GUIDES = {
  search: {
    title: "아파트 찾기, 이렇게 쓰세요",
    intro: "단지 이름을 몰라도 지역과 예산만으로 찾을 수 있습니다. 가격은 매물 호가가 아니라 국토교통부에 신고된 실거래가입니다.",
    items: [
      { heading: "평소 말하듯 적어도 됩니다", text: "‘잠실역 5억대’, ‘마포 30평대 10억 이하’처럼 지역·역 이름에 예산과 평형을 붙여 입력하세요. 단지 이름을 알면 이름만 적는 편이 가장 정확합니다." },
      { heading: "가격은 최근 거래의 평균입니다", text: "마지막 거래일부터 거슬러 1개월 동안의 같은 평형 거래를 평균합니다. 1층은 다른 층보다 싸게 팔리는 경우가 많아 평균에서 뺍니다. 거래가 드문 단지는 몇 달 전 가격일 수 있으니 거래일을 함께 보세요." },
      { heading: "결과가 너무 많거나 없을 때", text: "예산을 조금 넓히고 평형 조건부터 풀어 보세요. 같은 이름의 단지가 여러 지역에 있으면 시·군·구를 함께 적으면 바로 좁혀집니다." },
    ],
    links: [
      { href: "/insights/real-estate-price-guide", label: "실거래가 해석하는 법" },
      { href: "/apt", label: "지역별 아파트 목록" },
    ],
  },
  compare: {
    title: "아파트 비교, 이렇게 보세요",
    intro: "단지 두 곳을 같은 평형끼리 나란히 놓고 봅니다. 평형이 다르면 총액만으로는 어느 쪽이 비싼지 알 수 없기 때문입니다.",
    items: [
      { heading: "단지를 고르는 방법", text: "이름으로 검색하거나, 지도에서 고르거나, 시·도부터 차례로 선택할 수 있습니다. 단지 상세 화면의 비교 버튼으로도 담을 수 있습니다." },
      { heading: "무엇을 비교하나요", text: "매매·전세 실거래가와 전세가율, 최근 5년 월별 가격 흐름, 지하철역과 초등학교까지의 거리, 준공연도와 세대수, 세대당 주차 대수를 비교합니다." },
      { heading: "숫자를 읽을 때 주의할 점", text: "두 단지의 마지막 거래일이 크게 다르면 가격 차이에 시장 변화가 섞여 있습니다. 가격 아래에 적힌 거래 시점을 먼저 확인하고, 향·층·수리 상태는 직접 보고 판단하세요." },
    ],
    links: [
      { href: "/insights/floor-plan-59-vs-84", label: "59㎡와 84㎡ 고르는 기준" },
      { href: "/upgrade", label: "상급지 갈아타기 계산" },
    ],
  },
  rankings: {
    title: "실거래 순위 읽는 법",
    intro: "국토교통부에 신고된 아파트 매매를 모아 지역과 기간별로 줄을 세웁니다. 순위는 시장의 분위기를 보는 자료이지 좋은 단지의 순서가 아닙니다.",
    items: [
      { heading: "신고가와 최고가는 다릅니다", text: "최고가는 그 기간에 가장 비싸게 팔린 거래이고, 신고가는 같은 단지 같은 평형의 최근 5년 최고 가격을 넘어선 거래입니다. 값이 오르는 동네를 찾을 때는 신고가를 보세요." },
      { heading: "최근 며칠은 거래가 적어 보입니다", text: "실거래는 계약 후 30일 안에 신고합니다. 그래서 이번 주 계약은 아직 대부분 신고되지 않았고, 시간이 지나면 건수가 늘어납니다. 흐름은 30일이나 3개월로 보는 편이 안전합니다." },
      { heading: "순위에서 빼는 거래", text: "취소된 거래와 분양권·입주권, 한 단지에서 하루에 10건 이상 한꺼번에 계약된 일괄 거래는 뺍니다. 한 건뿐인 신고가는 층이나 수리 상태 때문일 수 있으니 단지 상세에서 앞뒤 거래를 함께 확인하세요." },
    ],
    links: [
      { href: "/market-sentiment", label: "매수 심리 지수" },
      { href: "/insights/official-price-vs-market-price", label: "실거래가·호가·시세의 차이" },
    ],
  },
  lostFound: {
    title: "분실물 찾기, 이렇게 이용하세요",
    intro: "여러 기관에 흩어진 습득물 정보를 모아 지역과 물품 종류로 찾게 했습니다. 목록은 몇 시간마다 새로 모읍니다.",
    items: [
      { heading: "어디에 있는 물건이 나오나요", text: "서울 버스·택시 분실센터에 접수된 물건과, 전국 지하철·버스회사·공항·매장 등이 경찰청 시스템에 등록한 습득물이 나옵니다. 최근 2주 안팎의 자료를 중심으로 보여 드립니다." },
      { heading: "찾은 것 같다면", text: "물건을 눌러 보관처를 확인하고 먼저 전화하세요. 이미 주인이 찾아갔거나 다른 곳으로 옮겨졌을 수 있습니다. 찾으러 갈 때는 신분증이 필요하고, 내 물건임을 설명할 특징이나 사진이 있으면 빠릅니다." },
      { heading: "아직 안 보인다면", text: "습득물이 등록되기까지 며칠 걸리기도 합니다. 경찰청 유실물 통합포털(lost112.go.kr)에 분실 신고를 해 두고 며칠 뒤 다시 확인하세요. 카드와 휴대폰은 찾기 전에 정지부터 하는 것이 안전합니다." },
    ],
    links: [{ href: "/community", label: "커뮤니티" }],
  },
} satisfies Record<string, Guide>;

export default function PageGuide({ page }: { page: keyof typeof GUIDES }) {
  const guide: Guide = GUIDES[page];
  return (
    <section aria-labelledby={`guide-${page}`} className="w-full border-t border-slate-200 bg-white px-4 py-8 text-slate-700 break-keep sm:py-10">
      <div className="mx-auto max-w-3xl">
        <h2 id={`guide-${page}`} className="text-lg font-black text-slate-900">{guide.title}</h2>
        <p className="mt-2 text-sm leading-7">{guide.intro}</p>
        <div className="mt-5 space-y-5">
          {guide.items.map((item) => (
            <div key={item.heading}>
              <h3 className="text-sm font-extrabold text-slate-900">{item.heading}</h3>
              <p className="mt-1 text-sm leading-7 text-slate-600">{item.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm font-bold">
          {guide.links.map((link) => <Link key={link.href} href={link.href} className="text-blue-700 hover:underline">{link.label} →</Link>)}
          <Link href="/data" className="text-blue-700 hover:underline">자료 출처와 갱신 기준 →</Link>
        </p>
      </div>
    </section>
  );
}
