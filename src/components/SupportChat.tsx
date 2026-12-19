"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { SUPPORT_CATEGORIES, SUPPORT_FAQ, searchSupportFaq, type SupportCategory, type SupportFaq } from "@/data/supportFaq";

const TOPICS = ["요금·결제", "회원·계정", "파트너", "데이터 오류", "광고·제휴", "기타"] as const;
type Topic = (typeof TOPICS)[number];

type Message =
  | { id: number; from: "user"; text: string }
  | { id: number; from: "bot"; kind: "greeting" }
  | { id: number; from: "bot"; kind: "category"; category: SupportCategory }
  | { id: number; from: "bot"; kind: "answer"; faq: SupportFaq; related: SupportFaq[] }
  | { id: number; from: "bot"; kind: "nomatch"; query: string }
  | { id: number; from: "bot"; kind: "form"; topic: Topic; draft: string }
  | { id: number; from: "bot"; kind: "sent"; ticketId: string | null; withContact: boolean }
  | { id: number; from: "bot"; kind: "thanks" };

function topicFor(faq: SupportFaq | undefined): Topic {
  if (!faq) return "기타";
  if (faq.id === "ad") return "광고·제휴";
  if (faq.category === "데이터") return "데이터 오류";
  if (faq.category === "요금·결제" || faq.category === "회원·계정" || faq.category === "파트너") return faq.category;
  return "기타";
}

let seq = 0;
const nextId = () => ++seq;

export default function SupportChat({ open, onClose, initialTopic }: { open: boolean; onClose: () => void; initialTopic?: Topic }) {
  if (!open) return null;
  return <SupportChatPanel onClose={onClose} initialTopic={initialTopic} />;
}

function SupportChatPanel({ onClose, initialTopic }: { onClose: () => void; initialTopic?: Topic }) {
  const [messages, setMessages] = useState<Message[]>(() => [
    { id: nextId(), from: "bot", kind: "greeting" },
    ...(initialTopic ? [{ id: nextId(), from: "bot" as const, kind: "form" as const, topic: initialTopic, draft: "" }] : []),
  ]);
  const [input, setInput] = useState("");
  const [shown, setShown] = useState<string[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const push = (...items: Message[]) => setMessages((prev) => [...prev, ...items]);
  const remember = (ids: string[]) => setShown((prev) => Array.from(new Set([...prev, ...ids])).slice(-6));

  function showFaq(faq: SupportFaq, asked?: string) {
    const related = SUPPORT_FAQ.filter((f) => f.category === faq.category && f.id !== faq.id).slice(0, 3);
    remember([faq.id]);
    push({ id: nextId(), from: "user", text: asked ?? faq.question }, { id: nextId(), from: "bot", kind: "answer", faq, related });
  }

  function ask(event: FormEvent) {
    event.preventDefault();
    const query = input.trim();
    if (!query) return;
    setInput("");
    const [best, ...rest] = searchSupportFaq(query, 4);
    if (!best) {
      push({ id: nextId(), from: "user", text: query }, { id: nextId(), from: "bot", kind: "nomatch", query });
      return;
    }
    const related = rest.filter((r) => r.score >= 2.5).map((r) => r.faq).slice(0, 3);
    remember([best.faq.id, ...related.map((f) => f.id)]);
    push({ id: nextId(), from: "user", text: query }, { id: nextId(), from: "bot", kind: "answer", faq: best.faq, related });
  }

  function lastQuestion() {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.from === "user") return m.text;
    }
    return "";
  }

  function openForm(faq?: SupportFaq) {
    push({ id: nextId(), from: "bot", kind: "form", topic: topicFor(faq), draft: lastQuestion() });
  }

  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-slate-900/30 sm:items-end sm:justify-end sm:bg-transparent sm:p-5" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="찾아줘 고객센터 자동 안내"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl ring-1 ring-slate-200 sm:h-[640px] sm:max-h-[calc(100dvh-40px)] sm:w-[400px] sm:rounded-3xl"
      >
        <header className="flex items-center gap-3 bg-gradient-to-r from-[#4b63e8] to-[#6d7ff8] px-5 py-4 text-white">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/20 text-xl" aria-hidden>💬</div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-black leading-tight">찾아줘 고객센터</p>
            <p className="text-xs text-white/80">자주 묻는 질문은 바로 답해 드려요 · 24시간</p>
          </div>
          <button onClick={onClose} aria-label="고객센터 닫기" className="grid h-9 w-9 place-items-center rounded-full text-lg hover:bg-white/15">✕</button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 px-4 py-4 text-sm" aria-live="polite">
          {messages.map((m) => (
            <div key={m.id}>
              {m.from === "user" ? (
                <div className="flex justify-end"><p className="max-w-[80%] rounded-2xl rounded-br-md bg-[#4b63e8] px-3.5 py-2.5 text-white">{m.text}</p></div>
              ) : (
                <BotMessage
                  message={m}
                  onCategory={(category) => push({ id: nextId(), from: "user", text: `${category} 문의` }, { id: nextId(), from: "bot", kind: "category", category })}
                  onFaq={(faq) => showFaq(faq)}
                  onHelpful={() => push({ id: nextId(), from: "bot", kind: "thanks" })}
                  onForm={openForm}
                  onSent={(ticketId, withContact) => push({ id: nextId(), from: "bot", kind: "sent", ticketId, withContact })}
                  faqShown={shown}
                />
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form onSubmit={ask} className="border-t border-slate-200 bg-white p-3">
          <div className="flex gap-2">
            <label htmlFor="support-question" className="sr-only">질문 입력</label>
            <input
              id="support-question"
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={200}
              placeholder="예: 입금했는데 기능이 안 열려요"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#4b63e8] focus:bg-white"
            />
            <button type="submit" disabled={!input.trim()} className="rounded-xl bg-[#4b63e8] px-4 text-sm font-bold text-white disabled:opacity-40">보내기</button>
          </div>
          <p className="mt-2 text-[11px] leading-4 text-slate-400">미리 준비된 답변으로 안내합니다. 매수·매도 같은 투자 판단은 드리지 않아요.</p>
        </form>
      </section>
    </div>
  );
}

function Bubble({ children }: { children: React.ReactNode }) {
  return <div className="max-w-[92%] rounded-2xl rounded-bl-md bg-white px-3.5 py-3 text-slate-800 shadow-sm ring-1 ring-slate-100">{children}</div>;
}

function Chip({ onClick, children, tone = "plain" }: { onClick: () => void; children: React.ReactNode; tone?: "plain" | "primary" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${tone === "primary" ? "bg-[#4b63e8] text-white hover:bg-[#3f55d6]" : "border border-slate-200 bg-white text-slate-700 hover:border-[#4b63e8] hover:text-[#4b63e8]"}`}
    >
      {children}
    </button>
  );
}

function BotMessage({ message, onCategory, onFaq, onHelpful, onForm, onSent, faqShown }: {
  message: Extract<Message, { from: "bot" }>;
  onCategory: (c: SupportCategory) => void;
  onFaq: (f: SupportFaq) => void;
  onHelpful: () => void;
  onForm: (f?: SupportFaq) => void;
  onSent: (ticketId: string | null, withContact: boolean) => void;
  faqShown: string[];
}) {
  const [answered, setAnswered] = useState(false);

  if (message.kind === "greeting") {
    return (
      <Bubble>
        <p className="font-bold">안녕하세요, 찾아줘 고객센터입니다 👋</p>
        <p className="mt-1 text-slate-600">궁금한 점을 아래 입력창에 적거나 주제를 골라 주세요.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUPPORT_CATEGORIES.map((c) => <Chip key={c.key} onClick={() => onCategory(c.key)}>{c.icon} {c.key}</Chip>)}
        </div>
      </Bubble>
    );
  }

  if (message.kind === "category") {
    const items = SUPPORT_FAQ.filter((f) => f.category === message.category);
    return (
      <Bubble>
        <p className="font-bold">{message.category}에서 많이 묻는 질문이에요.</p>
        <ul className="mt-2 space-y-1.5">
          {items.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => onFaq(f)} className="w-full rounded-xl bg-slate-50 px-3 py-2 text-left text-[13px] font-semibold text-slate-700 hover:bg-indigo-50 hover:text-[#4b63e8]">{f.question}</button>
            </li>
          ))}
        </ul>
      </Bubble>
    );
  }

  if (message.kind === "answer") {
    const { faq, related } = message;
    return (
      <div className="space-y-2">
        <Bubble>
          <p className="text-xs font-bold text-[#4b63e8]">{faq.question}</p>
          <p className="mt-1.5 whitespace-pre-line leading-6">{faq.answer}</p>
          {faq.links?.length ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {faq.links.map((l) => <Link key={l.href} href={l.href} className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold text-[#4b63e8] hover:bg-indigo-100">{l.label} →</Link>)}
            </div>
          ) : null}
          {!answered && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
              <span className="mr-1 text-xs text-slate-500">도움이 됐나요?</span>
              <Chip onClick={() => { setAnswered(true); onHelpful(); }}>👍 해결됐어요</Chip>
              <Chip tone="primary" onClick={() => { setAnswered(true); onForm(faq); }}>운영자에게 문의</Chip>
            </div>
          )}
        </Bubble>
        {related.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pl-1">
            <span className="w-full text-[11px] font-semibold text-slate-400">이런 질문도 있어요</span>
            {related.map((f) => <Chip key={f.id} onClick={() => onFaq(f)}>{f.question}</Chip>)}
          </div>
        )}
      </div>
    );
  }

  if (message.kind === "nomatch") {
    return (
      <Bubble>
        <p className="font-bold">딱 맞는 답을 찾지 못했어요 🙏</p>
        <p className="mt-1 text-slate-600">다른 말로 다시 물어보거나, 주제에서 골라 보세요. 운영자에게 바로 남기셔도 됩니다.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUPPORT_CATEGORIES.map((c) => <Chip key={c.key} onClick={() => onCategory(c.key)}>{c.icon} {c.key}</Chip>)}
        </div>
        {!answered && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <Chip tone="primary" onClick={() => { setAnswered(true); onForm(); }}>운영자에게 문의 남기기</Chip>
          </div>
        )}
      </Bubble>
    );
  }

  if (message.kind === "form") {
    return <TicketForm initialTopic={message.topic} draft={message.draft} faqShown={faqShown} onSent={onSent} />;
  }

  if (message.kind === "sent") {
    return (
      <Bubble>
        <p className="font-bold">문의가 접수됐어요 ✅</p>
        {message.ticketId && <p className="mt-1 font-mono text-xs text-slate-500">접수번호 {message.ticketId}</p>}
        <p className="mt-1.5 text-slate-600">
          {message.withContact
            ? "운영자가 확인한 뒤 남겨 주신 연락처로 답변드릴게요. 보통 영업일 기준 1~2일 안에 연락드립니다."
            : "연락처를 남기지 않으셔서 따로 회신은 드리지 못해요. 답변이 필요하면 연락처를 넣어 한 번 더 남겨 주세요."}
        </p>
      </Bubble>
    );
  }

  return (
    <Bubble>
      <p>해결되셨다니 다행이에요 😊 더 궁금한 점이 있으면 언제든 물어봐 주세요.</p>
    </Bubble>
  );
}

function TicketForm({ initialTopic, draft, faqShown, onSent }: {
  initialTopic: Topic;
  draft: string;
  faqShown: string[];
  onSent: (ticketId: string | null, withContact: boolean) => void;
}) {
  const [topic, setTopic] = useState<Topic>(initialTopic);
  const [message, setMessage] = useState(draft);
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (message.trim().length < 5) { setError("문의 내용을 5자 이상 적어 주세요."); return; }
    setState("sending");
    try {
      const response = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, message, contact, website, faqShown, page: window.location.pathname }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "문의를 보내지 못했습니다.");
      setState("sent");
      onSent(data.id ?? null, Boolean(contact.trim()));
    } catch (e) {
      setState("idle");
      setError(e instanceof Error ? e.message : "문의를 보내지 못했습니다.");
    }
  }

  if (state === "sent") return null;

  const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#4b63e8]";
  return (
    <Bubble>
      <p className="font-bold">운영자에게 문의 남기기</p>
      <p className="mt-0.5 text-xs text-slate-500">비밀번호·계좌번호·주민등록번호는 적지 마세요.</p>
      <form onSubmit={submit} className="mt-3 space-y-2">
        <label className="block text-xs font-semibold text-slate-600">문의 종류
          <select value={topic} onChange={(e) => setTopic(e.target.value as Topic)} className={`${field} mt-1`}>
            {TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-600">문의 내용
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={1000} required
            placeholder="회원 ID, 단지명, 페이지 주소 등을 함께 적어 주시면 더 빨리 확인할 수 있어요." className={`${field} mt-1 resize-none`} />
        </label>
        <label className="block text-xs font-semibold text-slate-600">회신 연락처 (선택)
          <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={100} placeholder="이메일 또는 휴대폰 번호" className={`${field} mt-1`} />
        </label>
        <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" aria-hidden />
        <p className="text-[11px] leading-4 text-slate-400">연락처는 이 문의에 답변하는 데만 쓰고, 처리 후 개인정보처리방침에 따라 관리합니다.</p>
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
        <button type="submit" disabled={state === "sending"} className="w-full rounded-xl bg-[#4b63e8] py-2.5 text-sm font-bold text-white disabled:opacity-50">
          {state === "sending" ? "보내는 중…" : "문의 보내기"}
        </button>
      </form>
    </Bubble>
  );
}
