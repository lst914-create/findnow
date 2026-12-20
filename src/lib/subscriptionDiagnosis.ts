/**
 * 청약 진단 — 입력한 조건으로 청약 가점, 일반공급 순위, 특별공급 가능성을 계산한다.
 *
 * 근거: 주택공급에 관한 규칙(가점 산정 기준, 1순위 요건, 특별공급 요건)을 단순화한 것.
 * 규제지역 여부, 공고별 세부 요건, 해마다 바뀌는 소득·자산 기준은 반영하지 못하므로
 * 결과는 참고용이며 화면에도 그렇게 안내한다.
 */

export type Diagnosis = {
  birth: string; // YYYYMMDD
  married: boolean | null;
  marriageDate: string; // YYYYMMDD (married일 때)
  householder: boolean | null;
  hasSpouse: boolean | null;
  parents: number; // 무주택 직계존속 (세대주일 때만 부양가족 인정)
  children: number; // 무주택·미혼 자녀
  youngestChildBirth: string; // YYYYMMDD
  ownsHome: boolean | null;
  neverOwned: boolean; // 세대원 모두 집을 가져 본 적 없음
  noAccount: boolean;
  accountJoined: string; // YYYYMMDD
  depositManwon: number | null; // 총 납입액(만원)
  paymentCount: number | null; // 납입 횟수
  spouseAccount: "none" | "lt1" | "1to2" | "ge2" | null;
  sido: string;
  sigungu: string;
  livingSince: string; // YYYYMMDD
  dualIncome: boolean | null;
  monthlyIncomeManwon: number | null; // 가구 월평균 소득(만원)
  hasCar: boolean | null;
  carManwon: number | null;
};

export const EMPTY_DIAGNOSIS: Diagnosis = {
  birth: "",
  married: null,
  marriageDate: "",
  householder: null,
  hasSpouse: null,
  parents: 0,
  children: 0,
  youngestChildBirth: "",
  ownsHome: null,
  neverOwned: false,
  noAccount: false,
  accountJoined: "",
  depositManwon: null,
  paymentCount: null,
  spouseAccount: null,
  sido: "",
  sigungu: "",
  livingSince: "",
  dualIncome: null,
  monthlyIncomeManwon: null,
  hasCar: null,
  carManwon: null,
};

export const DIAGNOSIS_STORAGE_KEY = "chajwo_subscription_diagnosis_v1";

/* ── 날짜 도우미 ───────────────────────────────────────── */

export function parseYmd(value: string): Date | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 8) return null;
  const y = Number(digits.slice(0, 4));
  const m = Number(digits.slice(4, 6));
  const d = Number(digits.slice(6, 8));
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  if (y < 1900 || date.getTime() > Date.now()) return null;
  return date;
}

/** from부터 to까지 꽉 채운 개월 수 */
function monthsBetween(from: Date, to: Date): number {
  let months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (to.getDate() < from.getDate()) months -= 1;
  return Math.max(0, months);
}

function addYears(date: Date, years: number): Date {
  return new Date(date.getFullYear() + years, date.getMonth(), date.getDate());
}

/* ── 지역 구분 ─────────────────────────────────────────── */

const CAPITAL_AREA = new Set(["서울", "경기", "인천"]);
const METRO_CITIES = new Set(["인천", "대구", "대전", "광주", "울산"]); // 부산은 서울과 같은 예치금 구간

export function isCapitalArea(sido: string) {
  return CAPITAL_AREA.has(sido);
}

/** 민영주택 전용 85㎡ 이하 청약 예치금(만원) — 거주지 기준 */
export function requiredDeposit85(sido: string): number {
  if (sido === "서울" || sido === "부산") return 300;
  if (METRO_CITIES.has(sido)) return 250;
  return 200;
}

/* ── 소득 기준 ─────────────────────────────────────────── */

/**
 * 도시근로자 가구원수별 월평균소득(100%, 원). 2024년 적용분(통계청 2023년 기준).
 * 공고마다 적용 연도가 다를 수 있어 '참고' 기준으로만 쓴다.
 */
export const URBAN_INCOME_BASE_YEAR = 2024;
const URBAN_MONTHLY_INCOME: Record<number, number> = {
  3: 7_004_509,
  4: 8_248_467,
  5: 8_775_071,
  6: 9_563_282,
  7: 10_351_493,
  8: 11_139_704,
};

export function householdSize(d: Diagnosis): number {
  return 1 + (d.hasSpouse ? 1 : 0) + d.parents + d.children;
}

export function urbanIncomeFor(size: number): number {
  if (size <= 3) return URBAN_MONTHLY_INCOME[3];
  return URBAN_MONTHLY_INCOME[Math.min(size, 8)];
}

/** 가구 월소득이 도시근로자 월평균소득의 몇 %인지 */
export function incomePercent(d: Diagnosis): number | null {
  if (d.monthlyIncomeManwon == null) return null;
  return Math.round(((d.monthlyIncomeManwon * 10_000) / urbanIncomeFor(householdSize(d))) * 100);
}

/** 공공분양 자동차 가액 기준(만원) — 2024년 고시 기준, 참고용 */
export const CAR_LIMIT_MANWON = 3_708;

/* ── 가점 계산 ─────────────────────────────────────────── */

export type ScoreBreakdown = {
  homeless: number | null; // null = 유주택(가점 해당 없음)
  homelessYears: number | null;
  dependents: number;
  dependentCount: number;
  account: number;
  accountMonths: number | null;
  spouseBonus: number;
  total: number;
};

export function calcScore(d: Diagnosis, now = new Date()): ScoreBreakdown {
  // 1) 무주택 기간: 만 30세가 된 날과 혼인신고일 중 빠른 날부터. 만 30세 전 미혼이면 0점.
  let homeless: number | null = null;
  let homelessYears: number | null = null;
  if (d.ownsHome === false) {
    const birth = parseYmd(d.birth);
    const marriage = d.married ? parseYmd(d.marriageDate) : null;
    const age30 = birth ? addYears(birth, 30) : null;
    const candidates = [age30, marriage].filter((x): x is Date => !!x && x.getTime() <= now.getTime());
    if (candidates.length === 0) {
      homeless = 0;
      homelessYears = 0;
    } else {
      const start = new Date(Math.min(...candidates.map((x) => x.getTime())));
      const years = Math.floor(monthsBetween(start, now) / 12);
      homelessYears = years;
      homeless = Math.min(32, 2 + years * 2);
    }
  }

  // 2) 부양가족: 배우자 + 자녀 + (세대주일 때) 무주택 직계존속
  const dependentCount = (d.hasSpouse ? 1 : 0) + d.children + (d.householder ? d.parents : 0);
  const dependents = Math.min(35, 5 + dependentCount * 5);

  // 3) 청약통장 가입기간 + 배우자 통장(기간 50%, 최대 3점)
  let account = 0;
  let accountMonths: number | null = null;
  const joined = d.noAccount ? null : parseYmd(d.accountJoined);
  if (joined) {
    accountMonths = monthsBetween(joined, now);
    if (accountMonths < 6) account = 1;
    else if (accountMonths < 12) account = 2;
    else account = Math.min(17, 2 + Math.floor(accountMonths / 12));
  }
  const spouseBonus =
    d.married && d.spouseAccount ? { none: 0, lt1: 1, "1to2": 2, ge2: 3 }[d.spouseAccount] : 0;
  const accountTotal = Math.min(17, account + spouseBonus);

  return {
    homeless,
    homelessYears,
    dependents,
    dependentCount,
    account: accountTotal,
    accountMonths,
    spouseBonus: accountTotal - account,
    total: (homeless ?? 0) + dependents + accountTotal,
  };
}

/* ── 일반공급 순위 ─────────────────────────────────────── */

export type Rank = "1순위" | "2순위" | "미충족";

export type RankResult = {
  rank: Rank;
  reasons: string[]; // 충족·미충족 이유
  missing: string[]; // 1순위까지 모자란 것
};

function requiredMonths(sido: string) {
  return isCapitalArea(sido) ? 12 : 6;
}

export function privateRank(d: Diagnosis, score: ScoreBreakdown): RankResult {
  if (d.noAccount || score.accountMonths == null) {
    return { rank: "미충족", reasons: ["청약통장이 없어요."], missing: ["청약통장 가입"] };
  }
  const need = requiredMonths(d.sido);
  const deposit = requiredDeposit85(d.sido);
  const missing: string[] = [];
  const reasons: string[] = [];
  if (score.accountMonths >= need) reasons.push(`가입 ${need}개월 경과`);
  else missing.push(`가입기간 ${need}개월 (지금 ${score.accountMonths}개월)`);
  if ((d.depositManwon ?? 0) >= deposit) reasons.push(`예치금 ${deposit}만원 이상 (전용 85㎡ 이하)`);
  else missing.push(`예치금 ${deposit}만원 (지금 ${d.depositManwon ?? 0}만원)`);
  return { rank: missing.length === 0 ? "1순위" : "2순위", reasons, missing };
}

export function publicRank(d: Diagnosis, score: ScoreBreakdown): RankResult {
  if (d.noAccount || score.accountMonths == null) {
    return { rank: "미충족", reasons: ["청약통장이 없어요."], missing: ["청약통장 가입"] };
  }
  if (d.ownsHome) {
    return {
      rank: "미충족",
      reasons: ["공공분양(국민주택)은 세대원 모두 무주택이어야 신청할 수 있어요."],
      missing: ["무주택 세대구성원"],
    };
  }
  const need = requiredMonths(d.sido);
  const missing: string[] = [];
  const reasons: string[] = ["무주택 세대구성원"];
  if (score.accountMonths >= need) reasons.push(`가입 ${need}개월 경과`);
  else missing.push(`가입기간 ${need}개월 (지금 ${score.accountMonths}개월)`);
  if ((d.paymentCount ?? 0) >= need) reasons.push(`납입 ${need}회 이상`);
  else missing.push(`납입 ${need}회 (지금 ${d.paymentCount ?? 0}회)`);
  return { rank: missing.length === 0 ? "1순위" : "2순위", reasons, missing };
}

/* ── 특별공급 ──────────────────────────────────────────── */

export type SpecialStatus = "가능" | "확인 필요" | "미충족";
export type SpecialResult = { name: string; status: SpecialStatus; note: string };

export function specialSupplies(d: Diagnosis, now = new Date()): SpecialResult[] {
  const homeless = d.ownsHome === false;
  const pct = incomePercent(d);
  const incomeLimit = d.dualIncome ? 160 : 140;
  const incomeOk = pct != null && pct <= incomeLimit;
  const incomeNote =
    pct == null ? "소득을 입력하지 않았어요." : `가구 소득 ${pct}% (기준 ${incomeLimit}% 이하)`;

  const results: SpecialResult[] = [];

  // 신혼부부: 혼인 7년 이내
  const marriage = d.married ? parseYmd(d.marriageDate) : null;
  const marriedYears = marriage ? monthsBetween(marriage, now) / 12 : null;
  if (!homeless) results.push({ name: "신혼부부", status: "미충족", note: "무주택 세대구성원이어야 해요." });
  else if (marriedYears == null || marriedYears >= 7)
    results.push({ name: "신혼부부", status: "미충족", note: "혼인신고 7년 이내여야 해요." });
  else
    results.push({
      name: "신혼부부",
      status: incomeOk ? "가능" : "확인 필요",
      note: incomeOk ? `혼인 ${Math.floor(marriedYears)}년 차 · ${incomeNote}` : `${incomeNote} — 소득을 넘으면 자산 기준이 붙는 추첨 물량만 가능해요.`,
    });

  // 생애최초
  if (!homeless || !d.neverOwned)
    results.push({ name: "생애최초", status: "미충족", note: "세대원 모두 집을 가져 본 적이 없어야 해요." });
  else
    results.push({
      name: "생애최초",
      status: "확인 필요",
      note: `${incomeNote} · 5년 이상 소득세 납부 이력과 청약통장 저축액(공공 600만원 등)도 확인해야 해요.`,
    });

  // 다자녀: 미성년 자녀 2명 이상
  if (!homeless) results.push({ name: "다자녀", status: "미충족", note: "무주택 세대구성원이어야 해요." });
  else if (d.children >= 2)
    results.push({ name: "다자녀", status: "가능", note: `자녀 ${d.children}명 (미성년 자녀 2명 이상)` });
  else results.push({ name: "다자녀", status: "미충족", note: "미성년 자녀가 2명 이상이어야 해요." });

  // 신생아: 2년 이내 출생 자녀
  const youngest = parseYmd(d.youngestChildBirth);
  const babyMonths = youngest ? monthsBetween(youngest, now) : null;
  if (!homeless) results.push({ name: "신생아", status: "미충족", note: "무주택 세대구성원이어야 해요." });
  else if (d.children > 0 && babyMonths != null && babyMonths < 24)
    results.push({
      name: "신생아",
      status: incomeOk ? "가능" : "확인 필요",
      note: `가장 어린 자녀 ${babyMonths}개월 · ${incomeNote}`,
    });
  else results.push({ name: "신생아", status: "미충족", note: "2년 이내에 태어난 자녀가 있어야 해요." });

  // 노부모부양: 세대주 + 직계존속 부양
  if (!homeless) results.push({ name: "노부모부양", status: "미충족", note: "무주택 세대구성원이어야 해요." });
  else if (d.householder && d.parents > 0)
    results.push({
      name: "노부모부양",
      status: "확인 필요",
      note: "만 65세 이상 부모를 3년 이상 계속 부양했는지와 1순위 요건을 확인해야 해요.",
    });
  else results.push({ name: "노부모부양", status: "미충족", note: "세대주이면서 만 65세 이상 부모를 부양해야 해요." });

  return results;
}

/* ── 종합 ──────────────────────────────────────────────── */

export type DiagnosisReport = {
  score: ScoreBreakdown;
  privateRank: RankResult;
  publicRank: RankResult;
  specials: SpecialResult[];
  incomePercent: number | null;
  carOver: boolean;
  types: string[]; // 예: ["가점형", "저축형"]
  headline: string;
  summary: string;
  tips: string[];
};

export function buildReport(d: Diagnosis, now = new Date()): DiagnosisReport {
  const score = calcScore(d, now);
  const priv = privateRank(d, score);
  const pub = publicRank(d, score);
  const specials = specialSupplies(d, now);
  const pct = incomePercent(d);
  const carOver = !!d.hasCar && (d.carManwon ?? 0) > CAR_LIMIT_MANWON;
  const specialOk = specials.some((s) => s.status === "가능");

  const types: string[] = [];
  if (specialOk) types.push("특공형");
  if (priv.rank === "1순위" && score.total >= 50 && d.ownsHome === false) types.push("가점형");
  if (pub.rank === "1순위" && (d.paymentCount ?? 0) >= 60) types.push("저축형");
  if (types.length === 0 && priv.rank === "1순위") types.push("추첨형");
  if (types.length === 0) types.push("준비형");

  const main = types[0];
  const headline =
    main === "특공형"
      ? "특별공급 기회를 먼저 잡을 청약러"
      : main === "가점형"
        ? "가점으로 승부하는 청약러"
        : main === "저축형"
          ? "꾸준한 납입으로 기회를 노리는 청약러"
          : main === "추첨형"
            ? "추첨 물량을 노리는 청약러"
            : "청약 준비를 시작할 단계";

  const parts: string[] = [];
  if (priv.rank === "1순위")
    parts.push(score.total >= 50 ? `민간분양 1순위이고 가점도 ${score.total}점으로 경쟁력이 있어요.` : `민간분양 1순위 자격은 있지만 가점이 ${score.total}점으로 가점제 경쟁에서는 불리할 수 있어요.`);
  else if (priv.rank === "2순위") parts.push("민간분양은 지금 2순위예요. 1순위 요건을 먼저 채워 보세요.");
  else parts.push("청약통장이 없어 일반공급 신청이 어려워요.");
  if (pub.rank === "1순위") parts.push("공공분양 1순위 요건도 충족해요. 공공분양은 납입 인정금액이 많을수록 유리해요.");
  else if (d.ownsHome) parts.push("집을 가지고 있어 공공분양과 특별공급은 신청할 수 없어요.");
  else if (pub.rank === "2순위") parts.push("공공분양은 납입 횟수나 가입기간이 조금 모자라요.");
  if (specialOk) parts.push(`${specials.filter((s) => s.status === "가능").map((s) => s.name).join("·")} 특별공급을 노려볼 수 있어요.`);

  const tips: string[] = [];
  if (priv.rank === "1순위" && score.total < 50)
    tips.push("가점이 높지 않다면 민간분양 전용 60㎡ 이하·85㎡ 초과처럼 추첨제 물량이 많은 평형을 노려 보세요.");
  if (priv.missing.length) tips.push(`민간분양 1순위까지: ${priv.missing.join(", ")}.`);
  if (pub.missing.length && !d.ownsHome) tips.push(`공공분양 1순위까지: ${pub.missing.join(", ")}.`);
  if (d.ownsHome) tips.push("유주택자는 가점제 대신 추첨제로만 당첨될 수 있고, 규제지역에서는 1순위가 제한될 수 있어요.");
  if (score.homeless === 0 && d.ownsHome === false)
    tips.push("만 30세 전이고 미혼이면 무주택 기간 점수가 0점이에요. 혼인신고나 만 30세 이후부터 점수가 쌓여요.");
  if (carOver) tips.push(`차량 가액이 공공분양 자산 기준(약 ${CAR_LIMIT_MANWON.toLocaleString()}만원)을 넘어요. 공공분양·특별공급 자산 심사에서 불리할 수 있어요.`);
  if (!d.householder && d.parents > 0) tips.push("세대주가 아니면 부모님은 부양가족으로 인정되지 않아요.");
  tips.push("공공분양은 월 납입 인정금액(최대 25만원)이 쌓일수록 유리하니 매달 꾸준히 넣어 두세요.");

  return {
    score,
    privateRank: priv,
    publicRank: pub,
    specials,
    incomePercent: pct,
    carOver,
    types,
    headline,
    summary: parts.join(" "),
    tips,
  };
}
