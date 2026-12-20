"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { SIDO_LIST, SIGUNGU_MAP } from "@/lib/regionData";
import type { SubscriptionNotice } from "@/lib/applyhome";
import {
  buildReport,
  CAR_LIMIT_MANWON,
  DIAGNOSIS_STORAGE_KEY,
  EMPTY_DIAGNOSIS,
  householdSize,
  parseYmd,
  URBAN_INCOME_BASE_YEAR,
  type Diagnosis,
  type Rank,
  type SpecialStatus,
} from "@/lib/subscriptionDiagnosis";

const TOTAL_STEPS = 10;
const SIDO_OPTIONS = SIDO_LIST.filter((s) => s.code !== "전체");

type Phase = "intro" | "form" | "report";

/* ── 작은 입력 부품 ─────────────────────────────────────── */

function Radio({ checked, label, onClick }: { checked: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 py-3 text-left">
      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
          checked ? "border-indigo-600" : "border-slate-300"
        }`}
      >
        {checked && <span className="h-3 w-3 rounded-full bg-indigo-600" />}
      </span>
      <span className={`text-base sm:text-lg ${checked ? "font-bold text-slate-900" : "text-slate-700"}`}>{label}</span>
    </button>
  );
}

function DateInput({
  value,
  onChange,
  placeholder = "날짜를 입력해주세요. (YYYYMMDD)",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const invalid = value.length === 8 && !parseYmd(value);
  return (
    <div>
      <input
        inputMode="numeric"
        maxLength={8}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 8))}
        placeholder={placeholder}
        className={`w-full rounded-2xl border px-4 py-3.5 text-base outline-none focus:border-indigo-600 ${
          invalid ? "border-rose-400" : "border-slate-200"
        }`}
      />
      {invalid && <p className="mt-1 text-xs text-rose-500">올바른 날짜가 아니에요.</p>}
    </div>
  );
}

function NumberInput({
  value,
  onChange,
  unit,
  placeholder = "금액을 입력해주세요.",
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  unit: string;
  placeholder?: string;
}) {
  return (
    <div className="flex items-center rounded-2xl border border-slate-200 px-4 focus-within:border-indigo-600">
      <input
        inputMode="numeric"
        value={value == null ? "" : String(value)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 7);
          onChange(digits ? Number(digits) : null);
        }}
        placeholder={placeholder}
        className="min-w-0 flex-1 py-3.5 text-base outline-none"
      />
      <span className="shrink-0 text-sm text-slate-500">{unit}</span>
    </div>
  );
}

function Counter({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex shrink-0 items-center gap-3">
      <button
        type="button"
        aria-label="줄이기"
        disabled={value <= 0}
        onClick={() => onChange(value - 1)}
        className="h-10 w-10 rounded-full border border-slate-200 text-xl text-slate-600 disabled:text-slate-300"
      >
        −
      </button>
      <span className="w-10 text-center text-lg font-bold">{value}명</span>
      <button
        type="button"
        aria-label="늘리기"
        disabled={value >= 9}
        onClick={() => onChange(value + 1)}
        className="h-10 w-10 rounded-full border border-slate-200 text-xl text-slate-700"
      >
        +
      </button>
    </div>
  );
}

function Notice({ items }: { items: string[] }) {
  return (
    <div className="mt-6 rounded-2xl bg-indigo-50/70 p-5">
      <p className="text-sm font-bold text-slate-900">꼭 알아두세요</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-600">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-2 mt-6 text-sm font-bold text-slate-900">{children}</p>;
}

function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-2xl font-black leading-snug text-slate-900 sm:text-3xl">{children}</h1>;
}

/* ── 메인 ─────────────────────────────────────────────── */

export default function DiagnosisClient() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [step, setStep] = useState(1);
  const [d, setD] = useState<Diagnosis>(EMPTY_DIAGNOSIS);
  const [saved, setSaved] = useState(false);
  const [notices, setNotices] = useState<SubscriptionNotice[]>([]);
  const [noticesLoaded, setNoticesLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DIAGNOSIS_STORAGE_KEY);
      if (raw) {
        setD({ ...EMPTY_DIAGNOSIS, ...JSON.parse(raw) });
        setSaved(true);
      }
    } catch {
      /* 저장된 값이 없거나 깨졌으면 새로 시작 */
    }
  }, []);

  useEffect(() => {
    if (phase !== "report" || noticesLoaded) return;
    fetch("/api/subscriptions")
      .then((res) => res.json())
      .then((data) => setNotices(data?.notices ?? []))
      .catch(() => {})
      .finally(() => setNoticesLoaded(true));
  }, [phase, noticesLoaded]);

  const set = <K extends keyof Diagnosis>(key: K, value: Diagnosis[K]) =>
    setD((prev) => ({ ...prev, [key]: value }));

  const canNext = useMemo(() => {
    switch (step) {
      case 1:
        return !!parseYmd(d.birth);
      case 2:
        return d.married === false || (d.married === true && !!parseYmd(d.marriageDate));
      case 3:
        return d.householder !== null;
      case 4:
        return d.hasSpouse !== null && (d.children === 0 || !!parseYmd(d.youngestChildBirth));
      case 5:
        return d.ownsHome !== null;
      case 6:
        return d.noAccount || (!!parseYmd(d.accountJoined) && d.depositManwon != null && d.paymentCount != null);
      case 7:
        return d.spouseAccount !== null;
      case 8:
        return !!d.sido && !!d.sigungu && !!parseYmd(d.livingSince);
      case 9:
        return d.dualIncome !== null && d.monthlyIncomeManwon != null;
      case 10:
        return d.hasCar === false || (d.hasCar === true && d.carManwon != null);
      default:
        return false;
    }
  }, [step, d]);

  const finish = () => {
    try {
      localStorage.setItem(DIAGNOSIS_STORAGE_KEY, JSON.stringify(d));
    } catch {
      /* 저장이 안 돼도 결과는 보여 준다 */
    }
    setSaved(true);
    setPhase("report");
    window.scrollTo({ top: 0 });
  };

  // 미혼이면 배우자 통장(7단계)을 건너뛴다
  const next = () => {
    if (step === TOTAL_STEPS) return finish();
    setStep(step === 6 && !d.married ? 8 : step + 1);
    window.scrollTo({ top: 0 });
  };
  const skip = () => {
    if (step === 9) setD((p) => ({ ...p, dualIncome: null, monthlyIncomeManwon: null }));
    if (step === 10) setD((p) => ({ ...p, hasCar: null, carManwon: null }));
    if (step === 7) set("spouseAccount", null);
    if (step === TOTAL_STEPS) return finish();
    setStep(step + 1);
    window.scrollTo({ top: 0 });
  };
  const prev = () => {
    if (step === 1) return setPhase("intro");
    setStep(step === 8 && !d.married ? 6 : step - 1);
  };

  if (phase === "intro")
    return (
      <Intro
        saved={saved}
        onStart={() => {
          setStep(1);
          setPhase("form");
        }}
        onReport={() => setPhase("report")}
      />
    );
  if (phase === "report")
    return (
      <Report
        d={d}
        notices={notices}
        noticesLoaded={noticesLoaded}
        onEdit={() => {
          setStep(1);
          setPhase("form");
          window.scrollTo({ top: 0 });
        }}
      />
    );

  const skippable = step === 7 || step === 9 || step === 10;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <div className="sticky top-0 z-10 bg-white">
        <div className="mx-auto flex max-w-xl items-center justify-between px-5 py-4">
          <button type="button" aria-label="닫기" onClick={() => setPhase("intro")} className="text-2xl leading-none text-slate-700">
            ✕
          </button>
          {skippable && (
            <button type="button" onClick={skip} className="text-sm font-semibold text-indigo-600">
              건너뛰기
            </button>
          )}
        </div>
        <div className="h-1 bg-slate-100">
          <div className="h-1 bg-indigo-600 transition-all" style={{ width: `${(step / TOTAL_STEPS) * 100}%` }} />
        </div>
      </div>

      <main className="mx-auto max-w-xl px-5 pb-40 pt-8">
        {step === 1 && (
          <>
            <Title>
              생년월일을
              <br />
              입력해주세요.
            </Title>
            <div className="mt-8">
              <DateInput value={d.birth} onChange={(v) => set("birth", v)} />
            </div>
            <Notice items={["미혼인 경우 만 30세부터 무주택 기간을 산정해요."]} />
          </>
        )}

        {step === 2 && (
          <>
            <Title>
              현재 결혼한 상태거나
              <br />
              결혼한 적이 있으신가요?
            </Title>
            <div className="mt-6">
              <Radio checked={d.married === true} label="네" onClick={() => set("married", true)} />
              <Radio
                checked={d.married === false}
                label="아니요"
                onClick={() => setD((p) => ({ ...p, married: false, marriageDate: "", spouseAccount: null }))}
              />
            </div>
            {d.married && (
              <>
                <Label>혼인신고일</Label>
                <DateInput value={d.marriageDate} onChange={(v) => set("marriageDate", v)} />
              </>
            )}
            <Notice
              items={[
                "혼인신고 기준으로 선택해 주세요.",
                "만 30세 이전에 결혼한 경우 혼인신고 한 날부터 무주택 기간을 산정해요.",
              ]}
            />
          </>
        )}

        {step === 3 && (
          <>
            <Title>세대주이신가요?</Title>
            <div className="mt-6">
              <Radio checked={d.householder === true} label="네, 세대주예요." onClick={() => set("householder", true)} />
              <Radio checked={d.householder === false} label="아니요, 세대원이에요." onClick={() => set("householder", false)} />
            </div>
            <Notice
              items={[
                "주민등록등본상 가족 구성원의 대표를 세대주라고 해요.",
                "세대주 여부에 따라 부양가족 수 인정 기준이 달라져요.",
              ]}
            />
          </>
        )}

        {step === 4 && (
          <>
            <Title>
              부양가족 수를
              <br />
              입력해주세요.
            </Title>
            <div className="mt-6 space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-bold">배우자</p>
                  <p className="text-sm text-slate-500">배우자가 있는지 선택해주세요.</p>
                </div>
                <div className="flex shrink-0 gap-4">
                  <Radio checked={d.hasSpouse === true} label="있음" onClick={() => set("hasSpouse", true)} />
                  <Radio checked={d.hasSpouse === false} label="없음" onClick={() => set("hasSpouse", false)} />
                </div>
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-bold">무주택 부모</p>
                  <p className="text-sm text-slate-500">결혼했다면 배우자 부모·조부모까지 포함돼요.</p>
                </div>
                <Counter value={d.parents} onChange={(v) => set("parents", v)} />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-bold">자녀</p>
                  <p className="text-sm text-slate-500">무주택이거나 미혼인 자녀를 선택해주세요.</p>
                </div>
                <Counter value={d.children} onChange={(v) => set("children", v)} />
              </div>
              {d.children > 0 && (
                <div>
                  <p className="mb-2 font-bold">가장 어린 자녀 생년월일</p>
                  <DateInput value={d.youngestChildBirth} onChange={(v) => set("youngestChildBirth", v)} placeholder="YYYYMMDD" />
                </div>
              )}
            </div>
            <Notice
              items={[
                "무주택인 부양가족 수를 입력해 주세요.",
                "배우자와 세대 분리를 한 경우 배우자의 세대원도 부양가족에 포함시켜 주세요.",
                "부모님은 세대주인 경우에만, 3년 이상 같은 등본에 있어야 부양가족으로 인정돼요.",
              ]}
            />
          </>
        )}

        {step === 5 && (
          <>
            <Title>주택을 갖고 있나요?</Title>
            <p className="mt-2 text-sm text-slate-600">대략 입력해도 돼요. 수정은 언제든 가능해요.</p>
            <div className="mt-6">
              <Radio
                checked={d.ownsHome === true}
                label="네, 소유하고 있어요."
                onClick={() => setD((p) => ({ ...p, ownsHome: true, neverOwned: false }))}
              />
              <Radio checked={d.ownsHome === false} label="아니오, 무주택이에요." onClick={() => set("ownsHome", false)} />
            </div>
            {d.ownsHome === false && (
              <label className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-200 p-4">
                <input
                  type="checkbox"
                  checked={d.neverOwned}
                  onChange={(e) => set("neverOwned", e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-indigo-600"
                />
                <span className="text-sm text-slate-700">세대원 모두 지금까지 집을 가져 본 적이 없어요. (생애최초 특별공급 판단)</span>
              </label>
            )}
            <Notice
              items={[
                "본인 및 세대원 전원의 주택 소유 여부를 체크해 주세요.",
                "본인 또는 배우자의 만 60세 이상 부모·조부모가 소유한 주택(분양권 포함)은 무주택으로 선택해 주세요.",
                "소형·저가 주택 1채만 가진 경우처럼 무주택으로 인정되는 예외가 있으니 모집공고에서 확인하세요.",
              ]}
            />
          </>
        )}

        {step === 6 && (
          <>
            <Title>
              청약 통장 정보를
              <br />
              입력해주세요.
            </Title>
            <p className="mt-2 text-sm text-slate-600">대략 입력해도 돼요. 수정은 언제든 가능해요.</p>
            <label className="mt-6 flex items-center gap-3">
              <input
                type="checkbox"
                checked={d.noAccount}
                onChange={(e) => set("noAccount", e.target.checked)}
                className="h-5 w-5 accent-indigo-600"
              />
              <span className="text-base">청약 통장이 없어요</span>
            </label>
            {!d.noAccount && (
              <>
                <Label>가입한 날짜</Label>
                <DateInput value={d.accountJoined} onChange={(v) => set("accountJoined", v)} />
                <Label>현재 총 납입 금액</Label>
                <NumberInput value={d.depositManwon} onChange={(v) => set("depositManwon", v)} unit="만원" />
                <Label>납입 횟수</Label>
                <NumberInput
                  value={d.paymentCount}
                  onChange={(v) => set("paymentCount", v)}
                  unit="회"
                  placeholder="횟수를 입력해주세요."
                />
              </>
            )}
            <Notice
              items={[
                "민간분양 1순위는 가입기간과 예치금, 공공분양 1순위는 가입기간과 납입 횟수로 판단해요.",
                "입주자 모집공고일 현재 청약통장 가입기간을 기준으로 해요.",
              ]}
            />
          </>
        )}

        {step === 7 && (
          <>
            <Title>
              배우자 청약통장
              <br />
              가입기간을 선택해주세요.
            </Title>
            <p className="mt-2 text-sm text-slate-600">실제 가입기간 기준으로 점수를 계산해 드릴게요.</p>
            <div className="mt-6">
              {(
                [
                  ["none", "없음 또는 미가입"],
                  ["lt1", "1년 미만"],
                  ["1to2", "1년 이상 ~ 2년 미만"],
                  ["ge2", "2년 이상"],
                ] as const
              ).map(([value, label]) => (
                <Radio key={value} checked={d.spouseAccount === value} label={label} onClick={() => set("spouseAccount", value)} />
              ))}
            </div>
            <Notice
              items={[
                "배우자의 청약통장 실제 가입기간을 선택하면 50% 기간에 대한 점수로 환산해 드려요.",
                "배우자 통장 점수는 최대 3점까지 인정돼요.",
                "본인과 배우자의 통장 가입기간 점수는 합쳐서 최대 17점이에요.",
              ]}
            />
          </>
        )}

        {step === 8 && (
          <>
            <Title>
              어느 지역에 언제부터
              <br />
              살고 있나요?
            </Title>
            <p className="mt-2 text-sm text-slate-600">대략 입력해도 돼요. 수정은 언제든 가능해요.</p>
            <Label>사는 지역</Label>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={d.sido}
                onChange={(e) => setD((p) => ({ ...p, sido: e.target.value, sigungu: "" }))}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base outline-none focus:border-indigo-600"
              >
                <option value="">시/도</option>
                {SIDO_OPTIONS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.fullName}
                  </option>
                ))}
              </select>
              <select
                value={d.sigungu}
                disabled={!d.sido}
                onChange={(e) => set("sigungu", e.target.value)}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base outline-none focus:border-indigo-600 disabled:bg-slate-50"
              >
                <option value="">시/군/구</option>
                {(SIGUNGU_MAP[d.sido] ?? []).map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <Label>살기 시작한 날짜</Label>
            <DateInput value={d.livingSince} onChange={(v) => set("livingSince", v)} />
            <Notice
              items={[
                "거주 지역에 따라 1순위 가입기간·예치금 기준과 해당지역 우선공급이 달라져요.",
                "주소는 등본상 주소가 필요해요.",
                "같은 시/도 안에서 이사를 했다면 해당 시/도에 처음 전입한 날짜를 입력해 주세요.",
              ]}
            />
          </>
        )}

        {step === 9 && (
          <>
            <Title>
              월 평균 소득은
              <br />
              얼마인가요?
            </Title>
            <div className="mt-6">
              <Radio checked={d.dualIncome === false} label="외벌이 가구예요." onClick={() => set("dualIncome", false)} />
              <Radio checked={d.dualIncome === true} label="맞벌이 가구예요." onClick={() => set("dualIncome", true)} />
            </div>
            {d.dualIncome !== null && (
              <>
                <Label>가구 월평균 소득 (세전)</Label>
                <NumberInput value={d.monthlyIncomeManwon} onChange={(v) => set("monthlyIncomeManwon", v)} unit="만원" />
              </>
            )}
            <Notice
              items={[
                "가구 내 총 소득을 입력해 주세요.",
                "공공분양 지원 자격과 특별공급 소득 기준을 판단하는 데 필요한 정보예요.",
              ]}
            />
          </>
        )}

        {step === 10 && (
          <>
            <Title>
              소유 중인 차량 가격을
              <br />
              입력해주세요.
            </Title>
            <div className="mt-6">
              <Radio checked={d.hasCar === true} label="네, 있어요." onClick={() => set("hasCar", true)} />
              <Radio
                checked={d.hasCar === false}
                label="지금은 없어요."
                onClick={() => setD((p) => ({ ...p, hasCar: false, carManwon: null }))}
              />
            </div>
            {d.hasCar && (
              <>
                <Label>차량 가액 합계</Label>
                <NumberInput value={d.carManwon} onChange={(v) => set("carManwon", v)} unit="만원" />
              </>
            )}
            <Notice
              items={[
                "가구 내 자동차 가격 총액을 입력해 주세요.",
                "자동차 가격은 최초 구입가격에서 매년 10%씩 감가 적용하여 입력해 주세요.",
                "공공분양 지원 자격 판단을 위해 필요한 정보예요.",
              ]}
            />
          </>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-100 bg-white">
        <div className="mx-auto flex max-w-xl gap-3 px-5 py-4">
          <button type="button" onClick={prev} className="w-28 rounded-2xl border border-slate-200 py-4 text-base font-bold text-slate-800">
            이전
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={next}
            className="flex-1 rounded-2xl bg-indigo-600 py-4 text-base font-bold text-white disabled:bg-slate-100 disabled:text-slate-400"
          >
            {step === TOTAL_STEPS ? `모두 입력했어요 (${step}/${TOTAL_STEPS})` : `다음(${step}/${TOTAL_STEPS})`}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 시작 화면 ─────────────────────────────────────────── */

function Intro({ saved, onStart, onReport }: { saved: boolean; onStart: () => void; onReport: () => void }) {
  const cards = [
    {
      icon: "🏢",
      title: "가점형·저축형·특공형·추첨형",
      body: "내 조건에서 가장 유리한 청약 방식을 알아보세요.",
    },
    { icon: "📅", title: "청약, 어렵다고 느꼈나요?", body: "사실은 내 조건에 맞는 기준만 알면 간단해요." },
    {
      icon: "84",
      title: "가점이 전부가 아니에요.",
      body: "가점은 민간분양 1순위에만 해당해요. 특별공급은 타이밍, 공공분양 1순위는 청약통장 납입이 중요해요.",
    },
  ];
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-xl px-5 pb-48 pt-6">
        <Link href="/subscriptions" className="text-sm font-semibold text-slate-500 hover:text-indigo-600">
          ‹ 분양정보
        </Link>
        <h1 className="mt-6 text-2xl font-black leading-snug sm:text-3xl">
          <span className="text-indigo-600">나에게 딱 맞는 청약</span>
          <br />
          전략을 3분 만에
          <br />
          분석해드릴게요.
        </h1>
        <div className="mt-8 space-y-4">
          {cards.map((card) => (
            <div key={card.title} className="rounded-3xl bg-white p-6 shadow-sm">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-50 text-2xl font-black text-indigo-600">
                {card.icon}
              </span>
              <p className="mt-5 text-lg font-black text-indigo-600">{card.title}</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">{card.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 rounded-3xl bg-slate-100 p-6 text-sm leading-relaxed text-slate-600">
          <p className="font-bold text-slate-900">유의사항</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>주택공급에 관한 규칙의 가점·순위·특별공급 기준을 단순화해 모의로 진단해요.</li>
            <li>규제지역 여부, 공고별 세부 조건, 해마다 바뀌는 소득·자산 기준은 다를 수 있으니 지원할 공고문을 꼭 확인해 주세요.</li>
            <li>입력한 정보는 이 기기에만 저장되고 서버로 보내지 않아요.</li>
          </ul>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent pt-6">
        <div className="mx-auto max-w-xl space-y-2 px-5 pb-4">
          {saved && (
            <button
              type="button"
              onClick={onReport}
              className="w-full rounded-2xl border border-indigo-200 bg-white py-3.5 text-base font-bold text-indigo-600"
            >
              지난 진단 결과 보기
            </button>
          )}
          <button type="button" onClick={onStart} className="w-full rounded-2xl bg-indigo-600 py-4 text-lg font-bold text-white">
            {saved ? "다시 입력하기" : "시작하기"}
          </button>
          <p className="text-center text-sm text-indigo-600">청약 자격 분석, 3분이면 충분해요.</p>
        </div>
      </div>
    </div>
  );
}

/* ── 결과 리포트 ───────────────────────────────────────── */

const RANK_STYLE: Record<Rank, string> = {
  "1순위": "text-emerald-600",
  "2순위": "text-amber-600",
  미충족: "text-slate-400",
};
const SPECIAL_STYLE: Record<SpecialStatus, string> = {
  가능: "bg-emerald-50 text-emerald-700",
  "확인 필요": "bg-amber-50 text-amber-700",
  미충족: "bg-slate-100 text-slate-500",
};

function Report({
  d,
  notices,
  noticesLoaded,
  onEdit,
}: {
  d: Diagnosis;
  notices: SubscriptionNotice[];
  noticesLoaded: boolean;
  onEdit: () => void;
}) {
  const report = useMemo(() => buildReport(d), [d]);
  const [tab, setTab] = useState<"private" | "public">("private");
  const { score } = report;
  const activeRegionNotices = notices.filter(
    (n) => n.region === d.sido && (n.status === "청약접수중" || n.status === "접수예정"),
  );
  const specialsOk = report.specials.filter((s) => s.status === "가능");

  const scoreRows: Array<[string, string, number, string]> = [
    [
      "무주택 기간",
      score.homeless == null ? "-" : String(score.homeless),
      32,
      score.homeless == null
        ? "집을 가지고 있으면 점수가 없어요."
        : score.homelessYears
          ? `무주택 ${score.homelessYears}년`
          : "만 30세 전 미혼이면 0점부터 시작해요.",
    ],
    ["부양가족 수", String(score.dependents), 35, `본인 제외 ${score.dependentCount}명`],
    [
      "청약통장 가입 기간",
      String(score.account),
      17,
      score.accountMonths == null
        ? "통장 없음"
        : `${Math.floor(score.accountMonths / 12)}년 ${score.accountMonths % 12}개월${score.spouseBonus ? ` · 배우자 +${score.spouseBonus}점` : ""}`,
    ],
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <div className="sticky top-0 z-10 border-b border-slate-100 bg-white">
        <div className="mx-auto flex max-w-xl items-center justify-between px-5 py-4">
          <Link href="/subscriptions" className="w-20 whitespace-nowrap text-sm font-semibold text-slate-500">
            ‹ 분양정보
          </Link>
          <p className="text-base font-bold">청약 진단 리포트</p>
          <span className="w-20" />
        </div>
      </div>

      <main className="mx-auto max-w-xl px-5 pb-32 pt-6">
        <section className="rounded-3xl bg-gradient-to-br from-indigo-50 to-emerald-50 p-6 text-center">
          <p className="text-lg font-bold leading-relaxed">
            {report.incomePercent != null && (
              <>
                도시근로자 월평균소득 <span className="text-indigo-600">{report.incomePercent}%</span>인
                <br />
              </>
            )}
            나에게 유리한 청약은
          </p>
          <p className="mt-4 text-3xl font-black text-indigo-600">{report.types.join("+")}</p>
        </section>
        <p className="mt-4 text-center text-sm leading-relaxed text-slate-500">
          입력하신 정보 기준의 참고용 결과예요.
          <br />
          실제 자격은 모집공고를 꼭 확인해주세요.
        </p>

        <section className="mt-10">
          <h2 className="text-xl font-black">일반공급 분양</h2>
          <p className="mt-1 text-sm text-slate-500">지금 내 순위는 어느 정도일까?</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {(
              [
                ["민간분양", report.privateRank.rank],
                ["공공분양", report.publicRank.rank],
              ] as const
            ).map(([label, rank]) => (
              <div key={label} className="rounded-3xl bg-slate-50 p-5">
                <p className="font-bold text-slate-800">{label}</p>
                <p className={`mt-6 text-right text-2xl font-black ${RANK_STYLE[rank]}`}>{rank}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-3xl bg-slate-50 p-5">
            <p className="text-sm font-semibold text-slate-600">내 청약 정보</p>
            <div className="mt-3 grid grid-cols-3 rounded-2xl bg-white py-5 text-center">
              <div>
                <p className="text-xs text-slate-500">가점</p>
                <p className="mt-1 text-2xl font-black">
                  {score.total}
                  <span className="text-sm font-semibold"> 점</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">저축총액</p>
                <p className="mt-1 text-2xl font-black">
                  {d.noAccount ? "-" : (d.depositManwon ?? 0).toLocaleString()}
                  <span className="text-sm font-semibold"> 만원</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">납입횟수</p>
                <p className="mt-1 text-2xl font-black">
                  {d.noAccount ? "-" : d.paymentCount ?? 0}
                  <span className="text-sm font-semibold"> 회</span>
                </p>
              </div>
            </div>
            {d.sido && (
              <p className="mt-4 text-center text-sm text-slate-700">
                {d.sido}에서 지금 접수 중이거나 예정된 공고는{" "}
                <b>{noticesLoaded ? `${activeRegionNotices.length}건` : "확인 중"}</b>이에요.
              </p>
            )}
          </div>

          <h3 className="mt-8 text-lg font-black">{report.headline}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{report.summary}</p>
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-black">데이터로 본 나의 일반분양 경쟁력은?</h2>
          <div className="mt-4 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
            {(
              [
                ["private", "민간분양 일반공급"],
                ["public", "공공분양 일반공급"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-xl py-3 text-sm font-bold ${tab === key ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "private" ? (
            <div className="mt-2 divide-y divide-slate-100">
              {scoreRows.map(([label, value, max, note]) => (
                <div key={label} className="flex items-center justify-between gap-3 py-4">
                  <div>
                    <p className="text-base">{label}</p>
                    <p className="text-xs text-slate-400">{note}</p>
                  </div>
                  <p className="shrink-0 text-lg font-black text-indigo-600">
                    {value}점/{max}점
                  </p>
                </div>
              ))}
              <div className="flex items-center justify-between py-4">
                <p className="text-base font-bold">합계</p>
                <p className="text-lg font-black">{score.total}점/84점</p>
              </div>
              <div className="space-y-2 pt-4 text-sm">
                {report.privateRank.reasons.map((r) => (
                  <p key={r} className="rounded-xl bg-emerald-50 px-4 py-3 text-emerald-700">
                    ✓ {r}
                  </p>
                ))}
                {report.privateRank.missing.map((r) => (
                  <p key={r} className="rounded-xl bg-rose-50 px-4 py-3 text-rose-600">
                    ✗ {r}
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-2 text-sm">
              {report.publicRank.reasons.map((r) => (
                <p key={r} className="rounded-xl bg-emerald-50 px-4 py-3 text-emerald-700">
                  ✓ {r}
                </p>
              ))}
              {report.publicRank.missing.map((r) => (
                <p key={r} className="rounded-xl bg-rose-50 px-4 py-3 text-rose-600">
                  ✗ {r}
                </p>
              ))}
              <p className="px-1 pt-2 text-xs leading-relaxed text-slate-500">
                공공분양 1순위 안에서는 가점이 아니라 납입 인정금액(월 최대 25만원)이 많은 순서로 당첨자를 정해요.
              </p>
            </div>
          )}

          <div className="mt-6 rounded-3xl border border-indigo-100 bg-indigo-50/60 p-5">
            <p className="text-base font-black">
              <span className="text-indigo-600">TIP.</span> 이렇게 준비해 보세요.
            </p>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
              {report.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mt-10 border-t-8 border-slate-50 pt-10">
          <h2 className="text-xl font-black">특별공급 분양</h2>
          <p className="mt-1 text-sm text-slate-500">어떤 특공이 가능한지 확인해보세요.</p>
          <div className="mt-4 space-y-2">
            {report.specials.map((s) => (
              <div key={s.name} className="flex items-start justify-between gap-3 rounded-2xl border border-slate-100 p-4">
                <div className="min-w-0">
                  <p className="font-bold">{s.name}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{s.note}</p>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${SPECIAL_STYLE[s.status]}`}>{s.status}</span>
              </div>
            ))}
          </div>
          <h3 className="mt-6 text-lg font-black">
            {specialsOk.length ? "특별공급 타이밍을 노려 보세요" : "특공보단 일반공급에 집중"}
          </h3>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
            {specialsOk.length
              ? `${specialsOk.map((s) => s.name).join("·")} 특별공급은 일반공급과 따로 경쟁해요. 같은 단지에서 특별공급과 일반공급을 함께 신청할 수 있어요.`
              : "지금 조건에서는 특별공급보다 일반공급에 유리한 타이밍이에요."}
          </p>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            소득 비율은 {URBAN_INCOME_BASE_YEAR}년 적용 도시근로자 가구원수별 월평균소득({householdSize(d)}인 가구) 기준이고, 공공분양
            차량 기준은 약 {CAR_LIMIT_MANWON.toLocaleString()}만원({URBAN_INCOME_BASE_YEAR}년)으로 계산했어요. 공고마다 적용 기준이 다를 수
            있어요.
          </p>
        </section>

        {d.sido && (
          <section className="mt-10 border-t-8 border-slate-50 pt-10">
            <h2 className="text-xl font-black">{d.sido} 접수 중·예정 공고</h2>
            {activeRegionNotices.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                {noticesLoaded ? "지금 접수 중이거나 예정된 공고가 없어요." : "공고를 불러오는 중이에요."}
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {activeRegionNotices.slice(0, 5).map((n) => (
                  <li key={n.id}>
                    <a
                      href={n.pblancUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 p-4 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold">{n.name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {n.detailType} · 접수 {n.receptStartDate} ~ {n.receptEndDate}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-indigo-600">{n.dDayText}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/subscriptions" className="mt-4 inline-block text-sm font-semibold text-indigo-600">
              분양 공고 모두 보기 ›
            </Link>
          </section>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-white via-white to-transparent pt-6">
        <div className="mx-auto max-w-xl px-5 pb-4">
          <button type="button" onClick={onEdit} className="w-full rounded-2xl bg-indigo-600 py-4 text-lg font-bold text-white">
            청약정보 수정하기
          </button>
        </div>
      </div>
    </div>
  );
}
