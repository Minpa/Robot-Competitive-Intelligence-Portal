import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { evaluateExpression, extractIdentifiers } from '../../services/demand-expression.js';

describe('demand expression evaluator', () => {
  it('respects operator precedence and parentheses', () => {
    expect(evaluateExpression('1 + 2 * 3', {})).toBe(7);
    expect(evaluateExpression('(1 + 2) * 3', {})).toBe(9);
    expect(evaluateExpression('10 - 4 - 3', {})).toBe(3);
    expect(evaluateExpression('8 / 2 / 2', {})).toBe(2);
    expect(evaluateExpression('-2 * -3', {})).toBe(6);
    expect(evaluateExpression('2 * -(1 + 1)', {})).toBe(-4);
  });
  it('reads identifiers from the scope and supports min, max, sqrt', () => {
    expect(evaluateExpression('a * b + c', { a: 2, b: 3, c: 1 })).toBe(7);
    expect(evaluateExpression('min(a, 5) + max(1, 2, 3) + sqrt(16)', { a: 9 })).toBe(5 + 3 + 4);
    expect(evaluateExpression('1.5e1 + .5', {})).toBe(15.5);
  });
  it('rejects unknown identifiers, unknown functions, division by zero and junk', () => {
    expect(() => evaluateExpression('a + 1', {})).toThrow(/unknown identifier/);
    expect(() => evaluateExpression('evil(1)', {})).toThrow(/unknown function/);
    expect(() => evaluateExpression('1 / 0', {})).toThrow(/division by zero/);
    expect(() => evaluateExpression('1 / (a - a)', { a: 1 })).toThrow(/division by zero/);
    expect(() => evaluateExpression('sqrt(-1)', {})).toThrow(/non-finite/);
    for (const bad of ['1 +', '(1', '1 2', 'a.b', '1; 2', 'constructor', '__proto__', 'a[0]']) expect(() => evaluateExpression(bad, { a: 1 }), bad).toThrow();
  });
  it('does not let the scope prototype leak in', () => {
    expect(() => evaluateExpression('constructor', {})).toThrow(/unknown identifier/);
    expect(() => evaluateExpression('toString', {})).toThrow(/unknown identifier/);
  });
  it('lists identifiers without function names', () => {
    expect(extractIdentifiers('min(a, b) * g + sqrt(c)').sort()).toEqual(['a', 'b', 'c', 'g']);
  });
  it('the module does not use dynamic code execution', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    for (const f of ['demand-expression.ts', 'demand-requirement.ts', 'demand-requirement-rules.ts']) {
      const src = fs.readFileSync(path.resolve(here, '../../services', f), 'utf-8');
      expect(src, f).not.toMatch(/\beval\s*\(|new\s+Function\s*\(|Function\s*\(\s*['"`]/);
    }
  });
});
