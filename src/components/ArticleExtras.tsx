import Link from "next/link";
import type { InsightArticle, InsightTable } from "@/data/insightArticles";

export function ArticleTable({ table }: { table: InsightTable }) {
  // 설명이 들어간 칸은 왼쪽, 숫자 칸은 오른쪽으로 맞춘다
  const align = table.head.map((_, i) => i === 0 || table.rows.some((row) => (row[i] ?? "").length > 14) ? "text-left" : "text-right");
  return (
    <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-sm tabular-nums">
        <caption className="border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-bold text-slate-600 sm:px-4">{table.caption}</caption>
        <thead>
          <tr className="border-b border-slate-200 text-slate-500">
            {table.head.map((cell, i) => <th key={i} scope="col" className={`px-3 py-2 text-xs font-bold sm:px-4 ${align[i]}`}>{cell}</th>)}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r} className="border-b border-slate-100 last:border-0">
              {row.map((cell, i) => i
                ? <td key={i} className={`px-3 py-2 break-keep text-slate-800 sm:px-4 ${align[i]}`}>{cell}</td>
                : <th key={i} scope="row" className="px-3 py-2 text-left break-keep font-semibold text-slate-900 sm:px-4">{cell}</th>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 글 끝에 두는 자료·계산 방법, 공식 확인처, 작성 주체 */
export function ArticleFooter({ article }: { article: InsightArticle }) {
  return (
    <section aria-label="자료와 작성 정보" className="mt-10 space-y-4 rounded-2xl bg-slate-50 p-5 text-sm leading-6 text-slate-600 break-keep">
      {article.basis && (
        <div>
          <h2 className="font-extrabold text-slate-900">이 글의 기준</h2>
          <p className="mt-1.5">{article.basis}</p>
        </div>
      )}
      {article.method && (
        <div>
          <h2 className="font-extrabold text-slate-900">자료와 계산 방법</h2>
          <p className="mt-1.5">자료: {article.method.source}</p>
          <p className="mt-1">{article.method.note}</p>
        </div>
      )}
      {!!article.sources?.length && (
        <div>
          <h2 className="font-extrabold text-slate-900">공식 자료에서 확인하기</h2>
          <p className="mt-1.5">제도와 세율, 한도는 자주 바뀝니다. 결정하기 전에 아래에서 지금 기준을 확인하세요.</p>
          <ul className="mt-1.5 space-y-1">
            {article.sources.map((source) => (
              <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 hover:underline">{source.label} ↗</a></li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs leading-5 text-slate-500">
        글쓴이 <Link href="/about" className="font-semibold text-slate-700 hover:underline">찾아줘 운영팀</Link> · 투자나 세무 자문이 아닌 참고 자료입니다. 틀린 내용을 발견하면 <Link href="/contact" className="font-semibold text-blue-700 hover:underline">문의하기</Link>로 알려 주세요.
      </p>
    </section>
  );
}
