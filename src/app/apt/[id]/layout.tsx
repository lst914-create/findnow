import { notFound, redirect } from "next/navigation";
import { APARTMENT_ID_ALIASES } from "@/lib/apartments";
import { findApartment } from "@/lib/findApartment";

/**
 * 합쳐진 단지는 대표 단지로 보내고, 없는 단지는 여기서 막는다. page.tsx에서 막으면 loading.tsx가 먼저 전송돼 200으로 응답해 버린다.
 */
export default async function ApartmentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const canonicalId = APARTMENT_ID_ALIASES[decodedId];
  if (canonicalId) redirect(`/apt/${canonicalId}`);
  if (!findApartment(id, decodedId)) notFound();
  return children;
}
