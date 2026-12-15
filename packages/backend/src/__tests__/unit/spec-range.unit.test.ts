/**
 * 공개 사양 범위 막대 조립 (순수) — 집단 제외 4종, 표본 경계 2·3·7·8, 토크 급 경계, 같은 값, 중앙값, 제품·공급사 수, 근거 정렬, 출처 주소, 중복, 핸드
 */
import { describe, it, expect } from 'vitest';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import { loadSpecRangeRules } from '../../services/spec-range-rules.js';
import { buildSpecRanges, dedupeComponents, fillTemplate, fmtSpec, matchConfigOf, modelCodes, readDofFromSource, residualName, sameProduct, vendorDisplayNames, vendorKey, vendorRobotTokens, type SpecRangeComponentRow, type SpecRangeHandRow } from '../../services/spec-range.js';
import { wordingProblems } from '../../services/demand-shared.js';

const req = loadRequirementRules();
const rules = loadSpecRangeRules();
const NOW = new Date('2026-01-01T00:00:00Z');
const cfg = matchConfigOf(rules);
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
  it.each([[19.99, 'under20'], [20, 'from20'], [99.99, 'from20'], [100, 'from100'], [499.99, 'from100'], [500, 'from500'], [12250, 'from500']] as const)('peak %f goes to %s', (peak, cls) => {
    const rows = [at(peak), at(peak), at(peak)];
    const w = metric(rows, 'weight');
    expect(w.groups.map((g) => [g.id, g.n])).toEqual(['under20', 'from20', 'from100', 'from500'].map((id) => [id, id === cls ? 3 : 0]));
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
    const row: SpecRangeHandRow = { robotId: `h${String(h).padStart(3, '0')}`, robotName: `Bot ${h}`, companyName: `Co ${h}`, dataType: 'confirmed', handType: 'multi_finger', fingerCount: 5, handDof: 10 + h, gripForceN: null, source: { confidence: 'A', sourceUrl: 'https://example.com/h' }, ...over };
    // 출처 행의 값은 따로 정하지 않으면 등록된 자유도와 같게 둔다
    if (row.source && row.source.value === undefined) row.source = { ...row.source, value: `${row.handDof} DOF/손` };
    return row;
  };
  it('counts only confirmed non-LG robots whose source row is A to C, by hand type', () => {
    const rows = [hand(), hand(), hand(), hand({ companyName: 'LG Electronics' }), hand({ dataType: 'forecast' }), hand({ source: null }), hand({ source: { confidence: 'D', sourceUrl: null, value: '11' } }), hand({ handType: 'none' }), hand({ handDof: null })];
    const r = build([], rows).response.hand;
    expect(r.excluded).toEqual({ lg: 1, predicted: 1, noSource: 1, valueMismatch: 0, lowConfidence: 1, unknownType: 1, noDof: 1 });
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

describe('same product detection by model code', () => {
  const row = (vendor: string, name: string, over: { robots?: SpecRangeComponentRow['robots']; spec?: Record<string, unknown> } = {}) => comp({ vendor, name, ...over });
  const r1 = { id: 'h1', name: 'H1', dataType: 'confirmed', companyName: 'Unitree' };
  it('extracts model codes, leaving out parentheses, vendor and robot name pieces and version marks', () => {
    expect([...modelCodes(row('Unitree', 'Unitree M107 Joint Motor (H1)'))]).toEqual(['m107']);
    expect([...modelCodes(row('AgiBot', 'AgiBot PowerFlow R86-3'))]).toEqual(['r86-3']);
    expect([...modelCodes(row('MyActuator', 'MyActuator RMD-X10-P20-200 (V4.1-X10-200)'))]).toEqual(['rmd-x10-p20-200']);
    expect([...modelCodes(row('CubeMars', 'CubeMars AK80-9 V3.0 KV100'))]).toEqual(['ak80-9']);
    expect([...modelCodes(row('Unitree', 'H2 leg joint motor', { robots: [{ id: 'h2', name: 'H2', dataType: 'confirmed', companyName: 'Unitree' }] }))]).toEqual([]);
    expect([...modelCodes(row('Fourier', 'Fourier FSA 2.0 (series, 7 variants)'))]).toEqual([]);
  });
  it.each([
    ['M107 joint motor vs Unitree M107 Joint Motor (H1)', ['Unitree', 'M107 joint motor', [r1]], ['Unitree', 'Unitree M107 Joint Motor (H1)', []]],
    ['PowerFlow R86-3 vs AgiBot PowerFlow R86-3', ['AgiBot', 'PowerFlow R86-3', []], ['AgiBot', 'AgiBot PowerFlow R86-3', []]],
    ['code subset: RMD-X8 Pro RMD-X8-P9 vs RMD-X8-P9', ['MyActuator', 'MyActuator RMD-X8-P9 Pro', []], ['MyActuator', 'RMD-X8-P9', []]],
  ] as const)('merges: %s', (_l, a, b) => {
    const x = row(a[0], a[1], { robots: [...a[2]] });
    const y = row(b[0], b[1], { robots: [...b[2]] });
    expect(sameProduct(x, y)).toBe(true);
    expect(dedupeComponents([x, y]).duplicate).toBe(1);
  });
  it.each([
    ['RMD-X12-320 vs RMD-X15-450', ['MyActuator', 'MyActuator RMD-X12-320'], ['MyActuator', 'MyActuator RMD-X15-450']],
    ['same family size variants', ['MyActuator', 'MyActuator RMD-X10-P7-40 (V3-X10-40)'], ['MyActuator', 'MyActuator RMD-X10-P20-200 (V4.1-X10-200)']],
    ['harmonic sizes', ['Harmonic Drive', 'Harmonic Drive CSD-20-100-2A-GR'], ['Harmonic Drive', 'Harmonic Drive CSD-20-50-2A-GR']],
    ['AK series', ['CubeMars', 'CubeMars AK80-9 V3.0 KV100'], ['CubeMars', 'CubeMars AK80-64 KV80']],
    ['same code, different vendor', ['AgiBot', 'PowerFlow R86-3'], ['Other', 'PowerFlow R86-3']],
    ['no code: only exact name merges', ['Tesla', 'Optimus rotary actuator (3 sizes)'], ['Tesla', 'Tesla Optimus rotary actuator (3 classes)']],
    ['robot-name-only names', ['Unitree', 'H2 arm joint motor'], ['Unitree', 'H2 leg joint motor']],
  ] as const)('does not merge: %s', (_l, a, b) => {
    const x = row(a[0], a[1]);
    const y = row(b[0], b[1]);
    expect(dedupeComponents([x, y]).duplicate).toBe(0);
  });
  it('does not chain: A matches B and B matches C but A and C do not', () => {
    const a = row('V', 'V X100-1');
    const b = row('V', 'V X100-1 Y200-2');
    const c = row('V', 'V Y200-2');
    expect(sameProduct(a, b) && sameProduct(b, c) && !sameProduct(a, c)).toBe(true);
    expect(dedupeComponents([a, b, c]).duplicate).toBe(1);
  });
  it('the representative is the higher grade, then the one with a source address, then the catalog entry; robots are merged', () => {
    const robotSide = row('Unitree', 'M107 joint motor', { robots: [r1], spec: { confidence: 'B', sourceUrl: 'https://example.com/r' } });
    const catalog = row('Unitree', 'Unitree M107 Joint Motor (H1)', { spec: { confidence: 'A' } });
    expect(dedupeComponents([robotSide, catalog]).rows[0]!.name).toBe('Unitree M107 Joint Motor (H1)');
    const aRobot = row('Unitree', 'M107 joint motor', { robots: [r1], spec: { confidence: 'A', sourceUrl: 'https://example.com/r' } });
    const aCatalogNoUrl = row('Unitree', 'Unitree M107 Joint Motor (H1)', { spec: { confidence: 'A' } });
    const d1 = dedupeComponents([aRobot, aCatalogNoUrl]);
    expect(d1.rows[0]!.name).toBe('M107 joint motor');
    const aCatalogUrl = row('Unitree', 'Unitree M107 Joint Motor (H1)', { spec: { confidence: 'A', sourceUrl: 'https://example.com/c' } });
    const d2 = dedupeComponents([aRobot, aCatalogUrl]);
    expect(d2.rows[0]!.name).toBe('Unitree M107 Joint Motor (H1)');
    const aRobotNoUrl = row('Unitree', 'M107 joint motor', { robots: [r1], spec: { confidence: 'A' } });
    const d3 = dedupeComponents([aRobotNoUrl, aCatalogNoUrl]);
    expect(d3.rows[0]!.name).toBe('Unitree M107 Joint Motor (H1)');
    expect(d3.rows[0]!.robots.map((r) => r.id)).toEqual(['h1']);
  });
  it('reports merged pairs and the values that differ, counts the merge in excluded.duplicate, and says so in the method lines', () => {
    const a = row('AgiBot', 'PowerFlow R86-3', { spec: { maxTorqueNm: 150, weightKg: 1.25 }, robots: [{ id: 'g', name: 'Genie G1', dataType: 'confirmed', companyName: 'AgiBot' }] });
    const b = row('AgiBot', 'AgiBot PowerFlow R86-3', { spec: { maxTorqueNm: 200, weightKg: 1.25 } });
    const build2 = buildSpecRanges([a, b, ...many(2, (i) => 30 + i)], [], rules, req, NOW);
    expect(build2.response.actuator.excluded.duplicate).toBe(1);
    expect(build2.mergedPairs).toEqual([{ vendor: 'AgiBot', kept: expect.any(String), merged: expect.any(String) }]);
    expect(build2.mergeConflicts.some((c) => c.metric === 'peak_torque' && new Set([c.keptValue, c.mergedValue]).size === 2)).toBe(true);
    expect(build2.mergeConflicts.some((c) => c.metric === 'weight')).toBe(false);
    expect(build2.response.actuator.methodLines).toContain('같은 제품으로 보이는 1건은 하나로 합쳤습니다.');
    expect(JSON.stringify(build2.response)).not.toMatch(/conflict/);
    // 화면에도 알린다: 값이 다른 항목에만 한 줄, 집계 값은 대표 값 기준
    const peaks = build2.response.actuator.metrics.find((m) => m.id === 'peak_torque')!.groups.find((g) => g.id === 'qdd')!;
    const noted = peaks.evidence.filter((e) => e.valueNote !== null);
    expect(noted).toHaveLength(1);
    expect(noted[0]!.valueNote).toBe('자료에 따라 150~200 Nm 범위로 다르게 공개되어 있으며, 여기서는 200 Nm 값을 썼습니다.');
    expect(noted[0]!.valueText).toBe('200 Nm');
    expect(peaks.hi).toBe(200);
    const weight = build2.response.actuator.metrics.find((m) => m.id === 'weight')!;
    expect(weight.groups.flatMap((g) => g.evidence).every((e) => e.valueNote === null)).toBe(true);
    expect(build2.response.actuator.methodLines.some((l) => l.startsWith('자료마다 값이 다른 제품 1종은'))).toBe(true);
    for (const l of [...build2.response.actuator.methodLines, noted[0]!.valueNote!]) expect(wordingProblems(l), l).toEqual([]);
  });
  it('adds neither a note nor a method line when merged records agree', () => {
    const a = row('AgiBot', 'PowerFlow R86-3', { spec: { maxTorqueNm: 150 }, robots: [{ id: 'g', name: 'Genie G1', dataType: 'confirmed', companyName: 'AgiBot' }] });
    const b = row('AgiBot', 'AgiBot PowerFlow R86-3', { spec: { maxTorqueNm: 150 } });
    const r = buildSpecRanges([a, b, ...many(2, (i) => 30 + i)], [], rules, req, NOW).response;
    expect(JSON.stringify(r)).not.toMatch(/다르게 공개|값이 다른/);
  });
});

describe('headline group priority', () => {
  const classRows = (counts: Record<string, number>) => {
    const peak: Record<string, number> = { under20: 10, from20: 50, from100: 200, from500: 800 };
    return Object.entries(counts).flatMap(([id, n]) => Array.from({ length: n }, (_, i) => comp({ spec: { maxTorqueNm: peak[id]! + i * 0.5, weightKg: 1 + i / 10 } })));
  };
  it('a near tie goes to 100~500 Nm, then 20~100 Nm; a clear lead goes to the biggest group', () => {
    expect(metric(classRows({ under20: 8, from20: 9, from100: 7, from500: 3 }), 'weight').headline).toContain('피크 토크 100~500 Nm 급 공개 제품 7종');
    expect(metric(classRows({ under20: 9, from20: 9, from100: 3, from500: 3 }), 'weight').headline).toContain('피크 토크 20~100 Nm 급 공개 제품 9종');
    expect(metric(classRows({ under20: 12, from20: 4, from100: 3, from500: 3 }), 'weight').headline).toContain('피크 토크 20 Nm 미만 급 공개 제품 12종');
  });
  it('drive-type metrics keep the largest group', () => {
    expect(metric(many(5, (i) => 10 + i), 'peak_torque').headline).toContain('준직접 구동(QDD) 액추에이터 5종');
  });
});

describe('hand coverage sentence', () => {
  it('says how many robots are included and how many are left out for lack of a source, and mentions groups under the minimum', () => {
    const mk = (i: number, source: boolean): SpecRangeHandRow => ({ robotId: `k${i}`, robotName: `Bot ${i}`, companyName: `Co ${i}`, dataType: 'confirmed', handType: 'multi_finger', fingerCount: 5, handDof: 10 + i, gripForceN: null, source: source ? { confidence: 'A', sourceUrl: null, value: `${10 + i}` } : null });
    const text = build([], [mk(1, true), mk(2, true), mk(3, true), mk(4, true), mk(5, false), mk(6, false)]).response.hand.coverageText;
    expect(text).toBe('출처가 확인된 로봇 4종만 담았습니다. 출처가 기록되지 않은 로봇 2종은 넣지 않았습니다. 3종 미만인 묶음은 범위 없이 사유만 적었습니다.');
    expect(wordingProblems(text)).toEqual([]);
    const none = build([], [mk(1, false)]).response.hand;
    expect(none.coverageText).toContain('출처가 확인된 로봇 0종만 담았습니다.');
    expect(none.metric.groups[0]!.basisText).toContain('0종이어서 범위를 보이지 않습니다');
  });
});

describe('same product by what is left after removing the vendor and its robot names', () => {
  const tokens = vendorRobotTokens([
    { robotName: 'Forerunner K2 Bumblebee', companyName: 'Kepler Robotics' },
    { robotName: 'Optimus Gen 2', companyName: 'Tesla' },
    { robotName: 'Optimus V3', companyName: 'Tesla' },
  ], cfg);
  const K = { id: 'k2', name: 'Forerunner K2 Bumblebee', dataType: 'confirmed', companyName: 'Kepler Robotics' };
  const T = { id: 'g2', name: 'Optimus Gen 2', dataType: 'confirmed', companyName: 'Tesla' };
  const part = (vendor: string, name: string, over: { robots?: SpecRangeComponentRow['robots']; type?: string | undefined; peak?: number | undefined } = {}) =>
    comp({ vendor, name, robots: over.robots ?? [], spec: { actuatorType: over.type, maxTorqueNm: over.peak, ratedTorqueNm: undefined, weightKg: undefined } });

  it('residual names keep the form words and drop vendor, robot names and parentheses', () => {
    expect(residualName({ vendor: 'Kepler Robotics', name: 'Kepler Robotics Forerunner rotary actuator' }, tokens, cfg)).toBe('actuator rotary');
    expect(residualName({ vendor: 'Kepler Robotics', name: 'Rotary actuator' }, tokens, cfg)).toBe('actuator rotary');
    expect(residualName({ vendor: 'Tesla', name: 'Tesla Optimus linear actuator (3 classes)' }, tokens, cfg)).toBe('actuator linear');
    expect(residualName({ vendor: 'Tesla', name: 'Optimus Gen 2' }, tokens, cfg)).toBeNull();
    expect(residualName({ vendor: 'Tesla', name: 'Actuator' }, tokens, cfg)).toBeNull();
    expect(residualName({ vendor: 'Tesla', name: 'Tesla Optimus joint motor module' }, tokens, cfg)).toBeNull();
  });
  it.each([
    ['Kepler rotary (type unknown on one side, same peak)', ['Kepler Robotics', 'Rotary actuator', { robots: [K], type: 'unknown', peak: 200 }], ['Kepler Robotics', 'Kepler Robotics Forerunner rotary actuator', { type: 'harmonic', peak: 200 }]],
    ['Tesla linear (no peak on either side)', ['Tesla', 'Optimus linear actuator (3 sizes)', { robots: [T], type: 'linear_screw' }], ['Tesla', 'Tesla Optimus linear actuator (3 classes)', { type: 'linear_screw' }]],
    ['vendor spelling differs (Fourier vs Fourier Intelligence)', ['Fourier', 'Rotary actuator', { robots: [K], type: 'harmonic', peak: 200 }], ['Fourier Intelligence', 'Fourier Intelligence rotary actuator', { type: 'harmonic', peak: 200 }]],
    ['one side without a peak value', ['Tesla', 'Optimus rotary actuator (3 sizes)', { robots: [T], type: 'planetary' }], ['Tesla', 'Tesla Optimus rotary actuator (3 classes)', { type: 'planetary', peak: 180 }]],
  ] as const)('merges: %s', (_l, a, b) => {
    const x = part(a[0], a[1], a[2] as never);
    const y = part(b[0], b[1], b[2] as never);
    expect(sameProduct(x, y, tokens, cfg)).toBe(true);
    expect(dedupeComponents([x, y], tokens, cfg).duplicate).toBe(1);
  });
  it.each([
    ['rotary vs linear of the same company', ['Tesla', 'Optimus rotary actuator (3 sizes)', { robots: [T], type: 'planetary', peak: 180 }], ['Tesla', 'Tesla Optimus linear actuator (3 classes)', { type: 'planetary', peak: 180 }]],
    ['different peak torque', ['Kepler Robotics', 'Rotary actuator', { robots: [K], type: 'harmonic', peak: 200 }], ['Kepler Robotics', 'Kepler Robotics Forerunner rotary actuator', { type: 'harmonic', peak: 150 }]],
    ['different known actuator type', ['Tesla', 'Optimus rotary actuator (3 sizes)', { robots: [T], type: 'planetary', peak: 180 }], ['Tesla', 'Tesla Optimus rotary actuator (3 classes)', { type: 'harmonic', peak: 180 }]],
    ['two catalog entries', ['Kepler Robotics', 'Rotary actuator', { type: 'harmonic', peak: 200 }], ['Kepler Robotics', 'Kepler Robotics Forerunner rotary actuator', { type: 'harmonic', peak: 200 }]],
    ['two robot parts', ['Kepler Robotics', 'Rotary actuator', { robots: [K], type: 'harmonic', peak: 200 }], ['Kepler Robotics', 'Kepler Robotics Forerunner rotary actuator', { robots: [K], type: 'harmonic', peak: 200 }]],
    ['vendors that only share the first word', ['Agile Robots', 'Rotary actuator', { robots: [K], type: 'harmonic', peak: 200 }], ['Agility Robotics', 'Agility Robotics rotary actuator', { type: 'harmonic', peak: 200 }]],
    ['only a generic word is left on the robot side', ['Tesla', 'Actuator', { robots: [T], type: 'planetary', peak: 180 }], ['Tesla', 'Tesla actuator', { type: 'planetary', peak: 180 }]],
    ['nothing left but the robot name', ['Tesla', 'Optimus Gen 2', { robots: [T], peak: 180 }], ['Tesla', 'Tesla Optimus', { peak: 180 }]],
    ['arm vs leg of the same robot', ['Tesla', 'Optimus arm actuator', { robots: [T], peak: 80 }], ['Tesla', 'Tesla Optimus leg actuator', { peak: 80 }]],
  ] as const)('does not merge: %s', (_l, a, b) => {
    const x = part(a[0], a[1], a[2] as never);
    const y = part(b[0], b[1], b[2] as never);
    expect(sameProduct(x, y, tokens, cfg)).toBe(false);
    expect(dedupeComponents([x, y], tokens, cfg).duplicate).toBe(0);
  });
  it('buildSpecRanges derives the robot names from the robot rows', () => {
    const hand = (id: string, robotName: string, companyName: string): SpecRangeHandRow => ({ robotId: id, robotName, companyName, dataType: 'confirmed', handType: null, fingerCount: null, handDof: null, gripForceN: null, source: null });
    const rows = [part('Kepler Robotics', 'Rotary actuator', { robots: [K], type: 'unknown', peak: 200 }), part('Kepler Robotics', 'Kepler Robotics Forerunner rotary actuator', { type: 'harmonic', peak: 200 })];
    expect(buildSpecRanges(rows, [], rules, req, NOW).response.actuator.excluded.duplicate).toBe(0);
    const b = buildSpecRanges(rows, [hand('x', 'Forerunner K2 Bumblebee', 'Kepler Robotics')], rules, req, NOW);
    expect(b.response.actuator.excluded.duplicate).toBe(1);
    expect(b.mergeConflicts).toEqual([]);
  });
});

describe('vendor keys (company generic words are left out)', () => {
  it('treats spellings of one company as one vendor', () => {
    expect(vendorKey('Unitree', cfg)).toBe(vendorKey('Unitree Robotics', cfg));
    expect(vendorKey('Kepler Robot', cfg)).toBe(vendorKey('Kepler Robotics', cfg));
    expect(vendorKey('Fourier', cfg)).toBe(vendorKey('Fourier Intelligence', cfg));
    expect(vendorKey('Agibot', cfg)).toBe(vendorKey('AGIBOT Co., Ltd.', cfg));
    expect(vendorKey('rob-stride', cfg)).toBe(vendorKey('Rob Stride', cfg));
  });
  it('keeps different companies apart, including ones that share only a first word', () => {
    expect(vendorKey('Agile Robots', cfg)).not.toBe(vendorKey('Agility Robotics', cfg));
    expect(vendorKey('Boston Dynamics', cfg)).not.toBe(vendorKey('Boston Robotics', cfg));
    expect(vendorKey('Boston Dynamics', cfg)).toBe('bostondynamics');
    expect(vendorKey('Harmonic Drive', cfg)).not.toBe(vendorKey('Harmonic Robotics', cfg));
  });
  it('falls back to the plain normalized name when only generic words are left', () => {
    expect(vendorKey('Robotics', cfg)).toBe('robotics');
    expect(vendorKey(null, cfg)).toBe('');
  });
  it('the generic word list lives in the rules file and leaves Dynamics alone', () => {
    expect(rules.vendorGenericWords).toEqual(expect.arrayContaining(['robotics', 'robot', 'intelligence', 'technology', 'inc', 'ltd']));
    expect(rules.vendorGenericWords).not.toContain('dynamics');
  });
  it('vendor spellings merge the same product in the standard-seed shape: the catalog entry uses the company name, the robot part the short name', () => {
    const h1 = { id: 'h1', name: 'H1', dataType: 'confirmed', companyName: 'Unitree Robotics' };
    const robotPart = comp({ vendor: 'Unitree', name: 'M107 joint motor', robots: [h1, { ...h1, id: 'h12', name: 'H1-2' }], spec: { maxTorqueNm: 360, actuatorType: 'qdd', weightKg: 3.5 } });
    const catalog = comp({ vendor: 'Unitree Robotics', name: 'Unitree Robotics M107 Joint Motor (H1)', spec: { maxTorqueNm: 360, actuatorType: 'qdd', weightKg: 3.5 } });
    const other = comp({ vendor: 'Unitree', name: 'H2 leg joint motor', robots: [{ id: 'h2', name: 'H2', dataType: 'confirmed', companyName: 'Unitree Robotics' }], spec: { maxTorqueNm: 360, actuatorType: 'qdd' } });
    expect(sameProduct(robotPart, catalog)).toBe(false);
    expect(sameProduct(robotPart, catalog, new Map(), cfg)).toBe(true);
    const hands: SpecRangeHandRow[] = [{ robotId: 'h1', robotName: 'H1', companyName: 'Unitree Robotics', dataType: 'confirmed', handType: null, fingerCount: null, handDof: null, gripForceN: null, source: null }];
    const b = buildSpecRanges([robotPart, catalog, other, ...many(2, (i) => 30 + i)], hands, rules, req, NOW);
    const qdd = b.response.actuator.metrics[0]!.groups.find((g) => g.id === 'qdd')!;
    expect(b.response.actuator.excluded.duplicate).toBe(1);
    expect(qdd.n).toBe(4);
    expect(qdd.evidence.filter((e) => e.value === 360).map((e) => e.name).sort()).toEqual(['H2 leg joint motor', 'Unitree Robotics M107 Joint Motor (H1)']);
    expect(b.mergedPairs).toHaveLength(1);
  });
  it('counts vendors by key and shows the company-table spelling, else the longest', () => {
    const rows = [
      comp({ vendor: 'Unitree', name: 'A1', spec: { maxTorqueNm: 10 } }),
      comp({ vendor: 'Unitree Robotics', name: 'B1', spec: { maxTorqueNm: 20 } }),
      comp({ vendor: 'Kepler Robot', name: 'C1', spec: { maxTorqueNm: 30 } }),
      comp({ vendor: 'Kepler Robotics', name: 'D1', spec: { maxTorqueNm: 40 } }),
      comp({ vendor: 'Other', name: 'E1', spec: { maxTorqueNm: 50 } }),
    ];
    const g = peakGroup(rows)!;
    expect(g.n).toBe(5);
    expect(g.vendorCount).toBe(3);
    expect(g.basisText).toContain('공급사 3곳');
    expect(g.evidence.map((e) => e.vendor).sort()).toEqual(['Kepler Robotics', 'Kepler Robotics', 'Other', 'Unitree Robotics', 'Unitree Robotics']);
  });
  it('vendorDisplayNames prefers a company-table name, then the longer one', () => {
    expect([...vendorDisplayNames(['Kepler Robot', 'Kepler Robotics'], [], cfg).values()]).toEqual(['Kepler Robotics']);
    expect([...vendorDisplayNames(['Kepler Robot', 'Kepler Robotics'], ['Kepler Robot'], cfg).values()]).toEqual(['Kepler Robot']);
    expect(vendorDisplayNames(['Unitree'], ['Unitree Robotics', 'Someone Else'], cfg).get('unitree')).toBe('Unitree Robotics');
    expect(vendorDisplayNames(['Boston Dynamics', 'Boston Robotics'], [], cfg).size).toBe(2);
  });
  it('does not let the normalization pull an LG vendor into the figures', () => {
    const rows = [
      ...many(3, (i) => 30 + i),
      comp({ vendor: 'LG Electronics', name: 'LG one', spec: { maxTorqueNm: 400 } }),
      comp({ vendor: 'LG', name: 'LG two', spec: { maxTorqueNm: 410 } }),
      comp({ vendor: 'LG Robotics', name: 'LG three', robots: [ROBOT], spec: { maxTorqueNm: 420 } }),
      comp({ vendor: 'Acme', name: 'Acme part', robots: [{ id: 'x', name: 'LG bot', dataType: 'confirmed', companyName: 'LG Electronics' }], spec: { maxTorqueNm: 430 } }),
    ];
    const r = build(rows).response;
    expect(r.actuator.excluded.lg).toBe(4);
    expect(JSON.stringify(r)).not.toMatch(/LG one|LG two|LG three|Acme part|LG Electronics/);
  });
});

describe('over-merging guard for the remaining-name rule', () => {
  const T = { id: 'g2', name: 'Optimus Gen 2', dataType: 'confirmed', companyName: 'Tesla' };
  const part = (name: string, robots: SpecRangeComponentRow['robots']) => comp({ vendor: 'Tesla', name, robots, spec: { maxTorqueNm: 180, actuatorType: 'planetary' } });
  it('a generic word alone does not merge a robot part with a catalog entry', () => {
    expect(sameProduct(part('Actuator', [T]), part('Tesla actuator', []), new Map(), cfg)).toBe(false);
    expect(sameProduct(part('Motor', [T]), part('Tesla joint motor', []), new Map(), cfg)).toBe(false);
  });
  it('a form word keeps the intended merges', () => {
    expect(sameProduct(part('Optimus linear actuator (3 sizes)', [T]), part('Tesla Optimus linear actuator (3 classes)', []), new Map(), cfg)).toBe(true);
  });
});

describe('hand values must match their source row', () => {
  let n = 0;
  const hr = (over: Partial<SpecRangeHandRow> & { src?: string | null } = {}): SpecRangeHandRow => {
    n += 1;
    const { src, ...rest } = over;
    return { robotId: `m${n}`, robotName: `Mbot ${n}`, companyName: `Mco ${n}`, dataType: 'confirmed', handType: 'multi_finger', fingerCount: 5, handDof: 12, gripForceN: 90, source: { confidence: 'A', sourceUrl: null, value: src === undefined ? '12 DOF/손' : src }, ...rest };
  };
  it('reads the first number of the source text', () => {
    expect([readDofFromSource('4 DOF 그리퍼'), readDofFromSource('22'), readDofFromSource('11 DOF (촉각 센서 내장)'), readDofFromSource('5지'), readDofFromSource('n/a'), readDofFromSource(''), readDofFromSource(null), readDofFromSource('0 DOF')]).toEqual([4, 22, 11, 5, null, null, null, null]);
  });
  it('leaves out a robot whose source value differs, counts it, lists both values, and says so in the coverage text', () => {
    const rows = [hr(), hr(), hr(), hr({ src: '4 DOF 그리퍼', handDof: 2, handType: 'gripper' }), hr({ src: '손 있음' }), hr({ source: null })];
    const b = build([], rows);
    const h = b.response.hand;
    expect(h.excluded).toMatchObject({ valueMismatch: 2, noSource: 1 });
    expect(h.metric.groups.find((g) => g.id === 'multi_finger')!.n).toBe(3);
    expect(h.metric.groups.find((g) => g.id === 'gripper')!.n).toBe(0);
    expect(h.gripForce.n).toBe(3);
    expect(b.handMismatches.map((m) => [m.robotName, m.sourceValueText, m.sourceDof, m.registeredDof])).toEqual([[rows[3]!.robotName, '4 DOF 그리퍼', 4, 2], [rows[4]!.robotName, '손 있음', null, 12]]);
    expect(h.coverageText).toBe('출처가 확인된 로봇 3종만 담았습니다. 출처가 기록되지 않은 로봇 1종과 출처 값이 달라 확인이 필요한 로봇 2종은 넣지 않았습니다. 3종 미만인 묶음은 범위 없이 사유만 적었습니다.');
    expect(wordingProblems(h.coverageText)).toEqual([]);
    expect(h.methodLines.join(' ')).toContain('출처 값과 달라 제외한 로봇 2종');
    expect(JSON.stringify(h.metric)).not.toContain(rows[3]!.robotName);
  });
  it('a missing registered degree of freedom is not a mismatch', () => {
    const b = build([], [hr({ handDof: null, src: '4 DOF' })]);
    expect(b.response.hand.excluded).toMatchObject({ valueMismatch: 0, noDof: 1 });
  });
  it('a source row without a value text counts as a mismatch when a value is shown', () => {
    expect(build([], [hr({ src: null })]).response.hand.excluded.valueMismatch).toBe(1);
  });
});
