'use client';

import { DEMAND_TEXT, REPORT_COLOR } from '@/lib/demand-view';
import { rangeBarAriaLabel, rangeBarLayout } from '@/lib/demand-report-view';
import type { DemandNumericItem } from '@/types/demand-report';

/**
 * 범위 막대의 그림 부분 — 옅은 띠(lo~hi)와 세로선(marker). 띠와 세로선이 모두 들어가도록 양쪽에 여백을 둔다.
 * 최소와 최대가 같으면 띠 대신 점 하나로 그린다. 요구 수준 막대(RangeBar)와 공개 사양 범위 막대가 함께 쓴다.
 */
export function RangeBarGraphic({ lo, hi, marker, ariaLabel }: { lo: number; hi: number; marker: number; ariaLabel: string }) {
  const g = rangeBarLayout(marker, lo, hi);
  const point = lo === hi;
  return (
    <span className="relative block h-4" role="img" aria-label={ariaLabel}>
      <span aria-hidden className="absolute inset-x-0 top-[7px] h-[2px] bg-ink-200" />
      <span aria-hidden className="absolute top-1 block h-2 rounded-[4px]" style={point ? { left: `calc(${g.bandLeft}% - 4px)`, width: 8, borderRadius: 4, backgroundColor: REPORT_COLOR.pilot } : { left: `${g.bandLeft}%`, width: `${g.bandWidth}%`, backgroundColor: REPORT_COLOR.pilot }} data-testid="demand-range-band" data-point={point ? 'true' : undefined} />
      <span aria-hidden className="absolute top-0 block h-4 w-[3px] rounded-[1px] bg-ink-900" style={{ left: `${g.markerLeft}%`, marginLeft: -1.5 }} data-testid="demand-range-marker" />
    </span>
  );
}

/**
 * 범위 막대 — 경쟁 제품의 공개 범위(옅은 띠)와 요구 수준(세로선). 같은 급 표본이 모자라면 막대 없이 이유만 적는다.
 * 숫자 범위는 막대 옆에 글자로도 적는다(막대만으로 읽지 않는다).
 */
export function RangeBar({ item }: { item: DemandNumericItem }) {
  const c = item.competitor;
  if (c.status !== 'ok' || c.lo === null || c.hi === null) {
    return (
      <span className="min-w-0 text-[12.5px] text-ink-600" data-testid="demand-range-missing">
        {c.basisText || DEMAND_TEXT.specNoSource}
      </span>
    );
  }
  const label = rangeBarAriaLabel({ unit: item.unit, value: item.value, lo: c.lo, hi: c.hi });
  return (
    <span className="grid min-w-0 grid-cols-[minmax(60px,1fr)_auto] items-center gap-2.5" data-testid="demand-range">
      <RangeBarGraphic lo={c.lo} hi={c.hi} marker={item.value} ariaLabel={label} />
      <em className="whitespace-nowrap text-[12.5px] not-italic tabular-nums text-ink-600">
        {c.rangeText}
      </em>
    </span>
  );
}
