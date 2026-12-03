/**
 * 수요 분석 문장 가드 — AI 출력과 관리자 편집을 같은 규칙으로 검사한다 (순수, 문장 단위로 항목별 폐기).
 *
 * 규칙 (모두 한 문장씩 검사)
 *  1. 구조: 허용 키만, key 와 section 이 입력 후보에 있고 중복 없음, factRefs 가 그 후보의 사실 id 이며 비어 있지 않음
 *  2. 텍스트 정책: `<`, http/www, 줄바꿈, 마크다운 기호
 *  3. 어투: 합니다체(`니다.`로 끝남), 질문과 요청형 금지
 *  4. 금칙어 6개, 라벨 문구(`우위 확보`, `검토 필요`), 과장 표현
 *  5. 숫자 금지: 아라비아 숫자, 한글 수 표현(한 곳, 두 종 …), %, 배
 *  6. 고유명사: 영문 토큰은 그 후보의 이름이나 입력 사실에 있어야 하고, 한글 회사·로봇 이름은 그 후보의 이름에 없으면 폐기
 *  7. 표시와 말끝 일치: 경쟁사 대응은 `필요가 있습니다.`, 선점 가능은 `여지가 있는 것으로 판단됩니다.` 등. 모순어 검사. 해석은 `해석됩니다.|판단됩니다.|추정됩니다.`
 *  8. 방향 모순: 사실에 증가만 있는데 `감소|줄어`가 있거나 그 반대
 *  9. 길이: text ≤ 90자, why ≤ 100자(각 한 문장), 해석 ≤ 160자(1~2문장), text 와 why 가 같으면 폐기
 */

import { DEMAND_BANNED_WORDS, normName, wordingProblems } from './demand-shared.js';
import { ANALYSIS_MAX_CHARS } from './demand-analysis-types.js';
import type { AnalysisFact, AnalysisInterpCandidate, AnalysisTechCandidate, DemandAnalysisFacts } from './demand-analysis-facts.js';
import { charLength, englishTokens, isRequestForm, splitSentences, violatesTextPolicy } from './weekly-brief-text-guard.js';

export type SentenceKind = 'tech_text' | 'tech_why' | 'interpretation';

export type SentenceCode =
  | 'empty'
  | 'policy'
  | 'too_long'
  | 'multi_sentence'
  | 'not_formal'
  | 'request'
  | 'banned'
  | 'number'
  | 'entity'
  | 'ending'
  | 'contradiction'
  | 'direction'
  | 'same_as_text';

/** 편집 저장을 거부하는 코드 (나머지는 경고로만 알린다) */
export const HARD_REJECT_CODES: readonly SentenceCode[] = ['policy', 'too_long'];

const OVERCLAIM = ['반드시', '확실히', '틀림없이', '혁신적', '획기적', '압도적', '독보적', '폭발적', '게임 체인저'];
const LABEL_PHRASES = ['우위 확보', '검토 필요'];

const KOREAN_COUNT_RE = /(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:곳|개|종|건|회사|분기|번|배)/;
/** `배` 는 배치·배터리 같은 낱말이 많아 단독 낱말이나 수 표현 뒤에서만 센다 */
const TIMES_RE = /(?:^|[^가-힣])배(?:[^가-힣]|$)/;

const RESPOND_ENDING_RE = /필요가 있습니다\.$/;
const LEAD_ENDING_RE = /(?:여지가 있는 것으로 판단됩니다|여지가 있습니다|영역으로 판단됩니다)\.$/;
const INTERP_ENDING_RE = /(?:해석됩니다|판단됩니다|추정됩니다)\.$/;
const RESPOND_CONTRADICTION_RE = /선점|앞설|차별화/;
const LEAD_CONTRADICTION_RE = /맞출|따라|대응/;

export interface SentenceContext {
  kind: SentenceKind;
  /** tech 일 때 표시 */
  stance?: DemandStanceId;
  /** 이 후보에서 언급해도 되는 이름 */
  names: readonly string[];
  /** 이 후보의 사실 문장 */
  factTexts: readonly string[];
  /** 공개 대상 사례 전체의 공급사·고객사·로봇 이름과 카탈로그 회사 이름 (한글 이름 검사용) */
  knownNames: readonly string[];
  /** 같은 카드의 text (why 가 같은 문장인지 비교) */
  siblingText?: string;
}
type DemandStanceId = 'respond' | 'lead';

export function maxCharsOf(kind: SentenceKind): number {
  return kind === 'tech_text' ? ANALYSIS_MAX_CHARS.techText : kind === 'tech_why' ? ANALYSIS_MAX_CHARS.techWhy : ANALYSIS_MAX_CHARS.interpretation;
}

const hasHangul = (s: string) => /[가-힣]/.test(s);

/** 문장 하나의 문제 코드 목록 (빈 배열이면 통과) */
export function sentenceProblems(text: string, ctx: SentenceContext): SentenceCode[] {
  const out: SentenceCode[] = [];
  const t = text.trim();
  if (!t) return ['empty'];
  const push = (c: SentenceCode) => {
    if (!out.includes(c)) out.push(c);
  };
  if (violatesTextPolicy(t)) push('policy');
  if (charLength(t) > maxCharsOf(ctx.kind)) push('too_long');
  const sentences = splitSentences(t);
  const maxSentences = ctx.kind === 'interpretation' ? 2 : 1;
  if (sentences.length > maxSentences) push('multi_sentence');
  // 합니다체와 질문·요청형, 금칙어는 기존 수요 문구 검사를 그대로 쓴다
  for (const p of wordingProblems(t)) {
    if (p === 'not_formal_ending') push('not_formal');
    else if (p === 'request_or_question') push('request');
    else if (p.startsWith('banned:')) push('banned');
    else if (p === 'empty') push('empty');
  }
  if (isRequestForm(t)) push('request');
  if (OVERCLAIM.some((w) => t.includes(w)) || LABEL_PHRASES.some((w) => t.includes(w))) push('banned');
  for (const w of DEMAND_BANNED_WORDS) if (t.includes(w)) push('banned');
  if (/\d/.test(t) || /%/.test(t) || KOREAN_COUNT_RE.test(t) || TIMES_RE.test(t)) push('number');

  // 고유명사
  const allowedEnglish = new Set<string>([...ctx.names.flatMap((n) => englishTokens(n)), ...ctx.factTexts.flatMap((f) => englishTokens(f))]);
  if (englishTokens(t).some((tok) => !allowedEnglish.has(tok))) push('entity');
  const normSentence = normName(t);
  const allowedNorm = new Set(ctx.names.map((n) => normName(n)).filter(Boolean));
  for (const name of ctx.knownNames) {
    const n = normName(name);
    if (n.length < 2 || !hasHangul(name)) continue;
    if (allowedNorm.has(n)) continue;
    if (normSentence.includes(n) && ![...allowedNorm].some((a) => a.includes(n))) {
      push('entity');
      break;
    }
  }

  // 표시와 말끝
  if (ctx.kind === 'tech_text') {
    if (ctx.stance === 'respond') {
      if (!RESPOND_ENDING_RE.test(t)) push('ending');
      if (RESPOND_CONTRADICTION_RE.test(t)) push('contradiction');
    } else if (ctx.stance === 'lead') {
      if (!LEAD_ENDING_RE.test(t)) push('ending');
      if (LEAD_CONTRADICTION_RE.test(t)) push('contradiction');
    }
  } else if (ctx.kind === 'tech_why') {
    if (ctx.stance === 'respond' && RESPOND_CONTRADICTION_RE.test(t)) push('contradiction');
    if (ctx.stance === 'lead' && LEAD_CONTRADICTION_RE.test(t)) push('contradiction');
    if (ctx.siblingText && ctx.siblingText.trim() === t) push('same_as_text');
  } else if (!INTERP_ENDING_RE.test(t)) {
    push('ending');
  }

  // 방향 모순
  const factsText = ctx.factTexts.join(' ');
  const factsUp = /증가|늘어/.test(factsText);
  const factsDown = /감소|줄어/.test(factsText);
  if ((factsUp && !factsDown && /감소|줄어/.test(t)) || (factsDown && !factsUp && /증가|늘어/.test(t))) push('direction');
  return out;
}

// ── 출력 전체 ─────────────────────────────────────────────────────

export interface GuardedTech {
  index: number;
  key: string;
  text: string;
  why: string | null;
  factRefs: string[];
}
export interface GuardedInterp {
  section: 'quarter' | 'industry';
  basisKey: string;
  text: string;
  factRefs: string[];
}
export interface AnalysisAiPayload {
  tech: GuardedTech[];
  interp: GuardedInterp[];
}
export interface GuardDrop {
  path: string;
  code: SentenceCode | 'structure';
}
export interface GuardOutputResult {
  payload: AnalysisAiPayload;
  dropped: GuardDrop[];
  /** 기대한 문장 수(후보마다 tech 2개, 해석 1개) */
  expected: number;
  kept: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function factRefsOk(refs: unknown, facts: readonly AnalysisFact[]): string[] | null {
  if (!Array.isArray(refs) || refs.length === 0) return null;
  const ids = new Set(facts.map((f) => f.id));
  const out: string[] = [];
  for (const r of refs) {
    if (typeof r !== 'string' || !ids.has(r)) return null;
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

/**
 * 파싱을 마친 AI 출력({tech:[…], interpretations:[…]})을 검사한다. 통과한 문장만 payload 에 남긴다.
 * 구조 오류가 있는 항목은 폐기하고, 나머지는 계속 본다.
 */
export function guardAnalysisOutput(raw: unknown, facts: DemandAnalysisFacts, knownNames: readonly string[]): GuardOutputResult {
  const payload: AnalysisAiPayload = { tech: [], interp: [] };
  const dropped: GuardDrop[] = [];
  const expected = facts.tech.length * 2 + facts.interpretations.length;
  const root = isRecord(raw) ? raw : {};
  const techRaw = Array.isArray(root.tech) ? root.tech : [];
  const interpRaw = Array.isArray(root.interpretations) ? root.interpretations : [];
  const ALLOWED_TECH_KEYS = new Set(['key', 'text', 'why', 'factRefs']);
  const ALLOWED_INTERP_KEYS = new Set(['section', 'text', 'factRefs']);

  const seenTech = new Set<string>();
  for (const item of techRaw) {
    if (!isRecord(item) || typeof item.key !== 'string') {
      dropped.push({ path: 'tech.?', code: 'structure' });
      continue;
    }
    const index = facts.tech.findIndex((c) => c.key === item.key);
    const cand: AnalysisTechCandidate | undefined = facts.tech[index];
    if (!cand || seenTech.has(cand.key)) {
      dropped.push({ path: `tech.${index < 0 ? '?' : index}`, code: 'structure' });
      continue;
    }
    seenTech.add(cand.key);
    if (Object.keys(item).some((k) => !ALLOWED_TECH_KEYS.has(k))) {
      dropped.push({ path: `tech.${index}`, code: 'structure' });
      continue;
    }
    const refs = factRefsOk(item.factRefs, cand.facts);
    if (!refs) {
      dropped.push({ path: `tech.${index}.text`, code: 'structure' }, { path: `tech.${index}.why`, code: 'structure' });
      continue;
    }
    const base = { names: cand.names, factTexts: cand.facts.map((f) => f.text), knownNames, stance: cand.stance };
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    const textProblems = sentenceProblems(text, { ...base, kind: 'tech_text' });
    if (textProblems.length > 0) {
      dropped.push({ path: `tech.${index}.text`, code: textProblems[0]! }, { path: `tech.${index}.why`, code: 'structure' });
      continue;
    }
    let why: string | null = null;
    if (typeof item.why === 'string' && item.why.trim()) {
      const whyProblems = sentenceProblems(item.why.trim(), { ...base, kind: 'tech_why', siblingText: text });
      if (whyProblems.length > 0) dropped.push({ path: `tech.${index}.why`, code: whyProblems[0]! });
      else why = item.why.trim();
    } else {
      dropped.push({ path: `tech.${index}.why`, code: 'empty' });
    }
    payload.tech.push({ index, key: cand.key, text, why, factRefs: refs });
  }
  for (const [i, c] of facts.tech.entries()) {
    if (!seenTech.has(c.key)) dropped.push({ path: `tech.${i}.text`, code: 'structure' }, { path: `tech.${i}.why`, code: 'structure' });
  }

  const seenInterp = new Set<string>();
  for (const item of interpRaw) {
    if (!isRecord(item) || typeof item.section !== 'string') {
      dropped.push({ path: 'interp.?', code: 'structure' });
      continue;
    }
    const cand: AnalysisInterpCandidate | undefined = facts.interpretations.find((c) => c.section === item.section);
    if (!cand || seenInterp.has(cand.section)) {
      dropped.push({ path: `interp.${String(item.section).slice(0, 20)}`, code: 'structure' });
      continue;
    }
    seenInterp.add(cand.section);
    if (Object.keys(item).some((k) => !ALLOWED_INTERP_KEYS.has(k))) {
      dropped.push({ path: `interp.${cand.section}`, code: 'structure' });
      continue;
    }
    const refs = factRefsOk(item.factRefs, cand.facts);
    if (!refs) {
      dropped.push({ path: `interp.${cand.section}`, code: 'structure' });
      continue;
    }
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    const problems = sentenceProblems(text, { kind: 'interpretation', names: cand.names, factTexts: cand.facts.map((f) => f.text), knownNames });
    if (problems.length > 0) {
      dropped.push({ path: `interp.${cand.section}`, code: problems[0]! });
      continue;
    }
    payload.interp.push({ section: cand.section, basisKey: cand.basisKey, text, factRefs: refs });
  }
  for (const c of facts.interpretations) if (!seenInterp.has(c.section)) dropped.push({ path: `interp.${c.section}`, code: 'structure' });

  const kept = payload.tech.length + payload.tech.filter((t) => t.why).length + payload.interp.length;
  return { payload, dropped, expected, kept };
}

/** 가드 결과 → 초안 상태 */
export function statusOf(r: Pick<GuardOutputResult, 'expected' | 'kept'>): 'ok' | 'partial' | 'failed' {
  if (r.kept === 0) return 'failed';
  return r.kept >= r.expected ? 'ok' : 'partial';
}
