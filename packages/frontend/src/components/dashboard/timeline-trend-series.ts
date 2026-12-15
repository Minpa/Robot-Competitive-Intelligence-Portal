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
  /** 연도를 뺀 짧은 글자(7월, 3분기). 연 단위는 연도 */
  label: string;
  /** 툴팁·표의 글자(항상 연도 포함): 2025년 1월 / 2025년 1분기 / 2025년 */
  fullLabel: string;
  /** 연 단위 보기에서 선택한 기간이 그 해의 일부 달만 걸치면 true(연간 값을 서버에서 받은 경우) */
  partialYear?: boolean;
  /** 연 단위 보기에서 선택한 기간에 들어온 달 범위(일부만 걸칠 때만) */
  windowMonths?: [number, number];
};

export function periodToMonths(period: PeriodFilter): number {
  return period === '3m' ? 3 : period === '6m' ? 6 : period === '12m' ? 12 : period === '24m' ? 24 : 36;
}

const yy = (year: number) => String(year % 100).padStart(2, '0');

export function buildTimelineSeries(
  data: TimelineEvent[],
  periodFilter: PeriodFilter,
  groupBy: GroupBy,
): TimelineChartItem[] {
  const sliced = data.slice(-periodToMonths(periodFilter));

  if (groupBy === 'month') {
    return sliced.map((item) => {
      const m = parseInt(item.month);
      return { ...item, key: `${item.year}-${String(m).padStart(2, '0')}`, label: `${m}월`, fullLabel: `${item.year}년 ${m}월` };
    });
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
        quarterMap.set(key, { ...item, month: `Q${q}`, key, label: `${q}분기`, fullLabel: `${item.year}년 ${q}분기` });
      }
    }
    return Array.from(quarterMap.values());
  }

  const yearMap = new Map<number, TimelineChartItem & { first: number; last: number; months: number }>();
  for (const item of sliced) {
    const m = parseInt(item.month);
    const existing = yearMap.get(item.year);
    if (existing) {
      existing.months += 1;
      existing.last = m;
      existing.eventCount += item.eventCount;
      existing.newProducts += item.newProducts;
      existing.investments += item.investments;
      existing.pocs += item.pocs;
      existing.productions += item.productions;
    } else {
      yearMap.set(item.year, { ...item, months: 1, first: m, last: m, key: `${item.year}`, label: `${item.year}`, fullLabel: `${item.year}년` });
    }
  }
  return Array.from(yearMap.values()).map(({ months, first, last, ...item }) => {
    // 신규 제품은 달력 연도 전체 값. 서버가 연간 값을 주지 않은 경우에만 창 안의 월 값을 합산한 값을 쓴다
    const hasYearly = typeof item.yearlyNewProducts === 'number';
    const partial = months < 12;
    return {
      ...item,
      newProducts: hasYearly ? item.yearlyNewProducts! : item.newProducts,
      partialYear: hasYearly && partial,
      ...(partial ? { windowMonths: [first, last] as [number, number] } : {}),
    };
  });
}

// ── 안내 문구 ─────────────────────────────────────────────────────

/**
 * 서버 규칙(packages/backend/src/services/timeline-product-allocation.ts)과 같아야 한다:
 * 연간 값이 SMALL_YEARLY_MAX(3) 이하이면 1월에 모두, 그보다 많으면 분기별 고정 비율로 나눠 분기 첫 달에 담는다.
 * 숫자 3 은 서버 상수 SMALL_YEARLY_MAX 와 같은 값이며, 문구는 테스트(timeline-trend-series.test.ts)로 고정한다.
 */
export const SMALL_YEARLY_MAX_NOTE = 3;
const NOTE_ESTIMATE =
  `신규 제품은 발표 연도만 알려져 있습니다. 월·분기 단위 값은 연간 값을 분기 첫 달에 나눠 담은 값이며(연간 ${SMALL_YEARLY_MAX_NOTE}개 이하는 1월에 모두 담습니다) 실제 발표 월과는 관계가 없습니다.`;
const NOTE_YEARLY_EXACT = ' 연 단위 값은 실제 발표 수와 같습니다.';

/** 서버가 연간 값(yearlyNewProducts)을 준 응답인지 */
export function hasYearlyValues(data: readonly TimelineEvent[]): boolean {
  return data.length > 0 && data.every((x) => typeof x.yearlyNewProducts === 'number');
}

/** 신규 제품 그림 아래 안내. 연간 값이 없는 옛 응답에서는 "연 단위 값은 실제 발표 수와 같습니다" 를 쓰지 않는다 */
export function newProductNote(data: readonly TimelineEvent[]): string {
  return NOTE_ESTIMATE + (hasYearlyValues(data) ? NOTE_YEARLY_EXACT : '');
}

/** 연 단위 보기에서 선택한 기간이 일부만 걸친 해(신규 제품은 그 해 전체 값을 보여 준다) */
export function partialYearsOf(items: readonly TimelineChartItem[]): number[] {
  return items.filter((x) => x.partialYear).map((x) => x.year);
}

export function partialYearNote(years: readonly number[]): string | null {
  if (years.length === 0) return null;
  return `${years.map((y) => `${y}년`).join(', ')}은 발표 연도 기준 한 해 전체 값입니다.`;
}

/** PoC·양산 그림 아래 안내(연 단위 보기에서 일부만 걸친 해가 있을 때만) */
export function eventWindowNote(items: readonly TimelineChartItem[]): string | null {
  const parts = items
    .filter((x) => x.windowMonths)
    .map((x) => {
      const [a, b] = x.windowMonths!;
      return `${x.year}년은 ${a === b ? `${a}월` : `${a}~${b}월`}`;
    });
  if (parts.length === 0) return null;
  return `PoC·양산은 선택한 기간 안의 건수입니다. ${parts.join(', ')}만 포함합니다.`;
}

/** 켜진 계열 이름('PoC·양산', 'PoC', '양산'). 모두 껐으면 null */
export function activeEventLabel(types: { pocs: boolean; productions: boolean }): string | null {
  const names = [types.pocs ? 'PoC' : null, types.productions ? '양산' : null].filter((x): x is string => x !== null);
  return names.length > 0 ? names.join('·') : null;
}

// ── 막대를 눌렀을 때의 팝업 ───────────────────────────────────────

export interface CategoryPopupModel {
  year: number;
  title: string;
  /** 월·분기 막대를 눌러 연 경우의 설명. 연 단위면 null */
  barNote: string | null;
  /** 그 해 전체의 신규 제품 수 — 목록(연도 단위 조회)의 개수와 같은 값. 서버가 연간 값을 주지 않은 응답이면 null(숫자 없이 목록 보기만 둔다) */
  newProducts: number | null;
}

/** 그 해의 신규 제품 수: 서버의 연간 값. 없으면(옛 응답) 창 안의 월 값 합은 연간 값이 아니므로 null */
export function yearNewProductsOf(data: readonly TimelineEvent[], year: number): number | null {
  const yearly = data.find((x) => x.year === year && typeof x.yearlyNewProducts === 'number')?.yearlyNewProducts;
  return typeof yearly === 'number' ? yearly : null;
}

/**
 * 팝업 내용. 목록이 연도 단위로만 조회되므로 팝업의 제목과 숫자는 모두 연도 전체 기준이다.
 * PoC·양산은 목록이 로봇 단위(중복 없음)라 사례 건수와 맞지 않아 팝업에는 숫자를 넣지 않는다.
 */
export function categoryPopupModel(item: Pick<TimelineChartItem, 'year' | 'fullLabel'>, groupBy: GroupBy, data: readonly TimelineEvent[]): CategoryPopupModel {
  return {
    year: item.year,
    title: `${item.year}년 전체 · 카테고리 선택`,
    barNote: groupBy === 'year' ? null : `누른 막대는 ${item.fullLabel}이며, 목록은 연도 단위로 제공합니다.`,
    newProducts: yearNewProductsOf(data, item.year),
  };
}

export const POPUP_EVENT_HINT = '목록 보기';
export const POPUP_FOOTNOTE = 'PoC·양산 건수는 위 그림에서 확인하며, 목록은 같은 로봇을 한 번만 보여 줍니다.';

// ── x 축 눈금 ─────────────────────────────────────────────────────

export type TickAlign = 'start' | 'middle' | 'end';

export interface TickChoice {
  key: string;
  label: string;
  /** 글자 정렬 — 가장자리 눈금이 그림 밖으로 나가지 않게 start/end 로 붙인다 */
  align: TickAlign;
}

/** 그리는 영역 가장자리에서 svg 가장자리까지의 여백(px) */
export interface TickEdges {
  left: number;
  right: number;
}

/** 대시보드 아래 그림: 왼쪽은 y 축 영역(36px)+여백 0, 오른쪽은 여백 8px — TimelineTrendPanel 의 Y_AXIS_WIDTH·CHART_MARGIN 과 같아야 한다 */
export const DEFAULT_TICK_EDGES: TickEdges = { left: 36, right: 8 };

const TICK_FONT_PX = 11;
const TICK_GAP_PX = 6;
/** 글자 폭 어림이 실제와 달라도 안전하도록 가장자리 검사와 눈금 사이 간격 검사에 두는 여유(px)와 폭 배율 */
const EDGE_PAD_PX = 4;
const EDGE_WIDTH_SCALE = 1.12;

/** 눈금 글자 폭 어림(11px): 한글 11.5px, 숫자·영문 6.3px, 공백 3.2px */
export function estimateTickWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += ch === ' ' ? 3.2 : ch.codePointAt(0)! >= 0x1100 ? (TICK_FONT_PX * 1.045) : 6.3;
  return w;
}

/** 눈금 하나가 차지하는 가로 구간(그리는 영역 왼쪽 끝이 0) */
export function tickExtent(x: number, label: string, align: TickAlign, scale = 1): [number, number] {
  const w = estimateTickWidth(label) * scale;
  return align === 'middle' ? [x - w / 2, x + w / 2] : align === 'start' ? [x, x + w] : [x - w, x];
}

/**
 * 폭에 맞춰 x 축 눈금을 정한다(recharts 의 자동 솎아내기를 끄고 interval=0 으로 그릴 때 쓴다).
 * - 연 단위는 모두.
 * - 월·분기: 해가 바뀌는 눈금(1월·1분기)과 창의 첫 눈금은 연도가 붙은 채 항상 남는다(첫 눈금이 다음 연도 눈금과 겹치면 첫 눈금만 뺀다).
 *   남는 폭이 있으면 연도 없는 중간 눈금을 들어가는 가장 촘촘한 간격(월: 1·2·3·6개월, 분기: 1·2분기)으로 더하고, 폭이 모자라면 중간 눈금부터 뺀다.
 * - 연도 눈금끼리도 겹치면 "24년"처럼 연도만 쓰고, 그래도 겹치면 겹치는 연도 눈금을 건너뛴다.
 * - 첫·마지막 눈금 글자가 그림 가장자리(edges)를 넘으면 연도만 쓰고, 그래도 넘으면 글자를 가장자리 쪽으로 붙이며(start/end 정렬),
 *   그래도 안 되면 그 눈금을 뺀다(연도 눈금이 하나도 남지 않는 경우는 없다).
 * 어떤 폭에서도 연도 없는 눈금만 남지 않고, 눈금 글자가 그림 밖으로 나가지 않는다.
 */
export function selectTicks(items: readonly TimelineChartItem[], groupBy: GroupBy, plotWidth: number, edges: TickEdges = DEFAULT_TICK_EDGES): TickChoice[] {
  if (items.length === 0) return [];
  if (groupBy === 'year') return items.map((x) => ({ key: x.key, label: x.label, align: 'middle' as const }));
  const n = items.length;
  const slot = Math.max(1, plotWidth) / n;
  const xOf = (i: number) => (i + 0.5) * slot;
  const unitOf = (x: TimelineChartItem) => (groupBy === 'month' ? parseInt(x.month) : parseInt(x.month.slice(1)));
  const perYear = groupBy === 'month' ? 12 : 4;
  const isYearStart = (x: TimelineChartItem) => unitOf(x) === 1;
  const withYear = (x: TimelineChartItem) => `${yy(x.year)}년 ${x.label}`;
  const yearOnly = (x: TimelineChartItem) => `${yy(x.year)}년`;
  const lo = -edges.left + EDGE_PAD_PX;
  const hi = plotWidth + edges.right - EDGE_PAD_PX;

  interface Cand { i: number; label: string; short: string | null; align: TickAlign }
  const inside = (c: Cand): boolean => {
    const [a, b] = tickExtent(xOf(c.i), c.label, c.align, EDGE_WIDTH_SCALE);
    return a >= lo && b <= hi;
  };
  // 가장자리 처리: 글자 그대로 가운데 → 연도만 → 가장자리 쪽 정렬(글자 그대로, 연도만) 순으로 시도
  const settle = (c: Cand): Cand | null => {
    const options: Cand[] = [{ ...c, align: 'middle' }];
    if (c.short) options.push({ ...c, label: c.short, align: 'middle' });
    const side: TickAlign = xOf(c.i) < plotWidth / 2 ? 'start' : 'end';
    options.push({ ...c, align: side });
    if (c.short) options.push({ ...c, label: c.short, align: side });
    return options.find(inside) ?? null;
  };
  const overlaps = (p: Cand, c: Cand): boolean => {
    // 글꼴이 어림보다 넓어져도 눈금끼리 붙지 않도록 가장자리 검사와 같은 폭 배율을 쓴다
    const [, pb] = tickExtent(xOf(p.i), p.label, p.align, EDGE_WIDTH_SCALE);
    const [ca] = tickExtent(xOf(c.i), c.label, c.align, EDGE_WIDTH_SCALE);
    return ca - pb < TICK_GAP_PX;
  };
  /** 후보 목록을 검사해 가장자리 처리를 마친 목록을 돌려준다. 겹치거나 못 넣는 눈금이 있으면 null */
  const fits = (list: readonly Cand[]): Cand[] | null => {
    const out: Cand[] = [];
    for (const c of list) {
      const placed = c.i === list[0]!.i || c.i === list[list.length - 1]!.i || !inside({ ...c, align: 'middle' }) ? settle(c) : c;
      if (!placed) return null;
      if (out.length > 0 && overlaps(out[out.length - 1]!, placed)) return null;
      out.push(placed);
    }
    return out;
  };
  const toChoice = (list: readonly Cand[]): TickChoice[] => list.map((c) => ({ key: items[c.i]!.key, label: c.label, align: c.align }));

  const mk = (labelOf: (x: TimelineChartItem) => string, steps: number, keepFirst: boolean, shortOk: boolean): Cand[] => {
    const out: Cand[] = [];
    items.forEach((x, i) => {
      const anchor = isYearStart(x) || (i === 0 && keepFirst);
      const aligned = steps > 0 && (unitOf(x) - 1) % steps === 0;
      if (!anchor && !aligned) return;
      out.push({ i, label: anchor ? labelOf(x) : x.label, short: anchor && shortOk ? yearOnly(x) : null, align: 'middle' });
    });
    return out;
  };
  const tryFull = (steps: number): Cand[] | null => {
    // 중간 눈금이 있을 때는 첫 눈금을 빼지 않는다(첫 눈금 앞에 연도 없는 눈금이 생기지 않게)
    for (const keepFirst of steps > 0 ? [true] : [true, false]) {
      const r = fits(mk(withYear, steps, keepFirst, true));
      if (r) return r;
    }
    return null;
  };

  // 중간 눈금 간격 후보: 촘촘한 것부터 시도해 처음 들어가는 간격을 쓴다
  const stepCandidates = perYear === 12 ? [1, 2, 3, 6] : [1, 2];
  for (const steps of stepCandidates) {
    const r = tryFull(steps);
    if (r) return toChoice(r);
  }
  // 중간 눈금 없이 연도 눈금(과 첫 눈금)만
  const base = tryFull(0);
  if (base) return toChoice(base);
  // 연도만 짧게
  for (const keepFirst of [true, false]) {
    const r = fits(mk(yearOnly, 0, keepFirst, false));
    if (r) return toChoice(r);
  }
  // 그래도 안 되면 연도 눈금을 하나씩 건너뛴다(가장자리를 못 넘는 것만 남긴다)
  const list = mk(yearOnly, 0, false, false);
  const kept: Cand[] = [];
  for (const c of list) {
    const placed = settle(c);
    if (!placed) continue;
    if (kept.length === 0 || !overlaps(kept[kept.length - 1]!, placed)) kept.push(placed);
  }
  if (kept.length > 0) return toChoice(kept);
  // 연도 눈금이 하나도 없는 창(또는 모두 가장자리 밖): 가장 안쪽 막대에 연도만 쓴다
  const mid = Math.floor(n / 2);
  return toChoice([{ i: mid, label: yearOnly(items[mid]!), short: null, align: 'middle' }]);
}
