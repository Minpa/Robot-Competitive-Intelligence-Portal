/**
 * 요약 문장 조립 — 명세 예문, 조사, 생략 규칙(other·고객 없음), 자사 현장, 대수 표기, 길이 상한, 합니다체·금칙어
 */
import { describe, it, expect } from 'vitest';
import { SUMMARY_MAX_CHARS, buildSummaryKo, type SummaryInput } from '../../services/demand-signal-summary.js';
import { DEMAND_BANNED_WORDS, addDaysYmd, addMonthsYmd, clipName, formatCount, isValidYmd, particle, quarterOfYmd, quartersBetween, shiftQuarter, withParticle, wordingProblems, ymdKst } from '../../services/demand-shared.js';
import { INDUSTRY_IDS, SIGNAL_TYPE_IDS, TASK_IDS, UNITS_KIND_IDS } from '../../types/demand-taxonomy.js';

const base: SummaryInput = { signalType: 'deployment', vendorName: 'Agility Robotics', robotName: 'Digit', customerName: 'GXO', industry: 'logistics', task: 'tote_transport', units: null, unitsKind: null };

describe('spec examples', () => {
  it('deployment with vendor, robot, customer, industry and task', () => {
    expect(buildSummaryKo(base)).toBe('Agility Robotics의 Digit이 GXO의 물류 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다.');
  });
  it('pilot with a customer and an industry', () => {
    expect(buildSummaryKo({ ...base, signalType: 'pilot', vendorName: 'Figure AI', robotName: null, customerName: 'BMW', industry: 'automotive', task: 'other' })).toBe('Figure AI가 BMW와 자동차 분야 실증을 진행했습니다.');
  });
  it('order with disclosed units', () => {
    expect(buildSummaryKo({ ...base, signalType: 'order', vendorName: 'UBTECH', robotName: null, customerName: null, industry: 'automotive', task: 'other', units: 500, unitsKind: 'ordered' })).toBe(
      'UBTECH가 자동차 분야에서 500대 규모의 구매 계약을 맺었습니다.',
    );
  });
});

describe('omission rules', () => {
  it('industry other / task other are left out', () => {
    expect(buildSummaryKo({ ...base, industry: 'other' })).toBe('Agility Robotics의 Digit이 GXO의 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다.');
    expect(buildSummaryKo({ ...base, task: 'other' })).toBe('Agility Robotics의 Digit이 GXO의 물류 현장에 배치되어 쓰이고 있습니다.');
    expect(buildSummaryKo({ ...base, industry: 'other', task: 'other', customerName: null })).toBe('Agility Robotics의 Digit이 현장에 배치되어 쓰이고 있습니다.');
  });
  it('no customer: the customer is simply not mentioned (no "not disclosed" sentence)', () => {
    const s = buildSummaryKo({ ...base, customerName: null });
    expect(s).toBe('Agility Robotics의 Digit이 물류 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다.');
    expect(s).not.toMatch(/공개되지|고객/);
  });
  it('customer equal to the vendor is written as 자사 현장', () => {
    expect(buildSummaryKo({ ...base, vendorName: 'Tesla', robotName: 'Optimus', customerName: 'tesla', industry: 'automotive', task: 'other' })).toBe('Tesla의 Optimus가 자사 자동차 현장에 배치되어 쓰이고 있습니다.');
    expect(buildSummaryKo({ ...base, signalType: 'pilot', vendorName: 'Tesla', robotName: null, customerName: 'Tesla', industry: 'other', task: 'other' })).toBe('Tesla가 자사 현장에서 실증을 진행했습니다.');
  });
  it('numbers appear only when units are disclosed with a kind', () => {
    expect(buildSummaryKo({ ...base, signalType: 'order', units: null, unitsKind: null })).not.toMatch(/\d+대/);
    expect(buildSummaryKo({ ...base, units: 100, unitsKind: null })).not.toMatch(/100/);
    expect(buildSummaryKo({ ...base, units: 0, unitsKind: 'deployed' })).not.toMatch(/0대/);
  });
});

describe('units wording (every number says what was counted)', () => {
  it('order + ordered units go inline; other kinds get their own sentence with the kind label', () => {
    expect(buildSummaryKo({ ...base, signalType: 'order', units: 1200, unitsKind: 'ordered' })).toBe('Agility Robotics가 GXO와 물류 분야에서 Digit 1,200대 규모의 구매 계약을 맺었습니다.');
    expect(buildSummaryKo({ ...base, units: 100, unitsKind: 'deployed' })).toBe(
      'Agility Robotics의 Digit이 GXO의 물류 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다. 자료에 공개된 배치된 대수는 100대입니다.',
    );
    expect(buildSummaryKo({ ...base, signalType: 'production_rampup', customerName: null, units: 10000, unitsKind: 'capacity_per_year' })).toBe(
      'Agility Robotics가 Digit 양산 또는 증설 계획을 밝혔습니다. 자료에 공개된 연간 생산 능력은 10,000대입니다.',
    );
    expect(buildSummaryKo({ ...base, signalType: 'announcement', units: 50, unitsKind: 'planned' })).toBe(
      'Agility Robotics가 GXO와 물류 분야 토트·상자 이송 작업 Digit 도입 계획을 발표했습니다. 자료에 공개된 계획 대수는 50대입니다.',
    );
  });
});

describe('other stages and missing subjects', () => {
  it('discontinued', () => {
    expect(buildSummaryKo({ ...base, signalType: 'discontinued' })).toBe('GXO에서 진행하던 Agility Robotics의 Digit의 물류 분야 실증 또는 운영이 중단되거나 축소되었습니다.');
    expect(buildSummaryKo({ ...base, signalType: 'discontinued', customerName: null, industry: 'other', robotName: null })).toBe('Agility Robotics의 실증 또는 운영이 중단되거나 축소되었습니다.');
  });
  it('robot only (no vendor)', () => {
    expect(buildSummaryKo({ ...base, vendorName: null })).toBe('Digit이 GXO의 물류 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다.');
    expect(buildSummaryKo({ ...base, signalType: 'order', vendorName: null, units: 30, unitsKind: 'ordered' })).toBe('GXO가 물류 분야에서 Digit 30대 규모의 구매 계약을 맺었습니다.');
    expect(buildSummaryKo({ ...base, signalType: 'production_rampup', vendorName: null, customerName: null })).toBe('Digit의 양산 또는 증설 계획이 공개되었습니다.');
    expect(buildSummaryKo({ ...base, signalType: 'announcement', vendorName: null, customerName: null, task: 'other' })).toBe('Digit의 물류 분야 도입 계획이 발표되었습니다.');
  });
});

describe('wording rules for every combination', () => {
  const names = [
    { vendorName: 'Agility Robotics', robotName: 'Digit' },
    { vendorName: '현대자동차', robotName: null },
    { vendorName: null, robotName: 'Walker S' },
    { vendorName: 'Samsung', robotName: 'Bot Handy' },
  ];
  const customers = [null, 'GXO', '쿠팡', 'Agility Robotics'];
  it('is 합니다체 without questions, requests or banned words, and within 300 chars', () => {
    let n = 0;
    for (const signalType of SIGNAL_TYPE_IDS) {
      for (const name of names) {
        for (const customerName of customers) {
          for (const industry of [INDUSTRY_IDS[0]!, 'other'] as const) {
            for (const task of [TASK_IDS[0]!, 'other'] as const) {
              for (const unitsKind of [null, ...UNITS_KIND_IDS]) {
                const s = buildSummaryKo({ signalType, ...name, customerName, industry, task, units: unitsKind ? 250 : null, unitsKind });
                expect(wordingProblems(s), s).toEqual([]);
                expect(Array.from(s).length, s).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
                expect(s, s).not.toMatch(/undefined|null|  /);
                for (const w of DEMAND_BANNED_WORDS) expect(s, s).not.toContain(w);
                n++;
              }
            }
          }
        }
      }
    }
    expect(n).toBe(6 * 4 * 4 * 2 * 2 * 5);
  });

  it('very long names are clipped so the sentence still fits 300 chars and ends properly', () => {
    const long = 'N'.repeat(255);
    const s = buildSummaryKo({ signalType: 'deployment', vendorName: long, robotName: long, customerName: `C${long}`, industry: 'energy_facility', task: 'facility_inspection', units: 10_000_000, unitsKind: 'deployed' });
    expect(Array.from(s).length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
    expect(s).toMatch(/니다\.$/);
    expect(s).toContain('…');
  });

  it('is deterministic (no clock, no randomness)', () => {
    expect(buildSummaryKo(base)).toBe(buildSummaryKo({ ...base }));
  });
});

describe('shared helpers', () => {
  it('particles: Korean by final consonant, digits by reading, English with the batchim correction', () => {
    expect(withParticle('Digit', '이/가')).toBe('Digit이');
    expect(withParticle('Robot', '이/가')).toBe('Robot이');
    expect(withParticle('Apptronik', '은/는')).toBe('Apptronik은');
    expect(withParticle('Samsung', '과/와')).toBe('Samsung과');
    expect(withParticle('Ford', '이/가')).toBe('Ford가'); // 자음 뒤의 d 는 "드"
    expect(withParticle('Walmart', '이/가')).toBe('Walmart가');
    expect(withParticle('Great', '이/가')).toBe('Great가'); // 모음 두 개 뒤
    expect(withParticle('UBTECH', '이/가')).toBe('UBTECH가'); // 대문자 약어는 글자 이름으로 읽는다
    expect(withParticle('BMW', '과/와')).toBe('BMW와');
    expect(withParticle('Figure AI', '이/가')).toBe('Figure AI가');
    expect(withParticle('Tesla', '을/를')).toBe('Tesla를');
    expect(withParticle('현대자동차', '이/가')).toBe('현대자동차가');
    expect(withParticle('쿠팡', '과/와')).toBe('쿠팡과');
    expect(withParticle('Figure 02', '이/가')).toBe('Figure 02가');
    expect(particle('구매 계약', '으로/로')).toBe('으로');
    expect(particle('현장 배치', '으로/로')).toBe('로');
  });
  it('formatCount, clipName', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1000)).toBe('1,000');
    expect(formatCount(1234567)).toBe('1,234,567');
    expect(clipName('abc', 3)).toBe('abc');
    expect(clipName('abcd', 3)).toBe('ab…');
  });
  it('wordingProblems flags banned words, questions, requests and non-formal endings', () => {
    expect(wordingProblems('사례가 늘고 있습니다.')).toEqual([]);
    expect(wordingProblems('신호가 늘고 있습니다.')).toEqual(['banned:신호']);
    expect(wordingProblems('사례가 늘었습니까?')).toContain('request_or_question');
    expect(wordingProblems('확인해 주세요.')).toContain('request_or_question');
    expect(wordingProblems('사례가 늘었다.')).toEqual(['not_formal_ending']);
    expect(wordingProblems('첫 문장입니다. 둘째 문장이다.')).toEqual(['not_formal_ending']);
    expect(wordingProblems('')).toEqual(['empty']);
  });
  it('dates: KST calendar day, month arithmetic with end-of-month clamp, quarters', () => {
    expect(ymdKst(new Date('2026-03-31T14:59:59Z'))).toBe('2026-03-31');
    expect(ymdKst(new Date('2026-03-31T15:00:00Z'))).toBe('2026-04-01');
    expect(isValidYmd('2026-02-28')).toBe(true);
    expect(isValidYmd('2026-02-30')).toBe(false);
    expect(isValidYmd('2026-2-3')).toBe(false);
    expect(addDaysYmd('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysYmd('2026-12-31', 1)).toBe('2027-01-01');
    expect(addMonthsYmd('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonthsYmd('2026-12-03', -12)).toBe('2025-12-03');
    expect(addMonthsYmd('2026-01-15', -6)).toBe('2025-07-15');
    expect(quarterOfYmd('2026-01-01')).toBe('2026-Q1');
    expect(quarterOfYmd('2026-03-31')).toBe('2026-Q1');
    expect(quarterOfYmd('2026-04-01')).toBe('2026-Q2');
    expect(quarterOfYmd('2026-12-31')).toBe('2026-Q4');
    expect(shiftQuarter('2026-Q1', -1)).toBe('2025-Q4');
    expect(shiftQuarter('2026-Q4', 1)).toBe('2027-Q1');
    expect(shiftQuarter('2026-Q3', -3)).toBe('2025-Q4');
    expect(quartersBetween('2025-12-03', '2026-12-03')).toEqual(['2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
    expect(quartersBetween('2026-05-01', '2026-05-20')).toEqual(['2026-Q2']);
  });
});
