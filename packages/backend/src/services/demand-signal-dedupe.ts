/**
 * 수요 사례 중복 키와 병합 — 순수 함수 (DB·LLM 접근 없음).
 *
 * 키: `norm(공급사 || 로봇) | norm(고객 || '-') | 단계 | 산업 | YYYY-MM(사례 날짜)`
 * 같은 사건을 다룬 다른 자료는 새 행을 만들지 않고 기존 행의 extra_sources 에 붙인다 (같은 URL 은 무시, 최대 10개).
 * 기존 행에 비어 있던 대수·고객은 새 자료가 근거와 함께 주면 채운다 (이미 있는 값은 덮어쓰지 않는다).
 * 반려(rejected)된 행은 건드리지 않는다 — 같은 키가 다시 나와도 되살리지 않는다.
 */

import type { SignalTypeId, IndustryId, UnitsKindId } from '../types/demand-taxonomy.js';
import { normName } from './demand-shared.js';

export const MAX_EXTRA_SOURCES = 10;
export const DEDUPE_KEY_MAX = 300;
const NO_CUSTOMER = '-';
const PART_MAX = 100;

export interface DedupeKeyInput {
  vendorName: string | null;
  robotName: string | null;
  customerName: string | null;
  signalType: SignalTypeId;
  industry: IndustryId;
  /** YYYY-MM-DD */
  eventDate: string;
}

export interface DedupeKeyParts {
  subject: string;
  customer: string;
  signalType: string;
  industry: string;
  month: string;
}

const clip = (s: string) => Array.from(s).slice(0, PART_MAX).join('');

export function dedupeKeyParts(input: DedupeKeyInput): DedupeKeyParts {
  return {
    subject: clip(normName(input.vendorName) || normName(input.robotName)),
    customer: clip(normName(input.customerName)) || NO_CUSTOMER,
    signalType: input.signalType,
    industry: input.industry,
    month: input.eventDate.slice(0, 7),
  };
}

export function joinDedupeKey(p: DedupeKeyParts): string {
  return [p.subject, p.customer, p.signalType, p.industry, p.month].join('|').slice(0, DEDUPE_KEY_MAX);
}

export function buildDedupeKey(input: DedupeKeyInput): string {
  return joinDedupeKey(dedupeKeyParts(input));
}

/** 고객만 다른 같은 사건을 찾는 LIKE 패턴. 단계·산업 id 의 `_` 는 와일드카드가 되지 않게 이스케이프한다 */
export function dedupeKeyLikePattern(p: DedupeKeyParts): string {
  const esc = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);
  return [esc(p.subject), '%', esc(p.signalType), esc(p.industry), esc(p.month)].join('|');
}

export interface ExtraSource {
  url: string;
  title: string;
  publishedAt: string | null;
  articleId: string | null;
}

export interface ExistingSignal {
  id: string;
  dedupeKey: string;
  reviewState: string;
  sourceUrl: string;
  extraSources: ExtraSource[];
  units: number | null;
  unitsKind: string | null;
  customerName: string | null;
  /** 요약 문장을 다시 만들 때 쓰는 기존 값 (없으면 요약은 그대로 둔다) */
  signalType?: string;
  vendorName?: string | null;
  robotName?: string | null;
  industry?: string;
  task?: string;
}

export type MergeTarget =
  | { action: 'insert' }
  /** 같은 키가 반려된 채로 있다 — 아무것도 하지 않는다 */
  | { action: 'ignore_rejected'; existing: ExistingSignal }
  | { action: 'merge'; existing: ExistingSignal; fillCustomer: boolean };

/**
 * 새 사례를 어디에 붙일지 고른다. candidates 는 같은 공급사·단계·산업·월의 기존 행(고객은 다를 수 있다).
 *  1. 키가 정확히 같은 행 → 병합 (반려된 행이면 무시)
 *  2. 새 사례에 고객이 있고, 고객이 비어 있는 기존 행이 있으면 → 그 행에 병합하고 고객을 채운다
 *  3. 새 사례에 고객이 없고, 고객이 적힌 기존 행이 정확히 하나면 → 그 행에 병합
 *  4. 그 밖에는 새 행
 * 2·3 에서 반려된 행은 후보로 보지 않는다.
 */
export function chooseMergeTarget(parts: DedupeKeyParts, candidates: readonly ExistingSignal[]): MergeTarget {
  const key = joinDedupeKey(parts);
  const exact = candidates.find((c) => c.dedupeKey === key);
  if (exact) return exact.reviewState === 'rejected' ? { action: 'ignore_rejected', existing: exact } : { action: 'merge', existing: exact, fillCustomer: false };
  const live = candidates.filter((c) => c.reviewState !== 'rejected');
  if (parts.customer !== NO_CUSTOMER) {
    const blankKey = joinDedupeKey({ ...parts, customer: NO_CUSTOMER });
    const blank = live.find((c) => c.dedupeKey === blankKey);
    if (blank) return { action: 'merge', existing: blank, fillCustomer: true };
    return { action: 'insert' };
  }
  const prefix = `${parts.subject}|`;
  const suffix = `|${parts.signalType}|${parts.industry}|${parts.month}`;
  const sameEvent = live.filter((c) => c.dedupeKey.startsWith(prefix) && c.dedupeKey.endsWith(suffix));
  if (sameEvent.length === 1) return { action: 'merge', existing: sameEvent[0]!, fillCustomer: false };
  return { action: 'insert' };
}

export interface IncomingForMerge {
  source: ExtraSource;
  units: number | null;
  unitsKind: UnitsKindId | null;
  customerName: string | null;
  /** fillCustomer 일 때 새로 쓸 키 */
  dedupeKey: string;
}

export interface MergePatch {
  extraSources?: ExtraSource[];
  units?: number;
  unitsKind?: UnitsKindId | null;
  customerName?: string;
  dedupeKey?: string;
  /** 대수·고객이 채워져 다시 조립한 요약 문장 (호출자가 붙인다) */
  summaryKo?: string;
}

const sameUrl = (a: string, b: string) => a.trim().replace(/\/+$/, '') === b.trim().replace(/\/+$/, '');

/** 기존 행에 적용할 변경. 바뀌는 것이 없으면 null */
export function buildMergePatch(existing: ExistingSignal, incoming: IncomingForMerge, opts: { fillCustomer: boolean }): MergePatch | null {
  if (existing.reviewState === 'rejected') return null;
  const patch: MergePatch = {};
  const known = [existing.sourceUrl, ...existing.extraSources.map((s) => s.url)];
  if (!known.some((u) => sameUrl(u, incoming.source.url)) && existing.extraSources.length < MAX_EXTRA_SOURCES) {
    patch.extraSources = [...existing.extraSources, incoming.source];
  }
  if (existing.units === null && incoming.units !== null) {
    patch.units = incoming.units;
    patch.unitsKind = incoming.unitsKind;
  }
  if (opts.fillCustomer && existing.customerName === null && incoming.customerName !== null) {
    patch.customerName = incoming.customerName;
    patch.dedupeKey = incoming.dedupeKey;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}
