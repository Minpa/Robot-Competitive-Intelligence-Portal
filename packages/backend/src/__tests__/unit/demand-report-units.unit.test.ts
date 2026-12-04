/**
 * 숫자와 단위 띄어쓰기 — 한글 단위(시간, 대, 건, 종, 곳, 개월, 분기, 배, 초)와 %, ° 는 숫자에 붙이고,
 * Nm, kg, rpm, mm, m, W, V 같은 기호 단위는 한 칸 띄운다. /demand 화면에 나오는 문자열 전체를 검사한다.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../db/index.js', () => ({ db: {}, viewCache: {}, dataMigrations: {} }));
vi.mock('../../services/demand-signal-extraction.service.js', () => ({ demandSignalExtractionService: { isRunning: () => false, isConfigured: () => false } }));
vi.mock('../../services/demand-signal-store.js', () => ({ demandSignalStore: {} }));
vi.mock('../../services/demand-spec-facts.store.js', () => ({ demandSpecFactsStore: {} }));

import { rowToReportSignal } from '../../services/demand-insight.service.js';
import { buildDemandReport } from '../../services/demand-report-build.js';
import * as T from '../../services/demand-report-text.js';
import { loadRequirementRules, ruleStrings } from '../../services/demand-requirement-rules.js';
import { withUnit, type SpecFacts, type SpecRobot } from '../../services/demand-requirement.js';
import { REPORT_NOW, makeRow, sampleRows } from './demand-report-fixture.js';

const rules = loadRequirementRules('v1');

const KO_UNITS = '시간|대|건|종|곳|개월|분기|배|초|비트';
const SYMBOL_UNITS = 'Nm\\/kg|Nm|kg|rpm|mm|W|V|kHz|Hz|arcmin|m\\/s|rad\\/s|rad|m';
/** 한글 단위가 띄어져 있거나, 기호 단위가 붙어 있거나, %·°가 띄어져 있으면 위반 */
export function spacingProblems(s: string): string[] {
  const out: string[] = [];
  const tests: [RegExp, string][] = [
    [new RegExp(`\\d ${'(?:' + KO_UNITS + ')'}(?![가-힣])`), '한글 단위는 숫자에 붙여 씁니다'],
    [new RegExp(`\\d(?:${SYMBOL_UNITS})(?![A-Za-z0-9가-힣/])`), '기호 단위는 숫자와 한 칸 띄웁니다'],
    [/\d [%°](?!C)/, '%와 °는 숫자에 붙여 씁니다'],
    [/\d°C/, '섭씨(°C)는 숫자와 한 칸 띄웁니다'],
  ];
  for (const [re, why] of tests) if (re.test(s)) out.push(`${why}: ${s}`);
  return out;
}

const robots = (runtimes: number[]): SpecRobot[] => runtimes.map((h, i) => ({ id: `r${i}`, name: `r${i}`, vendor: 'Acme', locomotion: i % 2 ? 'wheeled' : 'bipedal', weightKg: 55 + i * 5, payloadKg: 10 + i * 2, runtimeH: h }));
const bipeds = (runtimes: number[]): SpecRobot[] => robots(runtimes).map((r) => ({ ...r, locomotion: 'bipedal' }));
const products = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: 'p', vendor: 'Acme', maxTorqueNm: 40 + i * 20, ratedTorqueNm: 20 + i * 10, speedRpm: 100 + i * 10, ratedSpeedRpm: 40 + i * 5, weightKg: 0.5 + i * 0.3, diameterMm: 60 + i * 5, backdrivable: i % 2 === 0, builtInSensors: i % 4 === 0 ? ['torque', 'temperature'] : ['encoder'], voltageV: 48, communication: 'EtherCAT', actuatorType: i % 3 === 0 ? 'qdd' : 'harmonic', integrationLevel: 'fully_integrated', confidence: 'A' }));

function allStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => allStrings(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['sourceUrl', 'thumbnailUrl', 'url', 'id', 'sheetId', 'key'].includes(k)) allStrings(x, out);
  return out;
}

describe('the checker itself', () => {
  it('flags the wrong spacing and accepts the right one', () => {
    expect(spacingProblems('연속 가동 8 시간')).toHaveLength(1);
    expect(spacingProblems('14 종')).toHaveLength(1);
    expect(spacingProblems('130Nm')).toHaveLength(1);
    expect(spacingProblems('3.5 °')).toHaveLength(1);
    expect(spacingProblems('65°C')).toHaveLength(1);
    expect(spacingProblems('30 %')).toHaveLength(1);
    expect(spacingProblems('8시간 이상, 14종, 130 Nm, 73~450 Nm, 3.5°, 30%, 2~6시간, 0.65 m, 9.549 (rad/s를 rpm으로 환산), 65 °C, 5 단위 반올림')).toEqual([]);
  });
  it('withUnit follows the rule', () => {
    expect(withUnit('8', '시간')).toBe('8시간');
    expect(withUnit('130', 'Nm')).toBe('130 Nm');
    expect(withUnit('3', '%')).toBe('3%');
    expect(withUnit('0.5', '°')).toBe('0.5°');
    expect(withUnit('12', '')).toBe('12');
  });
});

describe('every number and unit on the /demand report is spaced by the rule', () => {
  for (const months of [6, 12, 24] as const) {
    for (const [name, facts] of [
      ['with spec facts', { products, robots: robots([3, 4, 5, 6, 6, 7]) } as SpecFacts],
      ['six biped robots, competitors below the requirement', { products, robots: bipeds([3, 4, 5, 6, 6, 7]) } as SpecFacts],
      ['six biped robots, requirement inside the range', { products, robots: bipeds([2, 4, 6, 8, 10, 12]) } as SpecFacts],
      ['six biped robots, all equal', { products, robots: bipeds([6, 6, 6, 6, 6, 6]) } as SpecFacts],
      ['six biped robots, already met', { products, robots: bipeds([9, 10, 10, 11, 12, 12]) } as SpecFacts],
      ['one runtime value for all robots', { products, robots: robots([10, 10, 10, 10, 10, 10]) } as SpecFacts],
    ] as const) {
      it(`${months} months, ${name}`, () => {
        const rows = [...sampleRows(), ...[0, 1, 2].map((i) => makeRow({ type: 'pilot', ff: 'biped_humanoid', ind: 'logistics', date: `2026-0${3 + i}-10`, vendor: `V${i}` }))];
        const r = buildDemandReport({ signals: rows.map(rowToReportSignal), now: REPORT_NOW, months, specFacts: facts, rules, analysis: null });
        const bad = allStrings(r).flatMap(spacingProblems);
        if (name.startsWith('six')) expect(r.proposals.columns[1]!.cards.some((c) => c.factLine?.includes('활용 사례의 요구 수준')), name).toBe(true);
        expect([...new Set(bad)].slice(0, 8)).toEqual([]);
      });
    }
  }
  it('the rule file strings', () => {
    const bad = ruleStrings(rules).flatMap((s) => spacingProblems(s.replace(/\{v\}/g, '5')));
    expect([...new Set(bad)]).toEqual([]);
  });
  it('the fixed texts of the report', () => {
    const texts = Object.values(T).flatMap((v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? allStrings(v) : []));
    texts.push(...T.methodItems('v1'));
    expect([...new Set(texts.flatMap(spacingProblems))]).toEqual([]);
  });
});
