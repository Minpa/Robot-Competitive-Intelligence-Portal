/**
 * 시드(suppliers.json, robots.json)를 그대로 넣었을 때 범위 막대 묶음별 표본 수 회귀 테스트 (DB 없이 조립만).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { actuatorToComponentRow, supplierToComponentRow, type RobotsFile, type SuppliersFile } from '../../db/actuator-update.util.js';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import { loadSpecRangeRules } from '../../services/spec-range-rules.js';
import { buildSpecRanges, type SpecRangeComponentRow } from '../../services/spec-range.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../../db/seed-data/actuator-update');
const suppliers = JSON.parse(fs.readFileSync(path.join(dir, 'suppliers.json'), 'utf-8')) as SuppliersFile;
const robots = JSON.parse(fs.readFileSync(path.join(dir, 'robots.json'), 'utf-8')) as RobotsFile;

const rows: SpecRangeComponentRow[] = [];
for (const p of suppliers.products) {
  const c = supplierToComponentRow(p);
  rows.push({ id: `s:${c.vendor}:${c.name}`, name: c.name, vendor: c.vendor, specifications: c.specifications, robots: [] });
}
for (const r of robots.robots) {
  for (const a of r.actuators ?? []) {
    const c = actuatorToComponentRow(a, r, r.company);
    rows.push({ id: `a:${r.name}:${c.name}`, name: c.name, vendor: c.vendor, specifications: c.specifications, robots: [{ id: `r:${r.name}`, name: r.name, dataType: 'confirmed', companyName: r.company }] });
  }
}
const { response } = buildSpecRanges(rows, [], loadSpecRangeRules(), loadRequirementRules(), new Date('2026-01-01T00:00:00Z'));

describe('seed sample sizes for the range bars', () => {
  it('the three classes up to 500 Nm have at least 3 products for every class-based metric, and the largest drive type is drawn', () => {
    for (const id of ['rated_torque', 'weight', 'torque_density']) {
      const m = response.actuator.metrics.find((x) => x.id === id)!;
      expect(m.groups.map((g) => g.id), id).toEqual(['under20', 'from20', 'from100', 'from500']);
      expect(m.groups.slice(0, 3).map((g) => g.status), id).toEqual(['ok', 'ok', 'ok']);
    }
    const peak = response.actuator.metrics.find((x) => x.id === 'peak_torque')!;
    expect(peak.groups[0]!.id).toBe('qdd');
    expect(peak.groups[0]!.status).toBe('ok');
    expect(peak.groups.find((g) => g.id === 'cycloidal')!.status).toBe('insufficient');
  });
  it('motor-only and LG products are left out and counted', () => {
    expect(response.actuator.excluded.motorOnly).toBeGreaterThan(0);
    expect(response.actuator.excluded.gearOnly).toBeGreaterThan(0);
    expect(JSON.stringify(response.actuator.metrics)).not.toMatch(/LG /);
  });
});
