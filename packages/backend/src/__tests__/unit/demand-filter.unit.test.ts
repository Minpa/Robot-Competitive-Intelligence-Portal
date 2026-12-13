/**
 * demand-filter — 모든 필터 키, AND/OR, isNew(경계 30일, 초기 수집 보정), unitsDisclosed, vendor(표기가 달라도 같은 회사), 쿼리 해석
 */
import { describe, it, expect } from 'vitest';
import { applyFilter, isEmptyFilter, matchesFilter, parseFilterQuery, periodForFilter, sortForList, type FilterContext } from '../../services/demand-filter.js';
import { DAY_MS, isDisclosedUnitsCase, isNewCase, minCreatedAtMs, newCaseContext, vendorKeyOf, type ReportSignal } from '../../services/demand-report-defs.js';

const NOW = new Date('2026-12-03T03:00:00Z');
let n = 0;
const sig = (o: Partial<ReportSignal> = {}): ReportSignal => {
  n += 1;
  return {
    id: `id-${String(n).padStart(3, '0')}`, signalType: 'pilot', formFactor: 'biped_humanoid', vendorName: 'Figure AI', robotName: null, customerName: 'BMW', industry: 'automotive', task: 'other',
    units: null, unitsKind: null, eventDate: '2026-09-10', sourceCount: 1, region: 'us', eventDateBasis: 'stated', evidenceGrade: 'B', summaryKo: 's', sourceUrl: 'https://a.example.com', sourceTitle: 't',
    createdAt: '2026-06-01T00:00:00.000Z', ...o,
  };
};
const NEW0 = newCaseContext(Date.parse('2026-01-01T00:00:00Z'), NOW);
const ctx = (over: Partial<FilterContext> = {}): FilterContext => ({ period: { periodStart: '2025-12-03', periodEnd: '2026-12-03' }, newCases: NEW0, ...over });

describe('matchesFilter', () => {
  const rows = [
    sig({ signalType: 'pilot', formFactor: 'biped_humanoid', industry: 'automotive', eventDate: '2026-01-10', task: 'fastening', region: 'korea' }),
    sig({ signalType: 'deployment', formFactor: 'biped_humanoid', industry: 'logistics', eventDate: '2026-05-10' }),
    sig({ signalType: 'order', formFactor: 'wheeled_humanoid', industry: 'logistics', eventDate: '2026-08-10', units: 50, unitsKind: 'ordered', vendorName: 'figure ai' }),
    sig({ signalType: 'discontinued', formFactor: 'quadruped', industry: 'energy_facility', eventDate: '2026-11-10', vendorName: null, robotName: 'Spot' }),
  ];
  it('every key narrows the result, arrays are OR, keys are AND', () => {
    expect(applyFilter(rows, {}, ctx())).toHaveLength(4);
    expect(applyFilter(rows, { formFactor: ['biped_humanoid'] }, ctx())).toHaveLength(2);
    expect(applyFilter(rows, { formFactor: ['biped_humanoid', 'quadruped'] }, ctx())).toHaveLength(3);
    expect(applyFilter(rows, { formFactor: ['biped_humanoid'], industry: ['logistics'] }, ctx())).toHaveLength(1);
    expect(applyFilter(rows, { industry: ['logistics', 'automotive'] }, ctx())).toHaveLength(3);
    expect(applyFilter(rows, { task: ['fastening'] }, ctx())).toHaveLength(1);
    expect(applyFilter(rows, { signalType: ['pilot', 'order'] }, ctx())).toHaveLength(2);
    expect(applyFilter(rows, { region: ['korea'] }, ctx())).toHaveLength(1);
    expect(applyFilter(rows, { quarter: ['2026-Q1'] }, ctx())).toHaveLength(1);
    expect(applyFilter(rows, { quarter: ['2026-Q1', '2026-Q4'] }, ctx())).toHaveLength(2);
    expect(applyFilter(rows, { unitsDisclosed: true }, ctx())).toHaveLength(1);
    expect(applyFilter(rows, { ids: [rows[0]!.id, rows[3]!.id] }, ctx({ period: null }))).toHaveLength(2);
  });
  it('the period is inclusive on both ends and ids lift it', () => {
    const edge = [sig({ eventDate: '2025-12-03' }), sig({ eventDate: '2026-12-03' }), sig({ eventDate: '2025-12-02' }), sig({ eventDate: '2026-12-04' })];
    expect(applyFilter(edge, {}, ctx())).toHaveLength(2);
    expect(periodForFilter({ ids: ['x'] }, ctx().period)).toBeNull();
    expect(periodForFilter({}, ctx().period)).toEqual(ctx().period);
    expect(applyFilter(edge, { ids: edge.map((e) => e.id) }, { ...ctx(), period: periodForFilter({ ids: ['x'] }, ctx().period) })).toHaveLength(4);
  });
  it('vendor matches the same company however it is written, and falls back to the robot name', () => {
    expect(applyFilter(rows, { vendor: 'Figure AI' }, ctx())).toHaveLength(3);
    expect(applyFilter(rows, { vendor: 'FIGURE-AI' }, ctx())).toHaveLength(3);
    expect(applyFilter(rows, { vendor: 'Spot' }, ctx())).toHaveLength(1);
    expect(vendorKeyOf(rows[3]!)).toBe('spot');
    expect(applyFilter(rows, { vendor: '!!!' }, ctx())).toHaveLength(0);
  });
  it('q is a case-insensitive substring over robot, vendor and customer', () => {
    expect(applyFilter(rows, {}, ctx({ q: 'bmw' }))).toHaveLength(4);
    expect(applyFilter(rows, {}, ctx({ q: 'figure' }))).toHaveLength(3);
    expect(applyFilter(rows, {}, ctx({ q: 'spot' }))).toHaveLength(1);
  });
  it('unitsDisclosed needs units>0 and deployed or ordered', () => {
    for (const [units, kind, want] of [[10, 'deployed', true], [10, 'ordered', true], [10, 'planned', false], [10, 'capacity_per_year', false], [0, 'deployed', false], [null, 'deployed', false], [10, null, false]] as const) {
      expect(isDisclosedUnitsCase({ units, unitsKind: kind }), `${units} ${kind}`).toBe(want);
      expect(matchesFilter(sig({ units, unitsKind: kind }), { unitsDisclosed: true }, ctx())).toBe(want);
    }
  });
});

describe('isNew', () => {
  const old = Date.parse('2026-01-01T00:00:00Z');
  it('is inclusive at exactly 30 days and excludes one second earlier', () => {
    const c = newCaseContext(old, NOW);
    const edge = new Date(NOW.getTime() - 30 * DAY_MS).toISOString();
    expect(isNewCase({ createdAt: edge }, c)).toBe(true);
    expect(isNewCase({ createdAt: new Date(NOW.getTime() - 30 * DAY_MS - 1000).toISOString() }, c)).toBe(false);
    expect(isNewCase({ createdAt: NOW.toISOString() }, c)).toBe(true);
  });
  it('is false for everything when the oldest collection is inside the window (initial collection)', () => {
    const young = newCaseContext(NOW.getTime() - 10 * DAY_MS, NOW);
    expect(young.suppressed).toBe(true);
    expect(isNewCase({ createdAt: NOW.toISOString() }, young)).toBe(false);
    expect(newCaseContext(NOW.getTime() - 30 * DAY_MS, NOW).suppressed).toBe(false);
    expect(newCaseContext(null, NOW).suppressed).toBe(true);
  });
  it('the filter counts only new cases and the oldest time comes from all cases', () => {
    const all = [sig({ createdAt: '2026-02-01T00:00:00Z' }), sig({ createdAt: '2026-11-20T00:00:00Z' }), sig({ createdAt: '2026-12-01T00:00:00Z' })];
    expect(minCreatedAtMs(all)).toBe(Date.parse('2026-02-01T00:00:00Z'));
    const c = ctx({ newCases: newCaseContext(minCreatedAtMs(all), NOW) });
    expect(applyFilter(all, { isNew: true }, c)).toHaveLength(2);
    expect(minCreatedAtMs([])).toBeNull();
  });
});

describe('sorting and empties', () => {
  it('sorts by event date, then first seen, then id', () => {
    const a = sig({ eventDate: '2026-05-01', createdAt: '2026-06-01T00:00:00.000Z' });
    const b = sig({ eventDate: '2026-05-01', createdAt: '2026-07-01T00:00:00.000Z' });
    const c = sig({ eventDate: '2026-06-01' });
    expect(sortForList([a, b, c]).map((x) => x.id)).toEqual([c.id, b.id, a.id]);
    expect(isEmptyFilter({})).toBe(true);
    expect(isEmptyFilter({ formFactor: [] })).toBe(true);
    expect(isEmptyFilter({ isNew: true })).toBe(false);
  });
});

describe('parseFilterQuery', () => {
  const ok = (q: Record<string, unknown>) => parseFilterQuery(q, typeof q.vendor === 'string' ? q.vendor : null, undefined);
  it('accepts single and comma separated values and flags the memory path only when needed', () => {
    expect(ok({})).toEqual({ filter: {}, needsMemoryPath: false });
    expect(ok({ formFactor: 'amr' })).toEqual({ filter: { formFactor: ['amr'] }, needsMemoryPath: false });
    expect(ok({ formFactor: 'amr,quadruped' })).toMatchObject({ filter: { formFactor: ['amr', 'quadruped'] }, needsMemoryPath: true });
    expect(ok({ quarter: '2026-Q3,2026-Q4' })).toMatchObject({ filter: { quarter: ['2026-Q3', '2026-Q4'] }, needsMemoryPath: true });
    expect(ok({ vendor: 'Figure AI' })).toMatchObject({ filter: { vendor: 'Figure AI' }, needsMemoryPath: true });
    expect(ok({ isNew: 'true' })).toMatchObject({ filter: { isNew: true }, needsMemoryPath: true });
    expect(ok({ unitsDisclosed: 'true' })).toMatchObject({ filter: { unitsDisclosed: true }, needsMemoryPath: true });
    expect(ok({ formFactor: 'amr,amr' })).toMatchObject({ filter: { formFactor: ['amr'] }, needsMemoryPath: false });
  });
  it.each([
    [{ formFactor: 'drone' }], [{ formFactor: 'amr,drone' }], [{ industry: 'space' }], [{ task: 'x' }], [{ signalType: 'x' }], [{ region: 'mars' }],
    [{ quarter: '2026-Q5' }], [{ quarter: '26-Q1' }], [{ quarter: 'Q1' }], [{ isNew: 'false' }], [{ isNew: '1' }], [{ unitsDisclosed: 'yes' }],
    [{ formFactor: ['amr', 'amr'] }], [{ formFactor: 'a,b,c,d,e,f,g,h,i' }], [{ quarter: ['2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4', '2027-Q1'].join(',') }],
  ])('rejects %j', (q) => {
    expect(ok(q as Record<string, unknown>)).toBeNull();
  });
  it('all eight form factors and eight quarters are allowed', () => {
    expect(ok({ formFactor: 'biped_humanoid,wheeled_humanoid,mobile_manipulator,quadruped,cobot_arm,industrial_arm,amr,other' })).not.toBeNull();
    expect(ok({ quarter: ['2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4'].join(',') })).not.toBeNull();
  });
});

describe('fullQuarters', () => {
  const period = { periodStart: '2026-06-03', periodEnd: '2026-12-03' };
  it('with a quarter it lifts the lower bound but keeps today as the upper bound', () => {
    expect(periodForFilter({ quarter: ['2026-Q1'], fullQuarters: true }, period)).toEqual({ periodStart: '0000-01-01', periodEnd: '2026-12-03' });
  });
  it('without a quarter it has no effect, and ids still win', () => {
    expect(periodForFilter({ fullQuarters: true }, period)).toEqual(period);
    expect(periodForFilter({ quarter: ['2026-Q1'] }, period)).toEqual(period);
    expect(periodForFilter({ quarter: ['2026-Q1'], fullQuarters: true, ids: ['a'] }, period)).toBeNull();
    expect(periodForFilter({ quarter: ['2026-Q1'], fullQuarters: true }, null)).toBeNull();
  });
  it('counts a first-half case with months=6 only when fullQuarters is set, and never a case after today', () => {
    const rows = [sig({ eventDate: '2026-02-10' }), sig({ eventDate: '2026-05-10' }), sig({ eventDate: '2026-12-20' })];
    const base = { quarter: ['2026-Q1', '2026-Q2', '2026-Q4'] };
    const apply = (f: import('../../types/demand-report.js').DemandFilter) => applyFilter(rows, f, { ...ctx(), period: periodForFilter(f, period) });
    expect(apply(base)).toHaveLength(0);
    expect(apply({ ...base, fullQuarters: true })).toHaveLength(2);
  });
  it('parses only true, rejects other values, and needs the memory path', () => {
    const ok = parseFilterQuery({ quarter: '2026-Q1,2026-Q2', fullQuarters: 'true' }, null, undefined);
    expect(ok?.filter).toEqual({ quarter: ['2026-Q1', '2026-Q2'], fullQuarters: true });
    expect(ok?.needsMemoryPath).toBe(true);
    expect(parseFilterQuery({ fullQuarters: 'false' }, null, undefined)).toBeNull();
    expect(parseFilterQuery({ fullQuarters: '1' }, null, undefined)).toBeNull();
    expect(parseFilterQuery({ quarter: '2026-Q1' }, null, undefined)?.filter.fullQuarters).toBeUndefined();
  });
  it('is not an empty filter by itself', () => {
    expect(isEmptyFilter({ fullQuarters: true })).toBe(false);
  });
});
