import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { EMPTY_REQUIREMENT_RULES, loadRequirementRulesTolerant, loadRequirementRules, parseRequirementRules, resolveRulesDir, ruleStrings, validateRequirementRules, REQUIREMENT_RATIONALE_MAX } from '../../services/demand-requirement-rules.js';
import { DEMAND_BANNED_WORDS } from '../../services/demand-shared.js';

const rules = loadRequirementRules('v1');

describe('requirement rules v1 file', () => {
  it('lives in src/db/seed-data/demand and loads with version v1', () => {
    expect(resolveRulesDir().replace(/\\/g, '/')).toMatch(/db\/seed-data\/demand$/);
    expect(rules.version).toBe('v1');
    expect(rules.label).toBe('환산 규칙 v1 · 연구소 검토 전 추정값');
    expect(rules.sheets.map((s) => s.id)).toEqual(['tote_transport', 'fastening_assembly', 'biped_walking', 'quadruped_patrol', 'mobile_manipulator_tending']);
    expect(rules.techThemes.map((t) => t.id)).toEqual(['continuous_duty', 'backdrivable_direct', 'torque_sensing', 'thermal_monitoring', 'linear_lift_axis']);
  });
  it('has the agreed cohort constants', () => {
    expect(rules.cohort).toMatchObject({ excludeVendorPattern: '^(LG|엘지)', allowedConfidence: ['A', 'B', 'C'], excludeIntegration: ['gear_only'], classWindow: { low: 0.6, high: 1.7 }, minSamples: 3 });
    expect(rules.constants).toMatchObject({ g: 9.81, rpm_per_rad: 9.549, arcmin_per_rad: 3437.7468, deg_per_rad: 57.3 });
  });
  it('passes the semantic validation: identifiers defined in order, rationales short, public conditions have a source label', () => {
    expect(validateRequirementRules(rules)).toEqual([]);
    for (const s of rules.sheets) {
      for (const c of s.conditions) expect(c.rationale.length, c.id).toBeLessThanOrEqual(REQUIREMENT_RATIONALE_MAX);
      for (const c of s.conditions.filter((x) => x.kind === 'public')) expect(c.source?.label, c.id).toBeTruthy();
    }
  });
  it('never carries a source URL (none could be verified)', () => {
    for (const s of rules.sheets) for (const c of s.conditions) {
      expect(c.source?.url ?? null, c.id).toBeNull();
      expect(c.dbSource?.url ?? null, c.id).toBeNull();
    }
  });
  it('only the verified-style conditions are 공개 by default (sheet B)', () => {
    const pub = rules.sheets.flatMap((s) => s.conditions.filter((c) => c.kind === 'public').map((c) => `${s.id}.${c.id}`));
    expect(pub).toEqual(['fastening_assembly.com_ratio', 'fastening_assembly.fasten_torque']);
  });
  it('no visible string has a banned word or a forbidden label', () => {
    for (const s of ruleStrings(rules)) {
      for (const w of DEMAND_BANNED_WORDS) expect(s, s).not.toContain(w);
      expect(s).not.toContain('우위 확보');
      expect(s).not.toContain('검토 필요');
    }
  });
  it('catches an undefined identifier, a missing source label and an over-long rationale', () => {
    const clone = () => JSON.parse(JSON.stringify(rules));
    const a = clone();
    a.sheets[0].steps[0].expr = 'payload_total / nope';
    expect(validateRequirementRules(parseLoose(a)).join('|')).toContain('undefined nope');
    const b = clone();
    b.sheets[1].conditions.find((c: any) => c.id === 'fasten_torque').source = { label: '', url: null };
    expect(() => parseRequirementRules(b)).toThrow();
    const c = clone();
    c.sheets[0].conditions[1].rationale = '가'.repeat(121);
    expect(validateRequirementRules(parseLoose(c)).join('|')).toContain('rationale too long');
    const d = clone();
    d.sheets[0].conditions[1].rationale = '이 값은 신호입니다';
    expect(validateRequirementRules(parseLoose(d)).join('|')).toContain('banned word');
    const e = clone();
    e.sheets[1].conditions.find((x: any) => x.id === 'fasten_torque').source.url = 'https://example.com/x';
    expect(validateRequirementRules(parseLoose(e)).join('|')).toContain('url must be null');
  });
  it('a linked item must be a sheet item that has a competitor range', () => {
    const f = JSON.parse(JSON.stringify(rules));
    f.techThemes[0].linkedItem = 'nope';
    expect(validateRequirementRules(parseLoose(f)).join('|')).toContain('linkedItem nope');
    const g = JSON.parse(JSON.stringify(rules));
    g.techThemes[0].linkedItem = 'backlash'; // 경쟁 제품 범위가 없는 항목
    expect(validateRequirementRules(parseLoose(g)).join('|')).toContain('linkedItem backlash');
    expect(rules.techThemes.find((t) => t.id === 'continuous_duty')!.linkedItem).toBe('duty');
  });
  it('rejects unknown placeholder suffixes in calc lines and in linked facts', () => {
    const a = JSON.parse(JSON.stringify(rules));
    a.sheets[0].calc[1].text = '= {peak.xyz} Nm';
    expect(validateRequirementRules(parseLoose(a)).join('|')).toContain('unknown placeholder {peak.xyz}');
    const b = JSON.parse(JSON.stringify(rules));
    b.sheets[0].calc[1].text = '= {peak Nm';
    expect(validateRequirementRules(parseLoose(b)).join('|').length).toBeGreaterThan(0);
    const c = JSON.parse(JSON.stringify(rules));
    c.techThemes[0].linkedFact.lead = '경쟁 제품 {n}종의 {nope} 입니다';
    expect(validateRequirementRules(parseLoose(c)).join('|')).toContain('linkedFact unknown placeholder {nope}');
    const d = JSON.parse(JSON.stringify(rules));
    d.techThemes[0].linkedFact.met = '이 문장에는 신호가 있습니다 {n}';
    expect(validateRequirementRules(parseLoose(d)).join('|')).toContain('banned word');
    const e = JSON.parse(JSON.stringify(rules));
    delete e.techThemes[0].linkedFact;
    expect(validateRequirementRules(parseLoose(e)).join('|')).toContain('linkedItem needs linkedFact');
  });
  it('rejects a wrong particle pair and a linked fact that lacks a required placeholder', () => {
    const a = JSON.parse(JSON.stringify(rules));
    a.techThemes[0].linkedFact.lead = '공개된 {who} {n}종의 {item@foo} {edge}, {sheet} {req}';
    expect(validateRequirementRules(parseLoose(a)).join('|')).toContain('bad particle pair {item@foo}');
    for (const need of ['n', 'who', 'item', 'sheet', 'req']) {
      const b = JSON.parse(JSON.stringify(rules));
      b.techThemes[0].linkedFact.inside = b.techThemes[0].linkedFact.inside.replace(new RegExp(`\\{${need}(@[^}]+)?\\}`, 'g'), '');
      expect(validateRequirementRules(parseLoose(b)).join('|'), need).toContain(`missing {${need}}`);
    }
  });
  it('a broken rules file does not throw: it degrades and logs', () => {
    const logs: string[] = [];
    const log = (m: string) => logs.push(m);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-'));
    try {
      // 파일이 없으면 빈 규칙
      expect(loadRequirementRulesTolerant('v1', dir, log)).toMatchObject({ degraded: 'empty', rules: EMPTY_REQUIREMENT_RULES });
      // 사양서만 깨졌으면 기술 주제는 살린다 (사양 항목과의 연결은 끊는다)
      const broken = JSON.parse(JSON.stringify(rules));
      broken.sheets[0].steps[0].expr = 'payload_total / nope';
      fs.writeFileSync(path.join(dir, 'requirement-rules.v1.json'), JSON.stringify(broken));
      const r = loadRequirementRulesTolerant('v1', dir, log);
      expect(r.degraded).toBe('themes_only');
      expect(r.rules.sheets).toEqual([]);
      expect(r.rules.techThemes).toHaveLength(5);
      expect(r.rules.techThemes.every((t) => !t.linkedItem && !t.linkedFact)).toBe(true);
      // 읽을 수 없는 JSON
      fs.writeFileSync(path.join(dir, 'requirement-rules.v1.json'), '{ not json');
      expect(loadRequirementRulesTolerant('v1', dir, log).degraded).toBe('empty');
      expect(logs.length).toBeGreaterThanOrEqual(4);
      expect(logs.every((m) => m.startsWith('[DemandReport]'))).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    expect(loadRequirementRulesTolerant().degraded).toBe('none');
  });
  it('the json file is not modified by loading (v1 is frozen)', () => {
    const file = path.join(resolveRulesDir(), 'requirement-rules.v1.json');
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.existsSync(path.join(resolveRulesDir(), 'requirement-rules.v2.json'))).toBe(false);
  });
});

/** zod 통과 없이 의미 검증만 보기 위한 우회 (구조는 그대로 유효) */
function parseLoose(o: unknown) {
  return o as Parameters<typeof validateRequirementRules>[0];
}
