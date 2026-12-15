import { describe, it, expect } from 'vitest';
import {
  buildTimelineSeries,
  activeEventLabel,
  partialYearNote,
  partialYearsOf,
  tickKeysOf,
  NEW_PRODUCT_NOTE,
  type TimelineEvent,
} from './timeline-trend-series';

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
    expect(r[2].fullLabel).toBe('2025년 12월');
    expect(buildTimelineSeries(makeData(), '36m', 'month')).toHaveLength(36);
  });

  it('분기 단위는 3개월씩 합산합니다', () => {
    const r = buildTimelineSeries(makeData(), '12m', 'quarter');
    expect(r).toHaveLength(4);
    expect(r[0].label).toBe('25년 1분기');
    expect(r[0].fullLabel).toBe('2025년 1분기');
    expect(r[1].label).toBe('2분기');
    expect(r[0].pocs).toBe(6);
    expect(r[0].productions).toBe(9);
    expect(r[0].newProducts).toBe(3);
  });

  it('연 단위는 연도별로 합산합니다', () => {
    const r = buildTimelineSeries(makeData(), '36m', 'year');
    expect(r.map(x => x.label)).toEqual(['2023', '2024', '2025']);
    expect(r.map(x => x.fullLabel)).toEqual(['2023년', '2024년', '2025년']);
    expect(r[1].pocs).toBe(24);
    expect(r[1].newProducts).toBe(12);
  });

  it('원본 배열을 변경하지 않습니다', () => {
    const d = makeData();
    buildTimelineSeries(d, '36m', 'year');
    expect(d[0].pocs).toBe(2);
  });

  it('월별 36개월: 첫 눈금과 1월에만 연도가 붙고, 툴팁·표 글자는 항상 연도를 포함하며 key 가 모두 다릅니다', () => {
    const r = buildTimelineSeries(makeData(), '36m', 'month');
    expect(r[0].label).toBe('23년 1월');
    expect(r[1].label).toBe('2월');
    expect(r[12].label).toBe('24년 1월');
    expect(r[24].label).toBe('25년 1월');
    expect(r.filter(x => x.label.includes('년')).map(x => x.label)).toEqual(['23년 1월', '24년 1월', '25년 1월']);
    expect(r[0].fullLabel).toBe('2023년 1월');
    expect(r[12].fullLabel).toBe('2024년 1월');
    expect(r.every(x => /^\d{4}년 \d{1,2}월$/.test(x.fullLabel))).toBe(true);
    expect(new Set(r.map(x => x.key)).size).toBe(36);
    expect(new Set(r.map(x => x.fullLabel)).size).toBe(36);
  });

  it('월별에서 기간 첫 달이 1월이 아니면 첫 눈금에 연도를 붙입니다', () => {
    const r = buildTimelineSeries(makeData(), '3m', 'month');
    expect(r.map(x => x.label)).toEqual(['25년 10월', '11월', '12월']);
  });

  it('분기별 24개월·36개월도 key 와 fullLabel 이 고유하고 연도가 바뀌는 눈금에 연도가 붙습니다', () => {
    const r = buildTimelineSeries(makeData(), '36m', 'quarter');
    expect(r).toHaveLength(12);
    expect(new Set(r.map(x => x.key)).size).toBe(12);
    expect(new Set(r.map(x => x.fullLabel)).size).toBe(12);
    expect(r.map(x => x.label).slice(0, 5)).toEqual(['23년 1분기', '2분기', '3분기', '4분기', '24년 1분기']);
    const mid = buildTimelineSeries(makeData(), '6m', 'quarter');
    expect(mid.map(x => x.label)).toEqual(['25년 3분기', '4분기']);
  });
});

describe('눈금 선택', () => {
  const data = (start: number, n: number): TimelineEvent[] =>
    Array.from({ length: n }, (_, i) => {
      const idx = start + i;
      return { month: String((idx % 12) + 1), year: 2023 + Math.floor(idx / 12), eventCount: 0, newProducts: 0, investments: 0, pocs: 0, productions: 0 };
    });

  it('월별 36개월은 1월·7월에 눈금을 두고 1월 눈금에 연도가 붙습니다', () => {
    const r = buildTimelineSeries(makeData(), '36m', 'month');
    const keys = tickKeysOf(r);
    expect(keys).toEqual(['2023-01', '2023-07', '2024-01', '2024-07', '2025-01', '2025-07']);
    expect(keys.map(k => r.find(x => x.key === k)!.label)).toEqual(['23년 1월', '7월', '24년 1월', '7월', '25년 1월', '7월']);
  });

  it('월별 24개월은 1·7월, 12개월 이하는 모두 눈금입니다', () => {
    expect(tickKeysOf(buildTimelineSeries(makeData(), '24m', 'month'))).toEqual(['2024-01', '2024-07', '2025-01', '2025-07']);
    expect(tickKeysOf(buildTimelineSeries(makeData(), '12m', 'month'))).toHaveLength(12);
    expect(tickKeysOf(buildTimelineSeries(makeData(), '3m', 'month'))).toHaveLength(3);
  });

  it('기간이 해 중간에서 시작하면 첫 눈금에 연도가 붙고, 첫 눈금이 가까우면 첫 막대는 눈금에서 뺍니다', () => {
    // 2023-03 부터 36개월: 첫 1·7월 눈금(2023-07)이 4칸 뒤라 첫 막대(2023-03)도 눈금
    const a = buildTimelineSeries(data(2, 36), '36m', 'month');
    expect(tickKeysOf(a).slice(0, 3)).toEqual(['2023-03', '2023-07', '2024-01']);
    expect(a[0].label).toBe('23년 3월');
    // 2023-12 부터: 1월이 한 칸 뒤라 첫 막대는 눈금이 아니고, 첫 눈금은 1월
    const b = buildTimelineSeries(data(11, 36), '36m', 'month');
    expect(tickKeysOf(b)[0]).toBe('2024-01');
    expect(b.find(x => x.key === '2024-01')!.label).toBe('24년 1월');
  });

  it('분기별 7개 이상은 매년 1분기에 눈금을 두고 연 단위는 모두 눈금입니다', () => {
    const q = buildTimelineSeries(makeData(), '36m', 'quarter');
    expect(tickKeysOf(q)).toEqual(['2023-Q1', '2024-Q1', '2025-Q1']);
    expect(q.find(x => x.key === '2024-Q1')!.label).toBe('24년 1분기');
    expect(tickKeysOf(buildTimelineSeries(makeData(), '12m', 'quarter'))).toHaveLength(4);
    expect(tickKeysOf(buildTimelineSeries(makeData(), '36m', 'year'))).toHaveLength(3);
  });
});

describe('신규 제품 연 단위 값', () => {
  // 2024·2025 모두 12개월이 있고, 연간 값은 14(2024)·9(2025). 월별 배분은 분기 첫 달에만 있다
  function yearly(): TimelineEvent[] {
    const alloc: Record<number, number[]> = {
      2024: [5, 0, 0, 4, 0, 0, 2, 0, 0, 3, 0, 0],
      2025: [3, 0, 0, 2, 0, 0, 1, 0, 0, 3, 0, 0],
    };
    const total: Record<number, number> = { 2024: 14, 2025: 9 };
    const out: TimelineEvent[] = [];
    for (const year of [2024, 2025]) {
      for (let m = 0; m < 12; m++) {
        out.push({ month: String(m + 1), year, eventCount: 0, newProducts: alloc[year][m], yearlyNewProducts: total[year], investments: 0, pocs: 1, productions: 0 });
      }
    }
    return out;
  }

  it('전체 해는 연간 값 그대로이고 안내할 부분 연도가 없습니다', () => {
    const r = buildTimelineSeries(yearly(), '24m', 'year');
    expect(r.map(x => x.newProducts)).toEqual([14, 9]);
    expect(partialYearsOf(r)).toEqual([]);
    expect(partialYearNote(partialYearsOf(r))).toBeNull();
  });

  it('기간이 해의 일부만 걸쳐도 그 해의 연간 값 전체를 보여 주고, 그 해를 안내합니다', () => {
    for (const p of ['3m', '6m', '12m'] as const) {
      const r = buildTimelineSeries(yearly(), p, 'year');
      const last = r[r.length - 1];
      expect(last.year).toBe(2025);
      expect(last.newProducts).toBe(9);
    }
    const r6 = buildTimelineSeries(yearly(), '6m', 'year');
    expect(r6).toHaveLength(1);
    expect(r6[0].partialYear).toBe(true);
    expect(r6[0].pocs).toBe(6); // PoC·양산은 기간 안의 달만 합산(기존 동작)
    expect(partialYearNote(partialYearsOf(r6))).toBe('2025년은 발표 연도 기준 한 해 전체 값입니다.');
    const r18 = buildTimelineSeries(yearly().slice(6), '24m', 'year');
    expect(r18.map(x => x.newProducts)).toEqual([14, 9]);
    expect(partialYearsOf(r18)).toEqual([2024]);
  });

  it('월·분기 단위는 월 값(추정치)을 그대로 쓰고 연 단위 합과 같습니다', () => {
    const m = buildTimelineSeries(yearly(), '24m', 'month');
    expect(m.reduce((a, x) => a + x.newProducts, 0)).toBe(23);
    const q = buildTimelineSeries(yearly(), '24m', 'quarter');
    expect(q.map(x => x.newProducts)).toEqual([5, 4, 2, 3, 3, 2, 1, 3]);
    expect(q.slice(0, 4).reduce((a, x) => a + x.newProducts, 0)).toBe(14);
  });

  it('서버가 연간 값을 주지 않으면 창 안의 월 값을 합산하고 안내하지 않습니다', () => {
    const d = yearly().map(({ yearlyNewProducts: _y, ...rest }) => rest);
    const r = buildTimelineSeries(d, '6m', 'year');
    expect(r[0].newProducts).toBe(4);
    expect(r[0].partialYear).toBe(false);
  });

  it('안내 문구는 합니다체이고 금지어가 없습니다', () => {
    const banned = ['신호', '관측', '판정', '격차', '시그널', '추격'];
    for (const t of [NEW_PRODUCT_NOTE, partialYearNote([2024, 2025])!]) {
      for (const w of banned) expect(t).not.toContain(w);
      expect(t).not.toMatch(/\?|주세요/);
      expect(t.endsWith('다.')).toBe(true);
    }
    expect(NEW_PRODUCT_NOTE).toContain('연 단위 값은 실제 발표 수와 같습니다.');
    expect(partialYearNote([2023, 2025])).toBe('2023년, 2025년은 발표 연도 기준 한 해 전체 값입니다.');
  });
});

describe('activeEventLabel', () => {
  it('켜진 계열만 이름에 넣습니다', () => {
    expect(activeEventLabel({ pocs: true, productions: true })).toBe('PoC·양산');
    expect(activeEventLabel({ pocs: true, productions: false })).toBe('PoC');
    expect(activeEventLabel({ pocs: false, productions: true })).toBe('양산');
    expect(activeEventLabel({ pocs: false, productions: false })).toBeNull();
  });
});
