/**
 * /components-trend 페이지 정적 검사 — 임의 숫자 생성이 없고, 공개 사양 범위 구역이 필터 바 위에 한 번만 들어간다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = path.dirname(new URL(import.meta.url).pathname);
const src = fs.readFileSync(path.join(dir, 'page.tsx'), 'utf-8');

describe('components-trend page', () => {
  it('never makes up numbers', () => {
    expect(src).not.toMatch(/Math\.random/);
    expect(src).not.toMatch(/count:\s*d\.count\s*\|\|/);
  });
  it('uses only the count the server gives, 0 otherwise, and says so when there is nothing to draw', () => {
    expect(src).toMatch(/count: typeof d\.count === 'number'/);
    expect(src).toContain('집계된 채택 사례가 아직 없습니다.');
  });
  it('puts one spec range section between the analysis grid and the filter bar, independent of the list filters', () => {
    expect(src.split('<SpecRangeSection />').length - 1).toBe(1);
    expect(src.indexOf('<SpecRangeSection />')).toBeLessThan(src.indexOf('{/* 필터 바 */}'));
    expect(src.indexOf('<SpecRangeSection />')).toBeGreaterThan(src.indexOf('트렌드 & 채택 현황'));
    expect(src).not.toMatch(/<SpecRangeSection\s+[^/>]/);
  });
});
