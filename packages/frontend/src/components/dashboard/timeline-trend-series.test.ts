import { describe, it, expect } from 'vitest';
import { buildTimelineSeries, type TimelineEvent } from './timeline-trend-series';

function makeData(): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (let i = 0; i < 36; i++) {
    const year = 2023 + Math.floor(i / 12);
    const m = (i % 12) + 1;
    out.push({
      month: String(m).padStart(2, '0'),
      year,
      eventCount: 1,
      newProducts: 1,
      investments: 0,
      pocs: 2,
      productions: 3,
    });
  }
  return out;
}

describe('buildTimelineSeries', () => {
  it('빈 배열은 빈 결과를 돌려줍니다', () => {
    expect(buildTimelineSeries([], '36m', 'year')).toEqual([]);
    expect(buildTimelineSeries([], '3m', 'month')).toEqual([]);
  });

  it('월 단위는 기간만큼 자르고 라벨에 월을 붙입니다', () => {
    const r = buildTimelineSeries(makeData(), '3m', 'month');
    expect(r).toHaveLength(3);
    expect(r[2].label).toBe('12월');
    expect(buildTimelineSeries(makeData(), '36m', 'month')).toHaveLength(36);
  });

  it('분기 단위는 3개월씩 합산합니다', () => {
    const r = buildTimelineSeries(makeData(), '12m', 'quarter');
    expect(r).toHaveLength(4);
    expect(r[0].label).toBe('2025 Q1');
    expect(r[0].pocs).toBe(6);
    expect(r[0].productions).toBe(9);
    expect(r[0].newProducts).toBe(3);
  });

  it('연 단위는 연도별로 합산합니다', () => {
    const r = buildTimelineSeries(makeData(), '36m', 'year');
    expect(r.map(x => x.label)).toEqual(['2023', '2024', '2025']);
    expect(r[1].pocs).toBe(24);
    expect(r[1].newProducts).toBe(12);
  });

  it('원본 배열을 변경하지 않습니다', () => {
    const d = makeData();
    buildTimelineSeries(d, '36m', 'year');
    expect(d[0].pocs).toBe(2);
  });
});
