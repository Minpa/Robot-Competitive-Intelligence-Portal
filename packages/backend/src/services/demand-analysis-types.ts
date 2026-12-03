/**
 * 수요 분석 문장(AI 가 쓰고 관리자가 검토해 발행하는 기술 제안 문장과 해석)의 내부 형식 — 순수 타입과 상수.
 */

import type { DemandStanceId } from '../types/demand-report.js';

/** 발행된 분석에서 화면이 쓰는 부분 (항목별로 숨길 수 있어 text 가 빈 항목은 아예 없다) */
export interface PublishedAnalysis {
  publishedAt: string;
  months: 6 | 12 | 24;
  tech: { key: string; stance: DemandStanceId; text: string; why: string | null }[];
  interp: { section: 'quarter' | 'industry'; basisKey: string; text: string }[];
}

export const ANALYSIS_MAX_CHARS = { techText: 90, techWhy: 100, interpretation: 160 } as const;
export const ANALYSIS_TECH_MAX = 2;
