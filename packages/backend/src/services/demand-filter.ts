/**
 * 숫자 클릭 조건(DemandFilter)을 사례 배열에 적용하는 한 함수 (순수).
 * 리포트의 모든 숫자(DemandJump.count)와 GET /api/demand/signals 의 신규 조건이 이 함수를 같이 써서,
 * 숫자와 목록의 건수가 어긋나지 않는다.
 *
 * 값이 있는 키는 모두 AND, 배열 안은 OR. 기간은 사례 날짜(event_date) 기준이고 ids 가 있으면 기간을 걸지 않는다.
 */

import type { DemandFilter } from '../types/demand-report.js';
import { FORM_FACTOR_IDS, INDUSTRY_IDS, REGION_IDS, SIGNAL_TYPE_IDS, TASK_IDS } from '../types/demand-taxonomy.js';
import { isDisclosedUnitsCase, isNewCase, vendorKeyOf, type NewCaseContext, type ReportSignal } from './demand-report-defs.js';
import { normName, quarterOfYmd } from './demand-shared.js';

export interface FilterPeriod {
  periodStart: string;
  periodEnd: string;
}

export interface FilterContext {
  /** 기간. null 이면 기간을 걸지 않는다 (months=all) */
  period: FilterPeriod | null;
  newCases: NewCaseContext;
  /** 로봇·공급사·고객 부분 일치 (기존 q) */
  q?: string;
}

export const FILTER_MAX_VALUES = 8;
export const FILTER_MAX_IDS = 20;
export const FILTER_MAX_QUARTERS = 8;

const has = <T>(arr: readonly T[] | undefined): arr is readonly T[] => Array.isArray(arr) && arr.length > 0;

/**
 * ids 가 있으면 기간을 걸지 않는다.
 * fullQuarters 가 quarter 와 함께 오면 시작 제한만 풀고 끝(오늘)은 유지한다 — 방향 계산의 `eventDate <= periodEnd` 와 같다.
 */
export function periodForFilter(filter: DemandFilter, period: FilterPeriod | null): FilterPeriod | null {
  if (has(filter.ids)) return null;
  if (period && filter.fullQuarters === true && has(filter.quarter)) return { periodStart: '0000-01-01', periodEnd: period.periodEnd };
  return period;
}

export function matchesFilter(s: ReportSignal, f: DemandFilter, ctx: FilterContext): boolean {
  if (ctx.period && (s.eventDate < ctx.period.periodStart || s.eventDate > ctx.period.periodEnd)) return false;
  if (has(f.ids) && !f.ids.includes(s.id)) return false;
  if (has(f.formFactor) && !f.formFactor.includes(s.formFactor)) return false;
  if (has(f.industry) && !f.industry.includes(s.industry)) return false;
  if (has(f.task) && !f.task.includes(s.task)) return false;
  if (has(f.signalType) && !f.signalType.includes(s.signalType)) return false;
  if (has(f.region) && !f.region.includes(s.region)) return false;
  if (has(f.quarter) && !f.quarter.includes(quarterOfYmd(s.eventDate))) return false;
  if (typeof f.vendor === 'string' && f.vendor !== '') {
    const want = normName(f.vendor);
    if (!want || vendorKeyOf(s) !== want) return false;
  }
  if (f.isNew === true && !isNewCase(s, ctx.newCases)) return false;
  if (f.unitsDisclosed === true && !isDisclosedUnitsCase(s)) return false;
  if (ctx.q) {
    const q = ctx.q.toLowerCase();
    const hit = [s.robotName, s.vendorName, s.customerName].some((v) => typeof v === 'string' && v.toLowerCase().includes(q));
    if (!hit) return false;
  }
  return true;
}

export function applyFilter(signals: readonly ReportSignal[], f: DemandFilter, ctx: FilterContext): ReportSignal[] {
  return signals.filter((s) => matchesFilter(s, f, ctx));
}

/** 목록 정렬: 사례 날짜 최신순 → 처음 수집된 시각 최신순 → id */
export function sortForList(signals: readonly ReportSignal[]): ReportSignal[] {
  return [...signals].sort((a, b) => (a.eventDate < b.eventDate ? 1 : a.eventDate > b.eventDate ? -1 : 0) || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** 필터가 비어 있는가 (키가 없거나 값이 비어 있음) */
export function isEmptyFilter(f: DemandFilter): boolean {
  return !(has(f.formFactor) || has(f.industry) || has(f.task) || has(f.signalType) || has(f.region) || has(f.quarter) || has(f.ids) || (typeof f.vendor === 'string' && f.vendor !== '') || f.isNew === true || f.unitsDisclosed === true || f.fullQuarters === true);
}

// ── 쿼리 문자열 → 필터 ────────────────────────────────────────────

type RawQuery = Record<string, unknown>;

const QUARTER_RE = /^\d{4}-Q[1-4]$/;

function csv(raw: unknown): string[] | null {
  if (raw === undefined || raw === '') return [];
  if (typeof raw !== 'string') return null;
  const parts = raw.split(',').map((x) => x.trim()).filter((x) => x !== '');
  return [...new Set(parts)];
}

function enumList<T extends string>(raw: unknown, allowed: readonly T[]): T[] | null {
  const list = csv(raw);
  if (list === null || list.length > FILTER_MAX_VALUES) return null;
  if (!list.every((v) => (allowed as readonly string[]).includes(v))) return null;
  return list as T[];
}

/** 'true' 만 허용. 없으면 undefined, 그 밖의 값은 null(잘못된 값) */
function onlyTrue(raw: unknown): true | undefined | null {
  if (raw === undefined || raw === '') return undefined;
  return raw === 'true' ? true : null;
}

export interface ParsedFilterQuery {
  filter: DemandFilter;
  /** 새 조건(공급사, 신규, 대수 공개, 분기, 다중 값)이 있어 메모리 경로가 필요한가 */
  needsMemoryPath: boolean;
}

/**
 * /signals 의 필터 쿼리를 DemandFilter 로 바꾼다. 잘못된 값이 있으면 null.
 * 공급사 이름은 cleanInput 을 거친 값을 넘겨 받는다 (라우트가 정리).
 */
export function parseFilterQuery(q: RawQuery, vendor: string | null, ids: string[] | undefined): ParsedFilterQuery | null {
  const formFactor = enumList(q.formFactor, FORM_FACTOR_IDS);
  const industry = enumList(q.industry, INDUSTRY_IDS);
  const task = enumList(q.task, TASK_IDS);
  const signalType = enumList(q.signalType, SIGNAL_TYPE_IDS);
  const region = enumList(q.region, REGION_IDS);
  if (!formFactor || !industry || !task || !signalType || !region) return null;
  const quarterRaw = csv(q.quarter);
  if (quarterRaw === null || quarterRaw.length > FILTER_MAX_QUARTERS || !quarterRaw.every((x) => QUARTER_RE.test(x))) return null;
  const isNew = onlyTrue(q.isNew);
  const unitsDisclosed = onlyTrue(q.unitsDisclosed);
  const fullQuarters = onlyTrue(q.fullQuarters);
  if (isNew === null || unitsDisclosed === null || fullQuarters === null) return null;
  if (q.vendor !== undefined && q.vendor !== '' && typeof q.vendor !== 'string') return null;

  const filter: DemandFilter = {};
  if (formFactor.length) filter.formFactor = formFactor;
  if (industry.length) filter.industry = industry;
  if (task.length) filter.task = task;
  if (signalType.length) filter.signalType = signalType;
  if (region.length) filter.region = region;
  if (quarterRaw.length) filter.quarter = quarterRaw;
  if (vendor) filter.vendor = vendor;
  if (isNew) filter.isNew = true;
  if (unitsDisclosed) filter.unitsDisclosed = true;
  if (fullQuarters) filter.fullQuarters = true;
  if (ids && ids.length) filter.ids = ids;
  const multi = [formFactor, industry, task, signalType, region].some((a) => a.length > 1);
  return { filter, needsMemoryPath: multi || quarterRaw.length > 0 || !!vendor || isNew === true || unitsDisclosed === true || fullQuarters === true };
}
