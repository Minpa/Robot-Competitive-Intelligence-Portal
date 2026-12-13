/**
 * 대시보드 타임라인 추이 패널의 집계 로직(순수 함수).
 * 월 단위 배열을 기간으로 자른 뒤 월·분기·연 단위로 합산한다.
 */

export interface TimelineEvent {
  month: string;
  year: number;
  eventCount: number;
  newProducts: number;
  investments: number;
  pocs: number;
  productions: number;
}

export type PeriodFilter = '3m' | '6m' | '12m' | '24m' | '36m';
export type GroupBy = 'month' | 'quarter' | 'year';

export type TimelineChartItem = TimelineEvent & { label: string };

export function periodToMonths(period: PeriodFilter): number {
  return period === '3m' ? 3 : period === '6m' ? 6 : period === '12m' ? 12 : period === '24m' ? 24 : 36;
}

export function buildTimelineSeries(
  data: TimelineEvent[],
  periodFilter: PeriodFilter,
  groupBy: GroupBy,
): TimelineChartItem[] {
  const sliced = data.slice(-periodToMonths(periodFilter));

  if (groupBy === 'month') {
    return sliced.map(item => ({
      ...item,
      label: `${item.month}월`,
    }));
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
        quarterMap.set(key, { ...item, month: `Q${q}`, label: `${item.year} Q${q}` });
      }
    }
    return Array.from(quarterMap.values());
  }

  const yearMap = new Map<number, TimelineChartItem>();
  for (const item of sliced) {
    const existing = yearMap.get(item.year);
    if (existing) {
      existing.eventCount += item.eventCount;
      existing.newProducts += item.newProducts;
      existing.investments += item.investments;
      existing.pocs += item.pocs;
      existing.productions += item.productions;
    } else {
      yearMap.set(item.year, { ...item, label: `${item.year}` });
    }
  }
  return Array.from(yearMap.values());
}
