import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_TEXT,
  DEMAND_BANNED_WORDS,
  DROPPED_REASONS_NOTE,
  DEMAND_MAX_IDS,
  DEMAND_PAGE_SIZE,
  DEMAND_TEXT,
  DISCLOSED_UNITS_LIMIT,
  EMPTY_LIST_FILTERS,
  FINDING_KIND_LABEL,
  FORM_FACTOR_OPTIONS,
  INDUSTRY_OPTIONS,
  ORIGIN_LABEL,
  REGION_OPTIONS,
  REVIEW_REASON_TEXT,
  REVIEW_STATE_LABEL,
  STAGE_COLOR,
  STAGE_OPTIONS,
  TASK_OPTIONS,
  adminCaseMeta,
  adminLastRunSentences,
  adminStatusItems,
  buildMatrixView,
  buildQuarterChartRows,
  buildSignalQueryParams,
  buildSignalQueryString,
  caseChips,
  caseCountSentence,
  caseParties,
  chartScopeSentence,
  companiesSentence,
  disclosedUnitsSentence,
  eventDateText,
  evidenceGradeText,
  evidenceModeSentence,
  extraSourcesLabel,
  findingEvidenceButton,
  findingEvidenceIds,
  findingKindLabel,
  findingScopeLabel,
  formatCount,
  formatShare,
  hasActiveFilters,
  lastRunSentence,
  listRangeSentence,
  matrixOmittedSentence,
  methodBlocks,
  pageSentence,
  periodSentence,
  quarterFullLabel,
  quarterShortLabel,
  rankedGroups,
  reviewReasonText,
  reviewReasonTexts,
  safeExternalHref,
  safeThumbnailSrc,
  selectionSentence,
  sortFormFactorCards,
  stageSegments,
  stageSummaryText,
  totalPages,
  totalsStats,
  unitsText,
} from './demand-view';
import {
  DEMAND_RULES,
  DIRECTION_LABEL_KO,
  EVIDENCE_GRADE_LABEL_KO,
  FORM_FACTORS,
  FORM_FACTOR_IDS,
  INDUSTRIES,
  MATURITY_LABEL_KO,
  REGION_LABEL_KO,
  SIGNAL_TYPES,
  SIGNAL_TYPE_IDS,
  TASKS,
  UNITS_KIND_LABEL_KO,
  type FormFactorId,
  type SignalTypeId,
} from '@/types/demand-taxonomy';
import type { DemandAdminStatus, DemandFormFactorSummary, DemandOverview, DemandTypeCounts } from '@/types/demand';

// ── 테스트용 가짜 자료 ────────────────────────────────────────────

function counts(partial: Partial<DemandTypeCounts> = {}): DemandTypeCounts {
  return { announcement: 0, pilot: 0, deployment: 0, order: 0, production_rampup: 0, discontinued: 0, ...partial };
}

function ff(id: FormFactorId, signals: number, extra: Partial<DemandFormFactorSummary> = {}): DemandFormFactorSummary {
  return {
    id,
    signals,
    byType: counts(),
    disclosedUnits: 0,
    customers: 0,
    vendors: 0,
    maturity: { level: 'insufficient', fieldCount: 0, baseCount: 0, fieldShare: null, explainKo: '실증과 현장 사용을 합친 사례가 4건보다 적어 판단을 미룹니다.' },
    direction: { label: 'insufficient', recent: 0, previous: 0, explainKo: '최근 4개 분기의 사례가 4건보다 적어 판단을 미룹니다.' },
    series: [],
    topIndustries: [],
    topTasks: [],
    topVendors: [],
    topCustomers: [],
    ...extra,
  };
}

function overview(): DemandOverview {
  const quarters = ['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4'];
  return {
    generatedAt: '2026-12-03T00:10:00.000Z',
    months: 12,
    periodStart: '2025-12-04',
    periodEnd: '2026-12-03',
    empty: false,
    totals: { signals: 12, byType: counts({ pilot: 5, deployment: 4, order: 2, announcement: 1 }), disclosedUnits: 1240, customers: 7, vendors: 5, sources: 19 },
    quarters,
    currentQuarter: '2026-Q4',
    formFactors: FORM_FACTOR_IDS.map((id) => {
      if (id === 'biped_humanoid')
        return ff(id, 7, {
          byType: counts({ pilot: 3, deployment: 2, order: 1, announcement: 1 }),
          series: [
            { quarter: '2026-Q2', total: 2, byType: counts({ pilot: 2 }) },
            { quarter: '2026-Q3', total: 3, byType: counts({ pilot: 1, deployment: 1, announcement: 1 }) },
            { quarter: '2026-Q4', total: 2, byType: counts({ deployment: 1, order: 1 }) },
          ],
        });
      if (id === 'wheeled_humanoid')
        return ff(id, 5, {
          byType: counts({ pilot: 2, deployment: 2, order: 1 }),
          series: [
            { quarter: '2026-Q3', total: 3, byType: counts({ pilot: 2, deployment: 1 }) },
            { quarter: '2026-Q4', total: 2, byType: counts({ deployment: 1, order: 1 }) },
            // 기간 밖 분기는 버린다
            { quarter: '2025-Q1', total: 9, byType: counts({ pilot: 9 }) },
          ],
        });
      return ff(id, 0);
    }),
    industryMatrix: [
      { formFactor: 'biped_humanoid', industry: 'automotive', signals: 4, pilot: 2, field: 1, latestDate: '2026-10-02' },
      { formFactor: 'biped_humanoid', industry: 'other', signals: 6, pilot: 1, field: 2, latestDate: '2026-11-20' },
      { formFactor: 'wheeled_humanoid', industry: 'logistics', signals: 5, pilot: 2, field: 3, latestDate: '2026-11-11' },
      { formFactor: 'wheeled_humanoid', industry: 'automotive', signals: 1, pilot: 0, field: 1, latestDate: '2026-08-01' },
      { formFactor: 'amr', industry: 'food', signals: 0, pilot: 0, field: 0, latestDate: '2026-01-01' },
    ],
    findings: [],
    lastRun: { ranAt: '2026-12-02T20:50:00.000Z', scanned: 300, extracted: 14, autoAccepted: 9, pending: 5 },
  };
}

function adminStatus(partial: Partial<DemandAdminStatus> = {}): DemandAdminStatus {
  return {
    enabled: true,
    apiKeyConfigured: true,
    autoAccept: true,
    lastRun: { ranAt: '2026-12-02T20:50:00.000Z', scanned: 300, extracted: 14, autoAccepted: 9, pending: 5, merged: 3, dropped: 2, appCasesSynced: 4, backlog: 120 },
    backlog: 120,
    counts: { auto_accepted: 30, approved: 6, pending: 5, rejected: 2 },
    ...partial,
  };
}

// ── 카드 정렬 ─────────────────────────────────────────────────────

describe('sortFormFactorCards', () => {
  it('puts the form factor with more cases first and zero-case ones last', () => {
    const sorted = sortFormFactorCards([ff('biped_humanoid', 2), ff('amr', 0), ff('quadruped', 9), ff('cobot_arm', 0), ff('other', 4)]);
    expect(sorted.map((x) => x.id)).toEqual(['quadruped', 'other', 'biped_humanoid', 'cobot_arm', 'amr']);
  });
  it('breaks ties by taxonomy order and does not mutate the input', () => {
    const input = [ff('amr', 3), ff('wheeled_humanoid', 3), ff('biped_humanoid', 3)];
    const sorted = sortFormFactorCards(input);
    expect(sorted.map((x) => x.id)).toEqual(['biped_humanoid', 'wheeled_humanoid', 'amr']);
    expect(input.map((x) => x.id)).toEqual(['amr', 'wheeled_humanoid', 'biped_humanoid']);
  });
});

// ── 단계 구성 ─────────────────────────────────────────────────────

describe('stage segments', () => {
  it('keeps the taxonomy order, includes zero stages, and shares sum to 1', () => {
    const segs = stageSegments(counts({ pilot: 3, deployment: 1 }));
    expect(segs.map((s) => s.id)).toEqual([...SIGNAL_TYPE_IDS]);
    expect(segs.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1);
    expect(segs.find((s) => s.id === 'pilot')).toMatchObject({ count: 3, share: 0.75, label: SIGNAL_TYPES.pilot.labelKo });
    expect(segs.find((s) => s.id === 'order')?.count).toBe(0);
  });
  it('is all zero when there are no cases, and tolerates missing keys', () => {
    expect(stageSegments(null).every((s) => s.count === 0 && s.share === 0)).toBe(true);
    expect(stageSegments({ pilot: 2 }).reduce((a, s) => a + s.count, 0)).toBe(2);
  });
  it('gives every stage its own colour', () => {
    const colors = SIGNAL_TYPE_IDS.map((id) => STAGE_COLOR[id]);
    expect(new Set(colors).size).toBe(SIGNAL_TYPE_IDS.length);
    for (const c of colors) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it('summarises the bar as text', () => {
    expect(stageSummaryText(counts({ pilot: 3, order: 1 }))).toBe(`${SIGNAL_TYPES.pilot.labelKo} 3건, ${SIGNAL_TYPES.order.labelKo} 1건`);
    expect(stageSummaryText(counts())).toBe('사례 없음');
  });
});

// ── 설명 문장 ─────────────────────────────────────────────────────

describe('explanation sentences', () => {
  it('formats counts, shares and quarters', () => {
    expect(formatCount(12345)).toBe('12,345');
    expect(formatCount(null)).toBe('-');
    expect(formatShare(0.416)).toBe('42%');
    expect(formatShare(null)).toBe('-');
    expect(quarterShortLabel('2026-Q3')).toBe('26년 3분기');
    expect(quarterFullLabel('2026-Q3')).toBe('2026년 3분기');
    expect(quarterFullLabel('unknown')).toBe('unknown');
  });
  it('says what the case count covers', () => {
    expect(caseCountSentence(12, 1234)).toBe('최근 12개월 동안 확인된 사례 1,234건');
    expect(caseCountSentence(6, 0)).toBe('최근 6개월 동안 확인된 사례 0건');
  });
  it('always attaches the disclosed-units limitation', () => {
    expect(disclosedUnitsSentence(1240)).toBe(`공개 대수 합계 1,240대. ${DISCLOSED_UNITS_LIMIT}`);
    expect(DISCLOSED_UNITS_LIMIT).toContain('밝히지 않은 사례가 더 많아 실제보다 작습니다');
  });
  it('names customers and vendors as distinct companies', () => {
    expect(companiesSentence(7, 5)).toBe('서로 다른 고객사 7곳 · 서로 다른 공급사 5곳');
  });
  it('describes the period and the last collection run', () => {
    const o = overview();
    expect(periodSentence(o)).toBe('집계 기간은 2025-12-04부터 2026-12-03까지이며, 사례가 일어난 날짜를 기준으로 셉니다.');
    const s = lastRunSentence(o.lastRun);
    expect(s).toContain('2026-12-03 05:50(한국 시간)');
    expect(s).toContain('자료 300건');
    expect(s).toContain('사례 14건');
    expect(s).toContain('9건이 바로 반영');
    expect(s).toContain('5건은 관리자 검토');
    expect(lastRunSentence(null)).toBe('아직 수집이 실행된 기록이 없습니다.');
  });
  it('gives every headline number a sentence that says what was counted', () => {
    const stats = totalsStats(overview());
    expect(stats.map((s) => `${s.value}${s.unit}`)).toEqual(['12건', '19건', '7곳', '5곳', '1,240대']);
    for (const s of stats) {
      expect(s.label.length).toBeGreaterThan(0);
      expect(s.help.length).toBeGreaterThan(15);
      expect(s.help.endsWith('니다.')).toBe(true);
    }
    expect(stats.find((s) => s.key === 'units')?.help).toBe(DISCLOSED_UNITS_LIMIT);
  });
  it('builds the method box from the shared rule values', () => {
    const blocks = methodBlocks();
    const text = (key: string) => blocks.find((b) => b.key === key)!.sentences.join(' ');
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    expect(blocks.map((b) => b.key)).toEqual(['counting', 'stages', 'units', 'maturity', 'direction', 'findings', 'limits']);

    const stages = blocks.find((b) => b.key === 'stages')!;
    expect(stages.definitions?.map((d) => d.term)).toEqual(SIGNAL_TYPE_IDS.map((id) => SIGNAL_TYPES[id].labelKo));
    expect(stages.definitions?.map((d) => d.text)).toEqual(SIGNAL_TYPE_IDS.map((id) => SIGNAL_TYPES[id].definitionKo));

    expect(text('units')).toContain(UNITS_KIND_LABEL_KO.deployed);
    expect(text('units')).toContain('실제 규모보다 작습니다');

    const maturity = text('maturity');
    expect(maturity).toContain(`${DEMAND_RULES.maturityMinBase}건보다 적으면`);
    expect(maturity).toContain(`${pct(DEMAND_RULES.maturityEarlyBelow)} 미만이면 "${MATURITY_LABEL_KO.early}"`);
    expect(maturity).toContain(`${pct(DEMAND_RULES.maturityEarlyBelow)} 이상 ${pct(DEMAND_RULES.maturityCommercialFrom)} 미만이면 "${MATURITY_LABEL_KO.transition}"`);
    expect(maturity).toContain(`${pct(DEMAND_RULES.maturityCommercialFrom)} 이상이면 "${MATURITY_LABEL_KO.commercial}"`);
    for (const id of SIGNAL_TYPE_IDS.filter((x) => SIGNAL_TYPES[x].countsInMaturity)) expect(maturity).toContain(SIGNAL_TYPES[id].labelKo);

    const direction = text('direction');
    expect(direction).toContain(`${DEMAND_RULES.directionMinBase}건보다 적으면 "${DIRECTION_LABEL_KO.insufficient}"`);
    expect(direction).toContain(`${pct(DEMAND_RULES.directionChangeRatio)} 이상 많으면 "${DIRECTION_LABEL_KO.rising}"`);
    expect(direction).toContain(`${pct(DEMAND_RULES.directionChangeRatio)} 이상 적으면 "${DIRECTION_LABEL_KO.falling}"`);
    expect(direction).toContain('진행 중인 분기');

    const findings = text('findings');
    expect(findings).toContain(`${DEMAND_RULES.findingGrowthMinRecent}건 이상`);
    expect(findings).toContain(`${pct(DEMAND_RULES.findingGrowthRatio)} 이상 많으면`);
    expect(findings).toContain(`최근 ${DEMAND_RULES.findingNewCellDays}일 안`);
    expect(findings).toContain(`${DEMAND_RULES.findingNewCellMin}건 이상이면 새로 나타난 조합`);
    expect(findings).toContain(`최근 ${DEMAND_RULES.findingScaleDays}일 안`);
    expect(findings).toContain(`${DEMAND_RULES.findingScaleUnits}대 이상`);
    expect(findings).toContain(`${DEMAND_RULES.findingConcentrationMinSignals}건 이상`);
    expect(findings).toContain(`${pct(DEMAND_RULES.findingConcentrationShare)} 이상이면 한 산업에 몰린`);
  });
  it('says which numbers follow the chosen period and which do not', () => {
    expect(DEMAND_TEXT.periodHelp).toBe(
      '기간을 바꾸면 사례 건수, 단계 구성, 성숙도, 그래프, 표, 목록이 그 기간의 사례만으로 다시 계산됩니다. 방향과 눈에 띄는 흐름은 기간과 별개로 최근 분기를 기준으로 합니다.'
    );
    expect(DEMAND_TEXT.periodHelp).not.toContain('모든 숫자와 그래프');
    expect(DEMAND_TEXT.findingsIntro).not.toContain('집계 기간의 사례에서');
    expect(DEMAND_TEXT.findingsIntro).toContain('집계 기간과는 별개로 계산합니다.');
    const blocks = methodBlocks();
    const text = (key: string) => blocks.find((b) => b.key === key)!.sentences.join(' ');
    expect(text('direction')).toContain('방향은 위에서 고른 집계 기간과 별개로 계산합니다.');
    expect(text('direction')).toContain('6개월을 골라도 최근 2개 분기와 그 앞 2개 분기를 비교합니다.');
    expect(text('findings')).toContain('눈에 띄는 흐름도 위에서 고른 집계 기간과 별개로');
    for (const s of collectStrings([DEMAND_TEXT, blocks])) expect(s.includes('모든 숫자와 그래프'), s).toBe(false);
  });
  it('labels findings and limits their evidence ids', () => {
    expect(Object.keys(FINDING_KIND_LABEL).sort()).toEqual(['concentration', 'conversion', 'growth', 'new_cell', 'scale', 'slowdown']);
    expect(findingKindLabel('growth')).toBe('증가');
    expect(findingKindLabel('something_new')).toBe('그 밖의 흐름');
    const many = Array.from({ length: 30 }, (_, i) => `id-${i}`);
    expect(findingEvidenceIds({ evidenceSignalIds: ['a', 'a', '', 'b'] })).toEqual(['a', 'b']);
    expect(findingEvidenceIds({ evidenceSignalIds: many })).toHaveLength(DEMAND_MAX_IDS);
    expect(findingEvidenceButton({ evidenceSignalIds: ['a', 'b', 'c'] })).toBe('근거 사례 3건 보기');
    expect(findingScopeLabel({ formFactor: 'wheeled_humanoid', industry: 'logistics' })).toBe(`${FORM_FACTORS.wheeled_humanoid.labelKo} · ${INDUSTRIES.logistics.labelKo}`);
    expect(findingScopeLabel({ formFactor: 'amr', industry: null })).toBe(FORM_FACTORS.amr.labelKo);
  });
  it('tells which form factor is selected without needing a particle', () => {
    expect(selectionSentence(null)).toContain('전체 폼팩터의 사례');
    for (const id of FORM_FACTOR_IDS) expect(selectionSentence(id)).toContain(`선택한 폼팩터는 ${FORM_FACTORS[id].labelKo}입니다.`);
  });
  it('drops empty ranked groups and zero-count entries', () => {
    const groups = rankedGroups({
      topIndustries: [
        { id: 'logistics', signals: 5 },
        { id: 'other', signals: 0 },
      ],
      topTasks: [],
      topVendors: [{ name: 'Agility Robotics', signals: 3 }],
      topCustomers: [{ name: 'GXO', signals: 0 }],
    });
    expect(groups.map((g) => g.key)).toEqual(['industries', 'vendors']);
    expect(groups[0]!.items).toEqual([{ key: 'logistics', label: INDUSTRIES.logistics.labelKo, count: 5 }]);
    for (const g of groups) expect(g.help.endsWith('건수입니다.')).toBe(true);
  });
});

// ── 조회 쿼리 조립 ────────────────────────────────────────────────

describe('buildSignalQueryParams', () => {
  it('sends only the filters that have a value', () => {
    expect(buildSignalQueryParams({})).toEqual({ months: '12', page: '1', limit: String(DEMAND_PAGE_SIZE) });
    expect(buildSignalQueryParams({ ...EMPTY_LIST_FILTERS, months: 24, page: 3, limit: 30 })).toEqual({ months: '24', page: '3', limit: '30' });
    expect(
      buildSignalQueryParams({ formFactor: 'wheeled_humanoid', industry: 'logistics', task: 'tote_transport', signalType: 'pilot', region: 'us', q: '  Digit  ', months: 6, page: 2, limit: 12 })
    ).toEqual({ formFactor: 'wheeled_humanoid', industry: 'logistics', task: 'tote_transport', signalType: 'pilot', region: 'us', q: 'Digit', months: '6', page: '2', limit: '12' });
  });
  it('clamps page and limit to the range the API accepts', () => {
    expect(buildSignalQueryParams({ page: 0, limit: 0 })).toMatchObject({ page: '1', limit: String(DEMAND_PAGE_SIZE) });
    expect(buildSignalQueryParams({ page: -4, limit: 5000 })).toMatchObject({ page: '1', limit: '100' });
    expect(buildSignalQueryParams({ page: 2.9, limit: 30.4 })).toMatchObject({ page: '2', limit: '30' });
    expect(buildSignalQueryParams({ months: 'all' })).toMatchObject({ months: 'all' });
  });
  it('shows evidence by ids only: other filters are dropped and the period is widened', () => {
    const params = buildSignalQueryParams({ ids: ['a', 'b', 'a', ' '], formFactor: 'amr', industry: 'food', q: 'x', months: 6, page: 1 });
    expect(params).toEqual({ ids: 'a,b', months: 'all', page: '1', limit: String(DEMAND_PAGE_SIZE) });
    const many = Array.from({ length: 40 }, (_, i) => `id-${i}`);
    expect(buildSignalQueryParams({ ids: many }).ids!.split(',')).toHaveLength(DEMAND_MAX_IDS);
    expect(buildSignalQueryParams({ ids: [] })).not.toHaveProperty('ids');
  });
  it('encodes the query string', () => {
    expect(buildSignalQueryString({ q: 'GXO 물류', page: 1, limit: 12 })).toBe(`q=GXO+${encodeURIComponent('물류')}&months=12&page=1&limit=12`);
  });
  it('knows whether any filter is active and counts pages', () => {
    expect(hasActiveFilters(EMPTY_LIST_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_LIST_FILTERS, q: '   ' })).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_LIST_FILTERS, region: 'korea' })).toBe(true);
    expect(totalPages(0, 12)).toBe(1);
    expect(totalPages(12, 12)).toBe(1);
    expect(totalPages(13, 12)).toBe(2);
    expect(listRangeSentence(40, 2, 12, 12)).toBe('조건에 맞는 사례 40건 가운데 13번째부터 24번째까지 보고 있습니다.');
    expect(listRangeSentence(0, 1, 12, 0)).toBe('조건에 맞는 사례 0건');
    expect(pageSentence(2, 4)).toBe('전체 4쪽 가운데 2쪽');
    expect(evidenceModeSentence('물류에서 바퀴형 휴머노이드 사례가 늘고 있습니다.', 3)).toBe('"물류에서 바퀴형 휴머노이드 사례가 늘고 있습니다."의 근거가 된 사례 3건만 보고 있습니다.');
  });
  it('offers every taxonomy value as a filter option', () => {
    expect(FORM_FACTOR_OPTIONS).toHaveLength(8);
    expect(STAGE_OPTIONS).toHaveLength(6);
    expect(INDUSTRY_OPTIONS).toHaveLength(18);
    expect(TASK_OPTIONS).toHaveLength(18);
    expect(REGION_OPTIONS.map((o) => o.label)).toEqual(Object.values(REGION_LABEL_KO));
  });
});

// ── 그래프·표 데이터 ──────────────────────────────────────────────

describe('buildQuarterChartRows', () => {
  it('adds up all form factors per quarter and keeps empty quarters', () => {
    const rows = buildQuarterChartRows(overview(), null);
    expect(rows.map((r) => r.quarter)).toEqual(['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
    expect(rows.map((r) => r.total)).toEqual([0, 2, 6, 4]);
    expect(rows[2]).toMatchObject({ pilot: 3, deployment: 2, announcement: 1, order: 0, label: '26년 3분기', fullLabel: '2026년 3분기', isCurrent: false });
    expect(rows[3]).toMatchObject({ deployment: 2, order: 2, isCurrent: true });
    for (const r of rows) expect(SIGNAL_TYPE_IDS.reduce((a, id: SignalTypeId) => a + r[id], 0)).toBe(r.total);
  });
  it('narrows to the selected form factor', () => {
    const rows = buildQuarterChartRows(overview(), 'wheeled_humanoid');
    expect(rows.map((r) => r.total)).toEqual([0, 0, 3, 2]);
    expect(buildQuarterChartRows(overview(), 'amr').every((r) => r.total === 0)).toBe(true);
  });
  it('states what the chart covers', () => {
    const o = overview();
    expect(chartScopeSentence(null, 12, buildQuarterChartRows(o, null))).toBe('전체 폼팩터의 최근 12개월 사례 12건을 분기별로 나눈 그래프입니다.');
    expect(chartScopeSentence('wheeled_humanoid', 12, buildQuarterChartRows(o, 'wheeled_humanoid'))).toBe(`${FORM_FACTORS.wheeled_humanoid.labelKo}의 최근 12개월 사례 5건을 분기별로 나눈 그래프입니다.`);
  });
});

describe('buildMatrixView', () => {
  it('orders industries by case count with the catch-all column last, and rows by case count', () => {
    const view = buildMatrixView(overview(), null);
    expect(view.industries.map((i) => i.id)).toEqual(['automotive', 'logistics', 'other']);
    expect(view.industries.map((i) => i.total)).toEqual([5, 5, 6]);
    expect(view.rows.map((r) => r.formFactor)).toEqual(['biped_humanoid', 'wheeled_humanoid']);
    expect(view.rows.map((r) => r.total)).toEqual([10, 6]);
    const [biped, wheeled] = view.rows;
    expect(biped!.cells.map((c) => c?.count ?? null)).toEqual([4, null, 6]);
    expect(wheeled!.cells.map((c) => c?.count ?? null)).toEqual([1, 5, null]);
    expect(biped!.cells[2]!.intensity).toBe(1);
    expect(wheeled!.cells[1]!.explain).toBe(`${FORM_FACTORS.wheeled_humanoid.labelKo}, ${INDUSTRIES.logistics.labelKo}: 사례 5건 (실증 2건, 현장 사용 3건). 가장 최근 사례는 2026-11-11입니다.`);
  });
  it('lists form factors without cases instead of drawing empty rows', () => {
    const view = buildMatrixView(overview(), null);
    expect(view.omitted).toHaveLength(6);
    expect(view.omitted).toContain(FORM_FACTORS.amr.labelKo);
    expect(matrixOmittedSentence(view.omitted)).toContain('사례가 없는 폼팩터 6종(');
    expect(matrixOmittedSentence([])).toBe('');
  });
  it('keeps only the selected form factor and its industries', () => {
    const view = buildMatrixView(overview(), 'wheeled_humanoid');
    expect(view.rows.map((r) => r.formFactor)).toEqual(['wheeled_humanoid']);
    expect(view.industries.map((i) => i.id)).toEqual(['logistics', 'automotive']);
    expect(view.omitted).toEqual([]);
    expect(buildMatrixView(overview(), 'amr').rows).toEqual([]);
  });
});

// ── 사례 카드 ─────────────────────────────────────────────────────

describe('case card text', () => {
  it('marks dates that fall back to the publication date', () => {
    expect(eventDateText({ eventDate: '2026-09-14', eventDateBasis: 'stated' })).toBe('2026-09-14');
    expect(eventDateText({ eventDate: '2026-09-14', eventDateBasis: 'published' })).toBe('2026-09-14 (게시일 기준)');
  });
  it('writes disclosed units with their kind', () => {
    expect(unitsText(500, 'ordered')).toBe(`${UNITS_KIND_LABEL_KO.ordered} 500대`);
    expect(unitsText(12000, 'capacity_per_year')).toBe(`${UNITS_KIND_LABEL_KO.capacity_per_year} 12,000대`);
    expect(unitsText(40, null)).toBe('공개 대수 40대');
    expect(unitsText(null, 'deployed')).toBe('');
    expect(unitsText(0, 'deployed')).toBe('');
  });
  it('labels the evidence grade and extra sources', () => {
    expect(evidenceGradeText('A')).toBe(`근거: ${EVIDENCE_GRADE_LABEL_KO.A}`);
    expect(extraSourcesLabel(2)).toBe('같은 일을 다룬 다른 자료 2건');
  });
  it('shows classification chips only when the value is known', () => {
    expect(caseChips({ formFactor: 'wheeled_humanoid', industry: 'logistics', task: 'tote_transport', region: 'us' }).map((c) => `${c.kind}:${c.label}`)).toEqual([
      `폼팩터:${FORM_FACTORS.wheeled_humanoid.labelKo}`,
      `산업:${INDUSTRIES.logistics.labelKo}`,
      `작업:${TASKS.tote_transport.labelKo}`,
      `지역:${REGION_LABEL_KO.us}`,
    ]);
    expect(caseChips({ formFactor: 'other', industry: 'other', task: 'other', region: 'unknown' })).toHaveLength(1);
  });
  it('lists only the names that were disclosed', () => {
    expect(caseParties({ vendorName: 'Agility Robotics', robotName: 'Digit', customerName: null })).toEqual([
      { kind: '공급사', name: 'Agility Robotics' },
      { kind: '로봇', name: 'Digit' },
    ]);
    expect(caseParties({ vendorName: null, robotName: null, customerName: null })).toEqual([]);
  });
  it('lets only https links through, and thumbnails only from the YouTube image host', () => {
    expect(safeExternalHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeExternalHref('http://example.com/a')).toBe('');
    expect(safeExternalHref('javascript:alert(1)')).toBe('');
    expect(safeExternalHref('https://user:pw@example.com/')).toBe('');
    expect(safeExternalHref(null)).toBe('');
    expect(safeExternalHref(`https://example.com/${'a'.repeat(2100)}`)).toBe('');
    expect(safeThumbnailSrc('https://i.ytimg.com/vi/abc123/hqdefault.jpg')).toBe('https://i.ytimg.com/vi/abc123/hqdefault.jpg');
    expect(safeThumbnailSrc('https://evil.example.com/vi/abc/hqdefault.jpg')).toBe('');
    expect(safeThumbnailSrc('https://i.ytimg.com:8443/vi/abc/hqdefault.jpg')).toBe('');
    expect(safeThumbnailSrc(null)).toBe('');
  });
});

// ── 관리자 카드 ───────────────────────────────────────────────────

describe('admin card text', () => {
  it('explains every reason code a case can wait for', () => {
    for (const code of ['unmatched_vendor', 'abbreviated_vendor', 'auto_accept_off', 'ungrounded_robot', 'ungrounded_vendor', 'ungrounded_customer', 'ungrounded_units', 'type_not_corroborated', 'weak_source', 'input_flagged']) {
      expect(REVIEW_REASON_TEXT[code], code).toBeTruthy();
      expect(reviewReasonText(code).endsWith('니다.')).toBe(true);
    }
    expect(reviewReasonText('abbreviated_vendor')).toBe('공급사 이름이 줄인 형태로만 등록된 회사와 맞아, 같은 회사인지 확인이 필요합니다.');
    expect(reviewReasonTexts(['abbreviated_vendor'])).toEqual([REVIEW_REASON_TEXT.abbreviated_vendor]);
    expect(reviewReasonText('brand_new_code')).toBe('그 밖의 사유입니다 (코드 brand_new_code).');
    expect(reviewReasonTexts(['weak_source', 'weak_source', 'ungrounded_units'])).toEqual([REVIEW_REASON_TEXT.weak_source, REVIEW_REASON_TEXT.ungrounded_units]);
    expect(reviewReasonTexts([])).toEqual(['대기 사유가 기록되지 않았습니다.']);
    expect(reviewReasonTexts(null)).toHaveLength(1);
  });
  it('attaches a sentence to every status value', () => {
    const items = adminStatusItems(adminStatus());
    expect(items.map((i) => i.key)).toEqual(['enabled', 'apiKey', 'autoAccept', 'backlog', 'pending', 'published']);
    expect(items.map((i) => i.value)).toEqual(['켜짐', '설정됨', '켜짐', '120건', '5건', '36건']);
    for (const it of items) expect(it.help.endsWith('니다.')).toBe(true);
    expect(items.find((i) => i.key === 'published')!.help).toContain('자동으로 반영된 30건과 관리자가 승인한 6건');
    expect(items.find((i) => i.key === 'pending')!.tone).toBe('warn');
  });
  it('warns when extraction cannot run', () => {
    const items = adminStatusItems(adminStatus({ enabled: false, apiKeyConfigured: false, autoAccept: false, counts: { auto_accepted: 0, approved: 0, pending: 0, rejected: 0 } }));
    expect(items.slice(0, 3).map((i) => i.value)).toEqual(['꺼짐', '설정되지 않음', '꺼짐']);
    expect(items.slice(0, 2).map((i) => i.tone)).toEqual(['warn', 'warn']);
    expect(items.find((i) => i.key === 'pending')!.tone).toBe('none');
  });
  it('summarises the last run in sentences', () => {
    const lines = adminLastRunSentences(adminStatus().lastRun);
    expect(lines[0]).toBe('마지막 실행은 2026-12-03 05:50(한국 시간)입니다.');
    expect(lines[1]).toContain('자료 300건을 살펴 사례 14건');
    expect(lines[2]).toContain('합친 것이 3건');
    expect(lines[2]).toContain('옮긴 것이 4건');
    expect(lines[4]).toContain('남은 자료는 120건');
    expect(adminLastRunSentences(null)).toEqual(['아직 실행된 기록이 없습니다.']);
    const skipped = adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, skipped: 'no_api_key' });
    expect(skipped).toHaveLength(2);
    expect(skipped[1]).toContain('API 키가 없어');
  });
  it('does not pin the dropped count on a single cause', () => {
    const lines = adminLastRunSentences(adminStatus().lastRun);
    expect(lines[3]).toBe(`사례로 쓰지 않고 버린 것이 2건입니다. ${DROPPED_REASONS_NOTE}`);
    expect(DROPPED_REASONS_NOTE).toContain('출처 주소가 올바르지 않거나');
    expect(DROPPED_REASONS_NOTE).toContain('이미 반려된 일이 다시 나온 경우 등입니다.');
    const all = lines.join(' ');
    expect(all).not.toContain('모두 확인하지 못해 버린');
    expect(all).not.toMatch(/확인하지 못해 버린 것이 \d/);
    // 버린 건수가 오지 않으면 그 문장도 없다
    const noDropped = adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 1, extracted: 0, autoAccepted: 0, pending: 0 });
    expect(noDropped.join(' ')).not.toContain('버린 것');
  });
  it('says the kill switch stops manual runs too, and the card blocks the button', () => {
    const off = adminStatusItems(adminStatus({ enabled: false })).find((i) => i.key === 'enabled')!;
    expect(off.value).toBe('꺼짐');
    expect(off.help).toBe(ADMIN_TEXT.runDisabledNote);
    expect(off.help).toContain('매일 새벽 실행과 "지금 실행" 모두 자료를 처리하지 않습니다.');
    expect(off.help).toContain('서버 설정에서 다시 켜야 합니다.');
    expect(off.help).not.toContain('눌렀을 때만');
    const on = adminStatusItems(adminStatus()).find((i) => i.key === 'enabled')!;
    expect(on.help).not.toContain('눌렀을 때만');
    for (const s of collectStrings([ADMIN_TEXT, adminStatusItems(adminStatus({ enabled: false }))])) expect(s.includes('눌렀을 때만'), s).toBe(false);
    const skipped = adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, skipped: 'disabled' });
    expect(skipped[1]).toContain('자료를 처리하지 않고 기록만 남겼습니다.');
    const card = fs.readFileSync(path.join(SRC, 'components/admin/DemandSignalsCard.tsx'), 'utf-8');
    expect(card).toContain('disabled={x.running || extractionOff}');
    expect(card).toContain('{ADMIN_TEXT.runDisabledNote} {ADMIN_TEXT.runDisabledButton}');
  });
  it('writes a one-line meta for a case', () => {
    expect(adminCaseMeta({ eventDate: '2026-09-14', eventDateBasis: 'published', formFactor: 'biped_humanoid', signalType: 'pilot', evidenceGrade: 'B' })).toBe(
      `2026-09-14 (게시일 기준) · ${FORM_FACTORS.biped_humanoid.labelKo} · ${SIGNAL_TYPES.pilot.labelKo} · ${EVIDENCE_GRADE_LABEL_KO.B}`
    );
  });
});

// ── 문구 규칙: 쓰지 않는 낱말, 묻는 문장·시키는 문장 ──────────────

/** 값 안의 모든 문자열을 모은다 */
function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) collectStrings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) collectStrings(v, out);
  return out;
}

function viewModelStrings(): string[] {
  const o = overview();
  const withData: DemandOverview = {
    ...o,
    formFactors: o.formFactors.map((f) =>
      f.signals > 0 ? { ...f, topIndustries: [{ id: 'logistics', signals: 3 }], topTasks: [{ id: 'kitting', signals: 2 }], topVendors: [{ name: 'Figure AI', signals: 2 }], topCustomers: [{ name: 'BMW', signals: 1 }] } : f
    ),
  };
  return collectStrings([
    DEMAND_TEXT,
    ADMIN_TEXT,
    DISCLOSED_UNITS_LIMIT,
    FINDING_KIND_LABEL,
    REVIEW_REASON_TEXT,
    REVIEW_STATE_LABEL,
    ORIGIN_LABEL,
    FORM_FACTOR_OPTIONS,
    INDUSTRY_OPTIONS,
    TASK_OPTIONS,
    STAGE_OPTIONS,
    REGION_OPTIONS,
    methodBlocks(),
    totalsStats(o),
    periodSentence(o),
    lastRunSentence(o.lastRun),
    lastRunSentence(null),
    FORM_FACTOR_IDS.map((id) => selectionSentence(id)),
    selectionSentence(null),
    caseCountSentence(12, 3),
    disclosedUnitsSentence(100),
    companiesSentence(1, 2),
    withData.formFactors.map((f) => rankedGroups(f)),
    withData.formFactors.map((f) => stageSegments(f.byType)),
    stageSummaryText(counts({ pilot: 1 })),
    stageSummaryText(counts()),
    chartScopeSentence(null, 12, buildQuarterChartRows(o, null)),
    buildQuarterChartRows(o, null).map((r) => [r.label, r.fullLabel]),
    buildMatrixView(o, null),
    matrixOmittedSentence(buildMatrixView(o, null).omitted),
    listRangeSentence(40, 2, 12, 12),
    listRangeSentence(0, 1, 12, 0),
    pageSentence(1, 3),
    evidenceModeSentence('머리 문장', 2),
    findingEvidenceButton({ evidenceSignalIds: ['a'] }),
    findingKindLabel('unknown'),
    eventDateText({ eventDate: '2026-01-01', eventDateBasis: 'published' }),
    unitsText(10, 'deployed'),
    unitsText(10, null),
    evidenceGradeText('A'),
    evidenceGradeText('B'),
    evidenceGradeText('C'),
    extraSourcesLabel(2),
    caseChips({ formFactor: 'amr', industry: 'food', task: 'delivery', region: 'korea' }),
    caseParties({ vendorName: 'A', robotName: 'B', customerName: 'C' }),
    reviewReasonTexts(['weak_source', 'unknown_code']),
    reviewReasonTexts([]),
    adminStatusItems(adminStatus()),
    adminStatusItems(adminStatus({ enabled: false, apiKeyConfigured: false, autoAccept: false })),
    adminLastRunSentences(adminStatus().lastRun),
    adminLastRunSentences(null),
    adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, skipped: 'no_api_key' }),
    adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, skipped: 'other_reason' }),
    adminCaseMeta({ eventDate: '2026-09-14', eventDateBasis: 'stated', formFactor: 'amr', signalType: 'order', evidenceGrade: 'C' }),
    // 분류 체계에서 가져와 화면에 그대로 쓰는 문구
    FORM_FACTORS,
    SIGNAL_TYPES,
    INDUSTRIES,
    TASKS,
    REGION_LABEL_KO,
    UNITS_KIND_LABEL_KO,
    EVIDENCE_GRADE_LABEL_KO,
    MATURITY_LABEL_KO,
    DIRECTION_LABEL_KO,
  ]);
}

const SRC = path.resolve(__dirname, '..');

/** 이 기능의 화면 소스 — 페이지, 화면 조각, 관리자 카드, 뷰모델, 타입 */
function screenSourceFiles(): string[] {
  const demandDir = path.join(SRC, 'components/demand');
  return [
    'app/demand/page.tsx',
    ...fs
      .readdirSync(demandDir)
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => `components/demand/${f}`),
    'components/admin/DemandSignalsCard.tsx',
    'components/admin/useDemandSignalsAdmin.ts',
    'lib/demand-view.ts',
    'types/demand.ts',
  ];
}

/** 소스에서 한글이 든 문자열 리터럴과 JSX 글자를 뽑는다(주석 포함 — 주석에도 쓰지 않는다) */
function koreanFragments(source: string): string[] {
  const out: string[] = [];
  const quoted = /'([^'\n]*[가-힣][^'\n]*)'|"([^"\n]*[가-힣][^"\n]*)"|`([^`]*[가-힣][^`]*)`/g;
  for (const m of source.matchAll(quoted)) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  const jsxText = />([^<>{}]*[가-힣][^<>{}]*)</g;
  for (const m of source.matchAll(jsxText)) out.push(m[1] ?? '');
  return out;
}

/** 묻는 문장·시키는 문장의 꼬리 */
const REQUEST_OR_QUESTION = /(습니까|입니까|할까요|일까요|을까요|나요\b|하세요|주세요|마세요|보세요|십시오|바랍니다|해 주십|[가-힣]\?)/;

describe('wording rules', () => {
  it('bans exactly the five analysis-tool words', () => {
    expect(DEMAND_BANNED_WORDS).toHaveLength(5);
    for (const w of DEMAND_BANNED_WORDS) expect(w).toMatch(/^[가-힣]{2,3}$/);
  });

  it('view-model strings never use a banned word', () => {
    const strings = viewModelStrings();
    expect(strings.length).toBeGreaterThan(300);
    for (const s of strings) for (const w of DEMAND_BANNED_WORDS) expect(s.includes(w), `"${s}" 안에 쓰지 않는 낱말`).toBe(false);
  });

  it('view-model strings never ask or instruct the reader', () => {
    for (const s of viewModelStrings()) expect(REQUEST_OR_QUESTION.test(s), `"${s}"`).toBe(false);
  });

  it('view-model sentences end in the formal declarative style', () => {
    const sentences = [
      ...DEMAND_TEXT.intro,
      DEMAND_TEXT.periodHelp,
      DEMAND_TEXT.totalsIntro,
      DEMAND_TEXT.methodIntro,
      DEMAND_TEXT.findingsIntro,
      DEMAND_TEXT.findingsEmpty,
      DEMAND_TEXT.cardsIntro,
      DEMAND_TEXT.chartIntro,
      DEMAND_TEXT.chartFootnote,
      DEMAND_TEXT.matrixIntro,
      DEMAND_TEXT.matrixHowTo,
      DEMAND_TEXT.listIntro,
      DEMAND_TEXT.listEmpty,
      DEMAND_TEXT.emptyTitle,
      DEMAND_TEXT.emptyBody,
      ...DEMAND_TEXT.emptySteps,
      DEMAND_TEXT.emptyPreview,
      DEMAND_TEXT.limitsNote,
      ADMIN_TEXT.intro,
      ADMIN_TEXT.pendingIntro,
      ADMIN_TEXT.acceptedIntro,
      ...methodBlocks().flatMap((b) => b.sentences),
    ];
    for (const s of sentences) expect(/니다\.$/.test(s), `"${s}"`).toBe(true);
  });

  it('the empty state and the findings placeholder use the agreed sentences', () => {
    expect(DEMAND_TEXT.emptyTitle).toBe('아직 수집된 수요 사례가 없습니다.');
    expect(DEMAND_TEXT.emptyBody).toBe('매일 새벽 수집된 자료에서 자동으로 추출되며, 관리자 화면에서 바로 실행할 수도 있습니다.');
    expect(DEMAND_TEXT.findingsEmpty).toBe('기준을 넘는 흐름이 아직 없습니다. 사례가 더 쌓이면 여기에 나타납니다.');
    expect(DEMAND_TEXT.chartFootnote).toBe('막대 하나는 한 분기 동안 확인된 사례 건수입니다. 이번 분기는 아직 끝나지 않아 낮게 보일 수 있습니다.');
    expect(DEMAND_TEXT.cardEmpty).toBe('아직 수집된 사례가 없습니다.');
  });

  it('screen sources never use a banned word, anywhere in the file', () => {
    const files = screenSourceFiles();
    expect(files.length).toBeGreaterThanOrEqual(12);
    for (const rel of files) {
      const src = fs.readFileSync(path.join(SRC, rel), 'utf-8');
      for (const w of DEMAND_BANNED_WORDS) expect(src.includes(w), `${rel} 안에 쓰지 않는 낱말`).toBe(false);
    }
  });

  it('Korean text in screen sources never asks or instructs the reader', () => {
    let fragments = 0;
    for (const rel of screenSourceFiles()) {
      const src = fs.readFileSync(path.join(SRC, rel), 'utf-8');
      for (const frag of koreanFragments(src)) {
        fragments += 1;
        expect(REQUEST_OR_QUESTION.test(frag), `${rel}: "${frag}"`).toBe(false);
      }
    }
    expect(fragments).toBeGreaterThan(100);
  });

  it('the changed lines in existing screens follow the same word rule', () => {
    const sidebar = fs.readFileSync(path.join(SRC, 'components/layout/Sidebar.tsx'), 'utf-8');
    expect(sidebar).toContain("{ name: '폼팩터별 수요', href: '/demand'");
    // 양산 적용 묶음의 맨 위
    const group = sidebar.slice(sidebar.indexOf("subtitle: 'Production Watch'"));
    expect(group.indexOf("href: '/demand'")).toBeLessThan(group.indexOf("href: '/tech/production'"));
    const appCases = fs.readFileSync(path.join(SRC, 'app/application-cases/page.tsx'), 'utf-8');
    expect(appCases).toContain('href="/demand"');
    expect(appCases).toContain('폼팩터별 수요 보기');
    const admin = fs.readFileSync(path.join(SRC, 'app/admin/page.tsx'), 'utf-8');
    expect(admin).toContain('<DemandSignalsCard />');
  });
});

// ── 안전 규칙: HTML 직접 삽입 금지, 외부 링크는 새 탭 + noopener noreferrer ──

describe('markup safety', () => {
  it('never injects raw HTML', () => {
    for (const rel of screenSourceFiles()) {
      const src = fs.readFileSync(path.join(SRC, rel), 'utf-8');
      expect(src.includes('dangerouslySetInnerHTML'), rel).toBe(false);
      expect(src.includes('innerHTML'), rel).toBe(false);
    }
  });
  it('opens every new-tab link with rel="noopener noreferrer"', () => {
    let links = 0;
    for (const rel of screenSourceFiles()) {
      const src = fs.readFileSync(path.join(SRC, rel), 'utf-8');
      for (const m of src.matchAll(/<a\b[^>]*>/g)) {
        const tag = m[0];
        if (!tag.includes('target="_blank"')) continue;
        links += 1;
        expect(tag.includes('rel="noopener noreferrer"'), `${rel}: ${tag}`).toBe(true);
      }
      // 외부 주소를 그대로 href 에 넣지 않는다 — 안전 검사를 거친 값(href 변수)만 쓴다
      expect(/href=\{[^}]*\.(sourceUrl|url)\}/.test(src), rel).toBe(false);
    }
    expect(links).toBeGreaterThanOrEqual(3);
  });
});
