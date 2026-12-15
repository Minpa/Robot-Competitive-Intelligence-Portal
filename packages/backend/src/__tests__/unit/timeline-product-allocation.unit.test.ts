import { describe, it, expect } from 'vitest';
import { allocateYearlyProducts, QUARTER_WEIGHT_PERCENT } from '../../services/timeline-product-allocation.js';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe('allocateYearlyProducts', () => {
  it('배분 합계가 연간 값과 같습니다(0~60 전수)', () => {
    for (let y = 0; y <= 60; y++) {
      const a = allocateYearlyProducts(y);
      expect(a).toHaveLength(12);
      expect(sum(a), `연간 ${y}`).toBe(y);
      for (const v of a) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('큰 연간 값(수백)에서도 합계가 같습니다', () => {
    for (const y of [99, 100, 101, 137, 250, 999]) expect(sum(allocateYearlyProducts(y))).toBe(y);
  });

  it('3개 이하는 1월에 모두 담습니다', () => {
    expect(allocateYearlyProducts(0)).toEqual(new Array(12).fill(0));
    for (const y of [1, 2, 3]) {
      const a = allocateYearlyProducts(y);
      expect(a[0]).toBe(y);
      expect(sum(a.slice(1))).toBe(0);
    }
  });

  it('4개 이상은 분기 첫 달(1·4·7·10월)에만 담고, 값이 0일 수 있습니다', () => {
    for (let y = 4; y <= 60; y++) {
      const a = allocateYearlyProducts(y);
      a.forEach((v, m) => {
        if (m % 3 !== 0) expect(v).toBe(0);
      });
    }
  });

  it('가중치 순서(1분기 > 2분기 = 4분기 > 3분기)를 유지합니다', () => {
    expect(QUARTER_WEIGHT_PERCENT).toEqual([35, 25, 15, 25]);
    for (let y = 4; y <= 60; y++) {
      const a = allocateYearlyProducts(y);
      const q = [a[0]!, a[3]!, a[6]!, a[9]!];
      expect(q[0], `연간 ${y}`).toBeGreaterThanOrEqual(q[1]!);
      expect(q[0]!).toBeGreaterThanOrEqual(q[3]!);
      expect(q[1]!).toBeGreaterThanOrEqual(q[2]!);
      expect(q[3]!).toBeGreaterThanOrEqual(q[2]!);
    }
  });

  it('알려진 값: 14개는 5·4·2·3, 10개는 4·3·1·2', () => {
    const q = (y: number) => {
      const a = allocateYearlyProducts(y);
      return [a[0], a[3], a[6], a[9]];
    };
    expect(q(14)).toEqual([5, 4, 2, 3]);
    expect(q(10)).toEqual([4, 3, 1, 2]);
    expect(q(4)).toEqual([1, 1, 1, 1]);
  });

  it('잘못된 입력은 0으로 봅니다', () => {
    expect(sum(allocateYearlyProducts(-3))).toBe(0);
    expect(sum(allocateYearlyProducts(NaN))).toBe(0);
    expect(sum(allocateYearlyProducts(7.9))).toBe(7);
  });
});
