/**
 * 눈에 띄는 흐름 6종 — 규칙별 경계값, 문장(합니다체·금칙어 없음), 정렬, 최대 12개, 근거 사례 최대 5개
 */
import { describe, it, expect } from 'vitest';
import { resolvePeriod, type AggSignal } from '../../services/demand-aggregate.js';
import {
  MAX_EVIDENCE,
  MAX_FINDINGS,
  SLOWDOWN_DAYS,
  buildFindings,
  findConcentration,
  findConversions,
  findGrowth,
  findNewCells,
  findScale,
  findSlowdowns,
} from '../../services/demand-findings.js';
import { DEMAND_BANNED_WORDS, addDaysYmd, wordingProblems } from '../../services/demand-shared.js';
import { DEMAND_RULES } from '../../types/demand-taxonomy.js';

// 2026-12-03 KST → 최근 2개 분기 = 2026-Q3·Q4, 그 앞 = 2026-Q1·Q2
const NOW = new Date('2026-12-03T03:00:00Z');
const TODAY = '2026-12-03';
const P = resolvePeriod(12, NOW);
let seq = 0;
const sig = (over: Partial<AggSignal> = {}): AggSignal => ({
  id: `s${String(++seq).padStart(4, '0')}`, signalType: 'deployment', formFactor: 'wheeled_humanoid', vendorName: 'Acme Robotics', robotName: null, customerName: null,
  industry: 'logistics', task: 'other', units: null, unitsKind: null, eventDate: '2026-11-01', sourceCount: 1, ...over,
});
const many = (n: number, over: Partial<AggSignal> = {}) => Array.from({ length: n }, () => sig(over));
const RECENT = '2026-08-15';
const PREVIOUS = '2026-03-15';
const OLD = '2025-06-15';

describe('growth', () => {
  it('recent >= 3 and at least 50% more than the two quarters before', () => {
    const [f] = findGrowth([...many(5, { eventDate: RECENT }), ...many(2, { eventDate: PREVIOUS })], P).map((s) => s.finding);
    expect(f).toMatchObject({ id: 'growth:wheeled_humanoid:logistics', kind: 'growth', formFactor: 'wheeled_humanoid', industry: 'logistics' });
    expect(f!.headlineKo).toBe('물류에서 바퀴형 휴머노이드 사례가 늘고 있습니다.');
    expect(f!.explainKo).toBe('최근 2개 분기에 5건으로, 그 앞 2개 분기의 2건보다 많습니다. 최근 2개 분기에 3건 이상이고 50% 이상 늘어난 조합을 골랐습니다.');
    expect(f!.evidenceSignalIds).toHaveLength(5);
  });
  it('boundaries: recent 3 passes, recent 2 does not; +50% passes, +49% does not', () => {
    expect(DEMAND_RULES.findingGrowthMinRecent).toBe(3);
    expect(findGrowth([...many(3, { eventDate: RECENT }), ...many(2, { eventDate: PREVIOUS })], P)).toHaveLength(1); // 3 vs 2 = +50%
    expect(findGrowth([...many(2, { eventDate: RECENT }), ...many(1, { eventDate: PREVIOUS })], P)).toHaveLength(0); // 최근 2건
    expect(findGrowth([...many(149, { eventDate: RECENT }), ...many(100, { eventDate: PREVIOUS })], P)).toHaveLength(0); // +49%
    expect(findGrowth([...many(150, { eventDate: RECENT }), ...many(100, { eventDate: PREVIOUS })], P)).toHaveLength(1); // +50%
  });
  it('previous = 0 is left to new_cell; "other" form factor or industry is skipped; future dates are not counted', () => {
    expect(findGrowth(many(5, { eventDate: RECENT }), P)).toHaveLength(0);
    expect(findGrowth([...many(5, { eventDate: RECENT, industry: 'other' }), ...many(2, { eventDate: PREVIOUS, industry: 'other' })], P)).toHaveLength(0);
    expect(findGrowth([...many(5, { eventDate: RECENT, formFactor: 'other' }), ...many(2, { eventDate: PREVIOUS, formFactor: 'other' })], P)).toHaveLength(0);
    expect(findGrowth([...many(2, { eventDate: RECENT }), sig({ eventDate: '2026-12-20' }), ...many(2, { eventDate: PREVIOUS })], P)).toHaveLength(0);
  });
});

describe('conversion', () => {
  const pilot = sig({ id: 'pilot-1', signalType: 'pilot', vendorName: 'Agility Robotics', customerName: 'GXO', eventDate: '2025-09-01' });
  const deploy = sig({ id: 'deploy-1', signalType: 'deployment', vendorName: 'agility-robotics', customerName: 'gxo', eventDate: '2026-05-01', formFactor: 'biped_humanoid' });
  it('pilot first, then a deployment in the period, for the same vendor and customer (spelling differences ignored)', () => {
    const [f] = findConversions([pilot, deploy], P).map((s) => s.finding);
    expect(f).toMatchObject({ kind: 'conversion', formFactor: 'biped_humanoid', industry: 'logistics', evidenceSignalIds: ['pilot-1', 'deploy-1'] });
    expect(f!.headlineKo).toBe('agility-robotics와 gxo의 실증이 현장 배치로 이어졌습니다.');
    expect(f!.explainKo).toBe('실증은 2025-09-01 자료에서, 현장 배치는 2026-05-01 자료에서 확인했습니다. 같은 공급사와 같은 고객 사이에서 실증 뒤에 배치나 계약이 나온 경우를 골랐습니다.');
  });
  it('an order after the pilot reads as a purchase contract', () => {
    const [f] = findConversions([pilot, { ...deploy, signalType: 'order', vendorName: 'Agility Robotics', customerName: 'GXO' }], P).map((s) => s.finding);
    expect(f!.headlineKo).toBe('Agility Robotics와 GXO의 실증이 구매 계약으로 이어졌습니다.');
  });
  it('not a conversion: same day, deployment before the pilot, later event outside the period, different customer, no customer, self deployment', () => {
    expect(findConversions([pilot, { ...deploy, eventDate: pilot.eventDate }], P)).toHaveLength(0);
    expect(findConversions([{ ...pilot, eventDate: '2026-06-01' }, deploy], P)).toHaveLength(0);
    expect(findConversions([{ ...pilot, eventDate: '2024-01-01' }, { ...deploy, eventDate: '2025-06-01' }], P)).toHaveLength(0); // 기간(2025-12-03~) 밖
    expect(findConversions([pilot, { ...deploy, customerName: 'DHL' }], P)).toHaveLength(0);
    expect(findConversions([{ ...pilot, customerName: null }, { ...deploy, customerName: null }], P)).toHaveLength(0);
    expect(findConversions([{ ...pilot, customerName: 'Agility Robotics' }, { ...deploy, vendorName: 'Agility Robotics', customerName: 'Agility Robotics' }], P)).toHaveLength(0);
  });
  it('the robot name stands in when the vendor is unknown', () => {
    const a = sig({ signalType: 'pilot', vendorName: null, robotName: 'Digit', customerName: 'GXO', eventDate: '2026-01-10' });
    const b = sig({ signalType: 'order', vendorName: null, robotName: 'Digit', customerName: 'GXO', eventDate: '2026-06-10' });
    expect(findConversions([a, b], P)[0]!.finding.headlineKo).toBe('Digit과 GXO의 실증이 구매 계약으로 이어졌습니다.');
  });
});

describe('new_cell', () => {
  const edge = addDaysYmd(TODAY, -DEMAND_RULES.findingNewCellDays); // 정확히 90일 전
  it('the first case ever is within 90 days and there are at least 2', () => {
    const [f] = findNewCells(many(2, { eventDate: '2026-10-20', formFactor: 'quadruped', industry: 'energy_facility' }), P).map((s) => s.finding);
    expect(f).toMatchObject({ id: 'new_cell:quadruped:energy_facility', kind: 'new_cell' });
    expect(f!.headlineKo).toBe('사족 보행 로봇이 에너지·시설 분야에 처음 나타났습니다.');
    expect(f!.explainKo).toBe('이 조합의 첫 사례는 2026-10-20 자료이고, 그 뒤 지금까지 2건이 모였습니다. 최근 90일 안에 처음 나타나 2건 이상 모인 조합을 골랐습니다.');
  });
  it('boundaries: first case exactly 90 days ago counts, 91 days ago does not; 1 case is not enough', () => {
    expect(findNewCells([sig({ eventDate: edge }), sig({ eventDate: '2026-11-20' })], P)).toHaveLength(1);
    expect(findNewCells([sig({ eventDate: addDaysYmd(edge, -1) }), sig({ eventDate: '2026-11-20' })], P)).toHaveLength(0);
    expect(findNewCells([sig({ eventDate: '2026-11-20' })], P)).toHaveLength(0);
  });
  it('uses the full history (an old first case disqualifies the cell) and skips "other"', () => {
    expect(findNewCells([sig({ eventDate: '2021-01-01' }), ...many(3, { eventDate: '2026-11-20' })], P)).toHaveLength(0);
    expect(findNewCells(many(3, { eventDate: '2026-11-20', industry: 'other' }), P)).toHaveLength(0);
    expect(findNewCells(many(3, { eventDate: '2026-11-20', formFactor: 'other' }), P)).toHaveLength(0);
  });
});

describe('scale', () => {
  const edge = addDaysYmd(TODAY, -DEMAND_RULES.findingScaleDays);
  it('an order or deployment within 180 days with at least 100 disclosed units', () => {
    const s = sig({ id: 'big', signalType: 'order', vendorName: 'UBTECH', units: 500, unitsKind: 'ordered', industry: 'automotive', eventDate: '2026-10-01' });
    const [f] = findScale([s], P).map((x) => x.finding);
    expect(f).toMatchObject({ id: 'scale:big', kind: 'scale', industry: 'automotive', evidenceSignalIds: ['big'] });
    expect(f!.headlineKo).toBe('UBTECH가 500대 규모의 구매 계약을 공개했습니다.');
    expect(f!.explainKo).toBe('2026-10-01 자료에 공개된 계약 대수가 500대입니다. 최근 180일 안의 배치나 계약 가운데 100대 이상인 것을 골랐습니다.');
    expect(findScale([{ ...s, signalType: 'deployment', unitsKind: 'deployed', units: 1200 }], P)[0]!.finding.headlineKo).toBe('UBTECH가 1,200대 규모의 현장 배치를 공개했습니다.');
  });
  it('boundaries: 100 units counts, 99 does not; exactly 180 days ago counts, 181 does not', () => {
    const s = (over: Partial<AggSignal>) => sig({ signalType: 'order', units: 100, unitsKind: 'ordered', eventDate: '2026-10-01', ...over });
    expect(findScale([s({})], P)).toHaveLength(1);
    expect(findScale([s({ units: 99 })], P)).toHaveLength(0);
    expect(findScale([s({ eventDate: edge })], P)).toHaveLength(1);
    expect(findScale([s({ eventDate: addDaysYmd(edge, -1) })], P)).toHaveLength(0);
  });
  it('other stages, missing units or an unknown kind do not qualify; industry other becomes null', () => {
    const s = (over: Partial<AggSignal>) => sig({ signalType: 'order', units: 300, unitsKind: 'ordered', eventDate: '2026-10-01', ...over });
    for (const signalType of ['announcement', 'pilot', 'production_rampup', 'discontinued'] as const) expect(findScale([s({ signalType })], P)).toHaveLength(0);
    expect(findScale([s({ units: null })], P)).toHaveLength(0);
    expect(findScale([s({ unitsKind: null })], P)).toHaveLength(0);
    expect(findScale([s({ industry: 'other' })], P)[0]!.finding.industry).toBeNull();
  });
});

describe('concentration', () => {
  it('at least 8 cases in the period and the top industry has at least half', () => {
    const [f] = findConcentration([...many(6, { industry: 'automotive', formFactor: 'biped_humanoid' }), ...many(2, { industry: 'logistics', formFactor: 'biped_humanoid' })], P).map((s) => s.finding);
    expect(f).toMatchObject({ id: 'concentration:biped_humanoid', kind: 'concentration', formFactor: 'biped_humanoid', industry: 'automotive' });
    expect(f!.headlineKo).toBe('이족 휴머노이드 사례가 자동차 분야에 몰려 있습니다.');
    expect(f!.explainKo).toBe('최근 12개월 사례 8건 중 6건(75%)이 자동차 분야입니다. 사례가 8건 이상이고 한 산업이 50% 이상인 경우를 골랐습니다.');
    expect(f!.evidenceSignalIds).toHaveLength(MAX_EVIDENCE);
  });
  it('the share in the sentence is floored, so it never reads higher than it is', () => {
    const f = findConcentration([...many(5, { industry: 'automotive' }), ...many(4, { industry: 'logistics' })], P)[0]!.finding;
    expect(f.explainKo).toContain('사례 9건 중 5건(55.5%)이 자동차 분야입니다.'); // 55.56 → 55.5
    const half = findConcentration([...many(4, { industry: 'automotive' }), ...many(4, { industry: 'logistics' })], P)[0]!.finding;
    expect(half.explainKo).toContain('8건 중 4건(50%)이');
    // 49.9% 는 기준에 못 미치므로 문장 자체가 만들어지지 않는다
    expect(findConcentration([...many(499, { industry: 'automotive' }), ...many(501, { industry: 'logistics' })], P).map((s) => s.finding.industry)).toEqual(['logistics']);
  });

  it('boundaries: 8 cases with exactly 50% counts; 7 cases or 49% does not', () => {
    expect(findConcentration([...many(4, { industry: 'automotive' }), ...many(4, { industry: 'logistics' })], P)).toHaveLength(1);
    expect(findConcentration([...many(4, { industry: 'automotive' }), ...many(3, { industry: 'logistics' })], P)).toHaveLength(0);
    expect(findConcentration([...many(49, { industry: 'automotive' }), ...many(26, { industry: 'logistics' }), ...many(25, { industry: 'retail' })], P)).toHaveLength(0);
  });
  it('"other" is never the concentrated industry and the "other" form factor is skipped; only cases in the period count', () => {
    expect(findConcentration(many(10, { industry: 'other' }), P)).toHaveLength(0);
    expect(findConcentration(many(10, { formFactor: 'other' }), P)).toHaveLength(0);
    expect(findConcentration([...many(4, { industry: 'automotive' }), ...many(6, { industry: 'automotive', eventDate: OLD })], P)).toHaveLength(0);
  });
});

describe('slowdown', () => {
  const edge = addDaysYmd(TODAY, -SLOWDOWN_DAYS);
  it('a discontinued case within 180 days', () => {
    const s = sig({ id: 'stop', signalType: 'discontinued', vendorName: 'Agility Robotics', customerName: 'GXO', eventDate: '2026-11-10' });
    const [f] = findSlowdowns([s], P).map((x) => x.finding);
    expect(f).toMatchObject({ id: 'slowdown:stop', kind: 'slowdown', evidenceSignalIds: ['stop'] });
    expect(f!.headlineKo).toBe('GXO에서 진행하던 Agility Robotics의 실증 또는 운영이 중단되거나 축소되었습니다.');
    expect(f!.explainKo).toBe('2026-11-10 자료에서 확인했습니다. 최근 180일 안에 중단되거나 축소된 사례를 모았습니다.');
    expect(findSlowdowns([{ ...s, customerName: null }], P)[0]!.finding.headlineKo).toBe('Agility Robotics의 실증 또는 운영이 중단되거나 축소되었습니다.');
  });
  it('boundaries: exactly 180 days ago counts, 181 does not; other stages do not', () => {
    expect(SLOWDOWN_DAYS).toBe(180);
    expect(findSlowdowns([sig({ signalType: 'discontinued', eventDate: edge })], P)).toHaveLength(1);
    expect(findSlowdowns([sig({ signalType: 'discontinued', eventDate: addDaysYmd(edge, -1) })], P)).toHaveLength(0);
    expect(findSlowdowns([sig({ signalType: 'pilot' })], P)).toHaveLength(0);
  });
});

describe('buildFindings', () => {
  const pilot = sig({ id: 'p', signalType: 'pilot', vendorName: 'Agility Robotics', customerName: 'GXO', eventDate: '2026-01-05', formFactor: 'biped_humanoid' });
  const deploy = sig({ id: 'd', signalType: 'deployment', vendorName: 'Agility Robotics', customerName: 'GXO', eventDate: '2026-07-01', formFactor: 'biped_humanoid', units: 150, unitsKind: 'deployed' });
  const all: AggSignal[] = [
    pilot,
    deploy,
    ...many(5, { eventDate: RECENT }),
    ...many(2, { eventDate: PREVIOUS }),
    ...many(2, { eventDate: '2026-11-20', formFactor: 'quadruped', industry: 'energy_facility', vendorName: 'Spot Co' }),
    ...many(8, { eventDate: '2026-04-01', formFactor: 'cobot_arm', industry: 'electronics', vendorName: 'Arm Co' }),
    sig({ id: 'stop', signalType: 'discontinued', eventDate: '2026-11-01', vendorName: 'Halted Robotics', formFactor: 'amr', industry: 'retail' }),
  ];

  it('orders by kind: conversion, scale, growth, new_cell, concentration, slowdown', () => {
    const kinds = buildFindings(all, { months: 12, now: NOW }).map((f) => f.kind);
    expect([...new Set(kinds)]).toEqual(['conversion', 'scale', 'growth', 'new_cell', 'concentration', 'slowdown']);
  });

  it('within a kind the larger one comes first', () => {
    const big = sig({ id: 'big', signalType: 'order', units: 900, unitsKind: 'ordered', eventDate: '2026-10-01' });
    const small = sig({ id: 'small', signalType: 'order', units: 120, unitsKind: 'ordered', eventDate: '2026-11-01' });
    expect(buildFindings([small, big], { months: 12, now: NOW }).filter((f) => f.kind === 'scale').map((f) => f.id)).toEqual(['scale:big', 'scale:small']);
  });

  it('returns at most 12 findings and at most 5 evidence ids each, every id pointing at a real case', () => {
    const lots = Array.from({ length: 30 }, (_, i) => sig({ id: `o${i}`, signalType: 'order', units: 100 + i, unitsKind: 'ordered', eventDate: '2026-10-01' }));
    const f = buildFindings([...all, ...lots], { months: 12, now: NOW });
    expect(MAX_FINDINGS).toBe(12);
    expect(f).toHaveLength(12);
    const ids = new Set([...all, ...lots].map((s) => s.id));
    for (const x of f) {
      expect(x.evidenceSignalIds.length).toBeGreaterThan(0);
      expect(x.evidenceSignalIds.length).toBeLessThanOrEqual(5);
      for (const id of x.evidenceSignalIds) expect(ids.has(id), id).toBe(true);
    }
    expect(new Set(f.map((x) => x.id)).size).toBe(f.length);
  });

  it('every sentence is 합니다체 with no question, request or banned word', () => {
    const f = buildFindings(all, { months: 12, now: NOW });
    expect(f.length).toBeGreaterThanOrEqual(6);
    for (const x of f) {
      for (const s of [x.headlineKo, x.explainKo]) {
        expect(wordingProblems(s), s).toEqual([]);
        for (const w of DEMAND_BANNED_WORDS) expect(s, s).not.toContain(w);
        expect(s).not.toMatch(/undefined|null/);
      }
      expect(Object.keys(x).sort()).toEqual(['evidenceSignalIds', 'explainKo', 'formFactor', 'headlineKo', 'id', 'industry', 'kind']);
    }
  });

  it('is independent of the input order and returns nothing for no cases', () => {
    expect(buildFindings([...all].reverse(), { months: 12, now: NOW })).toEqual(buildFindings(all, { months: 12, now: NOW }));
    expect(buildFindings([], { months: 12, now: NOW })).toEqual([]);
  });
});
