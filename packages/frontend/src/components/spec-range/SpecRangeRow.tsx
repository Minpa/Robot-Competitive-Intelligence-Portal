'use client';

import { cn } from '@/lib/utils';
import { RangeBarGraphic } from '@/components/demand/RangeBar';
import { SPEC_RANGE_TEXT, barAriaLabel, type RowMetric, countText, evidenceButtonLabel, evidenceDomId, vendorText } from '@/lib/spec-range-view';
import type { SpecRangeGroup } from '@/types/spec-range';
import { SpecRangeEvidence } from './SpecRangeEvidence';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info';

/**
 * 묶음 한 줄 — 이름, 막대, 오른쪽 범위 글자와 중앙값, 제품 수 버튼.
 * 표본이 모자라면 막대 없이 사유 문장을 적는다. 제품 수 버튼을 누르면 이 줄 바로 아래에 근거 제품이 펼쳐진다(화면 이동 없음).
 */
export function SpecRangeRow({
  metric,
  group,
  expanded,
  onToggle,
  noSourceText,
}: {
  metric: RowMetric;
  group: SpecRangeGroup;
  expanded: boolean;
  onToggle: () => void;
  noSourceText: string;
}) {
  const evId = evidenceDomId(metric.id, group.id);
  const ok = group.status === 'ok' && group.lo !== null && group.hi !== null && group.median !== null;
  return (
    <li className="min-w-0 border-t border-ink-100 py-2.5 first:border-t-0" data-testid="spec-range-row" data-status={group.status}>
      <div className="grid min-w-0 gap-x-4 gap-y-1.5 min-[640px]:grid-cols-[10rem_minmax(0,1fr)_auto] min-[640px]:items-center">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 min-[640px]:block">
          <span className="min-w-0 break-words text-[13.5px] font-medium text-ink-900">{group.label}</span>
          <span className="whitespace-nowrap text-[12.5px] text-ink-600 min-[640px]:mt-0.5 min-[640px]:block">
            {group.n > 0 ? (
              <button
                type="button"
                onClick={onToggle}
                aria-expanded={expanded}
                aria-controls={evId}
                aria-label={evidenceButtonLabel(group)}
                className={cn('cursor-pointer rounded-[3px] px-px tabular-nums underline decoration-1 underline-offset-[3px] hover:text-info', FOCUS)}
                data-testid="spec-range-count"
              >
                {countText(group.n)}
              </button>
            ) : (
              <span className="tabular-nums">{countText(group.n)}</span>
            )}
            <span aria-hidden> · </span>
            <span>{vendorText(group.vendorCount)}</span>
          </span>
        </div>
        {ok ? (
          <>
            <RangeBarGraphic lo={group.lo!} hi={group.hi!} marker={group.median!} ariaLabel={barAriaLabel(metric, group)} />
            <span className="grid min-w-0 text-[12.5px] tabular-nums text-ink-600 min-[640px]:justify-items-end">
              <em className="whitespace-nowrap font-medium not-italic text-ink-900" data-testid="spec-range-range">{group.rangeText}</em>
              <span className="whitespace-nowrap">
                {SPEC_RANGE_TEXT.medianLabel} {group.medianText}
              </span>
            </span>
          </>
        ) : (
          <p className="m-0 min-w-0 break-keep text-[12.5px] text-ink-600 min-[640px]:col-span-2" data-testid="spec-range-missing">
            {group.basisText}
          </p>
        )}
      </div>
      {ok && (
        <p className="m-0 mt-1 min-w-0 break-keep text-[12px] text-ink-500" data-testid="spec-range-basis">
          {group.basisText}
        </p>
      )}
      <div id={evId} hidden={!expanded} className="mt-2">
        {expanded && group.n > 0 && <SpecRangeEvidence label={group.label} items={group.evidence} noSourceText={noSourceText} />}
      </div>
    </li>
  );
}
