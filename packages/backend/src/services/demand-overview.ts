/**
 * 폼팩터별 수요 응답 조립 — 순수 함수 (집계 + 눈에 띄는 흐름 + 마지막 실행 요약).
 * 조회 API 와 ARGOS_I 내보내기 영역이 같은 함수를 쓴다. 기준 시각은 인자로 받는다.
 */

import type { DemandLastRunBrief, DemandMonths, DemandOverview } from '../types/demand-signals.js';
import { aggregateDemand, type AggSignal } from './demand-aggregate.js';
import { buildFindings } from './demand-findings.js';

/** data_migrations `demand-signals:last` 요약에서 화면에 보여 줄 값만 고른다 */
export function toLastRunBrief(summary: Record<string, unknown> | null | undefined): DemandLastRunBrief | null {
  if (!summary || typeof summary.ranAt !== 'string') return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return { ranAt: summary.ranAt, scanned: n(summary.scanned), extracted: n(summary.extracted), autoAccepted: n(summary.autoAccepted), pending: n(summary.pending) };
}

/** 공개 대상 사례 전체 → GET /api/demand/overview 응답 */
export function buildDemandOverview(all: readonly AggSignal[], opts: { months: DemandMonths; now: Date; lastRun: DemandLastRunBrief | null }): DemandOverview {
  return {
    generatedAt: opts.now.toISOString(),
    ...aggregateDemand(all, opts),
    findings: buildFindings(all, opts),
    lastRun: opts.lastRun,
  };
}
