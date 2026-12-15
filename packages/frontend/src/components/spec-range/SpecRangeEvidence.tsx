'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { EXTERNAL_LINK_REL, SPEC_RANGE_TEXT, evidenceSubline, lessText, moreText, visibleEvidence } from '@/lib/spec-range-view';
import type { SpecRangeEvidence as Evidence } from '@/types/spec-range';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info';

/**
 * 근거 제품 목록 — 값이 큰 순서. 처음 10개만 보이고 나머지는 더 보기로 펼친다.
 * 표가 아니라 줄로 쌓여 좁은 화면에서도 가로로 넘치지 않는다.
 */
export function SpecRangeEvidence({ label, items, noSourceText }: { label: string; items: Evidence[]; noSourceText: string }) {
  const [showAll, setShowAll] = useState(false);
  const { shown, rest } = visibleEvidence(items, showAll);
  return (
    <div role="region" aria-label={`${label} ${SPEC_RANGE_TEXT.evidenceLabel}`} className="min-w-0 border-l-2 border-ink-200 pl-3" data-testid="spec-range-evidence">
      <ul className="m-0 grid list-none gap-0 p-0">
        {shown.map((e) => {
          const sub = evidenceSubline(e);
          return (
            <li key={e.componentId} className="grid min-w-0 gap-0.5 border-t border-ink-100 py-2 first:border-t-0" data-testid="spec-range-evidence-item">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="min-w-0 break-words text-[13.5px] font-medium text-ink-900">
                  {e.name}
                  {e.vendor && <span className="ml-1.5 font-normal text-ink-600">{e.vendor}</span>}
                </span>
                <span className="whitespace-nowrap text-[13.5px] tabular-nums text-ink-900">{e.valueText}</span>
              </div>
              {e.valueNote && (
                <p className="m-0 min-w-0 break-keep text-[12.5px] text-ink-700" data-testid="spec-range-evidence-note">
                  {e.valueNote}
                </p>
              )}
              <p className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12.5px] text-ink-600" data-testid="spec-range-evidence-meta">
                {sub && <span className="min-w-0 break-words">{sub}</span>}
                {sub && <span aria-hidden>·</span>}
                {e.sourceUrl ? (
                  <a href={e.sourceUrl} target="_blank" rel={EXTERNAL_LINK_REL} className={cn('whitespace-nowrap rounded-[3px] underline underline-offset-[3px] hover:text-info', FOCUS)}>
                    {SPEC_RANGE_TEXT.sourceLink}
                    <span className="sr-only"> ({e.name}, 새 창)</span>
                  </a>
                ) : (
                  <span className="min-w-0 break-keep">{noSourceText}</span>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      {items.length > 10 && (
        <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className={cn('mt-1 cursor-pointer rounded-[3px] text-[12.5px] text-ink-700 underline underline-offset-[3px] hover:text-info', FOCUS)} data-testid="spec-range-more">
          {showAll ? lessText : moreText(rest)}
        </button>
      )}
    </div>
  );
}
