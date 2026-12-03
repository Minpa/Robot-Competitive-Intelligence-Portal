/**
 * 기존 적용 사례(application_cases) → 수요 사례 변환 — 순수 함수.
 *
 * 영상 주소가 https 인 행만 옮긴다 (출처 없는 사례는 만들지 않는다). 이미 관리자가 승인한 자료이므로 approved 로 넣고,
 * 근거 등급은 C(그 밖의 공개 자료), 중복 키는 `appcase:<id>` 로 고정해 매 실행에서 같은 행이 다시 생기지 않는다.
 * 환경·작업 분류는 수요 분류 체계의 가까운 값으로 옮긴다 (공장은 어느 산업인지 알 수 없으므로 other).
 */

import type { FormFactorId, IndustryId, RegionId, SignalTypeId, TaskId } from '../types/demand-taxonomy.js';
import { formFactorFromLocomotion } from './demand-form-factor.js';
import { isValidYmd, ymdKst } from './demand-shared.js';
import { buildSummaryKo } from './demand-signal-summary.js';
import type { AppCaseForSync, NewDemandSignal } from './demand-signal-store.js';

export const APP_CASE_STATUS_TO_SIGNAL: Readonly<Record<string, SignalTypeId>> = {
  concept: 'announcement',
  pilot: 'pilot',
  production: 'deployment',
};

export const APP_CASE_ENVIRONMENT_TO_INDUSTRY: Readonly<Record<string, IndustryId>> = {
  factory: 'other',
  warehouse: 'logistics',
  retail: 'retail',
  healthcare: 'healthcare',
  hospitality: 'hospitality',
  home: 'home',
  research_lab: 'research',
  other: 'other',
};

export const APP_CASE_TASK_TO_TASK: Readonly<Record<string, TaskId>> = {
  assembly: 'assembly_general',
  picking: 'bin_picking',
  packing: 'packing',
  inspection: 'visual_inspection',
  delivery: 'delivery',
  cleaning: 'cleaning',
  assistance: 'customer_service',
  other: 'other',
};

const ROBOT_REGION_TO_REGION: Readonly<Record<string, RegionId>> = {
  north_america: 'us',
  europe: 'europe',
  china: 'china',
  japan: 'japan',
  korea: 'korea',
  other: 'other',
};

export const appCaseDedupeKey = (id: string) => `appcase:${id}`;

/** url 은 호출자가 https 검증을 마친 값 */
export function mapAppCaseToSignal(c: AppCaseForSync, url: string): NewDemandSignal {
  const signalType = APP_CASE_STATUS_TO_SIGNAL[c.deploymentStatus ?? ''] ?? 'announcement';
  const industry = APP_CASE_ENVIRONMENT_TO_INDUSTRY[c.environmentType ?? ''] ?? 'other';
  const task = APP_CASE_TASK_TO_TASK[c.taskType ?? ''] ?? 'other';
  const formFactor: FormFactorId = formFactorFromLocomotion(c.locomotionType, null) ?? 'other';
  const stated = isValidYmd(c.demoDate);
  const robotName = c.robotName?.trim() || null;
  const vendorName = c.companyName?.trim() || null;
  const title = (c.articleTitle ?? '').replace(/\s+/g, ' ').trim() || `${robotName ?? '로봇'} 적용 사례 영상`;
  return {
    signalType,
    formFactor,
    formFactorBasis: 'catalog',
    robotId: c.robotId,
    robotName,
    vendorCompanyId: c.companyId,
    vendorName,
    customerName: null,
    industry,
    task,
    region: ROBOT_REGION_TO_REGION[c.robotRegion ?? ''] ?? 'unknown',
    units: null,
    unitsKind: null,
    eventDate: stated ? (c.demoDate as string) : ymdKst(c.createdAt),
    eventDateBasis: stated ? 'stated' : 'published',
    summaryKo: buildSummaryKo({ signalType, vendorName, robotName, customerName: null, industry, task, units: null, unitsKind: null }),
    evidenceGrade: 'C',
    sourceArticleId: c.articleId,
    sourceUrl: url,
    sourceTitle: Array.from(title).slice(0, 500).join(''),
    sourcePublishedAt: c.articlePublishedAt ? new Date(c.articlePublishedAt) : null,
    extraSources: [],
    reviewState: 'approved',
    reviewReasons: [],
    origin: 'application_case',
    dedupeKey: appCaseDedupeKey(c.id),
  };
}
