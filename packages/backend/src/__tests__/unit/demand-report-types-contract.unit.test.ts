/**
 * 수요 리포트 API 계약 — 백엔드/프론트 types/demand-report.ts 동일성
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEMAND_REPORT_SCHEMA_VERSION } from '../../types/demand-report.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const backendFile = path.resolve(here, '../../types/demand-report.ts');
const frontendFile = path.resolve(here, '../../../../frontend/src/types/demand-report.ts');

function normalize(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    .replace(/\s+/g, '');
}

describe('demand report types contract', () => {
  it('backend and frontend copies are identical apart from comments and whitespace', () => {
    const be = normalize(fs.readFileSync(backendFile, 'utf-8'));
    const fe = normalize(fs.readFileSync(frontendFile, 'utf-8'));
    expect(be.length).toBeGreaterThan(3000);
    expect(fe).toBe(be);
  });

  it('declares schema version 1 and the report root, jump and filter shapes', () => {
    expect(DEMAND_REPORT_SCHEMA_VERSION).toBe(1);
    const src = fs.readFileSync(backendFile, 'utf-8');
    for (const name of ['DemandReport', 'DemandJump', 'DemandFilter', 'DemandRich', 'DemandProposals', 'DemandSheet', 'DemandAnalysisDetail', 'DemandSpecCoverage']) {
      expect(src, name).toMatch(new RegExp(`export (interface|type) ${name}\\b`));
    }
  });
});
