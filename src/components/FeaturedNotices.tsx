import Image from "next/image";
import Link from "next/link";
import type { SubscriptionNotice } from "@/lib/applyhome";

const backgrounds = ["premium", "mid", "ultra", "standard"];

function schedule(n: SubscriptionNotice) {
  const start = n.receptStartDate;
  const end = n.receptEndDate;
  if (!start) return n.recruitDate && "공고 " + n.recruitDate.replaceAll("-", ".");
  const until = end && end !== start ? " – " + (start.slice(0,4) === end.slice(0,4) ? end.slice(5) : end) : "";
  return "접수 " + (start + until).replaceAll("-", ".");
}

export default function FeaturedNotices({ notices }: { notices: SubscriptionNotice[] }) {
  if (!notices.length) return null;
  return (
    <section aria-labelledby="featured-notices" className="mx-auto max-w-6xl px-3 pb-28 sm:px-5">
      <div className="mb-4 flex items-center justify-between px-1">
        <h2 id="featured-notices" className="text-xl font-extrabold tracking-tight text-slate-950">주요 청약 공고</h2>
        <Link href="/subscriptions/archive" className="py-2 text-sm font-semibold text-indigo-700">전체 공고 ›</Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
        {notices.map((n, i) => {
          const kind = n.type === "APT" ? n.detailType || "아파트" : n.type;
          const date = schedule(n);
          return (
            <li className="min-w-0" key={n.id + "-" + n.pblancNo}>
              <Link prefetch={false} href={"/subscriptions/" + n.id + "-" + n.pblancNo}
                className="group relative isolate flex h-full min-h-52 flex-col justify-between gap-6 overflow-hidden rounded-2xl bg-slate-900 p-5 text-white shadow-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
                <Image fill alt="" src={"/apt-tier-" + backgrounds[i % backgrounds.length] + ".jpg"}
                  sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
                  className="-z-20 object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
                <span aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,rgba(5,13,33,.94),rgba(5,13,33,.55)_60%,rgba(5,13,33,.1))]" />
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className={`rounded-full px-2.5 py-1 ${n.status === "청약접수중" ? "bg-emerald-700" : n.status === "접수예정" ? "bg-indigo-600" : "bg-slate-900/85"}`}>{n.status}</span>
                  <span className="rounded-full bg-white/95 px-2.5 py-1 text-slate-900">{kind}</span>
                  <span aria-hidden className="ml-auto grid size-8 shrink-0 place-items-center rounded-full border border-white/50 bg-black/30">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                  </span>
                </div>
                <div>
                  <h3 className="break-keep text-xl font-extrabold leading-snug tracking-tight [overflow-wrap:anywhere]">{n.name}</h3>
                  <p className="mt-1 break-keep text-sm text-slate-100 [overflow-wrap:anywhere]">{n.address || n.region}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-white/25 pt-3 text-xs font-semibold tabular-nums">
                    {date && <span>{date}</span>}
                    {n.totalUnits > 0 && <span>공급 {n.totalUnits.toLocaleString("ko-KR")}세대</span>}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-right text-xs text-slate-500">배경 사진은 예시 이미지입니다.</p>
    </section>
  );
}
