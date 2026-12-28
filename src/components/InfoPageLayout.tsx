import Link from "next/link";

export default function InfoPageLayout({ title, subtitle, children }: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-[70vh] bg-slate-50 px-4 py-8 sm:px-6 sm:py-12">
      <article className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-9">
        <Link href="/" className="text-sm font-bold text-blue-700">← 찾아줘 홈</Link>
        <h1 className="mt-7 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">{subtitle}</p>
        <div className="mt-7 space-y-6 text-sm leading-7 text-slate-700">{children}</div>
      </article>
    </div>
  );
}
