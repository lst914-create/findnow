import UpgradeClient from "@/components/UpgradeClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "/upgrade",
  "상급지 갈아타기 계산 — 지금 집 팔고 옮길 때 필요한 돈",
  "지금 사는 집과 가고 싶은 집을 고르면 양도세, 취득세, 중개보수, 대출 한도까지 넣어 갈아탈 수 있는지, 얼마가 더 필요한지, 과거에 옮겼다면 이득이었는지 계산해 드립니다.",
);

export default function UpgradePage() {
  return <UpgradeClient />;
}
