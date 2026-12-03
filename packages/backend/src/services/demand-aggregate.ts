/**
 * 폼팩터별 수요 집계 — 순수 계산 (DB·LLM·시계 접근 없음, 기준 시각은 인자로 받는다).
 *
 * 입력은 공개 대상 사례 전체다. 건수·대수·고객·공급사·산업·작업·분기 추이는 사례 날짜가 최근 months 개월 안인 것만 센다.
 * 방향은 진행 중인 분기를 포함한 최근 2개 분기와 그 앞 2개 분기를 달력 분기로 비교한다
 * (기간이 6개월이어도 앞 2개 분기를 온전히 세기 위해 기간 밖의 사례도 본다).
 *
 * 기준값은 모두 DEMAND_RULES 에서 가져오고, 설명 문장에도 같은 값을 넣는다.
 */

import {
  DEMAND_RULES,
  FORM_FACTOR_IDS,
  INDUSTRY_IDS,
  MATURITY_LABEL_KO,
  DIRECTION_LABEL_KO,
  SIGNAL_TYPES,
  SIGNAL_TYPE_IDS,
  TASK_IDS,
  type DirectionId,
  type FormFactorId,
  type IndustryId,
  type MaturityLevelId,
  type SignalTypeId,
  type TaskId,
  type UnitsKindId,
} from '../types/demand-taxonomy.js';
import type { DemandFormFactorSummary, DemandIndustryCell, DemandMonths, DemandOverview } from '../types/demand-signals.js';
import { addMonthsYmd, formatPercent, normName, quarterOfYmd, quartersBetween, shiftQuarter, withParticle, ymdKst } from './demand-shared.js';

/** 집계에 쓰는 사례의 최소 형태 */
export interface AggSignal {
  id: string;
  signalType: SignalTypeId;
  formFactor: FormFactorId;
  vendorName: string | null;
  robotName: string | null;
  customerName: string | null;
  industry: IndustryId;
  task: TaskId;
  units: number | null;
  unitsKind: UnitsKindId | null;
  /** YYYY-MM-DD */
  eventDate: string;
  /** 본 자료 1 + 같은 사건을 다룬 다른 자료 수 */
  sourceCount: number;
}

export const TOP_N = 5;
const EPS = 1e-9;
const pct = (ratio: number) => Math.round(ratio * 100);

export function zeroByType(): Record<SignalTypeId, number> {
  return Object.fromEntries(SIGNAL_TYPE_IDS.map((t) => [t, 0])) as Record<SignalTypeId, number>;
}

export interface DemandPeriod {
  months: DemandMonths;
  periodStart: string;
  periodEnd: string;
  quarters: string[];
  currentQuarter: string;
  /** 방향 비교에 쓰는 분기 */
  recentQuarters: [string, string];
  previousQuarters: [string, string];
}

export function resolvePeriod(months: DemandMonths, now: Date): DemandPeriod {
  const periodEnd = ymdKst(now);
  const periodStart = addMonthsYmd(periodEnd, -months);
  const currentQuarter = quarterOfYmd(periodEnd);
  return {
    months,
    periodStart,
    periodEnd,
    quarters: quartersBetween(periodStart, periodEnd),
    currentQuarter,
    recentQuarters: [shiftQuarter(currentQuarter, -1), currentQuarter],
    previousQuarters: [shiftQuarter(currentQuarter, -3), shiftQuarter(currentQuarter, -2)],
  };
}

export const inPeriod = (s: Pick<AggSignal, 'eventDate'>, p: Pick<DemandPeriod, 'periodStart' | 'periodEnd'>) =>
  s.eventDate >= p.periodStart && s.eventDate <= p.periodEnd;

// ── 성숙도 ────────────────────────────────────────────────────────

export function computeMaturity(byType: Readonly<Record<SignalTypeId, number>>): DemandFormFactorSummary['maturity'] {
  let baseCount = 0;
  let fieldCount = 0;
  for (const t of SIGNAL_TYPE_IDS) {
    if (SIGNAL_TYPES[t].countsInMaturity) baseCount += byType[t];
    if (SIGNAL_TYPES[t].countsAsField) fieldCount += byType[t];
  }
  const share = baseCount > 0 ? fieldCount / baseCount : null;
  const early = pct(DEMAND_RULES.maturityEarlyBelow);
  const commercial = pct(DEMAND_RULES.maturityCommercialFrom);
  let level: MaturityLevelId;
  let explainKo: string;
  if (baseCount < DEMAND_RULES.maturityMinBase || share === null) {
    level = 'insufficient';
    explainKo = `실증과 현장 사용을 합친 사례가 ${baseCount}건입니다. ${DEMAND_RULES.maturityMinBase}건 이상 모여야 단계를 가늠할 수 있어 ${MATURITY_LABEL_KO.insufficient}로 둡니다.`;
  } else {
    // 표시값은 내림한다 — 29.6% 가 "30%" 로 보이면 "30% 미만" 이라는 기준 문장과 어긋난다
    const head = `실증과 현장 사용을 합친 ${baseCount}건 중 현장 사용이 ${fieldCount}건으로 ${formatPercent(fieldCount, baseCount)}입니다.`;
    if (share + EPS < DEMAND_RULES.maturityEarlyBelow) {
      level = 'early';
      explainKo = `${head} ${early}% 미만이면 ${MATURITY_LABEL_KO.early}로 봅니다.`;
    } else if (share + EPS >= DEMAND_RULES.maturityCommercialFrom) {
      level = 'commercial';
      explainKo = `${head} ${commercial}% 이상이면 ${MATURITY_LABEL_KO.commercial}로 봅니다.`;
    } else {
      level = 'transition';
      explainKo = `${head} ${early}% 이상 ${commercial}% 미만이면 ${MATURITY_LABEL_KO.transition}으로 봅니다.`;
    }
  }
  return { level, fieldCount, baseCount, fieldShare: share === null ? null : Math.round(share * 10_000) / 10_000, explainKo };
}

// ── 방향 ──────────────────────────────────────────────────────────

export function computeDirection(recent: number, previous: number, period: Pick<DemandPeriod, 'recentQuarters' | 'previousQuarters'>): DemandFormFactorSummary['direction'] {
  const ratioPct = pct(DEMAND_RULES.directionChangeRatio);
  const recentQ = period.recentQuarters.join(', ');
  const previousQ = period.previousQuarters.join(', ');
  const unfinished = '이번 분기는 아직 끝나지 않았습니다.';
  let label: DirectionId;
  let explainKo: string;
  if (recent + previous < DEMAND_RULES.directionMinBase) {
    label = 'insufficient';
    explainKo = `최근 2개 분기(${recentQ})와 그 앞 2개 분기(${previousQ})를 합친 사례가 ${recent + previous}건입니다. ${DEMAND_RULES.directionMinBase}건 이상 모여야 방향을 가늠할 수 있어 ${DIRECTION_LABEL_KO.insufficient}로 둡니다. ${unfinished}`;
  } else {
    const change = (recent - previous) / Math.max(previous, 1);
    const head = `최근 2개 분기(${recentQ})에 ${recent}건, 그 앞 2개 분기(${previousQ})에 ${previous}건입니다.`;
    if (change + EPS >= DEMAND_RULES.directionChangeRatio) {
      label = 'rising';
      explainKo = `${head} 최근이 ${ratioPct}% 이상 많으면 ${withParticle(DIRECTION_LABEL_KO.rising, '으로/로')} 봅니다. ${unfinished}`;
    } else if (change - EPS <= -DEMAND_RULES.directionChangeRatio) {
      label = 'falling';
      explainKo = `${head} 최근이 ${ratioPct}% 이상 적으면 ${withParticle(DIRECTION_LABEL_KO.falling, '으로/로')} 봅니다. ${unfinished}`;
    } else {
      label = 'steady';
      explainKo = `${head} 차이가 ${ratioPct}% 미만이면 ${withParticle(DIRECTION_LABEL_KO.steady, '으로/로')} 봅니다. ${unfinished}`;
    }
  }
  return { label, recent, previous, explainKo };
}

// ── 묶음별 집계 ───────────────────────────────────────────────────

/** 공급사와 같은 회사가 아닌 고객의 비교 키 (자사 현장은 고객으로 세지 않는다) */
export function customerKey(s: Pick<AggSignal, 'customerName' | 'vendorName'>): string | null {
  const c = normName(s.customerName);
  if (!c || c === normName(s.vendorName)) return null;
  return c;
}

const vendorKey = (s: Pick<AggSignal, 'vendorName'>): string | null => normName(s.vendorName) || null;

/** 공개 대수: 배치·계약으로 밝힌 대수만 더한다 */
export function disclosedUnitsOf(signals: readonly AggSignal[]): number {
  let sum = 0;
  for (const s of signals) {
    if (typeof s.units === 'number' && s.units > 0 && (s.unitsKind === 'deployed' || s.unitsKind === 'ordered')) sum += s.units;
  }
  return sum;
}

function countByType(signals: readonly AggSignal[]): Record<SignalTypeId, number> {
  const out = zeroByType();
  for (const s of signals) out[s.signalType] += 1;
  return out;
}

/** id 별 건수 상위 n 개. 건수 많은 순 → 분류 체계 순서, other 는 맨 뒤 */
function topIds<T extends string>(values: readonly T[], order: readonly T[], n: number): { id: T; signals: number }[] {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const rank = (id: T) => (id === ('other' as T) ? 1 : 0);
  return [...counts.entries()]
    .map(([id, signals]) => ({ id, signals }))
    .sort((a, b) => rank(a.id) - rank(b.id) || b.signals - a.signals || order.indexOf(a.id) - order.indexOf(b.id))
    .slice(0, n);
}

/** 이름별 건수 상위 n 개. 같은 회사의 표기가 여럿이면 가장 많이 쓰인 표기를 쓴다 */
function topNames(pairs: ReadonlyArray<{ key: string | null; name: string | null }>, n: number): { name: string; signals: number }[] {
  const groups = new Map<string, { signals: number; spellings: Map<string, number> }>();
  for (const { key, name } of pairs) {
    if (!key || !name) continue;
    const g = groups.get(key) ?? { signals: 0, spellings: new Map<string, number>() };
    g.signals += 1;
    const label = name.replace(/\s+/g, ' ').trim();
    g.spellings.set(label, (g.spellings.get(label) ?? 0) + 1);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => {
      const name = [...g.spellings.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))[0]![0];
      return { key, name, signals: g.signals };
    })
    .sort((a, b) => b.signals - a.signals || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .slice(0, n)
    .map(({ name, signals }) => ({ name, signals }));
}

const distinct = (keys: ReadonlyArray<string | null>) => new Set(keys.filter((k): k is string => !!k)).size;

export function summarizeFormFactor(id: FormFactorId, all: readonly AggSignal[], period: DemandPeriod): DemandFormFactorSummary {
  const mine = all.filter((s) => s.formFactor === id);
  const current = mine.filter((s) => inPeriod(s, period));
  const byType = countByType(current);
  const inQuarters = (qs: readonly string[]) => mine.filter((s) => qs.includes(quarterOfYmd(s.eventDate)) && s.eventDate <= period.periodEnd).length;
  return {
    id,
    signals: current.length,
    byType,
    disclosedUnits: disclosedUnitsOf(current),
    customers: distinct(current.map(customerKey)),
    vendors: distinct(current.map(vendorKey)),
    maturity: computeMaturity(byType),
    direction: computeDirection(inQuarters(period.recentQuarters), inQuarters(period.previousQuarters), period),
    series: period.quarters.map((quarter) => {
      const inQ = current.filter((s) => quarterOfYmd(s.eventDate) === quarter);
      return { quarter, total: inQ.length, byType: countByType(inQ) };
    }),
    topIndustries: topIds(current.map((s) => s.industry), INDUSTRY_IDS, TOP_N),
    topTasks: topIds(current.map((s) => s.task), TASK_IDS, TOP_N),
    topVendors: topNames(current.map((s) => ({ key: vendorKey(s), name: s.vendorName })), TOP_N),
    topCustomers: topNames(current.map((s) => ({ key: customerKey(s), name: s.customerName })), TOP_N),
  };
}

export function buildIndustryMatrix(current: readonly AggSignal[]): DemandIndustryCell[] {
  const cells = new Map<string, DemandIndustryCell>();
  for (const s of current) {
    const key = `${s.formFactor}|${s.industry}`;
    const cell = cells.get(key) ?? { formFactor: s.formFactor, industry: s.industry, signals: 0, pilot: 0, field: 0, latestDate: s.eventDate };
    cell.signals += 1;
    if (s.signalType === 'pilot') cell.pilot += 1;
    if (SIGNAL_TYPES[s.signalType].countsAsField) cell.field += 1;
    if (s.eventDate > cell.latestDate) cell.latestDate = s.eventDate;
    cells.set(key, cell);
  }
  return [...cells.values()].sort(
    (a, b) =>
      FORM_FACTOR_IDS.indexOf(a.formFactor) - FORM_FACTOR_IDS.indexOf(b.formFactor) ||
      b.signals - a.signals ||
      INDUSTRY_IDS.indexOf(a.industry) - INDUSTRY_IDS.indexOf(b.industry),
  );
}

export type DemandAggregate = Pick<
  DemandOverview,
  'months' | 'periodStart' | 'periodEnd' | 'empty' | 'totals' | 'quarters' | 'currentQuarter' | 'formFactors' | 'industryMatrix'
>;

/** 공개 대상 사례 전체 → 기간 집계 (흐름·실행 요약·생성 시각은 호출자가 붙인다) */
export function aggregateDemand(all: readonly AggSignal[], opts: { months: DemandMonths; now: Date }): DemandAggregate {
  const period = resolvePeriod(opts.months, opts.now);
  const current = all.filter((s) => inPeriod(s, period));
  return {
    months: period.months,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    empty: all.length === 0,
    totals: {
      signals: current.length,
      byType: countByType(current),
      disclosedUnits: disclosedUnitsOf(current),
      customers: distinct(current.map(customerKey)),
      vendors: distinct(current.map(vendorKey)),
      sources: current.reduce((n, s) => n + Math.max(1, s.sourceCount), 0),
    },
    quarters: period.quarters,
    currentQuarter: period.currentQuarter,
    formFactors: FORM_FACTOR_IDS.map((id) => summarizeFormFactor(id, all, period)),
    industryMatrix: buildIndustryMatrix(current),
  };
}

/** 화면의 공개 대수 설명 문장 (집계 방법 안내·내보내기에서 같이 쓴다) */
export const DISCLOSED_UNITS_NOTE_KO = '배치하거나 계약한 대수를 밝힌 자료만 더했고, 밝히지 않은 사례가 더 많아 실제보다 작습니다.';
