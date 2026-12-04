/**
 * 환산 근거(calc) 줄의 숫자 재계산 — 줄에 보이는 숫자만 파싱해 다시 계산하면 보이는 결과가 나와야 한다.
 * 규칙: 줄은 `= 식 = 결과` 또는 `= 식 = 결과 → 맞춘 값 (N 단위 반올림|올림)` 모양이다. 식의 단위·설명 글자는 무시하고 숫자와 연산자(× ÷ + -, 괄호)만 쓴다.
 */
import { describe, it, expect } from 'vitest';
import { evaluateExpression } from '../../services/demand-expression.js';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import { buildSheet, EMPTY_SPEC_FACTS, fmtSig, renderCalc, roundTo, type SpecFacts, type SpecRobot } from '../../services/demand-requirement.js';

const rules = loadRequirementRules('v1');
const jump = { count: 1, label: 'x', filter: {} };

const robot = (i: number, loco: string, weightKg: number, payloadKg: number): SpecRobot => ({ id: `r${i}`, name: `r${i}`, vendor: 'Acme', locomotion: loco, weightKg, payloadKg, runtimeH: 4 + i });
const FACTS: Record<string, SpecFacts> = {
  defaults: EMPTY_SPEC_FACTS,
  // 가반 하중 중앙값 15 kg, 로봇 무게 중앙값 62 kg (한 다리 지지 시트의 운반 7.5 kg)
  round: { products: [], robots: [robot(0, 'bipedal', 55, 10), robot(1, 'bipedal', 62, 15), robot(2, 'bipedal', 70, 20), robot(3, 'wheeled', 62, 15)] },
  // 소수가 지저분한 중앙값
  messy: { products: [], robots: [robot(0, 'bipedal', 58.3, 11.7), robot(1, 'bipedal', 61.9, 13.3), robot(2, 'bipedal', 71.7, 17.1), robot(3, 'wheeled', 59.1, 12.9), robot(4, 'wheeled', 64.4, 14.2), robot(5, 'wheeled', 67.7, 16.3)] },
};

interface Part {
  sep: string;
  text: string;
  rule: { mode: 'nearest' | 'ceil'; step: number } | null;
  value: number | null;
  /** 결과로 적힌 숫자의 소수 자릿수 (숫자가 하나일 때) */
  decimals: number;
  numbers: number;
}

const NUM = /\d[\d,]*(?:\.\d+)?/g;

function parseLine(line: string): Part[] {
  const pieces = line.split(/([=≈→])/);
  const parts: Part[] = [];
  for (let i = 1; i < pieces.length; i += 2) {
    const sep = pieces[i]!;
    let text = pieces[i + 1] ?? '';
    let rule: Part['rule'] = null;
    text = text.replace(/\((\d+(?:\.\d+)?) 단위 (반올림|올림)\)/, (_m, step: string, kind: string) => {
      rule = { mode: kind === '올림' ? 'ceil' : 'nearest', step: Number(step) };
      return ' ';
    });
    text = text.replace(/\([^()0-9]*\)/g, ' ').replace(/[A-Za-z°%±]+(?:\/[A-Za-z]+)*/g, ' ');
    const tokens = text.match(/\d[\d,]*(?:\.\d+)?|[()×÷+\-−]/g) ?? [];
    const nums = tokens.filter((t) => /\d/.test(t));
    const expr = tokens.map((t) => (/\d/.test(t) ? t.replace(/,/g, '') : t === '×' ? '*' : t === '÷' ? '/' : t === '−' ? '-' : t)).join(' ');
    const value = tokens.length > 0 ? evaluateExpression(expr, {}) : null;
    const dec = nums.length === 1 ? (nums[0]!.split('.')[1]?.length ?? 0) : 0;
    parts.push({ sep, text: text.trim(), rule, value, decimals: dec, numbers: nums.length });
  }
  return parts;
}

/** 줄에 보이는 숫자로 다시 계산해 보이는 결과와 비교한다. 어긋나면 이유를 돌려준다 */
function recheck(line: string): string | null {
  const parts = parseLine(line);
  if (parts.length < 2 || parts[0]!.value === null) return `no formula/result in: ${line}`;
  const formula = parts[0]!;
  let last = formula.value as number;
  let results = 0;
  for (const p of parts.slice(1)) {
    if (p.value === null) continue;
    if (p.sep === '→') {
      if (!p.rule) return `rounding rule not stated in: ${line}`;
      const want = roundTo(last, p.rule.mode, p.rule.step);
      if (Math.abs(want - p.value) > 1e-9) return `rounding ${last} by ${JSON.stringify(p.rule)} gives ${want}, line shows ${p.value}: ${line}`;
      results += 1;
    } else {
      if (p.numbers !== 1) return `result part must be one number: ${line}`;
      // 보이는 입력값으로 다시 계산해 결과의 표시 자릿수에서 반올림하면 보이는 결과와 정확히 같아야 한다
      const again = Number(formula.value!.toFixed(p.decimals));
      if (again !== p.value) return `recomputed ${formula.value} (${again} at ${p.decimals} decimals) but line shows ${p.value}: ${line}`;
      last = p.value;
      results += 1;
    }
  }
  return results === 0 ? `no result in: ${line}` : null;
}

describe('calc line recomputation (helper self-check)', () => {
  it('accepts a consistent line and rejects one computed from rounded inputs', () => {
    expect(recheck('= (한 팔 하중 7.5 kg × 0.65 m + 팔 무게 5.2 kg × 0.325 m) × 9.81 = 64.40265 Nm')).toBeNull();
    expect(recheck('= 32.05 Nm × 가속·안전 계수 1.8 = 57.68 Nm')).not.toBeNull(); // 보이는 값으로는 57.69
    expect(recheck('= 32.05 Nm × 가속·안전 계수 1.8 = 57.69 Nm → 60 Nm (5 단위 반올림)')).toBeNull();
    expect(recheck('= 32 Nm × 가속·안전 계수 1.8 = 57.4 Nm → 55 Nm (5 단위 반올림)')).not.toBeNull();
    expect(recheck('= (로봇 62 kg + 운반 8 kg) × 9.81 × 0.17 m = 115.9 Nm')).not.toBeNull();
    expect(recheck('= 12 rad/s × 9.5493 (rad/s를 rpm으로 환산) = 114.5916 rpm → 110 rpm (10 단위 반올림)')).toBeNull();
  });
});

describe('every calc line of every sheet recomputes from the numbers on the line', () => {
  for (const [name, facts] of Object.entries(FACTS)) {
    for (const sheet of rules.sheets) {
      it(`${sheet.id} / ${name}`, () => {
        const built = buildSheet(sheet, rules, facts, jump);
        expect(built.sheet.calc.length).toBeGreaterThan(0);
        const problems = built.sheet.calc.map((c) => recheck(c.text)).filter((p): p is string => p !== null);
        expect(problems).toEqual([]);
      });
    }
  }
});

describe('unresolved placeholders', () => {
  it('rendering throws instead of leaving braces on the screen', () => {
    expect(() => renderCalc('= {peak.xyz} Nm', { raw: { peak: 1 }, display: { peak: 1 } })).toThrow(/unresolved/);
    expect(() => renderCalc('= {peak Nm', { raw: { peak: 1 }, display: { peak: 1 } })).toThrow(/unresolved/);
  });
});

describe('what the reader sees', () => {
  const lines = (id: string, facts: SpecFacts) => buildSheet(rules.sheets.find((s) => s.id === id)!, rules, facts, jump).sheet.calc.map((c) => c.text);
  it('shows the carried 7.5 kg instead of the rounded 8', () => {
    const l = lines('biped_walking', FACTS.round!);
    expect(l[0]).toContain('운반 7.5 kg');
    expect(l[0]).not.toContain('운반 8 kg');
  });
  it('states the rounding rule on the same line as the rounded result', () => {
    const l = lines('fastening_assembly', EMPTY_SPEC_FACTS);
    const peak = l.find((x) => x.includes('가속·안전 계수'))!;
    expect(peak).toMatch(/→ \d+ Nm \(5 단위 반올림\)/);
    expect(lines('tote_transport', EMPTY_SPEC_FACTS).some((x) => x.includes('(5 단위 반올림)'))).toBe(true);
    expect(l.some((x) => x.includes('(0.01 단위 올림)'))).toBe(true);
  });
  it('formats raw values with enough digits to survive the stated rounding', () => {
    expect(fmtSig(115.9335)).toBe('115.9');
    expect(fmtSig(115.9335, 6)).toBe('115.933');
    expect(renderCalc('{a.raw}', { raw: { a: 57.4999 }, display: { a: 55 }, rounding: { a: { mode: 'nearest', step: 5 } } })).toBe('57.4999');
    expect(renderCalc('{a.raw} ({a.rule})', { raw: { a: 7.5 }, display: { a: 7.5 }, rounding: { a: { mode: 'ceil', step: 0.5 } } })).toBe('7.5 (0.5 단위 올림)');
  });
});
