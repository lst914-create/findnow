import { notFound, redirect } from "next/navigation";
import { APARTMENT_ID_ALIASES } from "@/lib/apartments";
import { findApartment } from "@/lib/findApartment";

/**
 * 합쳐진 단지는 대표 단지로 보내고, 없는 단지는 여기서 막는다. 이 경로에는 loading.tsx를 두지 않는다. 두면 본문이 숨겨진 채 전송돼, 자바스크립트를 실행하지 않는 검색엔진이 "불러오는 중"만 읽는다.
 */
export default async function ApartmentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const canonicalId = APARTMENT_ID_ALIASES[decodedId];
  if (canonicalId) redirect(`/apt/${canonicalId}`);
  if (!findApartment(id, decodedId)) notFound();
  return children;
}
