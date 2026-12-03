/**
 * 수요 분석 문장 생성 설정 — 상수와 환경변수 해석 (순수, DB·네트워크 접근 없음).
 *
 *  - DEMAND_ANALYSIS_MODEL               분석 문장 모델 (없으면 DEFAULT_EXTRACTION_MODEL)
 *  - DEMAND_ANALYSIS_REQUIRE_REVIEW      false 면 가드를 모두 통과한 초안을 자동 발행 (기본 true)
 *  - DEMAND_ANALYSIS_MONTHS              문장을 만들 기간 (6|12|24, 기본 12)
 *  - DEMAND_ANALYSIS_MAX_AGE_DAYS        발행본의 화면 노출 한도 (기본 45, 1~365)
 *  - DEMAND_ANALYSIS_MAX_RUNS_PER_DAY    LLM 호출 일일 한도 (기본 2, 1~10)
 *  - CRON_DEMAND_ANALYSIS                스케줄 (기본 매일 06:15 KST)
 *  - DISABLE_DEMAND_ANALYSIS=true        킬 스위치
 */

import type { DemandMonths } from '../types/demand-report.js';
import { DEFAULT_EXTRACTION_MODEL } from './llm-default-models.js';

type Env = Record<string, string | undefined>;

export const DEMAND_ANALYSIS_TASK_NAME = 'demand-analysis';
export const DEMAND_ANALYSIS_TASK_LABEL = '수요 분석 문장 생성';
/** 매일 06:15 KST — 수요 사례 추출(05:50) 뒤, 커버리지 스냅샷(06:30) 앞 */
export const DEFAULT_DEMAND_ANALYSIS_CRON = '15 6 * * *';
/** data_migrations 키: 마지막 실행 요약 */
export const DEMAND_ANALYSIS_LAST_RUN_KEY = 'demand-analysis:last';
export const DEMAND_ANALYSIS_MAX_AGE_DAYS_DEFAULT = 45;
export const DEMAND_ANALYSIS_MAX_RUNS_DEFAULT = 2;

function intEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = parseInt(raw ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function resolveDemandAnalysisCron(env: Env = process.env): string {
  return env.CRON_DEMAND_ANALYSIS?.trim() || DEFAULT_DEMAND_ANALYSIS_CRON;
}

export function isDemandAnalysisDisabled(env: Env = process.env): boolean {
  return (env.DISABLE_DEMAND_ANALYSIS ?? '').trim().toLowerCase() === 'true';
}

export function resolveAnalysisModel(env: Env = process.env): string {
  return env.DEMAND_ANALYSIS_MODEL?.trim() || DEFAULT_EXTRACTION_MODEL;
}

/** 기본 true. 'false' 일 때만 자동 발행 */
export function isAnalysisReviewRequired(env: Env = process.env): boolean {
  return (env.DEMAND_ANALYSIS_REQUIRE_REVIEW ?? '').trim().toLowerCase() !== 'false';
}

export function resolveAnalysisMonths(env: Env = process.env): DemandMonths {
  const n = parseInt(env.DEMAND_ANALYSIS_MONTHS ?? '', 10);
  return n === 6 || n === 12 || n === 24 ? n : 12;
}

export function resolveAnalysisMaxAgeDays(env: Env = process.env): number {
  return intEnv(env.DEMAND_ANALYSIS_MAX_AGE_DAYS, DEMAND_ANALYSIS_MAX_AGE_DAYS_DEFAULT, 1, 365);
}

export function resolveAnalysisMaxRunsPerDay(env: Env = process.env): number {
  return intEnv(env.DEMAND_ANALYSIS_MAX_RUNS_PER_DAY, DEMAND_ANALYSIS_MAX_RUNS_DEFAULT, 1, 10);
}
