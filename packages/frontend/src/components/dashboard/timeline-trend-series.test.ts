import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  buildTimelineSeries,
  activeEventLabel,
  partialYearNote,
  partialYearsOf,
  selectTicks,
  estimateTickWidth,
  newProductNote,
  eventWindowNote,
  categoryPopupModel,
  yearNewProductsOf,
  hasYearlyValues,
  POPUP_FOOTNOTE,
  SMALL_YEARLY_MAX_NOTE,
  tickExtent,
  DEFAULT_TICK_EDGES,
  type TimelineEvent,
  type GroupBy,
  type PeriodFilter,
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

const BANNED = ['신호', '관측', '판정', '격차', '시그널', '추격'];

describe('buildTimelineSeries', () => {
  it('빈 배열은 빈 결과를 돌려줍니다', () => {
    expect(buildTimelineSeries([], '36m', 'year')).toEqual([]);
    expect(buildTimelineSeries([], '3m', 'month')).toEqual([]);
  });

  it('월 단위는 기간만큼 자르고 짧은 글자와 연도 포함 글자를 둡니다', () => {
    const r = buildTimelineSeries(makeData(), '3m', 'month');
    expect(r).toHaveLength(3);
    expect(r[2].label).toBe('12월');
    expect(r[2].fullLabel).toBe('2025년 12월');
    expect(buildTimelineSeries(makeData(), '36m', 'month')).toHaveLength(36);
  });

  it('분기 단위는 3개월씩 합산합니다', () => {
    const r = buildTimelineSeries(makeData(), '12m', 'quarter');
    expect(r).toHaveLength(4);
    expect(r[0].label).toBe('1분기');
    expect(r[0].fullLabel).toBe('2025년 1분기');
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

  it('월별·분기별 key 와 fullLabel 은 모두 다르고 연도를 포함합니다', () => {
    const m = buildTimelineSeries(makeData(), '36m', 'month');
    expect(new Set(m.map(x => x.key)).size).toBe(36);
    expect(m.every(x => /^\d{4}년 \d{1,2}월$/.test(x.fullLabel))).toBe(true);
    const q = buildTimelineSeries(makeData(), '36m', 'quarter');
    expect(new Set(q.map(x => x.key)).size).toBe(12);
    expect(q.every(x => /^\d{4}년 \d분기$/.test(x.fullLabel))).toBe(true);
  });
});

describe('selectTicks', () => {
  const months = (start: number, n: number): TimelineEvent[] =>
    Array.from({ length: n }, (_, i) => {
      const idx = start + i;
      return { month: String((idx % 12) + 1), year: 2023 + Math.floor(idx / 12), eventCount: 0, newProducts: 0, investments: 0, pocs: 0, productions: 0 };
    });
  const WIDTHS = [280, 300, 387, 600, 900];
  const PERIODS: PeriodFilter[] = ['3m', '6m', '12m', '24m', '36m'];
  const UNITS: GroupBy[] = ['month', 'quarter', 'year'];
  const hasYear = (l: string) => /^\d{2}년/.test(l);

  it('월별 36개월 폭별 눈금: 연도가 바뀌는 1월은 어느 폭에서도 남고 연도가 붙습니다', () => {
    const items = buildTimelineSeries(makeData(), '36m', 'month');
    for (const w of WIDTHS) {
      const t = selectTicks(items, 'month', w);
      const jans = t.filter(x => x.key.endsWith('-01'));
      expect(jans.map(x => x.key), `폭 ${w}`).toEqual(['2023-01', '2024-01', '2025-01']);
      expect(jans.every(x => hasYear(x.label))).toBe(true);
      expect(t[0].key).toBe('2023-01');
    }
    // 폭이 모자라면 연도 없는 중간 눈금부터 빠진다
    expect(selectTicks(items, 'month', 200).map(x => x.label)).toEqual(['23년 1월', '24년 1월', '25년 1월']);
    expect(selectTicks(items, 'month', 280).map(x => x.label)).toEqual(['23년 1월', '7월', '24년 1월', '7월', '25년 1월', '7월']);
    expect(selectTicks(items, 'month', 387).map(x => x.label)).toEqual(['23년 1월', '7월', '24년 1월', '7월', '25년 1월', '7월']);
    expect(selectTicks(items, 'month', 900).length).toBeGreaterThan(selectTicks(items, 'month', 387).length);
  });

  it('분기별 36개월은 어느 폭에서도 매년 1분기가 남습니다', () => {
    const items = buildTimelineSeries(makeData(), '36m', 'quarter');
    for (const w of WIDTHS) {
      const t = selectTicks(items, 'quarter', w);
      expect(t.filter(x => x.key.endsWith('-Q1')).map(x => x.key), `폭 ${w}`).toEqual(['2023-Q1', '2024-Q1', '2025-Q1']);
      expect(t.filter(x => x.key.endsWith('-Q1')).every(x => hasYear(x.label))).toBe(true);
    }
  });

  it('연도 눈금끼리도 겹칠 만큼 좁으면 연도만 짧게 씁니다', () => {
    const items = buildTimelineSeries(makeData(), '36m', 'month');
    const t = selectTicks(items, 'month', 100);
    expect(t.length).toBeGreaterThan(0);
    expect(t.every(x => /^\d{2}년$/.test(x.label) || hasYear(x.label))).toBe(true);
    expect(t.some(x => /^\d{2}년$/.test(x.label))).toBe(true);
  });

  it('기간이 해 중간에서 시작하면 첫 눈금에 연도가 붙고, 가까운 1월과 겹치면 첫 눈금을 뺍니다', () => {
    const a = selectTicks(buildTimelineSeries(months(2, 36), '36m', 'month'), 'month', 600);
    expect(a[0].key).toBe('2023-03');
    expect(a[0].label).toBe('23년 3월');
    const b = selectTicks(buildTimelineSeries(months(11, 36), '36m', 'month'), 'month', 300);
    expect(b[0].key).toBe('2024-01');
    expect(hasYear(b[0].label)).toBe(true);
  });

  it('연 단위는 항상 모두 눈금입니다', () => {
    for (const w of WIDTHS) expect(selectTicks(buildTimelineSeries(makeData(), '36m', 'year'), 'year', w).map(x => x.label)).toEqual(['2023', '2024', '2025']);
  });

  it('기간 5종 × 단위 3종 × 폭 5종: 눈금이 서로 겹치지 않고, 눈금이 있으면 연도 있는 눈금이 하나 이상 있으며 눈금 key 가 실제 막대입니다', () => {
    for (const start of [0, 2, 5, 11]) {
      const data = months(start, 36);
      for (const p of PERIODS) {
        for (const u of UNITS) {
          const items = buildTimelineSeries(data, p, u);
          const keys = new Set(items.map(x => x.key));
          for (const w of WIDTHS) {
            const t = selectTicks(items, u, w);
            const ctx = `시작 ${start} ${p} ${u} 폭 ${w}`;
            expect(t.length, ctx).toBeGreaterThan(0);
            t.forEach(x => expect(keys.has(x.key), ctx).toBe(true));
            if (u !== 'year') {
              expect(t.some(x => hasYear(x.label)), ctx).toBe(true);
              expect(hasYear(t[0].label), `${ctx} 첫 눈금`).toBe(true);
              const slot = w / items.length;
              const idx = (k: string) => items.findIndex(x => x.key === k);
              for (let i = 1; i < t.length; i++) {
                const gap = (idx(t[i].key) - idx(t[i - 1].key)) * slot;
                // 폭이 극단적으로 좁은 경우(연도만 남기고도 겹침)는 하나씩 건너뛰므로 여기서는 어림 폭 + 간격으로 확인
                const need = (estimateTickWidth(t[i].label) + estimateTickWidth(t[i - 1].label)) / 2;
                expect(gap, ctx).toBeGreaterThanOrEqual(need);
              }
            }
          }
        }
      }
    }
  });

  it('끝 달 12종 × 폭 5종 × 기간 5종 × 월·분기: 글자가 가장자리 밖으로 나가지 않고, 겹치지 않으며, 연도 눈금이 있습니다', () => {
    let checked = 0;
    for (let endMonth = 1; endMonth <= 12; endMonth++) {
      // 2026-endMonth 에서 끝나는 36개월
      const data = months(((2026 - 2023) * 12 + endMonth) - 36, 36);
      for (const u of ['month', 'quarter'] as GroupBy[]) {
        for (const p of PERIODS) {
          const items = buildTimelineSeries(data, p, u);
          for (const w of WIDTHS) {
            const plot = w - DEFAULT_TICK_EDGES.left - DEFAULT_TICK_EDGES.right;
            const t = selectTicks(items, u, plot);
            const ctx = `끝 ${endMonth}월 ${u} ${p} 폭 ${w}`;
            const slot = plot / items.length;
            const idx = (k: string) => items.findIndex(x => x.key === k);
            expect(t.length, ctx).toBeGreaterThan(0);
            expect(t.some(x => /^\d{2}년/.test(x.label)), ctx).toBe(true);
            let prevEnd = -Infinity;
            for (const x of t) {
              // 눈금 사이 간격도 가장자리 검사와 같은 글자 폭 여유 배율(1.12)을 적용해 확인한다
              const [a, b] = tickExtent((idx(x.key) + 0.5) * slot, x.label, x.align, 1.12);
              expect(a, `${ctx} ${x.label} 왼쪽`).toBeGreaterThanOrEqual(-DEFAULT_TICK_EDGES.left);
              expect(b, `${ctx} ${x.label} 오른쪽`).toBeLessThanOrEqual(plot + DEFAULT_TICK_EDGES.right);
              expect(a - prevEnd, `${ctx} ${x.label} 겹침`).toBeGreaterThanOrEqual(6 - 1e-9);
              prevEnd = b;
            }
            checked++;
          }
        }
      }
    }
    expect(checked).toBe(12 * 2 * 5 * 5);
  });

  it('1월에 끝나는 36개월 월별 387px 카드: 마지막 눈금은 연도만 쓰거나 오른쪽에 붙여 잘리지 않습니다', () => {
    const items = buildTimelineSeries(months(((2026 - 2023) * 12 + 1) - 36, 36), '36m', 'month');
    const plot = 387 - 36 - 8;
    const t = selectTicks(items, 'month', plot);
    const last = t[t.length - 1];
    expect(last.key).toBe('2026-01');
    expect(last.label.startsWith('26년')).toBe(true);
    const [, b] = tickExtent((35 + 0.5) * (plot / 36), last.label, last.align, 1.12);
    expect(b).toBeLessThanOrEqual(plot + 8);
  });

  it('빈 배열은 눈금이 없습니다', () => {
    expect(selectTicks([], 'month', 300)).toEqual([]);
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
    expect(eventWindowNote(r)).toBeNull();
  });

  it('기간이 해의 일부만 걸쳐도 그 해의 연간 값 전체를 보여 주고, 그 해를 안내합니다', () => {
    for (const p of ['3m', '6m', '12m'] as const) {
      const r = buildTimelineSeries(yearly(), p, 'year');
      expect(r[r.length - 1].year).toBe(2025);
      expect(r[r.length - 1].newProducts).toBe(9);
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

  it('일부만 걸친 해의 PoC·양산 안내는 달 범위를 밝힙니다', () => {
    const r = buildTimelineSeries(yearly().slice(6, 22), '24m', 'year'); // 2024-07 ~ 2025-10
    expect(eventWindowNote(r)).toBe('PoC·양산은 선택한 기간 안의 건수입니다. 2024년은 7~12월, 2025년은 1~10월만 포함합니다.');
    const one = buildTimelineSeries(yearly().slice(0, 13), '24m', 'year'); // 2024 전체 + 2025-01
    expect(eventWindowNote(one)).toBe('PoC·양산은 선택한 기간 안의 건수입니다. 2025년은 1월만 포함합니다.');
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
    expect(hasYearlyValues(d)).toBe(false);
    expect(newProductNote(d)).not.toContain('연 단위 값은 실제 발표 수와 같습니다');
    expect(newProductNote(yearly())).toContain('연 단위 값은 실제 발표 수와 같습니다.');
  });

  it('안내 문구는 합니다체이고 금지어가 없으며 규칙을 밝힙니다', () => {
    const texts = [newProductNote(yearly()), newProductNote([]), partialYearNote([2024, 2025])!, eventWindowNote(buildTimelineSeries(yearly().slice(6), '24m', 'year'))!, POPUP_FOOTNOTE];
    for (const t of texts) {
      for (const w of BANNED) expect(t).not.toContain(w);
      expect(t).not.toMatch(/\?|주세요/);
      expect(t.endsWith('다.')).toBe(true);
    }
    expect(newProductNote(yearly())).toContain('신규 제품은 발표 연도만 알려져 있습니다. 월·분기 단위 값은 연간 값을 분기 첫 달에 나눠 담은 값이며(연간 3개 이하는 1월에 모두 담습니다) 실제 발표 월과는 관계가 없습니다.');
    expect(partialYearNote([2023, 2025])).toBe('2023년, 2025년은 발표 연도 기준 한 해 전체 값입니다.');
  });
});

describe('팝업', () => {
  const data: TimelineEvent[] = Array.from({ length: 24 }, (_, i) => ({
    month: String((i % 12) + 1),
    year: 2025 + Math.floor(i / 12),
    eventCount: 0,
    newProducts: i % 3 === 0 ? 2 : 0,
    yearlyNewProducts: i < 12 ? 9 : 4,
    investments: 0,
    pocs: 3,
    productions: 1,
  }));

  it('월 보기: 제목은 연도 전체, 설명은 누른 막대, 신규 제품은 그 해 전체 값입니다', () => {
    const bar = buildTimelineSeries(data, '24m', 'month')[18]; // 2026-07
    const m = categoryPopupModel(bar, 'month', data);
    expect(m.year).toBe(2026);
    expect(m.title).toBe('2026년 전체 · 카테고리 선택');
    expect(m.barNote).toBe('누른 막대는 2026년 7월이며, 목록은 연도 단위로 제공합니다.');
    expect(m.newProducts).toBe(4);
    expect(bar.newProducts).not.toBe(4);
  });

  it('분기 보기: 설명에 누른 분기가 들어가고 값은 연간 값입니다', () => {
    const bar = buildTimelineSeries(data, '24m', 'quarter')[1]; // 2025-Q2
    const m = categoryPopupModel(bar, 'quarter', data);
    expect(m.title).toBe('2025년 전체 · 카테고리 선택');
    expect(m.barNote).toBe('누른 막대는 2025년 2분기이며, 목록은 연도 단위로 제공합니다.');
    expect(m.newProducts).toBe(9);
  });

  it('연 보기: 설명이 없고 값은 막대 값과 같습니다', () => {
    const bars = buildTimelineSeries(data, '24m', 'year');
    for (const bar of bars) {
      const m = categoryPopupModel(bar, 'year', data);
      expect(m.barNote).toBeNull();
      expect(m.newProducts).toBe(bar.newProducts);
    }
    // 일부만 걸친 창에서도 막대 값 == 팝업 값(연간 값)
    const part = buildTimelineSeries(data, '6m', 'year')[0];
    expect(categoryPopupModel(part, 'year', data).newProducts).toBe(part.newProducts);
    expect(part.newProducts).toBe(4);
  });

  it('연간 값이 없는 옛 응답에서는 신규 제품 숫자를 내지 않습니다(목록 보기만)', () => {
    const old = data.map(({ yearlyNewProducts: _y, ...r }) => r);
    expect(yearNewProductsOf(old, 2025)).toBeNull();
    expect(yearNewProductsOf(data, 2025)).toBe(9);
    const bar = buildTimelineSeries(old, '24m', 'month')[3];
    expect(categoryPopupModel(bar, 'month', old).newProducts).toBeNull();
    expect(categoryPopupModel(bar, 'month', old).title).toBe('2025년 전체 · 카테고리 선택');
  });

  it('안내문의 3개 규칙은 서버 상수와 같습니다', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../../../backend/src/services/timeline-product-allocation.ts'), 'utf8');
    const m = /SMALL_YEARLY_MAX\s*=\s*(\d+)/.exec(src);
    expect(m).not.toBeNull();
    expect(SMALL_YEARLY_MAX_NOTE).toBe(Number(m![1]));
    expect(newProductNote([])).toContain(`연간 ${m![1]}개 이하는 1월에 모두 담습니다`);
  });

  it('금지어가 없습니다', () => {
    const bar = buildTimelineSeries(data, '24m', 'month')[3];
    const m = categoryPopupModel(bar, 'month', data);
    for (const t of [m.title, m.barNote!]) for (const w of BANNED) expect(t).not.toContain(w);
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
