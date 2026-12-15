/**
 * 폼팩터별 수요 — 여러 순수 모듈이 함께 쓰는 도우미 (DB·네트워크·SDK·시계 접근 없음).
 *
 *  - 이름 정규화(로봇·회사·고객 비교용 키)
 *  - 조사 선택: 기존 korean-josa 를 쓰되, 영어 단어의 받침 소리를 조금 더 정확히 고른다
 *  - 날짜·분기 계산: 시각은 항상 인자로 받는다 (달력 날짜는 KST 기준 'YYYY-MM-DD' 문자열로 다룬다)
 *  - 화면 문구 금칙어 목록과 검사 함수
 */

import { josa } from './korean-josa.js';

// ── 화면 문구 규칙 ────────────────────────────────────────────────

/** 사용자에게 보이는 문장에 쓰지 않는 분석 도구 말투 */
export const DEMAND_BANNED_WORDS: readonly string[] = ['신호', '관측', '판정', '격차', '시그널', '추격'];

/** 요청형·질문형 어미 (보고서 어투가 아니다) */
const REQUEST_OR_QUESTION_RE = /\?|주세요|하십시오|바랍니다|하세요|할까요|인가요|습니까/;

/** 합니다체 평서문이고 금칙어·질문·요청이 없으면 빈 배열, 아니면 걸린 이유 목록 */
export function wordingProblems(sentence: string): string[] {
  const problems: string[] = [];
  const s = sentence.trim();
  if (!s) return ['empty'];
  for (const w of DEMAND_BANNED_WORDS) if (s.includes(w)) problems.push(`banned:${w}`);
  if (REQUEST_OR_QUESTION_RE.test(s)) problems.push('request_or_question');
  // 문장마다 '니다.' 로 끝나야 한다
  for (const part of s.split(/(?<=\.)\s+/)) {
    if (!/니다\.$/.test(part.trim())) problems.push('not_formal_ending');
  }
  return problems;
}

// ── 이름 정규화 ───────────────────────────────────────────────────

/**
 * 비교용 키: NFKC → 소문자 → 글자와 숫자만 남긴다 (공백·하이픈·문장부호 제거).
 * 결과에는 `|`, `%`, `_` 같은 구분자·와일드카드 문자가 남지 않는다.
 */
export function normName(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  let s = value;
  try {
    s = s.normalize('NFKC');
  } catch {
    /* 정규화 실패 시 원문 사용 */
  }
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** 문장에 넣는 이름 길이 상한 (코드포인트). 넘으면 말줄임 */
export function clipName(value: string, max = 40): string {
  const chars = Array.from(value.trim());
  return chars.length <= max ? chars.join('') : `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

/** 1234567 → '1,234,567' (로케일 비의존) */
export function formatCount(n: number): string {
  const sign = n < 0 ? '-' : '';
  return sign + String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * 비율을 문장에 넣을 때의 표기: 소수 첫째 자리까지 **내림**하고 ".0" 은 뗀다 (29.63% → "29.6%", 30% → "30%").
 * 반올림하면 기준값 바로 아래의 값이 기준값처럼 보여 라벨과 문장이 어긋난다 (29.6% 인데 "30%입니다. 30% 미만이면…").
 * 내림이면 기준값(소수 첫째 자리 이하로 적히는 값)과의 크고 작음이 표기에서도 그대로 유지된다.
 */
export function formatPercent(numerator: number, denominator: number): string {
  if (!(denominator > 0) || !Number.isFinite(numerator)) return '0%';
  const tenths = Math.floor((numerator * 1000) / denominator + 1e-9);
  return `${tenths % 10 === 0 ? tenths / 10 : (tenths / 10).toFixed(1)}%`;
}

// ── 조사 ──────────────────────────────────────────────────────────

export type JosaPair = Parameters<typeof josa>[1];

/**
 * 영어 단어가 받침 소리로 끝나는지에 대한 보정. 해당 없으면 null (기존 규칙에 맡긴다).
 *  - 'ng' 로 끝남(Samsung, Xpeng): 받침 있음
 *  - 대문자 약어가 아니고 "자음 + 모음 하나 + b/c/d/g/k/p/t" 로 끝남(Digit, Robot, Apptronik): 받침 있음
 *    (Ford·Walmart 처럼 자음 뒤, Great 처럼 모음 두 개 뒤는 '으' 가 붙으므로 해당 없음)
 */
function englishBatchimHint(word: string): boolean | null {
  const trimmed = word.trim().replace(/["'’”)\]」』）.,!?\s]+$/u, '');
  const m = /([A-Za-z]+)$/.exec(trimmed);
  if (!m) return null;
  const token = m[1]!;
  if (token.length >= 3 && /ng$/i.test(token)) return true;
  if (token === token.toUpperCase()) return null;
  return /[^aeiou][aeiou][bcdgkpt]$/i.test(token) ? true : null;
}

/** 단어 뒤에 붙일 조사만 돌려준다 */
export function particle(word: string, pair: JosaPair): string {
  if (englishBatchimHint(word)) return pair.split('/')[0]!;
  return josa(word, pair);
}

/** 단어 + 조사 */
export function withParticle(word: string, pair: JosaPair): string {
  return `${word}${particle(word, pair)}`;
}

// ── 날짜·분기 (KST 달력 날짜 문자열) ───────────────────────────────

const KST_OFFSET_MS = 9 * 3_600_000;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 시각 → KST 달력 날짜 'YYYY-MM-DD' */
export function ymdKst(at: Date | number): string {
  const t = typeof at === 'number' ? at : at.getTime();
  return new Date(t + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 실제로 존재하는 달력 날짜인지 */
export function isValidYmd(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m = YMD_RE.exec(v);
  if (!m) return false;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

function ymdToUtc(ymd: string): number {
  const m = YMD_RE.exec(ymd);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function addDaysYmd(ymd: string, days: number): string {
  return new Date(ymdToUtc(ymd) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 같은 날짜의 n 개월 전/후. 그 달에 그 날이 없으면 말일로 맞춘다 (3월 31일의 1개월 전 = 2월 말일) */
export function addMonthsYmd(ymd: string, months: number): string {
  const m = YMD_RE.exec(ymd);
  if (!m) return ymd;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1 + months;
  const d = Number(m[3]);
  const lastDay = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, mo, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → 달력 분기 'YYYY-Qn' */
export function quarterOfYmd(ymd: string): string {
  const month = Number(ymd.slice(5, 7));
  return `${ymd.slice(0, 4)}-Q${Math.floor((month - 1) / 3) + 1}`;
}

/** 날짜가 속한 분기의 경과 일수(그 날 포함)와 전체 일수 — 분기 첫날은 1일째 */
export function quarterProgress(ymd: string): { elapsedDays: number; totalDays: number } {
  const y = Number(ymd.slice(0, 4));
  const q = Math.floor((Number(ymd.slice(5, 7)) - 1) / 3);
  const start = Date.UTC(y, q * 3, 1);
  const next = Date.UTC(y, q * 3 + 3, 1);
  return { elapsedDays: Math.floor((ymdToUtc(ymd) - start) / 86_400_000) + 1, totalDays: Math.round((next - start) / 86_400_000) };
}

/** 분기를 n 만큼 옮긴다 ('2026-Q1', -1 → '2025-Q4') */
export function shiftQuarter(quarter: string, n: number): string {
  const y = Number(quarter.slice(0, 4));
  const q = Number(quarter.slice(6));
  const idx = y * 4 + (q - 1) + n;
  return `${Math.floor(idx / 4)}-Q${(idx % 4) + 1}`;
}

/** 두 날짜가 걸친 모든 분기 (오래된 것부터, 빈 분기 포함) */
export function quartersBetween(startYmd: string, endYmd: string): string[] {
  const out: string[] = [];
  const last = quarterOfYmd(endYmd);
  let q = quarterOfYmd(startYmd);
  for (let i = 0; i < 400; i++) {
    out.push(q);
    if (q === last) break;
    q = shiftQuarter(q, 1);
  }
  return out;
}
