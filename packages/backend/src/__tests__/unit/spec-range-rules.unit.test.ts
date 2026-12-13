/**
 * 공개 사양 범위 규칙 파일 — zod 검증, 토크 급 경계, 금칙어·질문형 검사, 요구 수준 규칙(v1)을 건드리지 않았는지
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadSpecRangeRules, parseSpecRangeRules, specRangeRuleStrings, validateSpecRangeRules, SPEC_RANGE_RULES_VERSION } from '../../services/spec-range-rules.js';
import { DEMAND_BANNED_WORDS } from '../../services/demand-shared.js';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import { VIEW_CACHE_CONFIGS } from '../../services/view-cache.service.js';
import { specRangeCacheKey } from '../../services/spec-range.store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '../../db/seed-data/spec-range/spec-range-rules.v2.json');
const raw = () => JSON.parse(fs.readFileSync(file, 'utf-8'));

describe('spec-range rules v2', () => {
  it('loads and validates', () => {
    const r = loadSpecRangeRules();
    expect(r.version).toBe('v2');
    expect(r.version).toBe(SPEC_RANGE_RULES_VERSION);
    expect(validateSpecRangeRules(r)).toEqual([]);
  });
  it('torque classes are [0,20), [20,100), [100,500), [500,open)', () => {
    expect(loadSpecRangeRules().torqueClasses.map((c) => [c.min, c.max])).toEqual([[0, 20], [20, 100], [100, 500], [500, null]]);
  });
  it('excludes motor-only here, while the demand rules keep the gear-only rule untouched', () => {
    expect(loadSpecRangeRules().extraExcludeIntegration).toEqual(['motor_only']);
    const c = loadRequirementRules().cohort;
    expect(c.excludeIntegration).toEqual(['gear_only']);
    expect(c.minSamples).toBe(3);
    expect(c.allowedConfidence).toEqual(['A', 'B', 'C']);
  });
  it('has the four actuator metrics in order, with the drive type for peak torque and the torque class for the others', () => {
    expect(loadSpecRangeRules().metrics.map((m) => [m.id, m.groupBy])).toEqual([['peak_torque', 'driveType'], ['rated_torque', 'torqueClass'], ['weight', 'torqueClass'], ['torque_density', 'torqueClass']]);
  });
  it('the headline priority prefers the humanoid joint classes, 100~500 Nm first', () => {
    expect(loadSpecRangeRules().headlinePriority).toEqual({ preferGroups: ['from100', 'from20'], nearTie: 2 });
    const bad = raw();
    bad.headlinePriority.preferGroups = ['nope'];
    expect(() => parseSpecRangeRules(bad)).toThrow(/unknown group/);
  });
  it('rejects unknown keys, gaps in the classes and banned words', () => {
    expect(() => parseSpecRangeRules({ ...raw(), extra: 1 })).toThrow();
    const gap = raw();
    gap.torqueClasses[1].min = 25;
    expect(() => parseSpecRangeRules(gap)).toThrow(/contiguous/);
    const banned = raw();
    banned.text.readHow = `${DEMAND_BANNED_WORDS[0]}입니다.`;
    expect(() => parseSpecRangeRules(banned)).toThrow(/banned/);
    const q = raw();
    q.text.handIntro = '확인할 수 있습니까?';
    expect(() => parseSpecRangeRules(q)).toThrow();
  });
  it('all six banned words are checked and none appear in any user-facing rule string', () => {
    expect(DEMAND_BANNED_WORDS).toEqual(['신호', '관측', '판정', '격차', '시그널', '추격']);
    for (const s of specRangeRuleStrings(loadSpecRangeRules())) {
      for (const w of DEMAND_BANNED_WORDS) expect(s, s).not.toContain(w);
      expect(s).not.toMatch(/\?|주세요|하십시오|바랍니다|하세요/);
    }
  });
  it('the cache key follows the schema and rules versions and is configured with a 10 minute TTL', () => {
    expect(specRangeCacheKey()).toBe('spec-ranges:1:v2');
    expect(Object.keys(VIEW_CACHE_CONFIGS).filter((k) => k.startsWith('spec-ranges:'))).toEqual(['spec-ranges:1:v2']);
    expect(VIEW_CACHE_CONFIGS[specRangeCacheKey()]).toEqual({ ttlMs: 600_000, staleBadge: true, fallbackType: 'cache' });
  });
});
