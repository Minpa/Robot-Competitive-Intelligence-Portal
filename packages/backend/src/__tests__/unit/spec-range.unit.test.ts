/**
 * 공개 사양 범위 막대 조립 (순수) — 집단 제외 4종, 표본 경계 2·3·7·8, 토크 급 경계, 같은 값, 중앙값, 제품·공급사 수, 근거 정렬, 출처 주소, 중복, 핸드
 */
import { describe, it, expect } from 'vitest';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import { loadSpecRangeRules } from '../../services/spec-range-rules.js';
import { buildSpecRanges, dedupeComponents, fillTemplate, fmtSpec, type SpecRangeComponentRow, type SpecRangeHandRow } from '../../services/spec-range.js';
import { wordingProblems } from '../../services/demand-shared.js';

const req = loadRequirementRules();
const rules = loadSpecRangeRules();
const NOW = new Date('2026-01-01T00:00:00Z');
const ROBOT = { id: 'r1', name: 'Robot One', dataType: 'confirmed', companyName: 'Acme' };

let seq = 0;
function comp(over: { name?: string; vendor?: string | null; robots?: SpecRangeComponentRow['robots']; spec?: Record<string, unknown> } = {}): SpecRangeComponentRow {
  seq += 1;
  return {
    id: `c${String(seq).padStart(4, '0')}`,
    name: over.name ?? `Unit ${seq}`,
    vendor: over.vendor === undefined ? `Vendor ${seq}` : over.vendor,
    robots: over.robots ?? [],
    specifications: { actuatorType: 'qdd', confidence: 'A', maxTorqueNm: 50, ratedTorqueNm: 20, weightKg: 1, ...(over.spec ?? {}) },
  };
}
const build = (comps: SpecRangeComponentRow[], hands: SpecRangeHandRow[] = []) => buildSpecRanges(comps, hands, rules, req, NOW);
const metric = (comps: SpecRangeComponentRow[], id: string) => build(comps).response.actuator.metrics.find((m) => m.id === id)!;
const peakGroup = (comps: SpecRangeComponentRow[], type = 'qdd') => metric(comps, 'peak_torque').groups.find((g) => g.id === type);
const many = (n: number, peak: (i: number) => number, extra: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => comp({ spec: { maxTorqueNm: peak(i), ...extra } }));

describe('cohort exclusions (counted one stage per product)', () => {
  const base = many(3, (i) => 10 + i);
  it('drops LG vendors, predicted-only parts, grade D and missing grade, gear-only and motor-only', () => {
    const rows = [
      ...base,
      comp({ vendor: 'LG Electronics' }),
      comp({ vendor: 'Acme', robots: [{ id: 'x', name: 'LG bot', dataType: 'confirmed', companyName: 'LG Electronics' }] }),
      comp({ robots: [{ id: 'p', name: 'Future', dataType: 'forecast', companyName: 'Acme' }] }),
      comp({ spec: { confidence: 'D' } }),
      comp({ spec: { confidence: undefined } }),
      comp({ spec: { integrationLevel: 'gear_only' } }),
      comp({ spec: { integrationLevel: 'motor_only' } }),
    ];
    const r = build(rows).response.actuator;
    expect(r.excluded).toMatchObject({ lg: 2, predicted: 1, lowConfidence: 2, gearOnly: 1, motorOnly: 1, duplicate: 0 });
    expect(r.metrics[0]!.groups.find((g) => g.id === 'qdd')!.n).toBe(3);
  });
  it('keeps a product that also has a confirmed non-LG robot, and lists only those robots as evidence', () => {
    const rows = [
      ...base,
      comp({ name: 'Shared', robots: [ROBOT, { id: 'f', name: 'Future', dataType: 'forecast', companyName: 'Acme' }, { id: 'l', name: 'LG bot', dataType: 'confirmed', companyName: 'LG Electronics' }] }),
    ];
    const ev = peakGroup(rows)!.evidence.find((e) => e.name === 'Shared')!;
    expect(ev.robots).toEqual([{ id: 'r1', name: 'Robot One' }]);
    expect(JSON.stringify(build(rows).response)).not.toContain('LG bot');
  });
  it('a product used only by LG robots counts as LG and never appears', () => {
    const rows = [...base, comp({ name: 'LG only', vendor: 'Acme', robots: [{ id: 'l', name: 'LG bot', dataType: 'confirmed', companyName: 'LG Electronics' }] })];
    expect(build(rows).response.actuator.excluded.lg).toBe(1);
    expect(JSON.stringify(build(rows).response)).not.toContain('LG only');
  });
});

describe('sample size boundaries and ranges', () => {
  it.each([[2, 'insufficient'], [3, 'ok'], [7, 'ok'], [8, 'ok']] as const)('n=%i -> %s', (n, status) => {
    const g = peakGroup(many(n, (i) => 10 + i * 10))!;
    expect(g.n).toBe(n);
    expect(g.status).toBe(status);
    if (status === 'insufficient') {
      expect(g.lo).toBeNull();
      expect(g.hi).toBeNull();
      expect(g.rangeText).toBe('공개 자료 부족');
      expect(g.basisText).toBe(`공개 자료 부족: 피크 토크를 밝힌 제품이 ${n}종이어서 범위를 보이지 않습니다. 3종 이상이어야 범위를 보입니다.`);
      expect(g.medianText).toBeNull();
    }
  });
  it('3 to 7 use min to max, 8 and more use the 10th to 90th percentile', () => {
    const seven = peakGroup(many(7, (i) => 10 + i * 10))!;
    expect([seven.lo, seven.hi]).toEqual([10, 70]);
    expect(seven.basisText).toBe('제품 7종, 공급사 7곳, 최소~최대');
    expect(seven.rangeText).toBe('10~70 Nm');
    const eight = peakGroup(many(8, (i) => 10 + i * 10))!;
    expect(eight.lo).toBeCloseTo(17, 5);
    expect(eight.hi).toBeCloseTo(73, 5);
    expect(eight.basisText).toBe('제품 8종, 공급사 8곳, 하위 10%~상위 90%');
  });
  it('the median is the marker value and reads with a unit', () => {
    const g = peakGroup(many(4, (i) => [10, 20, 40, 100][i]!))!;
    expect(g.median).toBe(30);
    expect(g.medianText).toBe('30 Nm');
  });
  it('all values equal: one value, no range, said so', () => {
    const g = peakGroup(many(3, () => 12))!;
    expect(g.status).toBe('ok');
    expect(g.rangeText).toBe('12 Nm');
    expect(g.basisText).toContain('모두 같은 값이어서 범위가 없음');
  });
});

describe('counts of products and vendors', () => {
  it('vendors are counted by normalized name', () => {
    const rows = [comp({ vendor: 'Rob Stride', name: 'A' }), comp({ vendor: 'rob-stride', name: 'B' }), comp({ vendor: 'Other', name: 'C' })];
    const g = peakGroup(rows)!;
    expect(g.n).toBe(3);
    expect(g.vendorCount).toBe(2);
    expect(g.basisText).toContain('공급사 2곳');
  });
  it('the same vendor and normalized name count once, keeping the better grade and merging robots', () => {
    const a = comp({ vendor: 'Tesla', name: 'Optimus Actuator', spec: { confidence: 'C' }, robots: [ROBOT] });
    const b = comp({ vendor: 'tesla', name: 'optimus-actuator', spec: { confidence: 'A' }, robots: [{ id: 'r2', name: 'Robot Two', dataType: 'confirmed', companyName: 'Tesla' }] });
    const d = dedupeComponents([a, b]);
    expect(d.duplicate).toBe(1);
    expect(d.rows).toHaveLength(1);
    expect(d.rows[0]!.specifications).toMatchObject({ confidence: 'A' });
    expect(d.rows[0]!.robots.map((r) => r.id).sort()).toEqual(['r1', 'r2']);
    const r = build([a, b, ...many(2, (i) => 30 + i)]).response.actuator;
    expect(r.excluded.duplicate).toBe(1);
    expect(r.metrics[0]!.groups[0]!.n).toBe(3);
  });
});

describe('torque classes', () => {
  const at = (peak: number) => comp({ spec: { maxTorqueNm: peak, weightKg: 2 } });
  it.each([[19.99, 'under20'], [20, 'from20'], [99.99, 'from20'], [100, 'from100'], [12250, 'from100']] as const)('peak %f goes to %s', (peak, cls) => {
    const rows = [at(peak), at(peak), at(peak)];
    const w = metric(rows, 'weight');
    expect(w.groups.map((g) => [g.id, g.n])).toEqual(['under20', 'from20', 'from100'].map((id) => [id, id === cls ? 3 : 0]));
  });
  it('a product without peak torque is counted but cannot be classed; unknown drive type is left only out of the drive-type rows', () => {
    const rows = [comp({ spec: { maxTorqueNm: undefined } }), comp({ spec: { actuatorType: 'unknown' } }), comp({ spec: { actuatorType: undefined } }), ...many(3, () => 30)];
    const r = build(rows).response.actuator;
    expect(r.excluded.noPeakTorque).toBe(1);
    expect(r.excluded.unknownType).toBe(2);
    expect(r.metrics.find((m) => m.id === 'peak_torque')!.groups.map((g) => g.id)).toEqual(['qdd']);
    expect(r.metrics.find((m) => m.id === 'weight')!.groups.find((g) => g.id === 'from20')!.n).toBe(5);
  });
  it('density is peak torque divided by weight and needs a positive weight', () => {
    const rows = [comp({ spec: { maxTorqueNm: 60, weightKg: 2 } }), comp({ spec: { maxTorqueNm: 60, weightKg: 0 } }), comp({ spec: { maxTorqueNm: 60, weightKg: undefined } })];
    const g = metric(rows, 'torque_density').groups.find((x) => x.id === 'from20')!;
    expect(g.n).toBe(1);
    expect(g.evidence[0]!.value).toBe(30);
    expect(g.evidence[0]!.valueText).toBe('30 Nm/kg');
  });
});

describe('evidence list', () => {
  it('sorts by value descending, writes units, and only keeps http(s) source addresses', () => {
    const rows = [
      comp({ name: 'B', spec: { maxTorqueNm: 20, sourceUrl: 'https://example.com/b' } }),
      comp({ name: 'A', spec: { maxTorqueNm: 80, sourceUrl: 'javascript:alert(1)' } }),
      comp({ name: 'C', spec: { maxTorqueNm: 50 } }),
    ];
    const ev = peakGroup(rows)!.evidence;
    expect(ev.map((e) => e.name)).toEqual(['A', 'C', 'B']);
    expect(ev.map((e) => e.valueText)).toEqual(['80 Nm', '50 Nm', '20 Nm']);
    expect(ev.map((e) => e.sourceUrl)).toEqual([null, null, 'https://example.com/b']);
  });
  it('the result is the same for the same input in any row order', () => {
    const rows = many(9, (i) => 5 + i * 7);
    const a = build(rows).response;
    const b = build([...rows].reverse()).response;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});

describe('headline sentences', () => {
  it('names the largest ok group and says most only from 8 samples', () => {
    const big = metric(many(10, (i) => 10 + i * 10), 'peak_torque');
    expect(big.headline).toBe('공개된 준직접 구동(QDD) 액추에이터 10종의 피크 토크는 대부분 19~91 Nm 범위에 있습니다');
    const small = metric(many(4, (i) => 10 + i * 10), 'peak_torque');
    expect(small.headline).toBe('공개된 준직접 구동(QDD) 액추에이터 4종의 피크 토크는 10~40 Nm 범위에 있습니다');
  });
  it('class metrics use the torque class wording; flat and empty cases have their own sentences', () => {
    const w = metric(many(3, () => 30), 'weight');
    expect(w.headline).toBe('피크 토크 20~100 Nm 급 공개 제품 3종의 무게는 모두 1 kg입니다');
    const none = metric(many(2, () => 30), 'peak_torque');
    expect(none.headline).toBe('피크 토크는 공개 자료가 부족해 범위를 보이지 못했습니다');
  });
  it('every headline and basis text passes the wording check', () => {
    const r = build(many(12, (i) => 3 + i * 17)).response;
    for (const m of [...r.actuator.metrics, r.hand.metric]) {
      expect(wordingProblems(`${m.headline}.`), m.headline).toEqual([]);
      for (const g of m.groups) expect(wordingProblems(`${g.basisText}.`).filter((p) => p.startsWith('banned') || p === 'request_or_question'), g.basisText).toEqual([]);
    }
    for (const l of [...r.actuator.methodLines, ...r.hand.methodLines]) expect(wordingProblems(l), l).toEqual([]);
  });
});

describe('number format', () => {
  it('uses fewer decimals for bigger numbers and a comma for thousands', () => {
    expect([fmtSpec(0.19234), fmtSpec(3.456), fmtSpec(8.123), fmtSpec(53.2), fmtSpec(370.4), fmtSpec(12250)]).toEqual(['0.192', '3.46', '8.12', '53.2', '370', '12,250']);
  });
  it('fillTemplate adds particles and rejects missing values', () => {
    expect(fillTemplate('{a@은/는} {b@을/를}', { a: '무게', b: '밀도' })).toBe('무게는 밀도를');
    expect(fillTemplate('{a@은/는}', { a: '피크 토크' })).toBe('피크 토크는');
    expect(fillTemplate('{a@이/가}', { a: '제품' })).toBe('제품이');
    expect(() => fillTemplate('{x}', {})).toThrow();
  });
});

describe('hand (reference)', () => {
  let h = 0;
  const hand = (over: Partial<SpecRangeHandRow> = {}): SpecRangeHandRow => {
    h += 1;
    return { robotId: `h${String(h).padStart(3, '0')}`, robotName: `Bot ${h}`, companyName: `Co ${h}`, dataType: 'confirmed', handType: 'multi_finger', fingerCount: 5, handDof: 10 + h, gripForceN: null, source: { confidence: 'A', sourceUrl: 'https://example.com/h' }, ...over };
  };
  it('counts only confirmed non-LG robots whose source row is A to C, by hand type', () => {
    const rows = [hand(), hand(), hand(), hand({ companyName: 'LG Electronics' }), hand({ dataType: 'forecast' }), hand({ source: null }), hand({ source: { confidence: 'D', sourceUrl: null } }), hand({ handType: 'none' }), hand({ handDof: null })];
    const r = build([], rows).response.hand;
    expect(r.excluded).toEqual({ lg: 1, predicted: 1, noSource: 1, lowConfidence: 1, unknownType: 1, noDof: 1 });
    const multi = r.metric.groups.find((g) => g.id === 'multi_finger')!;
    expect(multi.n).toBe(3);
    expect(multi.status).toBe('ok');
    expect(r.metric.groups.find((g) => g.id === 'gripper')!.status).toBe('insufficient');
    expect(r.metric.headline).toContain('다지형 핸드를 쓰는 공개 로봇 3종의 핸드 자유도는');
    expect(multi.evidence[0]!.detail).toBe('5지');
  });
  it('grip force is one pool and needs 3 values', () => {
    const two = build([], [hand({ gripForceN: 30 }), hand({ gripForceN: 50 }), hand()]).response.hand.gripForce;
    expect(two.status).toBe('insufficient');
    expect(two.n).toBe(2);
    const three = build([], [hand({ gripForceN: 30 }), hand({ gripForceN: 50 }), hand({ gripForceN: 40 })]).response.hand.gripForce;
    expect(three.status).toBe('ok');
    expect(three.rangeText).toBe('30~50 N');
  });
  it('a robot with fewer degrees of freedom than fingers is kept and only reported as a count', () => {
    const rows = [hand({ handDof: 1 }), hand({ handDof: 12 }), hand({ handDof: 14 }), hand({ source: null, handDof: 2 }), hand({ companyName: 'LG Electronics', handDof: 1 })];
    const b = build([], rows);
    expect(b.handDofBelowFingers).toBe(2);
    expect(b.response.hand.metric.groups.find((g) => g.id === 'multi_finger')!.evidence.map((e) => e.value)).toContain(1);
  });
  it('hand evidence without a source address stays null so the page can say so', () => {
    const rows = [hand({ source: { confidence: 'B', sourceUrl: null } }), hand(), hand()];
    const ev = build([], rows).response.hand.metric.groups.find((g) => g.id === 'multi_finger')!.evidence;
    expect(ev.filter((e) => e.sourceUrl === null)).toHaveLength(1);
  });
});
