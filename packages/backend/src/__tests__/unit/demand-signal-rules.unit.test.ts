/**
 * 수요 사전 필터 정규식(양성·음성 예시, PostgreSQL 호환 구문)과 단계별 확인 정규식
 */
import { describe, it, expect } from 'vitest';
import {
  DEMAND_PREFILTER,
  DEMAND_PREFILTER_SOURCE,
  SIGNAL_TYPE_PATTERNS,
  corroboratedSignalTypes,
  corroboratesSignalType,
  passesDemandPrefilter,
} from '../../services/demand-signal-rules.js';
import { SIGNAL_TYPE_IDS } from '../../types/demand-taxonomy.js';

describe('DEMAND_PREFILTER', () => {
  it.each([
    'Agility Robotics deploys Digit at a GXO warehouse',
    'Figure begins pilot at BMW plant in Spartanburg',
    'UBTECH signs contract for 500 units of Walker S',
    'Company starts mass production of its humanoid',
    'Start of series production planned for next year',
    'Robot maker receives purchase order from automaker',
    'Strategic agreement and MOU signed with logistics firm',
    '1X to supply robots to a fleet customer',
    '현대차 공장에 휴머노이드 투입',
    '물류센터 실증 시작',
    '로봇 1000대 공급 계약 체결',
    '휴머노이드 양산 라인 가동',
    '업무 협약(양해각서) 체결',
    '연간 생산능력 1만 대 규모',
    '로봇 30 대 납품',
    'delivered the first robots to customers',
    'annual capacity of 10,000 robots',
  ])('matches: %s', (text) => {
    expect(DEMAND_PREFILTER.test(text)).toBe(true);
  });

  it.each([
    'A new diffusion policy for dexterous manipulation',
    'Company raises Series B funding round',
    'Robot dances on stage at a concert',
    'Shares jump after earnings call',
    '새 논문: 강화학습 기반 보행 제어',
    '주가 급등',
    '',
  ])('does not match: %s', (text) => {
    expect(DEMAND_PREFILTER.test(text)).toBe(false);
  });

  it('is case-insensitive and built from the exported source string', () => {
    expect(DEMAND_PREFILTER.flags).toBe('i');
    expect(DEMAND_PREFILTER.source).toBe(new RegExp(DEMAND_PREFILTER_SOURCE).source);
    expect(DEMAND_PREFILTER.test('PILOT PROGRAM')).toBe(true);
    expect(DEMAND_PREFILTER.test('mou')).toBe(true);
  });

  it('includes the deployment words of the application-case extractor, the production words and the contract words', () => {
    for (const w of ['deploy', 'pilot', 'trial', 'installed', 'warehouse', 'fulfillment', '현장', '투입', '배치', '도입', '실증', '파일럿']) expect(DEMAND_PREFILTER_SOURCE, w).toContain(w);
    for (const w of ['mass.?produc', 'annual capacity', 'shipment', '양산', '생산능력', '출하']) expect(DEMAND_PREFILTER_SOURCE, w).toContain(w);
    for (const w of ['order', 'purchase', 'contract', 'agreement', 'MOU', 'signed', 'supply', 'customer', 'fleet', 'units', '수주', '계약', '공급', '납품', '주문', '협약', '양해각서', '대 규모']) {
      expect(DEMAND_PREFILTER_SOURCE, w).toContain(w);
    }
  });

  it('uses only constructs that mean the same in PostgreSQL `~*` and JS (no \\b, no lookaround, no named groups, no \\w)', () => {
    expect(DEMAND_PREFILTER_SOURCE).not.toMatch(/\\b|\\B|\\w|\\W|\(\?|\\k|\\p\{/);
    // 쓰는 역슬래시 이스케이프는 \d 와 \s 뿐이다
    expect([...new Set([...DEMAND_PREFILTER_SOURCE.matchAll(/\\(.)/g)].map((m) => m[1]))].sort()).toEqual(['d', 's']);
  });

  it('passesDemandPrefilter looks at every text part and ignores empty parts', () => {
    expect(passesDemandPrefilter(['Robot news', null, undefined, '', 'pilot at a factory'])).toBe(true);
    expect(passesDemandPrefilter(['Robot news', null, ''])).toBe(false);
    expect(passesDemandPrefilter([])).toBe(false);
  });
});

describe('stage corroboration patterns', () => {
  const yes: Record<string, string[]> = {
    pilot: ['a six-month pilot', 'started trials', 'proof-of-concept', 'proof of concept', 'the PoC ended', '실증 사업', '시범 운영', '파일럿'],
    deployment: ['deployed in the plant', 'deployment begins', 'now in operation', 'operating two shifts', 'commercial operations', 'rolled out to three sites', '현장 투입', '배치 완료', '상용 운영', '가동 중'],
    order: ['placed an order', 'purchase agreement', 'won a contract', 'signed a deal', '수주', '공급 계약', '주문'],
    production_rampup: ['mass production starts', 'mass-produced', 'new production line', 'ramp up output', 'ramping', 'annual capacity', 'the factory opens', '양산', '증설', '생산 능력', '생산능력'],
    announcement: ['plans to use', 'will deploy', 'to deploy next year', 'signed an MOU', 'a partnership', 'an agreement', '도입 계획', '업무 협약', '양해각서'],
    discontinued: ['discontinued the program', 'halted the pilot', 'suspended operations', 'scaled back', 'scaling back', 'retired the robots', '중단', '축소', '철수'],
  };
  for (const type of SIGNAL_TYPE_IDS) {
    it.each(yes[type]!)(`${type} is corroborated by: %s`, (text) => {
      expect(corroboratesSignalType(type, text)).toBe(true);
    });
  }

  it('English words need a word boundary (no false hits inside other words)', () => {
    expect(corroboratesSignalType('order', 'robots crossing the border')).toBe(false);
    expect(corroboratesSignalType('order', 'disorderly')).toBe(false);
    expect(corroboratesSignalType('announcement', 'a power plant and a planet')).toBe(false);
    expect(corroboratesSignalType('announcement', 'William is willing')).toBe(false);
    expect(corroboratesSignalType('pilot', 'the epoch of copilots')).toBe(false);
    expect(corroboratesSignalType('production_rampup', 'a cramped trampoline')).toBe(false);
    expect(corroboratesSignalType('discontinued', 'a shalt not')).toBe(false);
  });

  it('a stage is not corroborated by text about another stage, or by empty text', () => {
    expect(corroboratesSignalType('order', 'The robot was deployed at the warehouse.')).toBe(false);
    expect(corroboratesSignalType('deployment', 'Signed a purchase contract for 100 robots.')).toBe(false);
    expect(corroboratesSignalType('discontinued', 'Pilot started in March.')).toBe(false);
    for (const type of SIGNAL_TYPE_IDS) expect(corroboratesSignalType(type, '')).toBe(false);
  });

  it('corroboratedSignalTypes lists every stage the text supports', () => {
    expect(corroboratedSignalTypes('After a pilot, the robots were deployed and a contract was signed.')).toEqual(['pilot', 'deployment', 'order']);
    expect(corroboratedSignalTypes('A walking robot video.')).toEqual([]);
  });

  it('has a pattern for every stage and all are case-insensitive without the global flag (safe to reuse)', () => {
    expect(Object.keys(SIGNAL_TYPE_PATTERNS).sort()).toEqual([...SIGNAL_TYPE_IDS].sort());
    for (const re of Object.values(SIGNAL_TYPE_PATTERNS)) expect(re.flags).toBe('i');
    // 같은 정규식을 연달아 써도 결과가 같다
    expect(corroboratesSignalType('pilot', 'pilot')).toBe(true);
    expect(corroboratesSignalType('pilot', 'pilot')).toBe(true);
  });
});
