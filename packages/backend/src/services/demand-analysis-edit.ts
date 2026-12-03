/**
 * 수요 분석 문장 편집 — 항목 목록 조립, 편집 검증, 병합, 이력, 발행 검증, 발행용 분석 조립 (순수, DB 접근 없음).
 *
 * 편집 경로: `tech.N.text`, `tech.N.why`, `interp.quarter`, `interp.industry` 뿐이다 (N 은 초안의 기술 카드 번호).
 * 값이 null 이면 AI 원문으로 되돌리고, 빈 문자열은 그 항목을 숨긴다(발행본에서 제외).
 * 저장을 거부하는 것: 모르는 경로, 텍스트 정책 위반(`<`, URL, 줄바꿈, 마크다운), 길이 초과. 그 밖의 문구 위반은 경고로만 알리고 발행에서 막는다.
 */

import type { DemandAnalysisItem } from '../types/demand-report.js';
import type { AnalysisAiPayload, SentenceCode } from './demand-analysis-guard.js';
import { HARD_REJECT_CODES, maxCharsOf, sentenceProblems } from './demand-analysis-guard.js';
import type { DemandAnalysisFacts } from './demand-analysis-facts.js';
import type { PublishedAnalysis } from './demand-analysis-types.js';

export const EDIT_HISTORY_MAX = 50;

export type DemandEditAction = 'edit' | 'publish' | 'unpublish' | 'regenerate';
export interface DemandEditHistoryEntry {
  at: string;
  by: string | null;
  action: DemandEditAction;
  paths: string[];
}

export type EditErrorCode = 'unknown_path' | 'forbidden_char' | 'too_long' | 'invalid_value';

const SECTION_LABEL = { quarter: '분기별', industry: '산업별' } as const;

/** 편집 가능한 경로 문자열인가 (형태만) */
export function isEditPathShape(path: string): boolean {
  return /^tech\.\d{1,2}\.(text|why)$/.test(path) || path === 'interp.quarter' || path === 'interp.industry';
}

/** 초안의 항목 목록 (AI 원문 + 편집 반영). 경고는 효과 문장 기준 */
export function buildItems(facts: DemandAnalysisFacts, ai: AnalysisAiPayload, edits: Readonly<Record<string, string>>, knownNames: readonly string[]): DemandAnalysisItem[] {
  const items: DemandAnalysisItem[] = [];
  const make = (path: string, kind: DemandAnalysisItem['kind'], label: string, stance: DemandAnalysisItem['stance'], aiText: string, factTexts: string[], ctx: { names: string[]; siblingText?: string }): DemandAnalysisItem => {
    const edited = Object.prototype.hasOwnProperty.call(edits, path) ? edits[path]! : null;
    const effective = edited ?? aiText;
    const warnings = effective.trim() ? sentenceProblems(effective, { kind, stance: stance ?? undefined, names: ctx.names, factTexts, knownNames, siblingText: ctx.siblingText }) : [];
    return { path, kind, label, stance, aiText, editedText: edited, effectiveText: effective, warnings, facts: factTexts, maxChars: maxCharsOf(kind) };
  };
  for (const t of ai.tech) {
    const cand = facts.tech[t.index];
    if (!cand) continue;
    const factTexts = cand.facts.map((f) => f.text);
    const base = `기술 제안 ${t.index + 1} · ${cand.formFactorLabel} · ${cand.themeLabel}`;
    const textItem = make(`tech.${t.index}.text`, 'tech_text', `${base} (문장)`, cand.stance, t.text, factTexts, { names: cand.names });
    items.push(textItem);
    if (t.why !== null) items.push(make(`tech.${t.index}.why`, 'tech_why', `${base} (근거 한 줄)`, cand.stance, t.why, factTexts, { names: cand.names, siblingText: textItem.effectiveText }));
  }
  for (const i of ai.interp) {
    const cand = facts.interpretations.find((c) => c.section === i.section);
    if (!cand) continue;
    items.push(make(`interp.${i.section}`, 'interpretation', `해석 · ${SECTION_LABEL[i.section]}`, null, i.text, cand.facts.map((f) => f.text), { names: cand.names }));
  }
  return items;
}

export type ValidateEditsResult =
  | { ok: true; edits: Record<string, string | null>; warnings: Record<string, SentenceCode[]> }
  | { ok: false; code: EditErrorCode; path: string };

/** 들어온 편집을 검증한다. 하나라도 거부 사유가 있으면 전체를 거부한다 */
export function validateEdits(items: readonly DemandAnalysisItem[], incoming: Readonly<Record<string, unknown>>, facts: DemandAnalysisFacts, knownNames: readonly string[]): ValidateEditsResult {
  const byPath = new Map(items.map((i) => [i.path, i]));
  const out: Record<string, string | null> = {};
  const warnings: Record<string, SentenceCode[]> = {};
  for (const [path, value] of Object.entries(incoming)) {
    const item = byPath.get(path);
    if (!item) return { ok: false, code: 'unknown_path', path };
    if (value === null) {
      out[path] = null;
      continue;
    }
    if (typeof value !== 'string') return { ok: false, code: 'invalid_value', path };
    const text = value.trim();
    if (text === '') {
      out[path] = '';
      continue;
    }
    if (text === item.aiText) {
      out[path] = null;
      continue;
    }
    const problems = sentenceProblems(text, { kind: item.kind, stance: item.stance ?? undefined, names: itemNames(facts, item.path), factTexts: item.facts, knownNames });
    const hard = problems.find((p) => HARD_REJECT_CODES.includes(p));
    if (hard) return { ok: false, code: hard === 'policy' ? 'forbidden_char' : 'too_long', path };
    out[path] = text;
    if (problems.length > 0) warnings[path] = problems;
  }
  return { ok: true, edits: out, warnings };
}

/** 항목 경로가 가리키는 후보에서 언급해도 되는 이름 */
export function itemNames(facts: DemandAnalysisFacts, path: string): string[] {
  const t = /^tech\.(\d+)\./.exec(path);
  if (t) return facts.tech[Number(t[1])]?.names ?? [];
  const i = /^interp\.(quarter|industry)$/.exec(path);
  if (i) return facts.interpretations.find((c) => c.section === i[1])?.names ?? [];
  return [];
}

export function mergeEdits(current: Readonly<Record<string, string>>, incoming: Readonly<Record<string, string | null>>): Record<string, string> {
  const next: Record<string, string> = { ...current };
  for (const [path, v] of Object.entries(incoming)) {
    if (v === null) delete next[path];
    else next[path] = v;
  }
  return next;
}

export function makeHistoryEntry(args: { at: Date; by: string | null; action: DemandEditAction; paths: string[] }): DemandEditHistoryEntry {
  return { at: args.at.toISOString(), by: args.by, action: args.action, paths: args.paths };
}

export function appendHistory(history: readonly DemandEditHistoryEntry[], entry: DemandEditHistoryEntry): DemandEditHistoryEntry[] {
  const next = [...history, entry];
  return next.length > EDIT_HISTORY_MAX ? next.slice(next.length - EDIT_HISTORY_MAX) : next;
}

export interface PublishViolation {
  path: string;
  code: SentenceCode;
}

/** 발행 전 재검증: 숨기지 않은 모든 항목의 효과 문장이 가드를 통과해야 한다 */
export function publishViolations(items: readonly DemandAnalysisItem[]): PublishViolation[] {
  const out: PublishViolation[] = [];
  for (const i of items) {
    if (!i.effectiveText.trim()) continue; // 숨긴 항목
    if (i.warnings.length > 0) out.push({ path: i.path, code: i.warnings[0] as SentenceCode });
  }
  return out;
}

/** 화면에 싣는 분석: 숨긴 항목은 제외한다. 문장이 숨겨진 기술 카드는 통째로 뺀다 */
export function buildPublishedAnalysis(facts: DemandAnalysisFacts, items: readonly DemandAnalysisItem[], meta: { publishedAt: string }): PublishedAnalysis {
  const text = (path: string) => items.find((i) => i.path === path)?.effectiveText.trim() ?? '';
  const tech: PublishedAnalysis['tech'] = [];
  facts.tech.forEach((cand, n) => {
    const t = text(`tech.${n}.text`);
    if (!t) return;
    const why = text(`tech.${n}.why`);
    tech.push({ key: cand.key, stance: cand.stance, text: t, why: why || null });
  });
  const interp: PublishedAnalysis['interp'] = [];
  for (const cand of facts.interpretations) {
    const t = text(`interp.${cand.section}`);
    if (t) interp.push({ section: cand.section, basisKey: cand.basisKey, text: t });
  }
  return { publishedAt: meta.publishedAt, months: facts.months, tech, interp };
}

export const editedCount = (edits: Readonly<Record<string, string>>): number => Object.keys(edits).length;
