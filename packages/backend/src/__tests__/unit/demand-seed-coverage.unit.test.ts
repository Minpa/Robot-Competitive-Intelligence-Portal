/**
 * 시드(suppliers.json, robots.json)를 그대로 넣었을 때 경쟁 제품 집단과 시트별 경쟁 범위 회귀 테스트.
 * 공급사 제품의 전체 신뢰도는 모든 출처 중 최고 등급이어야 한다 (fields 를 적은 출처가 무시되어 D 가 되던 오류의 회귀).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { actuatorToComponentRow, overallConfidence, supplierToComponentRow, type RobotsFile, type SuppliersFile } from '../../db/actuator-update.util.js';
import { buildSpecFacts, type RawComponentRow, type RawRobotRow } from '../../services/demand-spec-facts.js';
import { buildSheet, cohortProducts } from '../../services/demand-requirement.js';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../../db/seed-data/actuator-update');
const suppliers = JSON.parse(fs.readFileSync(path.join(dir, 'suppliers.json'), 'utf-8')) as SuppliersFile;
const robots = JSON.parse(fs.readFileSync(path.join(dir, 'robots.json'), 'utf-8')) as RobotsFile;
const rules = loadRequirementRules('v1');

describe('supplier product confidence', () => {
  it('a product whose only A-grade sources name their fields is stored as A', () => {
    const row = supplierToComponentRow({
      vendor: 'Acme', model: 'X1', peakTorqueNm: 10,
      sources: [{ url: 'https://acme.example.com/x1', confidence: 'A', fields: ['peakTorqueNm'] }, { url: 'https://acme.example.com/x1-2', confidence: 'C', fields: ['weightKg'] }],
    });
    expect(row.specifications.confidence).toBe('A');
  });
  it('overallConfidence takes the best of all sources, and the default without sources', () => {
    expect(overallConfidence([{ url: 'u', confidence: 'C' }, { url: 'v', confidence: 'B', fields: ['x'] }])).toBe('B');
    expect(overallConfidence([])).toBe('D');
    expect(overallConfidence(null)).toBe('D');
    expect(overallConfidence([{ url: 'u', confidence: null }])).toBe('D');
  });
  it('the seed products no longer collapse to D', () => {
    const grades: Record<string, number> = {};
    for (const p of suppliers.products) {
      const g = String(supplierToComponentRow(p).specifications.confidence);
      grades[g] = (grades[g] ?? 0) + 1;
    }
    expect(grades.A ?? 0).toBeGreaterThanOrEqual(35);
    expect(grades.D ?? 0).toBeLessThanOrEqual(3);
  });
});

describe('seed competitor cohort and sheet ranges', () => {
  const components: RawComponentRow[] = [];
  for (const p of suppliers.products) {
    const c = supplierToComponentRow(p);
    components.push({ id: `s:${c.name}`, name: c.name, vendor: c.vendor, specifications: c.specifications, robots: [] });
  }
  const robotRows: RawRobotRow[] = [];
  for (const r of robots.robots) {
    robotRows.push({ id: `r:${r.name}`, name: r.name, companyName: r.company, dataType: 'confirmed', locomotionType: r.locomotionType ?? null, weightKg: r.body?.weightKg ?? null, payloadKg: r.body?.payloadKg ?? null, operationTimeHours: r.body?.operationTimeHours ?? null });
    for (const a of r.actuators ?? []) {
      const c = actuatorToComponentRow(a, r, r.company);
      components.push({ id: `a:${r.name}:${c.name}`, name: c.name, vendor: c.vendor, specifications: c.specifications, robots: [{ dataType: 'confirmed', companyName: r.company }] });
    }
  }
  const { facts } = buildSpecFacts(components, robotRows, rules);
  const cohort = cohortProducts(facts.products, rules);
  const jump = { count: 0, label: 'x', filter: {} };

  it('the supplier products with peak torque and weight mostly reach the cohort', () => {
    const both = cohort.filter((p) => p.maxTorqueNm !== null && p.weightKg !== null);
    expect(cohort.length).toBeGreaterThanOrEqual(65);
    expect(both.length).toBeGreaterThanOrEqual(20);
  });
  it('LG, gear_only and D/F stay out of the cohort', () => {
    expect(cohort.every((p) => p.integrationLevel !== 'gear_only' && ['A', 'B', 'C'].includes(String(p.confidence)) && !/^(LG|엘지)/i.test(p.vendor ?? ''))).toBe(true);
  });
  it('every sheet has at least the agreed minimum of numeric items with a competitor range', () => {
    const minimum: Record<string, number> = { tote_transport: 7, fastening_assembly: 5, biped_walking: 5, quadruped_patrol: 5, mobile_manipulator_tending: 4 };
    for (const s of rules.sheets) {
      const b = buildSheet(s, rules, facts, jump);
      const ok = b.sheet.items.filter((i) => i.competitor.status === 'ok').length;
      expect(ok, s.id).toBeGreaterThanOrEqual(minimum[s.id]!);
      for (const i of b.sheet.items) if (i.competitor.status === 'ok') expect(i.competitor.n).toBeGreaterThanOrEqual(rules.cohort.minSamples);
    }
  });
});
