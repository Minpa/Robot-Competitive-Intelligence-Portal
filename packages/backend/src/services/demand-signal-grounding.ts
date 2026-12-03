/**
 * 근거 대조(grounding) — AI 가 준 값이 원문 텍스트에 실제로 있는지 확인한다. 순수 함수 (DB·LLM·시계 접근 없음).
 *
 *  - 로봇·공급사·고객 이름: 이름이 텍스트에 토큰 경계로 있어야 한다 (부분 문자열 아님). 일반 단어("AI", "로봇")와
 *    카탈로그에 없는 너무 짧은 이름은 이름으로 보지 않는다. 통과하지 못하면 null 로 바꾸고 이유 코드를 남긴다.
 *  - 대수: 그 숫자가 대수로 읽혀야 한다 (쉼표·공백 구분, k·천·만·thousand·million 표기 포함. 금액·비율·더 큰 수의 일부는 제외,
 *    뒤에 units·robots·대 같은 단어가 있어야 한다). 없으면 null.
 *  - 날짜: 텍스트에 그 연도와 월이 있어야 "stated". 아니면 자료 게시일을 쓰고 "published".
 *    오늘보다 7일 넘게 뒤이거나 2015년 이전이면 게시일로 바꾼다.
 *  - 로봇과 공급사가 모두 null 이 되면 그 사례는 버린다 (누구의 로봇인지 모르는 사례는 쓸 수 없다).
 */

import { UNITS_KIND_IDS, type SignalTypeId, type UnitsKindId } from '../types/demand-taxonomy.js';
import { addDaysYmd, isValidYmd, normName } from './demand-shared.js';

export type UngroundedReason = 'ungrounded_robot' | 'ungrounded_vendor' | 'ungrounded_customer' | 'ungrounded_units';

export const MIN_EVENT_YMD = '2015-01-01';
/** 오늘보다 이 일수 넘게 뒤인 날짜는 믿지 않는다 */
export const MAX_FUTURE_DAYS = 7;

// ── 텍스트 준비 ───────────────────────────────────────────────────

export interface GroundingText {
  /** NFKC + 소문자, 문장부호는 공백으로 */
  spaced: string;
  /** 글자와 숫자만 (공백·하이픈 제거) */
  compact: string;
  /** NFKC 만 적용한 원문 (숫자·날짜 확인용, 대소문자 유지) */
  raw: string;
  /** NFKC, 문장부호는 공백으로, 대소문자 유지 (이름 대조용 — 토큰 경계와 첫 글자 대소문자를 본다) */
  cased: string;
}

export function prepareGroundingText(parts: ReadonlyArray<string | null | undefined>): GroundingText {
  let raw = parts.filter((p): p is string => typeof p === 'string' && p.length > 0).join(' \n ');
  try {
    raw = raw.normalize('NFKC');
  } catch {
    /* 정규화 실패 시 원문 사용 */
  }
  const lower = raw.toLowerCase();
  return {
    raw,
    spaced: ` ${lower.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `,
    compact: lower.replace(/[^\p{L}\p{N}]+/gu, ''),
    cased: ` ${raw.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `,
  };
}

// ── 이름 ──────────────────────────────────────────────────────────

/**
 * 고유한 이름이 아닌 일반 단어 — 로봇·공급사·고객 이름으로 인정하지 않는다 (normName 으로 정규화한 형태).
 * 카탈로그에 등록된 이름은 예외다 (실제 회사·로봇 이름이 일반 단어와 같을 수 있다).
 */
export const GENERIC_NAME_KEYS: ReadonlySet<string> = new Set([
  'ai', 'robot', 'robots', 'robotics', 'humanoid', 'humanoids', 'humanoidrobot', 'humanoidrobots', 'company', 'companies', 'startup', 'startups',
  'factory', 'factories', 'warehouse', 'warehouses', 'plant', 'manufacturer', 'automaker', 'carmaker', 'customer', 'customers', 'client', 'partner',
  'vendor', 'supplier', 'maker', 'firm', 'retailer', 'logisticscompany', 'unknown', 'undisclosed', 'none', 'na',
  '로봇', '휴머노이드', '휴머노이드로봇', '회사', '업체', '공장', '기업', '고객', '고객사', '제조사', '제조업체', '공급사', '스타트업', '물류센터', '창고', '완성차업체', '미공개', '미상',
]);

/** 일반 단어인지 (앞의 the / a / an 은 떼고 본다) */
export function isGenericName(name: string | null | undefined): boolean {
  if (typeof name !== 'string') return false;
  const stripped = name.trim().replace(/^(?:the|an?)\s+/i, '');
  return GENERIC_NAME_KEYS.has(normName(stripped));
}

/** 카탈로그에 없는 이름으로 받기에는 너무 짧은지: 영문·숫자만이면 3자 미만, 한글 등이 섞이면 2자 미만 */
export function isTooShortName(name: string | null | undefined): boolean {
  const key = normName(name);
  // eslint-disable-next-line no-control-regex
  return /^[\x00-\x7f]*$/.test(key) ? key.length < 3 : key.length < 2;
}

const ASCII_ALNUM = 'A-Za-z0-9';

/**
 * 이름을 토큰으로 나눈다 (대소문자 유지). 문장부호·공백 외에 소문자→대문자(AgiBot), 글자↔숫자(Figure02),
 * 영문·숫자↔한글(LG전자) 경계에서도 나눈다 — 텍스트에서는 그 자리에 공백이 있어도 없어도 같은 이름으로 본다.
 */
export function nameTokens(name: string | null | undefined): string[] {
  if (typeof name !== 'string') return [];
  let s = name;
  try {
    s = s.normalize('NFKC');
  } catch {
    /* 정규화 실패 시 원문 사용 */
  }
  return s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    // eslint-disable-next-line no-control-regex
    .replace(/([A-Za-z0-9])([^\x00-\x7f])/g, '$1 $2')
    // eslint-disable-next-line no-control-regex
    .replace(/([^\x00-\x7f])([A-Za-z0-9])/g, '$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/**
 * 이름이 텍스트에 있는지 — 부분 문자열이 아니라 토큰 경계에서만 일치시킨다.
 *  - 영문·숫자로 시작/끝나는 쪽은 그 바깥 글자가 영문·숫자가 아니어야 한다 ("Digit" 은 "digital"·"digits" 와 일치하지 않는다).
 *  - 한글로 시작하면 앞 글자가 한글이 아니어야 한다. 한글로 끝나면 뒤에는 조사가 붙을 수 있으므로 뒤 경계는 보지 않는다.
 *  - 이름 토큰 사이의 공백·하이픈은 있어도 없어도 된다 ("Figure 02" = "Figure-02" = "Figure02").
 *  - 이름이 대문자로 시작하면 텍스트에서도 대문자로 시작해야 한다
 *    (고유 이름 "Optimus"·"Stretch" 가 소문자 일반 단어 "optimus prime"·"stretch" 와 일치하지 않게).
 *    소문자로 적힌 이름과 첫 글자 뒤의 대소문자는 가리지 않는다 ("AgiBot" = "Agibot" = "AGIBOT").
 */
export function isNameGrounded(name: string | null | undefined, text: GroundingText): boolean {
  if (normName(name).length < 2) return false;
  const tokens = nameTokens(name);
  if (tokens.length === 0) return false;
  const first = tokens[0]!;
  const last = tokens[tokens.length - 1]!;
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const front = new RegExp(`^[${ASCII_ALNUM}]`).test(first) ? `(?<![${ASCII_ALNUM}])` : /^\p{Script=Hangul}/u.test(first) ? '(?<!\\p{Script=Hangul})' : '';
  const back = new RegExp(`[${ASCII_ALNUM}]$`).test(last) ? `(?![${ASCII_ALNUM}])` : '';
  const re = new RegExp(`${front}${tokens.map((t) => `(${esc(t)})`).join(' ?')}${back}`, 'giu');
  for (const m of text.cased.matchAll(re)) {
    if (!/^[A-Z]/.test(first) || !/^[a-z]/.test(m[1] ?? '')) return true;
  }
  return false;
}

// ── 대수 ──────────────────────────────────────────────────────────

function group(n: number, sep: string): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/** 대수 n 을 나타내는 표기의 정규식 조각들 */
export function unitsPatterns(n: number): string[] {
  const out = new Set<string>();
  const digits = String(n);
  out.add(digits);
  if (n >= 1000) {
    out.add(group(n, ','));
    out.add(group(n, '[ \\u00a0]'));
    out.add(group(n, '\\.'));
  }
  if (n >= 1000 && n % 100 === 0) {
    const k = n / 1000; // 1.5k, 20k
    out.add(`${String(k).replace('.', '\\.')} ?k(?![a-z])`);
    out.add(`${String(k).replace('.', '\\.')} ?thousand`);
  }
  if (n >= 1000 && n < 10_000 && n % 1000 === 0) out.add(`${n / 1000} ?천`);
  if (n >= 10_000) {
    const man = Math.floor(n / 10_000);
    const rest = n % 10_000;
    if (rest === 0) out.add(`${group(man, ',?')} ?만(?! ?\\d)`);
    if (rest > 0 && rest % 1000 === 0) {
      out.add(`${man} ?만 ?${rest / 1000} ?천`);
      out.add(`${String(n / 10_000).replace('.', '\\.')} ?만(?! ?\\d)`);
    }
  }
  if (n >= 1_000_000 && n % 100_000 === 0) {
    // "1 m" 는 길이 단위와 헷갈리므로 million 표기만 인정한다
    out.add(`${String(n / 1_000_000).replace('.', '\\.')} ?million`);
  }
  return [...out];
}

/** 숫자 뒤 이 글자 수 안(같은 구절)에 대수를 뜻하는 단어가 있어야 한다 */
export const UNIT_WORD_WINDOW = 40;
/**
 * 공백 천 단위("2 500")의 뒤쪽 세 자리인지 — 모델 이름 끝의 숫자("G1 500대", "Figure 02 500 units", "모델 3 500대")와 가려야 한다.
 * 아래를 모두 만족할 때만 더 큰 수의 일부로 본다.
 *  (a) 대상 숫자가 정확히 세 자리다.
 *  (b) 바로 앞 토큰이 글자가 붙지 않은 1~3자리 숫자다 ("G1", "S2", "Gen-2" 는 아니다).
 *  (c) 그 숫자가 0 으로 시작하지 않는다 ("02" 는 아니다).
 *  (d) 그 숫자 앞이 수량 문맥이다: 문장·구의 첫머리, 다른 숫자, 소문자 영어 단어("ordered 2 500"),
 *      수량을 이끄는 말(of, for, 총, 약 …)이나 조사로 끝나는 한글 어절("로봇을 2 500대").
 *      대문자로 시작하는 영어 단어("Gen 2 20", "Model 3 500")나 그 밖의 한글 명사("모델 3 500대")는 모델 이름으로 본다.
 * before 는 대소문자를 유지한 앞 텍스트.
 */
export function isSpaceGroupedTail(matchText: string, before: string): boolean {
  if (!/^\d{3}$/.test(matchText)) return false;
  const m = /(^|[\s("'“‘\[{~≈+$€£¥₩])([1-9]\d{0,2})[ \u00a0]$/u.exec(before);
  if (!m) return false;
  const head = before.slice(0, m.index).replace(/[\s("'“‘\[{~≈+$€£¥₩]+$/u, '');
  if (head === '') return true;
  const word = /[\p{L}\p{N}]+$/u.exec(head)?.[0];
  if (!word) return true; // 문장 부호 뒤 = 구의 첫머리
  if (/^\d+$/.test(word)) return true;
  if (/\d/.test(word)) return false; // S2, G1 같은 모델 표기
  if (/\p{Script=Hangul}/u.test(word)) return QUANTITY_LEAD_KO.has(word) || /[을를은는이가에의도로]$/.test(word);
  if (/^[A-Za-z]+$/.test(word)) return /^[a-z]/.test(word) || QUANTITY_LEAD_EN.has(word.toLowerCase());
  return true;
}

/** 문장 첫머리에서 대문자로 시작해도 수량을 이끄는 영어 단어 */
const QUANTITY_LEAD_EN: ReadonlySet<string> = new Set([
  'of', 'for', 'about', 'around', 'approximately', 'roughly', 'nearly', 'almost', 'over', 'under', 'total', 'totaling', 'totalling', 'some', 'another',
  'additional', 'with', 'and', 'the', 'its', 'their', 'first', 'initial', 'up', 'to', 'than', 'least', 'only', 'just',
  'order', 'orders', 'ordered', 'ordering', 'deploy', 'deploys', 'deployed', 'deploying', 'buy', 'buys', 'bought', 'buying', 'purchase', 'purchases', 'purchased',
  'deliver', 'delivers', 'delivered', 'delivering', 'ship', 'ships', 'shipped', 'shipping', 'produce', 'produces', 'produced', 'producing', 'build', 'builds', 'built',
  'make', 'makes', 'made', 'sell', 'sells', 'sold', 'supply', 'supplies', 'supplied', 'install', 'installs', 'installed', 'add', 'adds', 'added', 'operate', 'operates',
  'operated', 'use', 'uses', 'used', 'using', 'receive', 'receives', 'received', 'reach', 'reaches', 'reached', 'exceed', 'exceeds', 'exceeded',
]);

/** 수량을 이끄는 한글 어절 */
const QUANTITY_LEAD_KO: ReadonlySet<string> = new Set(['총', '약', '최대', '최소', '연간', '누적', '추가', '모두', '대략', '합계', '전체', '로봇', '휴머노이드', '물량', '수량', '규모', '올해', '내년', '매년', '매달']);
/** 금액: 바로 앞의 통화 기호·통화 코드 */
const MONEY_BEFORE_RE = /(?:[$€£¥₩]|\b(?:us\$|usd|krw|eur|cny|jpy))\s?$/;
/** 금액·비율·더 큰 단위: 바로 뒤의 million/billion/%/달러·원·억·만 등 */
const NOT_A_COUNT_AFTER_RE =
  /^\s?(?:million|billion|trillion|bn\b|mn\b|%|percent|퍼센트|달러|원(?![가-힣])|엔(?![가-힣])|유로|위안|억|조(?![가-힣])|만|dollars?\b|won\b|euros?\b|yen\b|yuan\b|usd\b|krw\b|eur\b)/;
/** 한국어·중국어 수 단위: 숫자 바로 뒤의 "대"("500대", "500여 대"). "500대 기업"은 순위다 */
const COUNTER_AFTER_RE = /^\s?(?:여\s?)?(?:대(?!\s?기업)|台)/;
const UNIT_WORD_RE = /\b(?:units?|robots?|humanoids?|systems?|machines?|bots?)\b/;
/** 구절의 끝: 문장 부호, 또는 접속어 뒤에 새 숫자가 시작되는 곳 ("500 employees and 20 robots") */
const CLAUSE_END_RE = /[.;!?\n]|(?:,|\band\b|\bwith\b|\bplus\b|\bwhile\b|및|와|과)\s*\d/;

/** 숫자 표기 한 곳이 대수로 읽히는지 (before / after 는 그 표기의 앞뒤 텍스트, 소문자. casedBefore 는 대소문자를 유지한 앞 텍스트) */
function looksLikeUnitCount(matchText: string, before: string, casedBefore: string, after: string): boolean {
  if (isSpaceGroupedTail(matchText, casedBefore) || MONEY_BEFORE_RE.test(before)) return false;
  if (NOT_A_COUNT_AFTER_RE.test(after)) return false;
  if (COUNTER_AFTER_RE.test(after)) return true;
  const window = after.slice(0, UNIT_WORD_WINDOW);
  const end = CLAUSE_END_RE.exec(window);
  return UNIT_WORD_RE.test(end ? window.slice(0, end.index) : window);
}

/**
 * 대수가 텍스트에 있는지. 숫자가 있기만 해서는 안 되고 대수로 읽혀야 한다.
 *  - 더 큰 숫자의 일부("2,500"·"2 500" 안의 500)나 소수("1.500")는 인정하지 않는다.
 *    다만 모델 이름 끝의 숫자 뒤에 오는 대수("G1 500대", "Figure 02 500 units")는 인정한다 (isSpaceGroupedTail).
 *  - 금액·비율("$500 million", "500 million dollars", "100%", "500만 원")은 인정하지 않는다.
 *  - 숫자 뒤 같은 구절 안에 대수를 뜻하는 단어(units, robots, humanoids, systems, machines, bots, 대, 台)가 있어야 한다.
 */
export function isUnitsGrounded(units: number | null | undefined, text: GroundingText): boolean {
  if (typeof units !== 'number' || !Number.isInteger(units) || units < 1) return false;
  const hay = text.raw.toLowerCase();
  // 소문자로 바꾸면서 길이가 달라지는 드문 문자가 있으면 위치가 어긋나므로 소문자 텍스트를 그대로 쓴다 (모든 앞 단어가 수량 문맥으로 읽혀 더 보수적이다)
  const cased = text.raw.length === hay.length ? text.raw : hay;
  for (const p of unitsPatterns(units)) {
    for (const m of hay.matchAll(new RegExp(`(?<![\\d.,])(?:${p})(?![\\d]|[.,]\\d)`, 'gi'))) {
      const start = m.index ?? 0;
      const from = Math.max(0, start - 60);
      if (looksLikeUnitCount(m[0], hay.slice(from, start), cased.slice(from, start), hay.slice(start + m[0].length))) return true;
    }
  }
  return false;
}

// ── 날짜 ──────────────────────────────────────────────────────────

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** 텍스트에 그 연도와 월이 모두 나타나는지 */
export function isYearMonthStated(ymd: string, text: GroundingText): boolean {
  if (!isValidYmd(ymd)) return false;
  const year = ymd.slice(0, 4);
  const month = Number(ymd.slice(5, 7));
  const raw = text.raw;
  if (!new RegExp(`(?<!\\d)${year}(?!\\d)`).test(raw)) return false;
  const mm = String(month).padStart(2, '0');
  // 2026-03 / 2026.3 / 2026/03 / 2026년 3월
  if (new RegExp(`(?<!\\d)${year}\\s?[-./년]\\s?0?${month}(?!\\d)`).test(raw)) return true;
  // 3월
  if (new RegExp(`(?<!\\d)0?${month}\\s?월`).test(raw)) return true;
  // 03/15/2026, 15.03.2026
  if (new RegExp(`(?<!\\d)(?:${mm}[/.-]\\d{1,2}|\\d{1,2}[/.-]${mm})[/.-]${year}(?!\\d)`).test(raw)) return true;
  const name = MONTH_NAMES[month - 1]!;
  if (name === 'may') {
    // "may" 는 조동사이기도 하므로 날짜 문맥(앞뒤 숫자, in/of/since May)에서만 인정한다
    return /\bMay\.?,?\s+\d|\d(?:st|nd|rd|th)?\s+(?:of\s+)?May\b|\b(?:in|of|since|by|early|late|mid)[\s-]+May\b/.test(raw);
  }
  const abbr = name.slice(0, 3);
  return new RegExp(`\\b(?:${name}|${abbr}\\.?)(?![a-z])`, 'i').test(raw);
}

export interface EventDateResult {
  eventDate: string;
  basis: 'stated' | 'published';
}

/** AI 가 준 날짜를 쓸지, 게시일로 바꿀지 */
export function resolveEventDate(aiDate: unknown, text: GroundingText, publishedYmd: string, todayYmd: string): EventDateResult {
  const fallback: EventDateResult = { eventDate: publishedYmd, basis: 'published' };
  if (typeof aiDate !== 'string' || !isValidYmd(aiDate)) return fallback;
  if (aiDate < MIN_EVENT_YMD || aiDate > addDaysYmd(todayYmd, MAX_FUTURE_DAYS)) return fallback;
  if (!isYearMonthStated(aiDate, text)) return fallback;
  return { eventDate: aiDate, basis: 'stated' };
}

// ── 사례 한 건 ────────────────────────────────────────────────────

export interface AiSignalFields {
  signalType: SignalTypeId;
  robotName?: string | null;
  vendorName?: string | null;
  customerName?: string | null;
  units?: number | null;
  unitsKind?: string | null;
  eventDate?: string | null;
}

export interface GroundedSignal {
  robotName: string | null;
  vendorName: string | null;
  customerName: string | null;
  units: number | null;
  unitsKind: UnitsKindId | null;
  eventDate: string;
  eventDateBasis: 'stated' | 'published';
  /** null 로 바뀐 필드의 이유 코드 (자동 반영을 막는다) */
  reasons: UngroundedReason[];
  /** 로봇과 공급사가 모두 없어 버려야 하는 사례 */
  drop: boolean;
  /** 고객이 공급사와 같은 회사 (자사 현장) */
  selfDeployment: boolean;
}

/** 대수 종류가 없을 때 단계에서 미루어 정한다. 중단·축소는 대수의 뜻이 불분명하므로 null */
export function defaultUnitsKind(signalType: SignalTypeId): UnitsKindId | null {
  switch (signalType) {
    case 'deployment':
    case 'pilot':
      return 'deployed';
    case 'order':
      return 'ordered';
    case 'announcement':
      return 'planned';
    case 'production_rampup':
      return 'capacity_per_year';
    default:
      return null;
  }
}

const cleanName = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t.length > 0 ? t : null;
};

export interface GroundingContext {
  publishedYmd: string;
  todayYmd: string;
  /** 카탈로그에 등록된 로봇 이름의 비교 키(normName). 여기에 있으면 일반 단어·짧은 이름 규칙의 예외다 */
  knownRobotKeys?: ReadonlySet<string>;
  /** 카탈로그에 등록된 회사 이름의 비교 키(normName) */
  knownVendorKeys?: ReadonlySet<string>;
}

export function groundSignal(ai: AiSignalFields, text: GroundingText, ctx: GroundingContext): GroundedSignal {
  const reasons: UngroundedReason[] = [];
  /**
   * 이름 하나를 확인한다. 텍스트에 없거나, 일반 단어이거나(로봇·공급사·고객), 카탈로그에 없으면서 너무 짧으면(로봇·공급사)
   * 근거 없음으로 보고 null + 이유 코드.
   */
  const check = (value: unknown, reason: UngroundedReason, known: ReadonlySet<string> | undefined, shortRule: boolean): string | null => {
    const name = cleanName(value);
    if (name === null) return null;
    const inCatalog = known?.has(normName(name)) ?? false;
    const acceptable = inCatalog || (!isGenericName(name) && !(shortRule && isTooShortName(name)));
    if (acceptable && isNameGrounded(name, text)) return name;
    reasons.push(reason);
    return null;
  };
  const robotName = check(ai.robotName, 'ungrounded_robot', ctx.knownRobotKeys, true);
  const vendorName = check(ai.vendorName, 'ungrounded_vendor', ctx.knownVendorKeys, true);
  const customerName = check(ai.customerName, 'ungrounded_customer', undefined, false);

  let units: number | null = null;
  if (typeof ai.units === 'number' && Number.isFinite(ai.units)) {
    const n = Math.trunc(ai.units);
    if (n >= 1 && isUnitsGrounded(n, text)) units = n;
    else reasons.push('ungrounded_units');
  }
  let unitsKind: UnitsKindId | null = null;
  if (units !== null) {
    unitsKind = (UNITS_KIND_IDS as readonly string[]).includes(ai.unitsKind ?? '') ? (ai.unitsKind as UnitsKindId) : defaultUnitsKind(ai.signalType);
    // 종류를 알 수 없는 대수는 싣지 않는다 (무엇을 센 숫자인지 설명할 수 없다)
    if (unitsKind === null) units = null;
  }

  const date = resolveEventDate(ai.eventDate, text, ctx.publishedYmd, ctx.todayYmd);
  return {
    robotName,
    vendorName,
    customerName,
    units,
    unitsKind,
    eventDate: date.eventDate,
    eventDateBasis: date.basis,
    reasons,
    drop: robotName === null && vendorName === null,
    selfDeployment: customerName !== null && vendorName !== null && normName(customerName) === normName(vendorName),
  };
}
