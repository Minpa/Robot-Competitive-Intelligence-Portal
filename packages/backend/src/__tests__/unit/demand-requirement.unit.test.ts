import { describe, it, expect } from 'vitest';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import {
  EMPTY_SPEC_FACTS, anchorText, buildSheet, cohortProducts, computeSheetValues, fmtNum, headlineOf, judgeVerdict, renderCalc, median, percentile, rangeOfValues, roundTo,
  sameClassByTorque, sameClassByWeight, type SpecFacts, type SpecProduct, type SpecRobot,
} from '../../services/demand-requirement.js';
import type { DemandJump } from '../../types/demand-report.js';

const rules = loadRequirementRules('v1');
const sheetOf = (id: string) => rules.sheets.find((s) => s.id === id)!;
const jump: DemandJump = { count: 0, label: 'x', filter: {} };

const product = (o: Partial<SpecProduct> = {}): SpecProduct => ({
  id: Math.random().toString(36).slice(2), name: 'p', vendor: 'Acme', maxTorqueNm: null, ratedTorqueNm: null, speedRpm: null, ratedSpeedRpm: null, weightKg: null,
  diameterMm: null, backdrivable: null, builtInSensors: null, voltageV: null, communication: null, actuatorType: null, integrationLevel: 'fully_integrated', confidence: 'A', ...o,
});
const robot = (o: Partial<SpecRobot> = {}): SpecRobot => ({ id: Math.random().toString(36).slice(2), name: 'r', vendor: 'Acme', locomotion: 'bipedal', weightKg: null, payloadKg: null, runtimeH: null, ...o });

describe('golden values with every DB substitution at its default (section 4.3)', () => {
  const golden: Record<string, Record<string, number>> = {
    tote_transport: { peak: 130, rated: 65, rated_speed: 30, weight: 1.8, density: 72, backlash: 3.5 },
    fastening_assembly: { peak: 60, rated: 30, rated_speed: 60, weight: 1.0, density: 60, angle_deg: 0.02, backlash: 1.0, meas_err: 3 },
    biped_walking: { peak: 250, rated: 80, max_rpm: 110, weight: 2.6, density: 96, friction: 3.0 },
    quadruped_patrol: { peak: 45, rated: 15, max_rpm: 190, weight: 0.6, density: 75, friction: 0.5 },
    mobile_manipulator_tending: { peak: 215, rated: 70, rated_speed: 35, weight: 4.0, density: 54, angle_deg: 0.01, backlash: 0.5 },
  };
  for (const [id, expected] of Object.entries(golden)) {
    it(id, () => {
      const v = computeSheetValues(sheetOf(id), rules, EMPTY_SPEC_FACTS);
      for (const [k, want] of Object.entries(expected)) expect(v.display[k], `${id}.${k}`).toBe(want);
      expect(v.conditions.filter((c) => c.kind === 'public').length).toBe(id === 'fastening_assembly' ? 2 : 0);
    });
  }
  it('shows the intermediate values the sheet text promises (sheet A)', () => {
    const v = computeSheetValues(sheetOf('tote_transport'), rules, EMPTY_SPEC_FACTS);
    expect(v.display).toMatchObject({ per_arm: 7.5, arm_mass: 5.2, arm_com: 0.325, static: 64.4, joint_rpm: 7.345 });
  });
});

describe('calc strings carry the real numbers', () => {
  it('sheet A', () => {
    const b = buildSheet(sheetOf('tote_transport'), rules, EMPTY_SPEC_FACTS, jump);
    expect(b.sheet.calc[0]).toEqual({ label: '정적 토크', text: '= (한 팔 하중 7.5 kg × 0.65 m + 팔 무게 5.2 kg × 0.325 m) × 9.81 (중력가속도) = 64.4 Nm' });
    expect(b.sheet.calc[1]!.text).toBe('= 64.4 Nm × 가속·안전 계수 2 = 128.8 Nm → 130 Nm (5 단위 반올림)');
    expect(b.sheet.calc[3]!.text).toBe('= 0.5 m/s ÷ 0.65 m × 9.549 (rad/s를 rpm으로 환산) = 7.345 rpm');
    expect(b.sheet.calc[4]!.text).toBe('= 7.345 rpm × 속도 여유 4배 = 29.38 rpm → 30 rpm (5 단위 반올림)');
    expect(b.sheet.calc.every((c) => !/\{|\}/.test(c.text))).toBe(true);
  });
  it('sheet B angle uses the raw then the rounded value', () => {
    const b = buildSheet(sheetOf('fastening_assembly'), rules, EMPTY_SPEC_FACTS, jump);
    expect(b.sheet.calc[4]!.text).toBe('= 0.1 mm ÷ 350 mm × 57.3 (rad을 도로 환산) = 0.0164° → 출력단 ±0.02° 이하 (0.01 단위 올림)');
    expect(b.sheet.calc[5]!.text).toBe('= 체결 허용 ±10% ÷ 3 (측정 오차를 허용폭의 삼분의 일 이내로 두는 계측 관례) = 3.33% → 3% (1 단위 반올림)');
  });
  it('torque density line is the shown peak divided by the shown weight, in every sheet', () => {
    const want: Record<string, string> = {
      tote_transport: '= 피크 토크 130 Nm ÷ 무게 한도 1.8 kg = 72.22 Nm/kg → 72 Nm/kg (1 단위 반올림)',
      fastening_assembly: '= 피크 토크 60 Nm ÷ 무게 한도 1 kg = 60 Nm/kg',
      biped_walking: '= 피크 토크 250 Nm ÷ 무게 한도 2.6 kg = 96.15 Nm/kg → 96 Nm/kg (1 단위 반올림)',
      quadruped_patrol: '= 피크 토크 45 Nm ÷ 무게 한도 0.6 kg = 75 Nm/kg',
      mobile_manipulator_tending: '= 피크 토크 215 Nm ÷ 무게 한도 4 kg = 53.75 Nm/kg → 54 Nm/kg (1 단위 반올림)',
    };
    for (const [id, text] of Object.entries(want)) {
      const b = buildSheet(sheetOf(id), rules, EMPTY_SPEC_FACTS, jump);
      const last = b.sheet.calc[b.sheet.calc.length - 1]!;
      expect(last, id).toEqual({ label: '토크 밀도', text });
      expect(b.sheet.items.find((i) => i.id === 'density')!.value, id).toBe(b.values.display.density);
    }
  });
  it('gravity and the divisor of 3 are explained on their lines', () => {
    for (const s of rules.sheets) {
      const b = buildSheet(s, rules, EMPTY_SPEC_FACTS, jump);
      const g = b.sheet.calc.filter((c) => c.text.includes('× 9.81'));
      expect(g.length, s.id).toBe(1);
      expect(g[0]!.text, s.id).toContain('× 9.81 (중력가속도)');
    }
  });
  it('drops the arrow when the rounded value equals the shown value', () => {
    const v = { raw: { x: 12, y: 3.333 }, display: { x: 12, y: 3 }, rounding: { x: { mode: 'nearest' as const, step: 1 }, y: { mode: 'nearest' as const, step: 1 } } };
    expect(renderCalc('= 10 Nm × 1.2 = {x.raw} Nm → {x} Nm ({x.rule})', v)).toBe('= 10 Nm × 1.2 = 12 Nm');
    expect(renderCalc('= 10 ÷ 3 = {y.raw}% → {y}% ({y.rule})', v)).toBe('= 10 ÷ 3 = 3.333% → 3% (1 단위 반올림)');
  });
  it('a displayed weight of zero does not break the sheet', () => {
    const sheet = sheetOf('tote_transport');
    const tiny = { ...sheet, conditions: sheet.conditions.map((c) => (c.id === 'robot_weight' ? { ...c, value: 0.2, db: undefined } : c)) };
    const v = computeSheetValues(tiny, rules, EMPTY_SPEC_FACTS);
    expect(v.display.weight).toBe(0);
    expect(Number.isFinite(v.display.density)).toBe(true);
    expect(() => buildSheet(tiny, rules, EMPTY_SPEC_FACTS, jump)).not.toThrow();
  });
  it('anchors and headlines', () => {
    const a = buildSheet(sheetOf('tote_transport'), rules, EMPTY_SPEC_FACTS, jump);
    expect(anchorText(a.rule, a.values)).toBe('운반 중량 15 kg');
    expect(headlineOf(a.sheet.items)).toBe('피크 토크 130 Nm · 무게 1.8 kg');
    const b = buildSheet(sheetOf('fastening_assembly'), rules, EMPTY_SPEC_FACTS, jump);
    expect(anchorText(b.rule, b.values)).toBe('체결 반력 토크 12 Nm');
    expect(anchorText(buildSheet(sheetOf('mobile_manipulator_tending'), rules, EMPTY_SPEC_FACTS, jump).rule, computeSheetValues(sheetOf('mobile_manipulator_tending'), rules, EMPTY_SPEC_FACTS))).toBe('가반 하중 5 kg');
  });
  it('conditions show scaled percentages and the kind', () => {
    const b = buildSheet(sheetOf('tote_transport'), rules, EMPTY_SPEC_FACTS, jump);
    expect(b.sheet.conditions.find((c) => c.text.startsWith('팔 한 쪽'))).toMatchObject({ text: '팔 한 쪽 무게 8%', kind: 'assumed', kindLabel: '가정', source: null });
    const c = buildSheet(sheetOf('fastening_assembly'), rules, EMPTY_SPEC_FACTS, jump);
    expect(c.sheet.conditions.find((x) => x.text.startsWith('체결 토크'))).toMatchObject({ kind: 'public', kindLabel: '공개', source: { label: 'VDI 2230 계열 체결 토크 표', url: null } });
  });
});

describe('DB substitution', () => {
  it('uses the median of 3 or more samples and marks the value 공개', () => {
    const facts: SpecFacts = { products: [], robots: [robot({ weightKg: 50, payloadKg: 10 }), robot({ weightKg: 70, payloadKg: 20, locomotion: 'wheeled' }), robot({ weightKg: 90, payloadKg: 12 })] };
    const v = computeSheetValues(sheetOf('tote_transport'), rules, facts);
    expect(v.raw.robot_weight).toBe(70);
    expect(v.raw.payload_total).toBe(12);
    const w = v.conditions.find((c) => c.text.startsWith('로봇 무게'))!;
    expect(w).toMatchObject({ kind: 'public', rationale: '공개 사양 3종 중앙값' });
    expect(w.source?.label).toBeTruthy();
    expect(v.dbSamples).toMatchObject({ robot_weight: 3, payload_total: 3 });
  });
  it('keeps the default and 가정 below 3 samples, and ignores hybrid, LG and forecast-free filters', () => {
    const facts: SpecFacts = { products: [], robots: [robot({ weightKg: 50 }), robot({ weightKg: 70 }), robot({ weightKg: 90, vendor: 'LG Electronics' }), robot({ weightKg: 30, locomotion: 'hybrid' })] };
    const v = computeSheetValues(sheetOf('tote_transport'), rules, facts);
    expect(v.raw.robot_weight).toBe(65);
    expect(v.conditions.find((c) => c.text.startsWith('로봇 무게'))).toMatchObject({ kind: 'assumed' });
  });
  it('clamps the payload to 5..23 kg', () => {
    const many = (p: number) => [robot({ payloadKg: p }), robot({ payloadKg: p }), robot({ payloadKg: p })];
    expect(computeSheetValues(sheetOf('tote_transport'), rules, { products: [], robots: many(40) }).raw.payload_total).toBe(23);
    expect(computeSheetValues(sheetOf('tote_transport'), rules, { products: [], robots: many(2) }).raw.payload_total).toBe(5);
  });
  it('sheet C substitutes only biped robots; D and E never substitute', () => {
    const facts: SpecFacts = { products: [], robots: [robot({ weightKg: 40 }), robot({ weightKg: 40 }), robot({ weightKg: 40 }), robot({ weightKg: 99, locomotion: 'wheeled' })] };
    expect(computeSheetValues(sheetOf('biped_walking'), rules, facts).raw.robot_weight).toBe(40);
    expect(computeSheetValues(sheetOf('quadruped_patrol'), rules, facts).raw.robot_weight).toBe(30);
    expect(computeSheetValues(sheetOf('mobile_manipulator_tending'), rules, facts).raw.payload).toBe(5);
  });
});

describe('cohort selection', () => {
  it('drops LG, confidence D/F/missing and gear_only', () => {
    const pool = cohortProducts([product(), product({ vendor: 'LG Innotek' }), product({ vendor: '엘지전자' }), product({ vendor: 'lg display' }), product({ confidence: 'D' }), product({ confidence: 'F' }), product({ confidence: null }), product({ integrationLevel: 'gear_only' }), product({ confidence: 'C' })], rules);
    expect(pool).toHaveLength(2);
  });
  it('a vendor merely containing lg is kept', () => {
    expect(cohortProducts([product({ vendor: 'Algo Drive' }), product({ vendor: 'Teleglobal' })], rules)).toHaveLength(2);
  });
  it('class window is 0.6..1.7 inclusive on both axes', () => {
    const pool = [0.59, 0.6, 1, 1.7, 1.71].map((w) => product({ weightKg: w, maxTorqueNm: w * 100 }));
    expect(sameClassByWeight({ pool, reqWeight: 1, rules }).map((p) => p.weightKg)).toEqual([0.6, 1, 1.7]);
    expect(sameClassByTorque({ pool, reqPeak: 100, rules }).map((p) => p.maxTorqueNm)).toEqual([60, 100, 170]);
  });
});

describe('ranges and verdicts', () => {
  it('fewer than 3 samples -> no range', () => {
    expect(rangeOfValues([1, 2], rules)).toEqual({ n: 2, lo: null, hi: null });
    expect(rangeOfValues([1, 2, 3], rules)).toEqual({ n: 3, lo: 1, hi: 3 });
  });
  it('7 samples use min..max, 8 samples use P10..P90', () => {
    expect(rangeOfValues([1, 2, 3, 4, 5, 6, 100], rules)).toMatchObject({ lo: 1, hi: 100 });
    const r = rangeOfValues([1, 2, 3, 4, 5, 6, 7, 100], rules);
    expect(r.n).toBe(8);
    expect(r.lo).toBeCloseTo(1.7, 5);
    expect(r.hi).toBeCloseTo(7 + (100 - 7) * 0.3, 5);
  });
  it('percentile and median helpers', () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
  it('verdict boundaries for min and max directions', () => {
    expect(judgeVerdict('min', 11, 5, 10)).toBe('harder');
    expect(judgeVerdict('min', 10, 5, 10)).toBe('inside');
    expect(judgeVerdict('min', 5, 5, 10)).toBe('inside');
    expect(judgeVerdict('min', 4, 5, 10)).toBe('met');
    expect(judgeVerdict('max', 4, 5, 10)).toBe('harder');
    expect(judgeVerdict('max', 5, 5, 10)).toBe('inside');
    expect(judgeVerdict('max', 10, 5, 10)).toBe('inside');
    expect(judgeVerdict('max', 11, 5, 10)).toBe('met');
    expect(judgeVerdict('min', 1, null, null)).toBe('unknown');
  });
  it('rounding helpers', () => {
    expect(roundTo(128.8, 'nearest', 5)).toBe(130);
    expect(roundTo(3.5255, 'ceil', 0.5)).toBe(4);
    expect(roundTo(0.01637, 'ceil', 0.01)).toBe(0.02);
    expect(roundTo(1.82, 'nearest', 0.1)).toBe(1.8);
    expect(fmtNum(1234.5)).toBe('1,234.5');
    expect(fmtNum(7.0)).toBe('7');
  });
});

describe('a built sheet', () => {
  const products = [
    product({ maxTorqueNm: 120, ratedTorqueNm: 60, weightKg: 1.5, ratedSpeedRpm: 30, speedRpm: 60, diameterMm: 90, actuatorType: 'qdd', voltageV: 48, communication: 'CAN, EtherCAT', builtInSensors: ['torque', 'temperature'] }),
    product({ maxTorqueNm: 140, ratedTorqueNm: 70, weightKg: 1.8, ratedSpeedRpm: 40, speedRpm: 80, diameterMm: 95, actuatorType: 'harmonic', voltageV: 48, communication: 'EtherCAT', builtInSensors: ['temperature'] }),
    product({ maxTorqueNm: 160, ratedTorqueNm: 80, weightKg: 2.0, ratedSpeedRpm: 50, speedRpm: 90, diameterMm: 100, actuatorType: 'qdd', voltageV: 24, communication: 'CAN', builtInSensors: ['torque'] }),
    product({ maxTorqueNm: 100, vendor: 'LG Magna', weightKg: 1.8 }),
  ];
  const facts: SpecFacts = { products, robots: [robot({ runtimeH: 2 }), robot({ runtimeH: 4 }), robot({ runtimeH: 6 })] };
  const b = buildSheet(sheetOf('tote_transport'), rules, facts, { count: 7, label: '관련 사례 7건', filter: { formFactor: ['biped_humanoid'] } });
  it('computes ranges, verdicts, the key item flags and the competitor note', () => {
    const peak = b.sheet.items.find((i) => i.id === 'peak')!;
    expect(peak.competitor).toMatchObject({ status: 'ok', n: 3, lo: 120, hi: 160 });
    expect(peak.verdict).toMatchObject({ id: 'inside', label: '경쟁 범위 안', isTop: false });
    const weight = b.sheet.items.find((i) => i.id === 'weight')!;
    expect(weight.competitor.n).toBe(3); // peak 130 -> 78..221 Nm 안의 제품 3종 (LG 제외)
    expect(weight.competitor.rangeText).toBe('1.5~2 kg');
    expect(weight.isKey).toBe(true);
    const duty = b.sheet.items.find((i) => i.id === 'duty')!;
    expect(duty.competitor).toMatchObject({ status: 'ok', n: 3, lo: 2, hi: 6 });
    expect(duty.verdict.id).toBe('harder'); // 요구 8시간 > 최대 6시간
    expect(b.leadItem?.item.id).toBe('duty');
    expect(b.hasComparableKey).toBe(true);
    expect(b.sheet.keyItems).toEqual(['무게', '토크 밀도', '정격 연속 가동']);
    expect(b.sheet.cases.count).toBe(7);
    expect(b.sheet.competitorNote).toContain('0.6~1.7배');
    expect(b.sheet.competitorNote).toContain('LG 계열 제품은 경쟁 제품에서 제외했습니다.');
  });
  it('items without structured data are 공개 자료 부족', () => {
    const backlash = b.sheet.items.find((i) => i.id === 'backlash')!;
    expect(backlash.competitor).toMatchObject({ status: 'insufficient', n: 0, lo: null, hi: null, rangeText: '공개 자료 부족' });
    expect(backlash.verdict).toMatchObject({ id: 'unknown', label: '공개 자료 부족', isTop: false });
  });
  it('text items: distribution, voltage and communication, none', () => {
    expect(b.sheet.textItems.find((t) => t.id === 'reducer')).toMatchObject({ competitorStatus: 'ok' });
    expect(b.sheet.textItems.find((t) => t.id === 'reducer')!.competitor).toContain('준직접 구동(QDD) 2종');
    expect(b.sheet.textItems.find((t) => t.id === 'power_comm')!.competitor).toContain('EtherCAT 2종');
    expect(b.sheet.textItems.find((t) => t.id === 'brake')).toMatchObject({ competitor: '공개 자료 부족', competitorStatus: 'insufficient' });
  });
  it('an empty spec set leaves every ranged item insufficient and no key item comparable', () => {
    const e = buildSheet(sheetOf('tote_transport'), rules, EMPTY_SPEC_FACTS, jump);
    expect(e.hasComparableKey).toBe(false);
    expect(e.sheet.items.every((i) => i.verdict.id === 'unknown')).toBe(true);
  });
  it('a missing product of 2 samples stays insufficient', () => {
    const f2: SpecFacts = { products: products.slice(0, 2), robots: [] };
    const e = buildSheet(sheetOf('tote_transport'), rules, f2, jump);
    expect(e.sheet.items.find((i) => i.id === 'peak')!.competitor).toMatchObject({ status: 'insufficient', n: 2 });
  });
});
