/**
 * demand-signals — 폼팩터별 수요 사례 영역 (P1). 순수 함수.
 *
 * 공개 대상 사례(자동 반영·승인)만 싣는다. 목록은 번들 기준일로부터 최근 24개월, 요약은 최근 12개월 집계다.
 * 요약(폼팩터별 건수·성숙도·방향, 눈에 띄는 흐름)은 조회 API 와 같은 계산(buildDemandOverview)을 쓰고, 기준 시각은 ctx.asOf 다.
 * 검토자·대기 이유·중복 키 같은 운영 필드는 싣지 않는다. 번들 스키마 버전은 올리지 않는다 (additive 영역).
 */

import {
  DIRECTION_LABEL_KO,
  EVIDENCE_GRADE_IDS,
  EVIDENCE_GRADE_LABEL_KO,
  FORM_FACTORS,
  FORM_FACTOR_IDS,
  INDUSTRIES,
  INDUSTRY_IDS,
  MATURITY_LABEL_KO,
  REGION_IDS,
  SIGNAL_TYPES,
  SIGNAL_TYPE_IDS,
  TASKS,
  TASK_IDS,
  UNITS_KIND_IDS,
  type EvidenceGradeId,
  type FormFactorId,
  type IndustryId,
  type RegionId,
  type SignalTypeId,
  type TaskId,
  type UnitsKindId,
} from '../types/demand-taxonomy.js';
import type { AreaContent, AreaDef, BuildCtx } from './argos-i-export-areas-types.js';
import { TEXT_LIMITS, cmpStr, intOrNull, iso, safeUrl, str, toYmd, type MdSection, type Row } from './argos-i-export-util.js';
import { DISCLOSED_UNITS_NOTE_KO, type AggSignal } from './demand-aggregate.js';
import { buildDemandOverview } from './demand-overview.js';
import { addMonthsYmd, ymdKst } from './demand-shared.js';

export interface DemandSignalsRaw {
  /** 공개 대상 사례 전체 (to_jsonb 행, 검토자·중복 키 등 운영 컬럼 제외) */
  signals: Row[];
}

export const DEMAND_AREA_ITEM_MONTHS = 24;
export const DEMAND_AREA_OVERVIEW_MONTHS = 12;

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

function toItem(r: Row) {
  const extraSources = (Array.isArray(r.extra_sources) ? r.extra_sources : [])
    .map((s: unknown) => {
      const o = (s && typeof s === 'object' ? s : {}) as Row;
      return { url: safeUrl(o.url), title: str(o, 'title', TEXT_LIMITS.title) };
    })
    .filter((s: { url: string | null }) => s.url !== null)
    .sort((a: { url: string | null }, b: { url: string | null }) => cmpStr(a.url, b.url));
  const units = intOrNull(r.units);
  const unitsKind = typeof r.units_kind === 'string' && (UNITS_KIND_IDS as readonly string[]).includes(r.units_kind) ? (r.units_kind as UnitsKindId) : null;
  return {
    id: String(r.id),
    signalType: pick<SignalTypeId>(r.signal_type, SIGNAL_TYPE_IDS, 'announcement'),
    formFactor: pick<FormFactorId>(r.form_factor, FORM_FACTOR_IDS, 'other'),
    formFactorBasis: pick(r.form_factor_basis, ['catalog', 'ai', 'manual'] as const, 'ai'),
    robot: { id: r.robot_id ? String(r.robot_id) : null, name: str(r, 'robot_name', 255) },
    vendor: { companyId: r.vendor_company_id ? String(r.vendor_company_id) : null, name: str(r, 'vendor_name', 255) },
    customerName: str(r, 'customer_name', 255),
    industry: pick<IndustryId>(r.industry, INDUSTRY_IDS, 'other'),
    task: pick<TaskId>(r.task, TASK_IDS, 'other'),
    region: pick<RegionId>(r.region, REGION_IDS, 'unknown'),
    units: units !== null && unitsKind !== null ? units : null,
    unitsKind: units !== null ? unitsKind : null,
    eventDate: toYmd(r.event_date) ?? '',
    eventDateBasis: r.event_date_basis === 'stated' ? ('stated' as const) : ('published' as const),
    summaryKo: str(r, 'summary_ko', 300) ?? '',
    evidenceGrade: pick<EvidenceGradeId>(r.evidence_grade, EVIDENCE_GRADE_IDS, 'C'),
    sourceUrl: safeUrl(r.source_url),
    sourceTitle: str(r, 'source_title', TEXT_LIMITS.title),
    sourcePublishedAt: iso(r, 'source_published_at'),
    extraSources,
    sourceCount: 1 + extraSources.length,
    reviewState: r.review_state === 'approved' ? ('approved' as const) : ('auto_accepted' as const),
    origin: pick(r.origin, ['ai', 'manual', 'application_case'] as const, 'ai'),
  };
}

type Item = ReturnType<typeof toItem>;

const toAgg = (i: Item): AggSignal => ({
  id: i.id,
  signalType: i.signalType,
  formFactor: i.formFactor,
  vendorName: i.vendor.name,
  robotName: i.robot.name,
  customerName: i.customerName,
  industry: i.industry,
  task: i.task,
  units: i.units,
  unitsKind: i.unitsKind,
  eventDate: i.eventDate,
  sourceCount: i.sourceCount,
});

const FINDING_KIND_KO: Readonly<Record<string, string>> = {
  growth: '증가',
  conversion: '실증에서 배치·계약으로',
  new_cell: '새로 나타난 조합',
  scale: '대규모',
  concentration: '한 산업에 몰림',
  slowdown: '중단·축소',
};

function buildDemandSignals(raw: DemandSignalsRaw, ctx: BuildCtx): AreaContent {
  const now = new Date(ctx.asOf);
  const today = ymdKst(now);
  // 공개 대상이 아니거나 출처·날짜가 없는 행은 싣지 않는다 (수집 SQL 이 이미 걸렀더라도 한 번 더 본다)
  const all = raw.signals
    .filter((r) => r && (r.review_state === 'auto_accepted' || r.review_state === 'approved'))
    .map(toItem)
    .filter((i) => i.eventDate !== '' && i.sourceUrl !== null && i.summaryKo !== '')
    .sort((a, b) => cmpStr(b.eventDate, a.eventDate) || cmpStr(a.id, b.id));
  const since = addMonthsYmd(today, -DEMAND_AREA_ITEM_MONTHS);
  const items = all.filter((i) => i.eventDate >= since);

  const overview = buildDemandOverview(all.map(toAgg), { months: DEMAND_AREA_OVERVIEW_MONTHS, now, lastRun: null });
  const formFactors = overview.formFactors.map((f) => ({
    id: f.id,
    labelKo: FORM_FACTORS[f.id].labelKo,
    signals: f.signals,
    byType: f.byType,
    disclosedUnits: f.disclosedUnits,
    customers: f.customers,
    vendors: f.vendors,
    maturity: { level: f.maturity.level, labelKo: MATURITY_LABEL_KO[f.maturity.level], fieldCount: f.maturity.fieldCount, baseCount: f.maturity.baseCount, fieldShare: f.maturity.fieldShare, explainKo: f.maturity.explainKo },
    direction: { label: f.direction.label, labelKo: DIRECTION_LABEL_KO[f.direction.label], recent: f.direction.recent, previous: f.direction.previous, explainKo: f.direction.explainKo },
    topIndustries: f.topIndustries,
    topTasks: f.topTasks,
  }));

  const sections: MdSection[] = [
    {
      heading: `수요 사례 목록 (최근 ${DEMAND_AREA_ITEM_MONTHS}개월, 사례 날짜 최신순)`,
      columns: ['사례 날짜', '단계', '폼팩터', '공급사', '로봇', '고객사', '산업', '작업', '공개 대수(대)', '근거 등급', '요약', '출처'],
      rows: items.map((i) => [
        i.eventDate,
        SIGNAL_TYPES[i.signalType].labelKo,
        FORM_FACTORS[i.formFactor].labelKo,
        i.vendor.name,
        i.robot.name,
        i.customerName,
        INDUSTRIES[i.industry].labelKo,
        TASKS[i.task].labelKo,
        i.units,
        EVIDENCE_GRADE_LABEL_KO[i.evidenceGrade],
        i.summaryKo,
        { text: i.sourceTitle ?? '출처', url: i.sourceUrl },
      ]),
    },
    {
      heading: `폼팩터별 요약 (최근 ${DEMAND_AREA_OVERVIEW_MONTHS}개월)`,
      columns: ['폼팩터', '사례(건)', '공개 대수(대)', '서로 다른 고객사(곳)', '서로 다른 공급사(곳)', '성숙도', '방향'],
      rows: formFactors.filter((f) => f.signals > 0).map((f) => [f.labelKo, f.signals, f.disclosedUnits, f.customers, f.vendors, f.maturity.labelKo, f.direction.labelKo]),
    },
    {
      heading: '눈에 띄는 흐름',
      columns: ['종류', '내용', '설명'],
      rows: overview.findings.map((f) => [FINDING_KIND_KO[f.kind] ?? f.kind, f.headlineKo, f.explainKo]),
    },
  ];

  const byType = SIGNAL_TYPE_IDS.filter((t) => overview.totals.byType[t] > 0).map((t) => `${SIGNAL_TYPES[t].labelKo} ${overview.totals.byType[t]}건`);
  return {
    data: {
      items,
      overview: {
        months: overview.months,
        periodStart: overview.periodStart,
        periodEnd: overview.periodEnd,
        quarters: overview.quarters,
        currentQuarter: overview.currentQuarter,
        totals: overview.totals,
        formFactors,
        industryMatrix: overview.industryMatrix,
        findings: overview.findings,
      },
    },
    summary: [
      `수요 사례 ${items.length}건 (최근 ${DEMAND_AREA_ITEM_MONTHS}개월, 자동 반영·승인된 것만)`,
      `최근 ${DEMAND_AREA_OVERVIEW_MONTHS}개월 사례 ${overview.totals.signals}건, 근거 자료 ${overview.totals.sources}건`,
      `단계별(최근 ${DEMAND_AREA_OVERVIEW_MONTHS}개월): ${byType.length > 0 ? byType.join(', ') : '없음'}`,
      `공개 대수 합계 ${overview.totals.disclosedUnits}대 — ${DISCLOSED_UNITS_NOTE_KO}`,
      `서로 다른 고객사 ${overview.totals.customers}곳, 서로 다른 공급사 ${overview.totals.vendors}곳 (최근 ${DEMAND_AREA_OVERVIEW_MONTHS}개월)`,
      `눈에 띄는 흐름 ${overview.findings.length}건 (규칙으로 찾고 문장은 템플릿으로 만든다)`,
    ],
    sections,
    notes: [
      '사례 한 건은 공개 자료 한 건 이상에 근거한다. 요약 문장은 규칙으로 조립한 것이며 원문을 옮긴 것이 아니다.',
      '성숙도는 실증과 현장 사용(현장 배치·구매 계약)을 합친 건수 중 현장 사용의 비중으로 정하고, 방향은 최근 2개 분기와 그 앞 2개 분기를 비교한다. 기준과 계산은 각 항목의 `explainKo` 에 적혀 있다.',
      '검토 대기·반려된 사례와 검토자 정보는 포함하지 않는다.',
    ],
  };
}

export const DEMAND_SIGNALS_AREA: AreaDef<DemandSignalsRaw> = {
  id: 'demand-signals',
  titleKo: '폼팩터별 수요 사례',
  priority: 'P1',
  areaSchemaVersion: 1,
  sourceTables: ['robot_demand_signals'],
  derivedFrom: [],
  units: { eventDate: 'YYYY-MM-DD', units: '대', disclosedUnits: '대', signals: '건', customers: '곳', vendors: '곳', fieldShare: '비율(0~1)' },
  build: buildDemandSignals,
};
