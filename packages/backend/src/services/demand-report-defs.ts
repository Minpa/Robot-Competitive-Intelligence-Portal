/**
 * 수요 리포트의 공통 정의 — 한 곳에서 정의하고 테스트한다 (순수).
 *
 *  - 단계 묶음: 실증(pilot), 현장 사용(deployment, order), 기준(실증 + 현장 사용)
 *  - 공개 대수 사례, 공식 발표, 신규(최근 30일 안에 처음 수집), 공급사 키
 */

import { DEMAND_RULES, SIGNAL_TYPES, type EvidenceGradeId, type RegionId, type SignalTypeId } from '../types/demand-taxonomy.js';
import type { AggSignal } from './demand-aggregate.js';
import { normName } from './demand-shared.js';

export const STAGE_PILOT: readonly SignalTypeId[] = ['pilot'];
export const STAGE_FIELD: readonly SignalTypeId[] = (['pilot', 'deployment', 'order'] as const).filter((t) => SIGNAL_TYPES[t].countsAsField);
export const STAGE_BASE: readonly SignalTypeId[] = ['pilot', 'deployment', 'order'];

export const DAY_MS = 86_400_000;

/** 리포트와 목록이 함께 쓰는 사례 한 건 (집계용 필드 + 목록 카드용 필드) */
export interface ReportSignal extends AggSignal {
  region: RegionId;
  eventDateBasis: 'stated' | 'published';
  evidenceGrade: EvidenceGradeId;
  summaryKo: string;
  sourceUrl: string;
  sourceTitle: string;
  /** 처음 수집된 시각 (ISO) */
  createdAt: string;
}

/** 공개 대수 사례: units>0 이고 배치 또는 계약으로 밝힌 대수 */
export function isDisclosedUnitsCase(s: Pick<AggSignal, 'units' | 'unitsKind'>): boolean {
  return typeof s.units === 'number' && s.units > 0 && (s.unitsKind === 'deployed' || s.unitsKind === 'ordered');
}

/** 당사자 공식 발표 */
export const isOfficial = (s: Pick<ReportSignal, 'evidenceGrade'>): boolean => s.evidenceGrade === 'A';

/** 공급사 키: 공급사 이름, 없으면 로봇 이름 (정규화) */
export function vendorKeyOf(s: Pick<AggSignal, 'vendorName' | 'robotName'>): string | null {
  return normName(s.vendorName) || normName(s.robotName) || null;
}

/** 공급사 표시 이름 (같은 회사의 표기가 여럿이면 쓰는 쪽에서 가장 많이 쓰인 표기를 고른다) */
export const vendorLabelOf = (s: Pick<AggSignal, 'vendorName' | 'robotName'>): string | null => s.vendorName?.trim() || s.robotName?.trim() || null;

export interface NewCaseContext {
  /** 이 시각 이후에 처음 수집된 사례가 신규 */
  sinceMs: number;
  /** 시스템이 30일이 안 됐으면(가장 오래된 수집이 창 안) 신규 표시를 전부 끈다 */
  suppressed: boolean;
}

/** 공개 사례 전체의 가장 이른 수집 시각(ms)에서 신규 판단 문맥을 만든다. 사례가 없으면 suppressed */
export function newCaseContext(minCreatedAtMs: number | null, now: Date): NewCaseContext {
  const sinceMs = now.getTime() - DEMAND_RULES.newCaseWindowDays * DAY_MS;
  return { sinceMs, suppressed: minCreatedAtMs === null || minCreatedAtMs > sinceMs };
}

export function isNewCase(s: Pick<ReportSignal, 'createdAt'>, ctx: NewCaseContext): boolean {
  if (ctx.suppressed) return false;
  const t = Date.parse(s.createdAt);
  return Number.isFinite(t) && t >= ctx.sinceMs;
}

export function minCreatedAtMs(signals: readonly Pick<ReportSignal, 'createdAt'>[]): number | null {
  let min: number | null = null;
  for (const s of signals) {
    const t = Date.parse(s.createdAt);
    if (Number.isFinite(t) && (min === null || t < min)) min = t;
  }
  return min;
}
