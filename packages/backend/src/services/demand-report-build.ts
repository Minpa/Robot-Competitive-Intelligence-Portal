/**
 * 수요 리포트 조립 — 순수 (DB·LLM·시계 접근 없음, 기준 시각은 인자로 받는다).
 *
 * 숫자와 분류, 경쟁사 대응/선점 가능 표시, 사양 비교, 제목, 요약은 모두 규칙으로 계산한다.
 * 리포트의 모든 DemandJump.count 는 demand-filter.ts 의 같은 함수로 센다 (GET /signals 의 total 과 같다).
 */

import {
  DEMAND_RULES,
  DIRECTION_LABEL_KO,
  EVIDENCE_GRADE_LABEL_KO,
  FORM_FACTORS,
  FORM_FACTOR_IDS,
  INDUSTRIES,
  INDUSTRY_IDS,
  SIGNAL_TYPES,
  UNITS_KIND_LABEL_KO,
  DEMAND_STANCE_LABEL_KO,
  type FormFactorId,
  type IndustryId,
  type SignalTypeId,
} from '../types/demand-taxonomy.js';
import {
  DEMAND_REPORT_SCHEMA_VERSION,
  type DemandCaseCard,
  type DemandCounter,
  type DemandEvidenceWeight,
  type DemandFilter,
  type DemandFormRow,
  type DemandFormSection,
  type DemandHead,
  type DemandIndustrySection,
  type DemandInterpretation,
  type DemandJump,
  type DemandKpi,
  type DemandMedia,
  type DemandMethod,
  type DemandMonths,
  type DemandProposalCard,
  type DemandProposalColumn,
  type DemandProposals,
  type DemandQuarterBar,
  type DemandQuarterSection,
  type DemandRecentSection,
  type DemandReport,
  type DemandRequirementSection,
  type DemandScaleSection,
  type DemandSlopeHold,
  type DemandSlopeRow,
  type DemandTakeaway,
  type DemandVendors,
} from '../types/demand-report.js';
import { customerKey, disclosedUnitsOf, inPeriod, resolvePeriod, summarizeFormFactor, type DemandPeriod } from './demand-aggregate.js';
import type { DemandLastRunBrief } from '../types/demand-signals.js';
import type { PublishedAnalysis } from './demand-analysis-types.js';
import { evidenceWeightOf } from './demand-evidence.js';
import { applyFilter, periodForFilter, sortForList, type FilterContext } from './demand-filter.js';
import { findConversions, findScale } from './demand-findings.js';
import {
  STAGE_BASE,
  STAGE_FIELD,
  STAGE_PILOT,
  isDisclosedUnitsCase,
  isNewCase,
  minCreatedAtMs,
  newCaseContext,
  vendorKeyOf,
  vendorLabelOf,
  type ReportSignal,
} from './demand-report-defs.js';
import * as T from './demand-report-text.js';
import { anchorText, buildSheet, fmtNum, headlineOf, withUnit, type BuiltSheet, type SpecFacts } from './demand-requirement.js';
import type { RequirementRules } from './demand-requirement-rules.js';
import { computeCellStats, pickIndustryCards, pickSpecCards, pickTechCards, sheetStance, specCardItemId, techPrimaryFact, type CellStat, type TechPick } from './demand-stance.js';
import { addDaysYmd, formatCount, quarterOfYmd, quarterProgress, withParticle, ymdKst } from './demand-shared.js';
import { isYoutubeUrl } from './demand-signal-review.js';
import { resolveThumbnail } from './weekly-brief-compose.js';

export const REPORT_MAX_AGE_DAYS_DEFAULT = 45;

export interface BuildReportInput {
  /** 공개 대상 사례 전체 */
  signals: readonly ReportSignal[];
  now: Date;
  months: DemandMonths;
  specFacts: SpecFacts;
  rules: RequirementRules;
  /** 발행된 분석 (없으면 null) */
  analysis: PublishedAnalysis | null;
  /** 발행본의 화면 노출 한도(일) */
  analysisMaxAgeDays?: number;
  lastRun?: DemandLastRunBrief | null;
}

/** AI 입력 사실 묶음을 만들 때 쓰는 구조 정보 (화면 응답에는 들어가지 않는다) */
export interface ReportStructure {
  period: DemandPeriod;
  techPicks: TechPick[];
  quarter: { basisKey: string; titleKey: string; pool: ReportSignal[]; fieldCompleted: number[]; fieldRecent: number; fieldPrevious: number; baseRecent: number; basePrevious: number; vendors: string[] };
  industry: { basisKey: string; rank: { id: IndustryId; count: number }[]; pool: ReportSignal[]; vendors: string[] };
  cells: CellStat[];
}

// ── 사례 카드 ─────────────────────────────────────────────────────

const GRADE_LABEL: Record<string, string> = { A: '공식 발표', B: '언론 보도', C: '그 밖의 공개 자료' };

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function reportThumbnailUrl(sourceUrl: string): string | null {
  if (!isYoutubeUrl(sourceUrl)) return null;
  const thumb = resolveThumbnail(null, sourceUrl);
  return thumb ? thumb.replace(/\/mqdefault\.jpg$/, '/hqdefault.jpg') : null;
}

// ── 조립 ──────────────────────────────────────────────────────────

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** ISO → 한국 시간 'YYYY-MM-DD HH:mm' */
function formatKst(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '-';
  const s = new Date(t + 9 * 3_600_000).toISOString();
  return `${s.slice(0, 10)} ${s.slice(11, 16)}`;
}

function quarterLabels(q: string): { label: string; fullLabel: string } {
  const y = q.slice(0, 4);
  const n = q.slice(6);
  return { label: `${y.slice(2)}년 ${n}분기`, fullLabel: `${y}년 ${n}분기` };
}

export function buildDemandReportParts(input: BuildReportInput): { report: DemandReport; structure: ReportStructure } {
  const { signals: all, now, months, rules } = input;
  const period = resolvePeriod(months, now);
  const newCases = newCaseContext(minCreatedAtMs(all), now);
  const baseCtx: FilterContext = { period: { periodStart: period.periodStart, periodEnd: period.periodEnd }, newCases };
  const ctxFor = (f: DemandFilter): FilterContext => ({ ...baseCtx, period: periodForFilter(f, baseCtx.period) });

  const poolOf = (f: DemandFilter): ReportSignal[] => applyFilter(all, f, ctxFor(f));
  const jumpOf = (label: string, filter: DemandFilter): DemandJump => ({ count: poolOf(filter).length, label, filter });
  const cur = all.filter((s) => inPeriod(s, period));

  const card = (s: ReportSignal): DemandCaseCard => {
    const video = isYoutubeUrl(s.sourceUrl);
    const industryChip = s.industry === 'other' ? [] : [INDUSTRIES[s.industry].labelKo];
    return {
      id: s.id,
      title: s.summaryKo,
      sourceLabel: `${GRADE_LABEL[s.evidenceGrade] ?? EVIDENCE_GRADE_LABEL_KO.C} · ${hostOf(s.sourceUrl)}`,
      date: s.eventDate,
      dateIsPublished: s.eventDateBasis === 'published',
      isVideo: video,
      thumbnailUrl: video ? reportThumbnailUrl(s.sourceUrl) : null,
      sourceUrl: s.sourceUrl,
      isNew: isNewCase(s, newCases),
      chips: [SIGNAL_TYPES[s.signalType].labelKo, FORM_FACTORS[s.formFactor].labelKo, ...industryChip],
    };
  };

  /** 대표 자료 선정: 영상 우선, 최신순, id 순 */
  const byMedia = (a: ReportSignal, b: ReportSignal) =>
    Number(isYoutubeUrl(b.sourceUrl)) - Number(isYoutubeUrl(a.sourceUrl)) || cmp(b.eventDate, a.eventDate) || cmp(a.id, b.id);

  const mediaOf = (pool: ReportSignal[], allLabel: string, allFilter: DemandFilter, diverseBy?: FormFactorId[]): DemandMedia | null => {
    if (pool.length === 0) return null;
    const sorted = [...pool].sort(byMedia);
    let reps: ReportSignal[] = [];
    if (diverseBy) {
      for (const ff of diverseBy.slice(0, 3)) {
        const first = sorted.find((s) => s.formFactor === ff);
        if (first) reps.push(first);
      }
    }
    for (const s of sorted) {
      if (reps.length >= 3) break;
      if (!reps.includes(s)) reps.push(s);
    }
    reps = reps.slice(0, 3);
    const more = sorted.filter((s) => !reps.includes(s)).slice(0, 6);
    return {
      label: `이 내용을 보여 주는 대표 자료 ${reps.length}건`,
      reps: reps.map(card),
      more: more.map(card),
      poolTotal: pool.length,
      allJump: pool.length > reps.length + more.length ? { count: pool.length, label: allLabel, filter: allFilter } : null,
    };
  };

  const topVendors = (pool: ReportSignal[], extra: DemandFilter, n = 4): DemandVendors | null => {
    const groups = new Map<string, { count: number; spell: Map<string, number> }>();
    for (const s of pool) {
      const key = vendorKeyOf(s);
      const label = vendorLabelOf(s);
      if (!key || !label) continue;
      const g = groups.get(key) ?? { count: 0, spell: new Map<string, number>() };
      g.count += 1;
      const l = label.replace(/\s+/g, ' ');
      g.spell.set(l, (g.spell.get(l) ?? 0) + 1);
      groups.set(key, g);
    }
    const items = [...groups.entries()]
      .map(([key, g]) => ({ key, count: g.count, name: [...g.spell.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0]![0] }))
      .sort((a, b) => b.count - a.count || cmp(a.key, b.key))
      .slice(0, n);
    if (items.length === 0) return null;
    return { label: '주요 공급사', items: items.map((i) => ({ name: i.name, jump: jumpOf(i.name, { ...extra, vendor: i.name }) })) };
  };

  const weightOf = (filter: DemandFilter, label: string): DemandEvidenceWeight => evidenceWeightOf(poolOf(filter), jumpOf(label, filter));

  // ── 공통 집계 ──
  const conversions = findConversions(all, period)
    .map((c) => {
      const pilot = all.find((s) => s.id === c.finding.evidenceSignalIds[0]);
      const later = all.find((s) => s.id === c.finding.evidenceSignalIds[1]);
      return pilot && later ? { pilot, later, next: (later.signalType === 'order' ? '구매 계약' : '현장 배치') as '현장 배치' | '구매 계약' } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c && c.later.formFactor !== 'other' && c.later.industry !== 'other')
    .sort((a, b) => cmp(b.later.eventDate, a.later.eventDate) || cmp(a.later.id, b.later.id));
  const conversionCells = new Set(conversions.map((c) => `${c.later.formFactor}|${c.later.industry}`));
  const cells = computeCellStats(all, cur, period, conversionCells);

  const growthCells = cells
    .filter((c) => c.recent >= DEMAND_RULES.findingGrowthMinRecent && c.previous > 0 && (c.recent - c.previous) / c.previous + 1e-9 >= DEMAND_RULES.findingGrowthRatio)
    .sort((a, b) => b.recent - a.recent || cmp(`${a.formFactor}|${a.industry}`, `${b.formFactor}|${b.industry}`));

  const ffCounts = FORM_FACTOR_IDS.filter((id) => id !== 'other')
    .map((id) => ({ id, count: cur.filter((s) => s.formFactor === id).length }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count || FORM_FACTOR_IDS.indexOf(a.id) - FORM_FACTOR_IDS.indexOf(b.id));
  const otherFormCount = cur.filter((s) => s.formFactor === 'other').length;

  const fieldCases = cur.filter((s) => STAGE_FIELD.includes(s.signalType));
  const pilotCases = cur.filter((s) => s.signalType === 'pilot');
  const baseCount = fieldCases.length + pilotCases.length;
  const newInPeriod = cur.filter((s) => isNewCase(s, newCases));
  const sources = cur.reduce((n, s) => n + Math.max(1, s.sourceCount), 0);

  // ── 머리 ──
  const title = T.headTitle({
    caseCount: cur.length,
    growth: growthCells[0] ? { formFactor: growthCells[0].formFactor, industry: growthCells[0].industry } : null,
    conversion: conversions[0] ? { formFactor: conversions[0].later.formFactor, industry: conversions[0].later.industry, next: conversions[0].next } : null,
    ffRanking: ffCounts,
  });
  const head: DemandHead = {
    eyebrow: T.REPORT_EYEBROW,
    title: title.title,
    titleKind: title.kind,
    meta: [`최근 ${months}개월`, `${ymdKst(now)} 갱신`, `근거 자료 ${sources}건`],
    newCases: newCases.suppressed || newInPeriod.length === 0
      ? null
      : { windowDays: 30, label: `최근 ${DEMAND_RULES.newCaseWindowDays}일 동안 새로 확인된 사례 ${newInPeriod.length}건`, jump: jumpOf('최근 30일 동안 새로 확인된 사례', { isNew: true }) },
    toc: T.TOC.filter((t) => t.id !== 'demand-requirement' || rules.sheets.length > 0).map((t) => ({ ...t })),
  };

  // ── 핵심 숫자 ──
  const judgeable = baseCount >= DEMAND_RULES.maturityMinBase;
  const customers = new Set(cur.map(customerKey).filter((k): k is string => !!k)).size;
  const disclosed = cur.filter(isDisclosedUnitsCase);
  const kpis: DemandKpi[] = [
    {
      key: 'cases',
      label: '확인된 사례',
      valueText: formatCount(cur.length),
      unit: '건',
      note: newCases.suppressed ? '집계 기간 전체 기준' : `최근 ${DEMAND_RULES.newCaseWindowDays}일 동안 ${newInPeriod.length}건 증가`,
      info: T.KPI_CASES_INFO,
      jump: jumpOf('전체 사례', {}),
    },
    {
      key: 'fieldShare',
      label: '현장 사용 비중',
      valueText: judgeable ? String(Math.floor((fieldCases.length * 100) / baseCount + 1e-9)) : '판단 보류',
      unit: judgeable ? '%' : '',
      note: `실증 ${pilotCases.length}건, 현장 사용 ${fieldCases.length}건`,
      info: T.kpiFieldShareInfo(judgeable),
      jump: jumpOf('실증과 현장 사용 사례', { signalType: [...STAGE_BASE] }),
    },
    { key: 'customers', label: '서로 다른 고객사', valueText: formatCount(customers), unit: '곳', note: '이름이 공개된 회사 기준', info: T.KPI_CUSTOMERS_INFO, jump: null },
    {
      key: 'units',
      label: '공개된 대수',
      valueText: formatCount(disclosedUnitsOf(cur)),
      unit: '대',
      note: `대수를 밝힌 ${disclosed.length}건의 합`,
      info: T.KPI_UNITS_INFO,
      jump: jumpOf('대수를 밝힌 사례', { unitsDisclosed: true }),
    },
  ];

  // ── 구역: 형태별 ──
  const formRows: DemandFormRow[] = ffCounts.map(({ id }) => {
    const mine = cur.filter((s) => s.formFactor === id);
    const dir = summarizeFormFactor(id, all, period).direction;
    const label = FORM_FACTORS[id].labelKo;
    return {
      formFactor: id,
      label,
      definition: FORM_FACTORS[id].definitionKo,
      cases: jumpOf(label, { formFactor: [id] }),
      newCount: mine.filter((s) => isNewCase(s, newCases)).length,
      pilot: jumpOf(`${label} 실증 사례`, { formFactor: [id], signalType: [...STAGE_PILOT] }),
      field: jumpOf(`${label} 현장 사용 사례`, { formFactor: [id], signalType: [...STAGE_FIELD] }),
      flow: { id: dir.label, label: DIRECTION_LABEL_KO[dir.label], glyph: dir.label === 'rising' ? '▲' : dir.label === 'falling' ? '▼' : '' },
    };
  });
  const risingOther = formRows
    .filter((r, i) => i > 0 && r.flow.id === 'rising')
    .map((r) => ({ id: r.formFactor, recent: summarizeFormFactor(r.formFactor, all, period).direction.recent }))
    .sort((a, b) => b.recent - a.recent || FORM_FACTOR_IDS.indexOf(a.id) - FORM_FACTOR_IDS.indexOf(b.id))[0];
  const formFilter: DemandFilter = { formFactor: formRows.map((r) => r.formFactor) };
  const form: DemandFormSection = {
    id: 'demand-form',
    navLabel: '형태별',
    title: T.formTitle({ top: ffCounts[0]?.id ?? null, topCount: ffCounts[0]?.count ?? 0, caseCount: cur.length, rowCount: formRows.length, rising: risingOther?.id ?? null }),
    info: T.formInfo(months, otherFormCount),
    how: T.FORM_HOW,
    vendors: topVendors(cur, {}),
    interpretation: null,
    media: formRows.length > 0 ? mediaOf(poolOf(formFilter), '로봇 형태가 확인된 사례', formFilter, ffCounts.map((r) => r.id)) : null,
    columns: [...T.FORM_COLUMNS],
    legend: { ...T.FORM_LEGEND },
    rows: formRows,
  };

  // ── 구역: 최근 변화 (앞 2분기 → 최근 2분기) ──
  // 방향은 형태별 비교와 같은 summarizeFormFactor 결과를 쓴다. 사례 날짜가 오늘 이후인 사례는 두 곳 모두 세지 않는다.
  const prevQs = period.previousQuarters;
  const recQs = period.recentQuarters;
  const prevLabel = T.quarterRangeLabel(prevQs);
  const recLabel = T.quarterRangeLabel(recQs);
  const slopeRows: DemandSlopeRow[] = [];
  const slopeHolds: DemandSlopeHold[] = [];
  const noCaseLabels: string[] = [];
  for (const id of FORM_FACTOR_IDS) {
    if (id === 'other') continue;
    const dir = summarizeFormFactor(id, all, period).direction;
    const label = FORM_FACTORS[id].labelKo;
    const previous = jumpOf(`${label} ${prevLabel} 사례`, { formFactor: [id], quarter: [...prevQs], fullQuarters: true });
    const recent = jumpOf(`${label} ${recLabel} 사례`, { formFactor: [id], quarter: [...recQs], fullQuarters: true });
    const total = previous.count + recent.count;
    if (dir.label === 'insufficient') {
      if (total === 0) noCaseLabels.push(label);
      else slopeHolds.push({ formFactor: id, label, previous, recent, total, text: T.slopeHoldText(label, previous.count, recent.count) });
      continue;
    }
    slopeRows.push({
      formFactor: id,
      label,
      previous,
      recent,
      direction: { id: dir.label, label: DIRECTION_LABEL_KO[dir.label], glyph: dir.label === 'rising' ? '▲' : dir.label === 'falling' ? '▼' : '' },
      changeText: T.slopeChangeText(dir.label, recent.count, previous.count),
      emphasis: false,
    });
  }
  const ffOrder = (id: FormFactorId) => FORM_FACTOR_IDS.indexOf(id);
  slopeRows.sort((a, b) => b.recent.count - a.recent.count || ffOrder(a.formFactor) - ffOrder(b.formFactor));
  slopeHolds.sort((a, b) => b.total - a.total || ffOrder(a.formFactor) - ffOrder(b.formFactor));
  const emphasized = slopeRows
    .filter((r) => r.direction.id === 'rising')
    .sort((a, b) => b.recent.count - b.previous.count - (a.recent.count - a.previous.count) || b.recent.count - a.recent.count || ffOrder(a.formFactor) - ffOrder(b.formFactor))[0];
  if (emphasized) emphasized.emphasis = true;
  // 제목의 대표(맨 앞) — 늘어난 형태는 강조된 형태(증가 건수 최대), 줄어든 형태는 감소 건수 최대, 비슷한 형태는 최근 건수 최대. 나머지는 rows 순서(최근 건수 순)
  const namesOf = (dir: 'rising' | 'steady' | 'falling') => {
    const list = slopeRows.filter((r) => r.direction.id === dir);
    if (dir === 'rising') list.sort((a, b) => Number(b.emphasis) - Number(a.emphasis));
    if (dir === 'falling') list.sort((a, b) => b.previous.count - b.recent.count - (a.previous.count - a.recent.count) || b.recent.count - a.recent.count || ffOrder(a.formFactor) - ffOrder(b.formFactor));
    return list.map((r) => r.label);
  };
  const recentProgress = quarterProgress(period.periodEnd);
  const recentSection: DemandRecentSection = {
    id: 'demand-recent',
    navLabel: '최근 변화',
    title: T.recentTitle({ rising: namesOf('rising'), steady: namesOf('steady'), falling: namesOf('falling'), holdCount: slopeHolds.length, early: T.isEarlyInQuarter(recentProgress) }),
    info: T.recentInfo(),
    how: T.recentHow(recentProgress, slopeRows.length > 0),
    vendors: null,
    interpretation: null,
    media: null,
    previousLabel: prevLabel,
    recentLabel: recLabel,
    recentOngoing: true,
    recentProgress,
    legend: { ...T.RECENT_LEGEND },
    rows: slopeRows,
    holds: slopeHolds,
    // 그릴 것도 보류할 것도 없으면 형태를 하나씩 나열하지 않고 한 문장(emptyText)으로만 알린다
    noCaseText: slopeRows.length === 0 && slopeHolds.length === 0 ? null : T.slopeNoCaseText(noCaseLabels),
    emptyText: slopeRows.length === 0 && slopeHolds.length === 0 ? T.recentEmpty(prevLabel, recLabel) : null,
    tableSummary: T.RECENT_TABLE_SUMMARY,
  };

  // ── 구역: 분기별 ──
  const completedQuarters = period.quarters.filter((q) => q !== period.currentQuarter);
  const stageInQuarter = (types: readonly SignalTypeId[], q: string) => cur.filter((s) => types.includes(s.signalType) && quarterOfYmd(s.eventDate) === q).length;
  const bars: DemandQuarterBar[] = period.quarters.map((q) => {
    const names = quarterLabels(q);
    return {
      quarter: q,
      ...names,
      isCurrent: q === period.currentQuarter,
      pilot: jumpOf(`${names.fullLabel} 실증 사례`, { quarter: [q], signalType: [...STAGE_PILOT] }),
      field: jumpOf(`${names.fullLabel} 현장 사용 사례`, { quarter: [q], signalType: [...STAGE_FIELD] }),
      total: jumpOf(`${names.fullLabel} 실증과 현장 사용 사례`, { quarter: [q], signalType: [...STAGE_BASE] }),
    };
  });
  const histQuarter = (types: readonly SignalTypeId[], qs: readonly string[]) =>
    all.filter((s) => types.includes(s.signalType) && s.eventDate <= period.periodEnd && qs.includes(quarterOfYmd(s.eventDate))).length;
  const qBasis = T.quarterBasisKey({
    fieldCompleted: completedQuarters.map((q) => stageInQuarter(STAGE_FIELD, q)),
    fieldRecent: histQuarter(STAGE_FIELD, period.recentQuarters),
    fieldPrevious: histQuarter(STAGE_FIELD, period.previousQuarters),
    baseRecent: histQuarter(STAGE_BASE, period.recentQuarters),
    basePrevious: histQuarter(STAGE_BASE, period.previousQuarters),
  });
  const qStage: readonly SignalTypeId[] = fieldCases.length >= 3 ? STAGE_FIELD : STAGE_BASE;
  const qFilter: DemandFilter = { signalType: [...qStage] };
  const qPool = poolOf(qFilter);

  // ── 구역: 산업별 ──
  const matrixCases = cur.filter((s) => s.formFactor !== 'other');
  const indCounts = new Map<IndustryId, number>();
  for (const s of matrixCases) indCounts.set(s.industry, (indCounts.get(s.industry) ?? 0) + 1);
  const industryCols = [...indCounts.entries()]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => Number(a.id === 'other') - Number(b.id === 'other') || b.count - a.count || INDUSTRY_IDS.indexOf(a.id) - INDUSTRY_IDS.indexOf(b.id));
  const rankNonOther = industryCols.filter((c) => c.id !== 'other');
  const indTitle = T.industryTitle(rankNonOther);
  const topInds = rankNonOther.slice(0, 2).map((r) => r.id);
  const iFilter: DemandFilter = { industry: topInds };
  const iPool = topInds.length > 0 ? poolOf(iFilter) : [];
  const cellCount = new Map<string, number>();
  for (const s of matrixCases) cellCount.set(`${s.formFactor}|${s.industry}`, (cellCount.get(`${s.formFactor}|${s.industry}`) ?? 0) + 1);
  const maxCell = Math.max(0, ...cellCount.values());
  const industry: DemandIndustrySection = {
    id: 'demand-industry',
    navLabel: '산업별',
    title: indTitle.title,
    info: T.INDUSTRY_INFO,
    how: T.INDUSTRY_HOW,
    vendors: topInds.length ? topVendors(iPool, iFilter) : null,
    interpretation: null,
    media: topInds.length ? mediaOf(iPool, `${topInds.map((i) => INDUSTRIES[i].labelKo).join('·')} 분야 사례`, iFilter) : null,
    industries: industryCols.map((c) => ({ id: c.id, label: INDUSTRIES[c.id].labelKo })),
    rows: formRows.map((r) => ({
      formFactor: r.formFactor,
      label: r.label,
      cells: industryCols.map((c) => {
        const n = cellCount.get(`${r.formFactor}|${c.id}`) ?? 0;
        if (n === 0) return null;
        const f: DemandFilter = { formFactor: [r.formFactor], industry: [c.id] };
        return { jump: jumpOf(T.cellLabel(r.formFactor, c.id), f), level: Math.max(1, Math.ceil((n / maxCell) * 5)) as 1 | 2 | 3 | 4 | 5 };
      }),
    })),
  };

  // ── 발행된 분석 (최신성 검사) ──
  const maxAge = input.analysisMaxAgeDays ?? REPORT_MAX_AGE_DAYS_DEFAULT;
  const pub = input.analysis;
  const pubAgeOk = !!pub && pub.months === months && now.getTime() - Date.parse(pub.publishedAt) <= maxAge * 86_400_000 && Date.parse(pub.publishedAt) <= now.getTime() + 60_000;
  const activePub = pubAgeOk ? pub : null;
  const interpretationOf = (section: 'quarter' | 'industry', basisKey: string): DemandInterpretation => {
    const hit = activePub?.interp.find((i) => i.section === section && i.basisKey === basisKey && i.text.trim() !== '');
    return hit ? { state: 'published', text: hit.text, notice: T.INTERP_NOTICE } : { state: 'pending', notice: T.INTERP_PENDING };
  };
  industry.interpretation = interpretationOf('industry', indTitle.basisKey);

  const quarter: DemandQuarterSection = {
    id: 'demand-quarter',
    navLabel: '분기별',
    title: T.QUARTER_TITLE[qBasis],
    info: T.QUARTER_INFO,
    how: T.QUARTER_HOW,
    vendors: topVendors(qPool, qFilter),
    interpretation: interpretationOf('quarter', qBasis),
    media: mediaOf(qPool, `${qStage === STAGE_FIELD ? '현장 사용' : '실증과 현장 사용'} 단계 사례`, qFilter),
    legend: { ...T.QUARTER_LEGEND },
    bars,
    tableSummary: T.QUARTER_TABLE_SUMMARY,
  };

  // ── 구역: 요구 수준 ──
  const sheetCases = rules.sheets.map((rule) => {
    const filter: DemandFilter = { formFactor: [...rule.match.formFactor], ...(rule.match.industry.length ? { industry: [...rule.match.industry] } : {}) };
    return { rule, filter, count: poolOf(filter).length };
  });
  const shown = sheetCases
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count || cmp(a.rule.id, b.rule.id))
    .slice(0, 5);
  const built: { built: BuiltSheet; caseCount: number; filter: DemandFilter }[] = shown.map((s) => {
    const b = buildSheet(s.rule, rules, input.specFacts, { count: s.count, label: `${s.rule.useLabel} 관련 사례`, filter: s.filter });
    const stance = sheetStance(b);
    b.sheet.stance = stance;
    b.sheet.stanceLabel = stance ? DEMAND_STANCE_LABEL_KO[stance] as '경쟁사 대응' | '선점 가능' : null;
    return { built: b, caseCount: s.count, filter: s.filter };
  });
  const requirement: DemandRequirementSection | null = rules.sheets.length === 0 ? null : {
    id: 'demand-requirement',
    navLabel: '요구 수준',
    title: T.REQUIREMENT_TITLE,
    info: T.REQUIREMENT_INFO,
    how: T.REQUIREMENT_HOW,
    vendors: null,
    interpretation: null,
    media: null,
    rulesVersion: rules.version,
    rulesLabel: rules.label,
    uses: built.map(({ built: b, caseCount }) => ({
      sheetId: b.sheet.id,
      useLabel: b.sheet.useLabel,
      who: b.sheet.who,
      joint: b.sheet.joint,
      headline: headlineOf(b.sheet.items),
      stance: b.sheet.stance,
      stanceLabel: b.sheet.stanceLabel,
      caseCount,
    })),
    sheets: built.map((b) => b.built.sheet),
    emptyText: built.length === 0 ? T.REQUIREMENT_EMPTY : null,
  };

  // ── 구역: 규모 ──
  const scaleRows = [...disclosed].sort((a, b) => (b.units ?? 0) - (a.units ?? 0) || cmp(b.eventDate, a.eventDate) || cmp(a.id, b.id)).slice(0, 5);
  const top1 = scaleRows[0];
  const undisclosed = cur.length - disclosed.length;
  const scale: DemandScaleSection = {
    id: 'demand-scale',
    navLabel: '규모',
    title: T.scaleTitle(top1 ? { units: top1.units as number } : null, scaleRows.map((s) => (s.unitsKind === 'ordered' ? 'ordered' : 'deployed'))),
    info: T.SCALE_INFO,
    how: T.SCALE_HOW,
    vendors: null,
    interpretation: null,
    media: null,
    rows: scaleRows.map((s) => {
      const vendor = vendorLabelOf(s) ?? '공급사 미상';
      const customer = s.customerName?.trim();
      return {
        id: s.id,
        label: customer ? `${vendor} → ${customer}` : vendor,
        industryLabel: s.industry === 'other' ? null : INDUSTRIES[s.industry].labelKo,
        units: s.units as number,
        unitsText: `${formatCount(s.units as number)}대`,
        kindLabel: s.unitsKind === 'ordered' ? ('계약 대수' as const) : ('배치된 대수' as const),
        sourceUrl: s.sourceUrl,
      };
    }),
    hint: [{ text: '대수를 밝힌 사례는 ' }, { jump: jumpOf('대수를 밝힌 사례', { unitsDisclosed: true }) }, { text: `건이며, 나머지 ${undisclosed}건은 대수를 밝히지 않았습니다.` }],
    emptyText: disclosed.length === 0 ? T.scaleEmpty(undisclosed) : null,
  };

  // ── 반대되는 움직임 ──
  const counterFilter: DemandFilter = { signalType: ['discontinued'] };
  const counterPool = sortForList(poolOf(counterFilter));
  const counter: DemandCounter = {
    id: 'demand-counter',
    navLabel: '반대되는 움직임',
    title:
      counterPool.length > 0
        ? [{ text: '운영을 중단하거나 축소한 사례도 ' }, { jump: jumpOf('중단·축소 사례', counterFilter) }, { text: '건 확인됩니다' }]
        : [{ text: '반대되는 움직임' }],
    how: counterPool.length > 0 ? T.COUNTER_HOW : null,
    rows: counterPool.slice(0, 6).map(card),
    noneText: counterPool.length === 0 ? T.counterNone(months) : null,
  };

  // ── 검토 제안: 산업 ──
  const industryPicks = pickIndustryCards(cells);
  const industryCards: DemandProposalCard[] = industryPicks.map(({ cell, stance }) => {
    const f: DemandFilter = { formFactor: [cell.formFactor], industry: [cell.industry] };
    const label = T.cellLabel(cell.formFactor, cell.industry);
    return {
      id: `industry:${cell.formFactor}:${cell.industry}`,
      category: 'industry',
      stance,
      stanceLabel: DEMAND_STANCE_LABEL_KO[stance] as '경쟁사 대응' | '선점 가능',
      text: stance === 'respond' ? T.industryRespondText(cell.formFactor, cell.industry) : T.industryLeadText(cell.formFactor, cell.industry),
      why: stance === 'respond' ? T.industryRespondWhy(cell.formFactor, cell.industry, cell.dir, cell.field, cell.vendors) : T.industryLeadWhy(cell.vendors, cell.field, cell.hasConversion),
      textSource: 'rule',
      topicLabel: null,
      factLine: null,
      chips: [],
      weight: weightOf(f, label),
      sheetId: null,
    };
  });

  // ── 검토 제안: 기술 ──
  // 사양 카드가 될 사양서를 먼저 정하고, 같은 대상을 가리키는 기술 주제는 그 사양서의 비교 결과를 따른다
  const specPicks = pickSpecCards(built.map((b) => ({ built: b.built, caseCount: b.caseCount })));
  const specSheets = [...specPicks.map((p) => p.built), ...built.map((b) => b.built).filter((b) => !specPicks.some((p) => p.built === b))].map((b) => ({ built: b }));
  const techPicks = pickTechCards(cur, input.specFacts, rules, specSheets);
  const techCards: DemandProposalCard[] = techPicks.map((p) => {
    const f: DemandFilter = { formFactor: [p.formFactor] };
    const published = activePub?.tech.find((t) => t.key === p.key && t.stance === p.stance && t.text.trim() !== '');
        return {
      id: `tech:${p.theme.id}:${p.formFactor}`,
      category: 'tech',
      stance: p.stance,
      stanceLabel: DEMAND_STANCE_LABEL_KO[p.stance] as '경쟁사 대응' | '선점 가능',
      text: published ? published.text : null,
      why: published ? published.why : null,
      textSource: published ? 'published' : 'none',
      topicLabel: p.theme.label,
      factLine: published ? null : techPrimaryFact(p),
      chips: [],
      weight: weightOf(f, `${FORM_FACTORS[p.formFactor].labelKo} 사례`),
      sheetId: null,
    };
  });

  // ── 검토 제안: 액추에이터 사양 ──
  const specCards: DemandProposalCard[] = specPicks.map((p) => {
    const b = p.built;
    const sheet = b.sheet;
    const rule = b.rule;
    const filter = built.find((x) => x.built === b)!.filter;
    const joint = withParticle(sheet.joint, '은/는');
    const anchor = anchorText(rule, b.values);
    const keyCompared = sheet.items.find((i) => i.id === specCardItemId(p))!;
    let text: string;
    let why: string;
    if (p.stance === 'lead') {
      const lead = b.leadItem!;
      const phrase = lead.rule.leadPhrase ?? lead.item.label;
      text = `${sheet.useLabel}용 ${joint} ${phrase}에서 앞설 여지가 있는 것으로 판단됩니다.`;
      const c = lead.item.competitor;
      const edge = lead.item.dir === 'min' ? `최대 ${withUnit(fmtNum(c.hi ?? 0, 2), lead.item.unit)}` : `최소 ${withUnit(fmtNum(c.lo ?? 0, 2), lead.item.unit)}`;
      why = `공개된 같은 급 경쟁 제품 ${c.n}종의 ${withParticle(lead.item.label, '은/는')} ${edge}에 머물러 있습니다.`;
    } else {
      text = `${sheet.useLabel}용 ${joint} ${anchor} 기준으로 경쟁 제품 수준을 맞출 필요가 있습니다.`;
      const c = keyCompared.competitor;
      why =
        keyCompared.verdict.id === 'met'
          ? `공개된 같은 급 경쟁 제품 ${c.n}종의 ${withParticle(keyCompared.label, '은/는')} ${c.rangeText}이며, 요구 수준은 경쟁 제품이 이미 충족하는 수준입니다.`
          : `공개된 같은 급 경쟁 제품 ${c.n}종의 ${withParticle(keyCompared.label, '은/는')} ${c.rangeText}이며, 요구 수준은 이 범위 안에 있습니다.`;
    }
    const itemChip = (id: string) => {
      const i = sheet.items.find((x) => x.id === id);
      return i ? { label: `${i.label} ${withUnit(i.valueText, i.unit)} ${i.dirLabel}`, estimate: false } : null;
    };
    const third = sheet.items.find((i) => i.isKey && i.id !== 'peak' && i.id !== 'weight');
    const chips = [itemChip('peak'), itemChip('weight'), third ? itemChip(third.id) : null].filter((c): c is { label: string; estimate: boolean } => !!c);
    chips.push({ label: '추정', estimate: true });
    return {
      id: `spec:${sheet.id}`,
      category: 'spec',
      stance: p.stance,
      stanceLabel: DEMAND_STANCE_LABEL_KO[p.stance] as '경쟁사 대응' | '선점 가능',
      text,
      why,
      textSource: 'rule',
      topicLabel: null,
      factLine: null,
      chips,
      weight: weightOf(filter, `${sheet.useLabel} 관련 사례`),
      sheetId: sheet.id,
    };
  });

  const column = (category: 'industry' | 'tech' | 'spec', titleKo: '산업' | '기술' | '액추에이터 사양', cards: DemandProposalCard[]): DemandProposalColumn => ({
    category,
    title: titleKo,
    cards,
    emptyText: cards.length === 0 ? T.PROPOSALS_EMPTY : null,
    notice: category === 'tech' && cards.length > 0 && cards.some((c) => c.textSource !== 'published') ? T.TECH_PENDING_NOTICE : null,
  });
  const hasPublishedTech = techCards.some((c) => c.textSource === 'published');
  const proposals: DemandProposals = {
    title: T.PROPOSALS_TITLE,
    info: T.PROPOSALS_INFO,
    sub: T.PROPOSALS_SUB,
    columns: [column('industry', '산업', industryCards), column('tech', '기술', techCards), column('spec', '액추에이터 사양', specCards)],
    analysis: { state: hasPublishedTech || (activePub && (quarter.interpretation?.state === 'published' || industry.interpretation?.state === 'published')) ? 'published' : 'none', publishedAt: activePub && (hasPublishedTech || quarter.interpretation?.state === 'published' || industry.interpretation?.state === 'published') ? activePub.publishedAt : null },
  };

  // ── 요약 ──
  const takeaways = buildTakeaways();
  function buildTakeaways(): DemandTakeaway[] {
    if (cur.length === 0) return [];
    type Cand = { kind: DemandTakeaway['kind']; score: number; recent: number; id: string; take: () => Omit<DemandTakeaway, 'rank'> };
    const cands: Cand[] = [];
    const thumbOf = (pool: ReportSignal[]): DemandCaseCard | null => {
      const v = [...pool].filter((s) => isYoutubeUrl(s.sourceUrl)).sort(byMedia)[0];
      return v ? card(v) : null;
    };
    for (const c of growthCells) {
      const f: DemandFilter = { formFactor: [c.formFactor], industry: [c.industry] };
      cands.push({
        kind: 'growth', score: 100 + c.recent, recent: c.recent, id: `growth:${c.formFactor}:${c.industry}`,
        take: () => ({ kind: 'growth', text: T.takeawayGrowth(c.formFactor, c.industry), basis: T.takeawayGrowthBasis(c.recent, c.previous), weight: weightOf(f, T.cellLabel(c.formFactor, c.industry)), thumb: thumbOf(poolOf(f)) }),
      });
    }
    for (const c of conversions) {
      const ids = [c.pilot.id, c.later.id];
      cands.push({
        kind: 'conversion', score: 90, recent: 0, id: `conversion:${c.pilot.id}:${c.later.id}`,
        take: () => ({
          kind: 'conversion',
          text: T.takeawayConversion(c.later.formFactor, c.later.industry, c.next),
          basis: T.takeawayConversionBasis(c.pilot.eventDate, c.next, c.later.eventDate),
          weight: weightOf({ ids }, '실증에서 이어진 사례'),
          thumb: thumbOf(poolOf({ ids })),
        }),
      });
    }
    for (const sc of findScale(all, period)) {
      const s = all.find((x) => x.id === sc.finding.evidenceSignalIds[0]);
      if (!s) continue;
      cands.push({
        kind: 'scale', score: 80, recent: s.units ?? 0, id: `scale:${s.id}`,
        take: () => ({
          kind: 'scale',
          text: T.takeawayScale(vendorLabelOf(s) ?? '공급사 미상', s.units as number, s.signalType === 'order' ? '구매 계약' : '현장 배치'),
          basis: T.takeawayScaleBasis(s.unitsKind ? UNITS_KIND_LABEL_KO[s.unitsKind] : '공개 대수', s.units as number, s.eventDate),
          weight: weightOf({ ids: [s.id] }, '대규모 사례'),
          thumb: thumbOf(poolOf({ ids: [s.id] })),
        }),
      });
    }
    const top = ffCounts[0];
    if (top && cur.length >= DEMAND_RULES.industryMinCases) {
      const f: DemandFilter = { formFactor: [top.id] };
      cands.push({
        kind: 'leader', score: 70, recent: 0, id: `leader:${top.id}`,
        take: () => ({ kind: 'leader', text: T.takeawayLeader(top.id, top.count, cur.length), basis: T.takeawayLeaderBasis(months, cur.length, top.count), weight: weightOf(f, T.ffLabel(top.id)), thumb: thumbOf(poolOf(f)) }),
      });
    }
    const since = addDaysYmd(period.periodEnd, -DEMAND_RULES.findingNewCellDays);
    for (const c of cells) {
      if (c.historyCount >= DEMAND_RULES.findingNewCellMin && c.firstDate >= since) {
        const f: DemandFilter = { formFactor: [c.formFactor], industry: [c.industry] };
        cands.push({
          kind: 'new_cell', score: 65, recent: c.recent, id: `new_cell:${c.formFactor}:${c.industry}`,
          take: () => ({ kind: 'new_cell', text: T.takeawayNewCell(c.formFactor, c.industry), basis: T.takeawayNewCellBasis(c.firstDate, c.historyCount), weight: weightOf(f, T.cellLabel(c.formFactor, c.industry)), thumb: thumbOf(poolOf(f)) }),
        });
      }
    }
    for (const r of ffCounts) {
      if (r.count < DEMAND_RULES.findingConcentrationMinSignals) continue;
      const inds = new Map<IndustryId, number>();
      for (const s of cur) if (s.formFactor === r.id && s.industry !== 'other') inds.set(s.industry, (inds.get(s.industry) ?? 0) + 1);
      const best = [...inds.entries()].sort((a, b) => b[1] - a[1] || INDUSTRY_IDS.indexOf(a[0]) - INDUSTRY_IDS.indexOf(b[0]))[0];
      if (!best || best[1] / r.count + 1e-9 < DEMAND_RULES.findingConcentrationShare) continue;
      const f: DemandFilter = { formFactor: [r.id], industry: [best[0]] };
      cands.push({
        kind: 'concentration', score: 60, recent: 0, id: `concentration:${r.id}`,
        take: () => ({ kind: 'concentration', text: T.takeawayConcentration(r.id, best[0]), basis: T.takeawayConcentrationBasis(months, r.id, r.count, best[1]), weight: weightOf(f, T.cellLabel(r.id, best[0])), thumb: thumbOf(poolOf(f)) }),
      });
    }
    const missing = FORM_FACTOR_IDS.filter((id) => id !== 'other' && !ffCounts.some((r) => r.id === id));
    if (missing.length > 0) {
      cands.push({ kind: 'gap', score: 50, recent: 0, id: 'gap', take: () => ({ kind: 'gap', text: T.takeawayGap(missing), basis: T.TAKEAWAY_GAP_BASIS, weight: null, thumb: null }) });
    }
    cands.sort((a, b) => b.score - a.score || b.recent - a.recent || cmp(a.id, b.id));
    const chosen: Cand[] = [];
    for (const c of cands) if (chosen.length < 3 && !chosen.some((x) => x.kind === c.kind)) chosen.push(c);
    for (const c of cands) if (chosen.length < 3 && !chosen.includes(c)) chosen.push(c);
    chosen.sort((a, b) => b.score - a.score || b.recent - a.recent || cmp(a.id, b.id));
    return chosen.map((c, i) => ({ rank: (i + 1) as 1 | 2 | 3, ...c.take() }));
  }

  // ── 방법 ──
  const lastRun = input.lastRun ?? null;
  const method: DemandMethod = {
    title: '집계 방법과 한계',
    items: T.methodItems(rules.version),
    stages: T.methodStages(),
    lastRunSentence: lastRun
      ? `마지막 수집은 ${formatKst(lastRun.ranAt)}(한국 시간)에 실행되었습니다. 이때 자료 ${formatCount(lastRun.scanned)}건을 살펴 사례 ${formatCount(lastRun.extracted)}건을 찾았고, 그중 ${formatCount(lastRun.autoAccepted)}건이 바로 반영되었으며 ${formatCount(lastRun.pending)}건은 관리자 검토를 기다리고 있습니다.`
      : null,
  };

  const report: DemandReport = {
    schemaVersion: DEMAND_REPORT_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    months,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    empty: all.length === 0,
    periodEmpty: all.length > 0 && cur.length === 0,
    head,
    kpis,
    takeaways,
    proposals,
    sections: { form, recent: recentSection, quarter, industry, requirement, scale },
    counter,
    method,
  };

  const vendorNames = (v: DemandVendors | null) => (v ? v.items.map((i) => i.name) : []);
  const structure: ReportStructure = {
    period,
    techPicks,
    quarter: {
      basisKey: qBasis,
      titleKey: qBasis,
      pool: qPool,
      fieldCompleted: completedQuarters.map((q) => stageInQuarter(STAGE_FIELD, q)),
      fieldRecent: histQuarter(STAGE_FIELD, period.recentQuarters),
      fieldPrevious: histQuarter(STAGE_FIELD, period.previousQuarters),
      baseRecent: histQuarter(STAGE_BASE, period.recentQuarters),
      basePrevious: histQuarter(STAGE_BASE, period.previousQuarters),
      vendors: vendorNames(quarter.vendors),
    },
    industry: { basisKey: indTitle.basisKey, rank: rankNonOther, pool: iPool, vendors: vendorNames(industry.vendors) },
    cells,
  };
  return { report, structure };
}

export function buildDemandReport(input: BuildReportInput): DemandReport {
  return buildDemandReportParts(input).report;
}
