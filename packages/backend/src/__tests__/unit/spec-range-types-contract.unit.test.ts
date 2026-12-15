/**
 * 공개 사양 범위 API 계약 — 백엔드·프론트 types/spec-range.ts 동일성
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SPEC_RANGE_SCHEMA_VERSION } from '../../types/spec-range.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const backendFile = path.resolve(here, '../../types/spec-range.ts');
const frontendFile = path.resolve(here, '../../../../frontend/src/types/spec-range.ts');

function normalize(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    .replace(/\s+/g, '');
}

describe('spec range types contract', () => {
  it('backend and frontend copies are identical apart from comments and whitespace', () => {
    const be = normalize(fs.readFileSync(backendFile, 'utf-8'));
    const fe = normalize(fs.readFileSync(frontendFile, 'utf-8'));
    expect(be.length).toBeGreaterThan(1500);
    expect(fe).toBe(be);
  });
  it('declares schema version 1 and the response, metric, group and evidence shapes', () => {
    expect(SPEC_RANGE_SCHEMA_VERSION).toBe(1);
    const src = fs.readFileSync(backendFile, 'utf-8');
    for (const name of ['SpecRangeResponse', 'SpecRangeMetric', 'SpecRangeGroup', 'SpecRangeEvidence', 'SpecRangeExcluded', 'SpecRangeHandExcluded', 'SpecRangeAdminStatus']) {
      expect(src, name).toMatch(new RegExp(`export (interface|type) ${name}\\b`));
    }
  });
  it('evidence carries valueNote (string or null) for items whose merged records disagree', () => {
    const src = fs.readFileSync(backendFile, 'utf-8');
    expect(src).toMatch(/interface SpecRangeEvidence\b[\s\S]*?valueNote: string \| null;[\s\S]*?\n\}/);
  });
});
