/**
 * 집계 — 기간·분기 버킷(빈 분기 포함), 성숙도·방향 경계값, 공개 대수, 고객·공급사 수, 상위 목록, 폼팩터×산업 표, 설명 문장
 */
import { describe, it, expect } from 'vitest';
import {
  DISCLOSED_UNITS_NOTE_KO,
  aggregateDemand,
  buildIndustryMatrix,
  computeDirection,
  computeMaturity,
  customerKey,
  disclosedUnitsOf,
  resolvePeriod,
  zeroByType,
  type AggSignal,
} from '../../services/demand-aggregate.js';
import { buildDemandOverview, toLastRunBrief } from '../../services/demand-overview.js';
import { formatPercent, wordingProblems } from '../../services/demand-shared.js';
import { DEMAND_RULES, FORM_FACTOR_IDS, SIGNAL_TYPE_IDS, type SignalTypeId } from '../../types/demand-taxonomy.js';

// 2026-12-03 KST
const NOW = new Date('2026-12-03T03:00:00Z');
let seq = 0;
const sig = (over: Partial<AggSignal> = {}): AggSignal => ({
  id: `s${String(++seq).padStart(4, '0')}`, signalType: 'deployment', formFactor: 'biped_humanoid', vendorName: 'Acme Robotics', robotName: 'Atlas-X', customerName: null,
  industry: 'logistics', task: 'tote_transport', units: null, unitsKind: null, eventDate: '2026-11-01', sourceCount: 1, ...over,
});
const many = (n: number, over: Partial<AggSignal> = {}) => Array.from({ length: n }, () => sig(over));
const byType = (over: Partial<Record<SignalTypeId, number>>) => ({ ...zeroByType(), ...over });

describe('period and quarters', () => {
  it('12 months: same day a year earlier through today (KST), every quarter in between oldest first', () => {
    const p = resolvePeriod(12, NOW);
    expect(p).toMatchObject({ months: 12, periodStart: '2025-12-03', periodEnd: '2026-12-03', currentQuarter: '2026-Q4' });
    expect(p.quarters).toEqual(['2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
    expect(p.recentQuarters).toEqual(['2026-Q3', '2026-Q4']);
    expect(p.previousQuarters).toEqual(['2026-Q1', '2026-Q2']);
  });
  it('6 and 24 months', () => {
    expect(resolvePeriod(6, NOW)).toMatchObject({ periodStart: '2026-06-03', quarters: ['2026-Q2', '2026-Q3', '2026-Q4'] });
    expect(resolvePeriod(24, NOW)).toMatchObject({ periodStart: '2024-12-03' });
    expect(resolvePeriod(24, NOW).quarters).toHaveLength(9);
  });
  it('uses the KST calendar day (15:00 UTC is already the next day)', () => {
    expect(resolvePeriod(12, new Date('2026-12-31T15:00:00Z'))).toMatchObject({ periodEnd: '2027-01-01', currentQuarter: '2027-Q1' });
  });
  it('period boundaries: the start day and today are inside, the day before and tomorrow are outside', () => {
    const a = aggregateDemand(
      [sig({ eventDate: '2025-12-03' }), sig({ eventDate: '2026-12-03' }), sig({ eventDate: '2025-12-02' }), sig({ eventDate: '2026-12-04' })],
      { months: 12, now: NOW },
    );
    expect(a.totals.signals).toBe(2);
  });
});

describe('series', () => {
  it('lists every quarter of the period, including empty ones, with per-stage counts', () => {
    const a = aggregateDemand(
      [sig({ eventDate: '2026-01-15', signalType: 'pilot' }), sig({ eventDate: '2026-02-01', signalType: 'pilot' }), sig({ eventDate: '2026-10-01', signalType: 'order' })],
      { months: 12, now: NOW },
    );
    const biped = a.formFactors.find((f) => f.id === 'biped_humanoid')!;
    expect(biped.series.map((s) => s.quarter)).toEqual(a.quarters);
    expect(biped.series.map((s) => s.total)).toEqual([0, 2, 0, 0, 1]);
    expect(biped.series[1]!.byType).toEqual(byType({ pilot: 2 }));
    expect(biped.series[2]!.byType).toEqual(zeroByType());
    expect(biped.series[4]!.byType.order).toBe(1);
    // 분기 합 = 기간 건수
    expect(biped.series.reduce((n, s) => n + s.total, 0)).toBe(biped.signals);
  });
});

describe('maturity (base = pilot + deployment + order, field = deployment + order)', () => {
  it('base below the minimum -> insufficient, whatever the share', () => {
    expect(DEMAND_RULES.maturityMinBase).toBe(4);
    const m = computeMaturity(byType({ deployment: 3 }));
    expect(m).toMatchObject({ level: 'insufficient', baseCount: 3, fieldCount: 3, fieldShare: 1 });
    expect(computeMaturity(zeroByType())).toMatchObject({ level: 'insufficient', baseCount: 0, fieldCount: 0, fieldShare: null });
  });
  it('base exactly at the minimum is judged', () => {
    expect(computeMaturity(byType({ pilot: 4 })).level).toBe('early');
  });
  it('share boundaries: below 30% early, exactly 30% transition, just under 60% transition, exactly 60% commercial', () => {
    expect(computeMaturity(byType({ pilot: 8, deployment: 2 }))).toMatchObject({ level: 'early', fieldShare: 0.2 });
    expect(computeMaturity(byType({ pilot: 71, deployment: 29 }))).toMatchObject({ level: 'early' }); // 29%
    expect(computeMaturity(byType({ pilot: 7, deployment: 3 }))).toMatchObject({ level: 'transition', fieldShare: 0.3 }); // 30%
    expect(computeMaturity(byType({ pilot: 41, order: 59 }))).toMatchObject({ level: 'transition' }); // 59%
    expect(computeMaturity(byType({ pilot: 4, deployment: 3, order: 3 }))).toMatchObject({ level: 'commercial', fieldShare: 0.6 }); // 60%
    expect(computeMaturity(byType({ deployment: 5 }))).toMatchObject({ level: 'commercial', fieldShare: 1 });
  });
  it('announcement, production ramp-up and discontinued do not count', () => {
    expect(computeMaturity(byType({ announcement: 50, production_rampup: 50, discontinued: 50, pilot: 2 }))).toMatchObject({ level: 'insufficient', baseCount: 2, fieldCount: 0 });
  });
  it('explains the counts and the thresholds in a sentence', () => {
    expect(computeMaturity(byType({ pilot: 7, deployment: 5 })).explainKo).toBe('실증과 현장 사용을 합친 12건 중 현장 사용이 5건으로 41.6%입니다. 30% 이상 60% 미만이면 배치로 넘어가는 중으로 봅니다.');
    expect(computeMaturity(byType({ pilot: 9, deployment: 1 })).explainKo).toBe('실증과 현장 사용을 합친 10건 중 현장 사용이 1건으로 10%입니다. 30% 미만이면 실증 위주로 봅니다.');
    expect(computeMaturity(byType({ pilot: 1, deployment: 9 })).explainKo).toBe('실증과 현장 사용을 합친 10건 중 현장 사용이 9건으로 90%입니다. 60% 이상이면 현장 사용 위주로 봅니다.');
    expect(computeMaturity(byType({ pilot: 2 })).explainKo).toBe('실증과 현장 사용을 합친 사례가 2건입니다. 4건 이상 모여야 단계를 가늠할 수 있어 판단 보류로 둡니다.');
  });
});

describe('percentages in sentences never contradict the label (floored to one decimal)', () => {
  it('formatPercent floors to one decimal and drops ".0"', () => {
    expect(formatPercent(8, 27)).toBe('29.6%'); // 29.63
    expect(formatPercent(3, 10)).toBe('30%');
    expect(formatPercent(599, 1000)).toBe('59.9%');
    expect(formatPercent(5999, 10000)).toBe('59.9%'); // 59.99 → 내림
    expect(formatPercent(6, 10)).toBe('60%');
    expect(formatPercent(2999, 10000)).toBe('29.9%'); // 29.99 를 30% 로 올리지 않는다
    expect(formatPercent(1, 3)).toBe('33.3%');
    expect(formatPercent(2, 3)).toBe('66.6%');
    expect(formatPercent(0, 5)).toBe('0%');
    expect(formatPercent(5, 5)).toBe('100%');
    expect(formatPercent(1, 0)).toBe('0%');
  });

  it('the reported case: 19 pilots + 8 field uses is 29.6%, labelled early, and the sentence says so', () => {
    const m = computeMaturity(byType({ pilot: 19, deployment: 8 }));
    expect(m.level).toBe('early');
    expect(m.explainKo).toBe('실증과 현장 사용을 합친 27건 중 현장 사용이 8건으로 29.6%입니다. 30% 미만이면 실증 위주로 봅니다.');
  });

  it('boundary values 29.6% / 30.0% / 59.9% / 60.0%', () => {
    expect(computeMaturity(byType({ pilot: 19, deployment: 8 }))).toMatchObject({ level: 'early', explainKo: expect.stringContaining('29.6%입니다. 30% 미만이면') });
    expect(computeMaturity(byType({ pilot: 7, deployment: 3 }))).toMatchObject({ level: 'transition', explainKo: expect.stringContaining('30%입니다. 30% 이상 60% 미만이면') });
    expect(computeMaturity(byType({ pilot: 401, deployment: 599 }))).toMatchObject({ level: 'transition', explainKo: expect.stringContaining('59.9%입니다. 30% 이상 60% 미만이면') });
    expect(computeMaturity(byType({ pilot: 4, order: 6 }))).toMatchObject({ level: 'commercial', explainKo: expect.stringContaining('60%입니다. 60% 이상이면') });
  });

  it('for every count combination the percentage shown agrees with the label', () => {
    for (let base = DEMAND_RULES.maturityMinBase; base <= 120; base++) {
      for (let field = 0; field <= base; field++) {
        const m = computeMaturity(byType({ pilot: base - field, deployment: field }));
        const shown = Number(/으로 ([\d.]+)%입니다/.exec(m.explainKo)![1]);
        const expected = shown < 30 ? 'early' : shown >= 60 ? 'commercial' : 'transition';
        expect(m.level, `${field}/${base} shown ${shown}%`).toBe(expected);
      }
    }
  });

  it('the direction sentence states counts and the threshold only (no computed rate that could be rounded the wrong way)', () => {
    const period = resolvePeriod(12, NOW);
    for (const [r, p] of [[129, 100], [13, 10], [71, 100], [7, 10], [6, 0]] as const) {
      const percents = [...computeDirection(r, p, period).explainKo.matchAll(/([\d.]+)%/g)].map((m) => m[1]);
      expect(percents, `${r} vs ${p}`).toEqual(['30']);
    }
  });
});

describe('direction (recent two quarters vs the two before)', () => {
  const period = resolvePeriod(12, NOW);
  it('fewer than the minimum in total -> insufficient', () => {
    expect(DEMAND_RULES.directionMinBase).toBe(6);
    expect(computeDirection(5, 0, period).label).toBe('insufficient');
    expect(computeDirection(1, 2, period).label).toBe('insufficient');
    expect(computeDirection(3, 2, period).label).toBe('insufficient'); // 5건
    expect(computeDirection(0, 0, period).label).toBe('insufficient');
    expect(computeDirection(3, 3, period).label).toBe('steady'); // 정확히 6건이면 판단한다
  });
  it('change boundaries: +30% rising, +29% steady, -30% falling, -29% steady', () => {
    expect(computeDirection(13, 10, period).label).toBe('rising'); // +30%
    expect(computeDirection(129, 100, period).label).toBe('steady'); // +29%
    expect(computeDirection(7, 10, period).label).toBe('falling'); // -30%
    expect(computeDirection(71, 100, period).label).toBe('steady'); // -29%
    expect(computeDirection(10, 10, period).label).toBe('steady');
  });
  it('previous = 0 uses a denominator of 1', () => {
    expect(computeDirection(6, 0, period)).toMatchObject({ label: 'rising', recent: 6, previous: 0 });
    expect(computeDirection(0, 6, period).label).toBe('falling');
  });
  it('the explanation names the quarters, the counts, the threshold and says the current quarter is not over', () => {
    expect(computeDirection(5, 2, period).explainKo).toBe(
      '최근 2개 분기(2026-Q3, 2026-Q4)에 5건, 그 앞 2개 분기(2026-Q1, 2026-Q2)에 2건입니다. 최근이 30% 이상 많으면 증가 추세로 봅니다. 이번 분기는 아직 끝나지 않았습니다.',
    );
    for (const [r, p] of [[0, 0], [5, 2], [2, 5], [5, 5]] as const) {
      const e = computeDirection(r, p, period).explainKo;
      expect(e).toContain('이번 분기는 아직 끝나지 않았습니다.');
      expect(wordingProblems(e), e).toEqual([]);
    }
  });
  it('counts by calendar quarter from the full history, so a 6-month period still compares four whole quarters', () => {
    const all = [...many(2, { eventDate: '2026-02-10' }), ...many(1, { eventDate: '2026-05-10' }), ...many(4, { eventDate: '2026-08-10' }), ...many(2, { eventDate: '2026-11-10' })];
    const six = aggregateDemand(all, { months: 6, now: NOW }).formFactors.find((f) => f.id === 'biped_humanoid')!;
    expect(six.signals).toBe(6); // 2026-06-03 이후
    expect(six.direction).toMatchObject({ recent: 6, previous: 3, label: 'rising' });
  });
  it('does not count dates after today', () => {
    const f = aggregateDemand([...many(4, { eventDate: '2026-11-10' }), sig({ eventDate: '2026-12-20' })], { months: 12, now: NOW }).formFactors[0]!;
    expect(f.direction.recent).toBe(4);
  });
});

describe('disclosed units, customers, vendors, sources', () => {
  it('sums only deployed and ordered units', () => {
    expect(disclosedUnitsOf([
      sig({ units: 100, unitsKind: 'deployed' }), sig({ units: 500, unitsKind: 'ordered' }), sig({ units: 9000, unitsKind: 'planned' }),
      sig({ units: 20000, unitsKind: 'capacity_per_year' }), sig({ units: 7, unitsKind: null }), sig({ units: null, unitsKind: 'deployed' }),
    ])).toBe(600);
    expect(DISCLOSED_UNITS_NOTE_KO).toContain('대수를 밝힌 자료만 더했고, 밝히지 않은 사례가 더 많아 실제보다 작습니다');
  });
  it('counts distinct customers and vendors by normalized name; a vendor using its own robots is not a customer', () => {
    const a = aggregateDemand(
      [
        sig({ vendorName: 'Acme Robotics', customerName: 'GXO' }), sig({ vendorName: 'acme-robotics', customerName: 'gxo' }),
        sig({ vendorName: 'Beta Labs', customerName: 'DHL' }), sig({ vendorName: 'Beta Labs', customerName: 'Beta Labs' }),
        sig({ vendorName: null, robotName: 'Lonely', customerName: null }),
      ],
      { months: 12, now: NOW },
    );
    expect(a.totals).toMatchObject({ signals: 5, customers: 2, vendors: 2 });
    expect(customerKey({ customerName: 'Beta Labs', vendorName: 'beta labs' })).toBeNull();
    const f = a.formFactors.find((x) => x.id === 'biped_humanoid')!;
    expect(f.topVendors).toEqual([{ name: 'Beta Labs', signals: 2 }, { name: 'Acme Robotics', signals: 2 }].sort((x, y) => y.signals - x.signals || (x.name < y.name ? -1 : 1)));
    expect(f.topCustomers.map((c) => c.signals)).toEqual([2, 1]);
  });
  it('sources = main source + extra sources of the cases in the period', () => {
    expect(aggregateDemand([sig({ sourceCount: 3 }), sig({ sourceCount: 1 }), sig({ sourceCount: 5, eventDate: '2020-01-01' })], { months: 12, now: NOW }).totals.sources).toBe(4);
  });
});

describe('form factor summaries and top lists', () => {
  it('lists all eight form factors in taxonomy order, zero ones included', () => {
    const a = aggregateDemand([sig({ formFactor: 'amr' })], { months: 12, now: NOW });
    expect(a.formFactors.map((f) => f.id)).toEqual([...FORM_FACTOR_IDS]);
    const empty = a.formFactors.find((f) => f.id === 'quadruped')!;
    expect(empty).toMatchObject({ signals: 0, disclosedUnits: 0, customers: 0, vendors: 0, topIndustries: [], topTasks: [], topVendors: [], topCustomers: [] });
    expect(empty.byType).toEqual(zeroByType());
    expect(empty.maturity.level).toBe('insufficient');
    expect(empty.direction.label).toBe('insufficient');
    expect(empty.series).toHaveLength(a.quarters.length);
  });
  it('top industries / tasks: most cases first, at most five, "other" always last', () => {
    const all = [
      ...many(9, { industry: 'other', task: 'other' }), ...many(5, { industry: 'automotive', task: 'kitting' }), ...many(4, { industry: 'logistics', task: 'tote_transport' }),
      ...many(3, { industry: 'battery', task: 'packing' }), ...many(2, { industry: 'food', task: 'cleaning' }), ...many(1, { industry: 'retail', task: 'delivery' }),
    ];
    const f = aggregateDemand(all, { months: 12, now: NOW }).formFactors[0]!;
    expect(f.topIndustries).toEqual([
      { id: 'automotive', signals: 5 }, { id: 'logistics', signals: 4 }, { id: 'battery', signals: 3 }, { id: 'food', signals: 2 }, { id: 'retail', signals: 1 },
    ]);
    const fewer = aggregateDemand([...many(9, { industry: 'other' }), ...many(2, { industry: 'automotive' })], { months: 12, now: NOW }).formFactors[0]!;
    expect(fewer.topIndustries).toEqual([{ id: 'automotive', signals: 2 }, { id: 'other', signals: 9 }]);
    expect(f.topTasks[0]).toEqual({ id: 'kitting', signals: 5 });
    expect(f.topTasks).toHaveLength(5);
  });
  it('byType has every stage key and adds up to the count', () => {
    const f = aggregateDemand([sig({ signalType: 'pilot' }), sig({ signalType: 'order' }), sig({ signalType: 'order' })], { months: 12, now: NOW }).formFactors[0]!;
    expect(Object.keys(f.byType)).toEqual([...SIGNAL_TYPE_IDS]);
    expect(Object.values(f.byType).reduce((a, b) => a + b, 0)).toBe(f.signals);
  });
});

describe('industry matrix', () => {
  it('has one row per form factor x industry with cases, pilot and field counts and the latest date', () => {
    const m = buildIndustryMatrix([
      sig({ signalType: 'pilot', eventDate: '2026-03-01' }), sig({ signalType: 'deployment', eventDate: '2026-09-01' }), sig({ signalType: 'order', eventDate: '2026-05-01' }),
      sig({ signalType: 'announcement', eventDate: '2026-04-01' }), sig({ formFactor: 'amr', industry: 'retail', signalType: 'pilot', eventDate: '2026-02-01' }),
    ]);
    expect(m).toEqual([
      { formFactor: 'biped_humanoid', industry: 'logistics', signals: 4, pilot: 1, field: 2, latestDate: '2026-09-01' },
      { formFactor: 'amr', industry: 'retail', signals: 1, pilot: 1, field: 0, latestDate: '2026-02-01' },
    ]);
    expect(buildIndustryMatrix([])).toEqual([]);
  });
});

describe('overview', () => {
  it('empty means no public case at all (not merely none in the period)', () => {
    expect(aggregateDemand([], { months: 12, now: NOW }).empty).toBe(true);
    const old = aggregateDemand([sig({ eventDate: '2019-01-01' })], { months: 12, now: NOW });
    expect(old.empty).toBe(false);
    expect(old.totals.signals).toBe(0);
  });
  it('buildDemandOverview has the contract keys, and the result does not depend on the input order', () => {
    const all = [...many(5, { eventDate: '2026-09-01', customerName: 'GXO' }), ...many(2, { eventDate: '2026-02-01', formFactor: 'amr', industry: 'retail', vendorName: 'Beta Labs' }), sig({ signalType: 'pilot', eventDate: '2026-01-10' })];
    const lastRun = toLastRunBrief({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 12, extracted: 3, autoAccepted: 2, pending: 1, merged: 9, backlog: 4 });
    const o = buildDemandOverview(all, { months: 12, now: NOW, lastRun });
    expect(Object.keys(o).sort()).toEqual(['currentQuarter', 'empty', 'findings', 'formFactors', 'generatedAt', 'industryMatrix', 'lastRun', 'months', 'periodEnd', 'periodStart', 'quarters', 'totals'].sort());
    expect(o.generatedAt).toBe(NOW.toISOString());
    expect(o.lastRun).toEqual({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 12, extracted: 3, autoAccepted: 2, pending: 1 });
    expect(Object.keys(o.totals).sort()).toEqual(['byType', 'customers', 'disclosedUnits', 'signals', 'sources', 'vendors']);
    expect(Object.keys(o.formFactors[0]!).sort()).toEqual(['byType', 'customers', 'direction', 'disclosedUnits', 'id', 'maturity', 'series', 'signals', 'topCustomers', 'topIndustries', 'topTasks', 'topVendors', 'vendors'].sort());
    expect(buildDemandOverview([...all].reverse(), { months: 12, now: NOW, lastRun })).toEqual(o);
    expect(toLastRunBrief(null)).toBeNull();
    expect(toLastRunBrief({ scanned: 1 })).toBeNull();
  });
  it('every explanation sentence follows the wording rules', () => {
    const o = buildDemandOverview([...many(12, { eventDate: '2026-09-01' }), ...many(3, { signalType: 'pilot', eventDate: '2026-03-01' })], { months: 12, now: NOW, lastRun: null });
    for (const f of o.formFactors) {
      expect(wordingProblems(f.maturity.explainKo), f.maturity.explainKo).toEqual([]);
      expect(wordingProblems(f.direction.explainKo), f.direction.explainKo).toEqual([]);
    }
  });
});
