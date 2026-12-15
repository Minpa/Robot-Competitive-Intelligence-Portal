/**
 * 대시보드 타임라인 추이 패널의 집계 로직(순수 함수).
 * 월 단위 배열을 기간으로 자른 뒤 월·분기·연 단위로 합산한다.
 *
 * 신규 제품은 발표 연도만 알려진 데이터라, 서버가 연간 값을 월에 나눠 담는다(월·분기 값은 추정치).
 * 연 단위 보기에서는 창에 일부만 걸친 해도 서버가 준 그 해의 연간 값(yearlyNewProducts) 전체를 쓴다.
 */

export interface TimelineEvent {
  month: string;
  year: number;
  eventCount: number;
  newProducts: number;
  /** 그 해의 발표 로봇 수(달력 연도 전체 값). 서버가 주지 않으면 창 안의 월 값을 합산한다 */
  yearlyNewProducts?: number;
  investments: number;
  pocs: number;
  productions: number;
}

export type PeriodFilter = '3m' | '6m' | '12m' | '24m' | '36m';
export type GroupBy = 'month' | 'quarter' | 'year';

export type TimelineChartItem = TimelineEvent & {
  /** 막대마다 고유한 값(2025-01, 2025-Q1, 2025) — 표의 행 key 와 x 축 값 */
  key: string;
  /** x 축 눈금 글자(짧게). 첫 눈금과 해가 바뀌는 눈금(1월·1분기)에만 연도가 붙는다 */
  label: string;
  /** x 축에 눈금을 그릴 막대인지(월별 13개 이상이면 1·7월, 분기별 7개 이상이면 1분기만, 그 외는 모두) */
  tick: boolean;
  /** 툴팁·표의 글자(항상 연도 포함): 2025년 1월 / 2025년 1분기 / 2025년 */
  fullLabel: string;
  /** 연 단위 보기에서 선택한 기간이 그 해의 일부 달만 걸치면 true */
  partialYear?: boolean;
};

export function periodToMonths(period: PeriodFilter): number {
  return period === '3m' ? 3 : period === '6m' ? 6 : period === '12m' ? 12 : period === '24m' ? 24 : 36;
}

const yy = (year: number) => String(year % 100).padStart(2, '0');

/**
 * 눈금을 그릴 막대를 정하고 눈금 글자를 붙인다.
 * 단위 번호(월 1~12, 분기 1~4)에서 1을 뺀 값이 step 의 배수인 막대가 눈금이다.
 * 첫 막대는 첫 눈금이 3칸 이상 뒤일 때만 눈금에 더한다(가까우면 겹친다). 첫 눈금과 1월·1분기 눈금에는 연도를 붙인다.
 */
function assignTicks(
  items: TimelineChartItem[],
  step: number,
  labelOf: (item: TimelineChartItem, first: boolean) => string,
): TimelineChartItem[] {
  const numOf = (item: TimelineChartItem) => (item.month.startsWith('Q') ? parseInt(item.month.slice(1)) : parseInt(item.month));
  const onStep = items.map((item) => (numOf(item) - 1) % step === 0);
  const firstStep = onStep.indexOf(true);
  const tickAt = items.map((_, i) => onStep[i]! || (i === 0 && (firstStep < 0 || firstStep >= 3)));
  let seenFirst = false;
  return items.map((item, i) => {
    const tick = tickAt[i]!;
    const first = tick && !seenFirst;
    if (tick) seenFirst = true;
    return { ...item, tick, label: labelOf(item, first) };
  });
}

/** 눈금을 그릴 막대의 key — x 축 ticks 로 넘긴다 */
export function tickKeysOf(items: readonly TimelineChartItem[]): string[] {
  return items.filter((x) => x.tick).map((x) => x.key);
}

export function buildTimelineSeries(
  data: TimelineEvent[],
  periodFilter: PeriodFilter,
  groupBy: GroupBy,
): TimelineChartItem[] {
  const sliced = data.slice(-periodToMonths(periodFilter));

  if (groupBy === 'month') {
    // 눈금 간격: 12개월 이하 모두, 그보다 길면 6개월마다(1·7월)
    const step = sliced.length <= 12 ? 1 : 6;
    return assignTicks(
      sliced.map((item) => {
        const m = parseInt(item.month);
        return { ...item, key: `${item.year}-${String(m).padStart(2, '0')}`, label: '', tick: false, fullLabel: `${item.year}년 ${m}월` };
      }),
      step,
      (item, first) => (first || parseInt(item.month) === 1 ? `${yy(item.year)}년 ${parseInt(item.month)}월` : `${parseInt(item.month)}월`),
    );
  }

  if (groupBy === 'quarter') {
    const quarterMap = new Map<string, TimelineChartItem>();
    for (const item of sliced) {
      const monthNum = parseInt(item.month);
      const q = Math.ceil(monthNum / 3);
      const key = `${item.year}-Q${q}`;
      const existing = quarterMap.get(key);
      if (existing) {
        existing.eventCount += item.eventCount;
        existing.newProducts += item.newProducts;
        existing.investments += item.investments;
        existing.pocs += item.pocs;
        existing.productions += item.productions;
      } else {
        quarterMap.set(key, { ...item, month: `Q${q}`, key, label: '', tick: false, fullLabel: `${item.year}년 ${q}분기` });
      }
    }
    const list = Array.from(quarterMap.values());
    // 눈금 간격: 6개 이하 모두, 그보다 많으면 1분기마다 한 번(매년 1분기)
    return assignTicks(
      list,
      list.length <= 6 ? 1 : 4,
      (item, first) => {
        const q = parseInt(item.month.slice(1));
        return first || q === 1 ? `${yy(item.year)}년 ${q}분기` : `${q}분기`;
      },
    );
  }

  const yearMap = new Map<number, TimelineChartItem & { months: number }>();
  for (const item of sliced) {
    const existing = yearMap.get(item.year);
    if (existing) {
      existing.months += 1;
      existing.eventCount += item.eventCount;
      existing.newProducts += item.newProducts;
      existing.investments += item.investments;
      existing.pocs += item.pocs;
      existing.productions += item.productions;
    } else {
      yearMap.set(item.year, { ...item, months: 1, key: `${item.year}`, label: `${item.year}`, tick: true, fullLabel: `${item.year}년` });
    }
  }
  return Array.from(yearMap.values()).map(({ months, ...item }) => {
    // 신규 제품은 달력 연도 전체 값. 서버가 연간 값을 주지 않은 경우에만 창 안의 월 값을 합산한 값을 쓴다
    const hasYearly = typeof item.yearlyNewProducts === 'number';
    return {
      ...item,
      newProducts: hasYearly ? item.yearlyNewProducts! : item.newProducts,
      partialYear: hasYearly && months < 12,
    };
  });
}

/** 연 단위 보기에서 선택한 기간이 일부만 걸친 해(신규 제품은 그 해 전체 값을 보여 준다) */
export function partialYearsOf(items: readonly TimelineChartItem[]): number[] {
  return items.filter((x) => x.partialYear).map((x) => x.year);
}

/** 신규 제품 그림 아래 안내 — 월·분기는 추정치, 연 단위는 실제 발표 수 */
export const NEW_PRODUCT_NOTE =
  '신규 제품은 발표 연도만 알려져 있어, 월·분기 단위 값은 연간 값을 나눠 담은 추정치입니다. 연 단위 값은 실제 발표 수와 같습니다.';

export function partialYearNote(years: readonly number[]): string | null {
  if (years.length === 0) return null;
  return `${years.map((y) => `${y}년`).join(', ')}은 발표 연도 기준 한 해 전체 값입니다.`;
}

/** 켜진 계열 이름('PoC·양산', 'PoC', '양산'). 모두 껐으면 null */
export function activeEventLabel(types: { pocs: boolean; productions: boolean }): string | null {
  const names = [types.pocs ? 'PoC' : null, types.productions ? '양산' : null].filter((x): x is string => x !== null);
  return names.length > 0 ? names.join('·') : null;
}
