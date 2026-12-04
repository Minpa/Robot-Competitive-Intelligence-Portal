'use client';

import { REPORT_COLOR, safeExternalHref } from '@/lib/demand-view';
import { SCALE_BAR_MAX_PCT, barPercent, maxCount } from '@/lib/demand-report-view';
import type { DemandScaleSection } from '@/types/demand-report';
import { ExternalAnchor } from './DemandShared';
import { RichText } from './ReportParts';
import { ReportSection } from './ReportSection';

/** 규모 — 대수를 밝힌 사례 상위 5건의 막대와, 밝힌 건수·밝히지 않은 건수 문장. 건수는 시장 규모가 아니므로 따로 둔다 */
export function ScaleSection({ section }: { section: DemandScaleSection }) {
  const max = maxCount(section.rows.map((r) => r.units));
  return (
    <ReportSection section={section}>
      {section.rows.length > 0 && (
        <ul className="m-0 grid list-none gap-2 p-0" data-testid="demand-scale-rows">
          {section.rows.map((r) => {
            const href = safeExternalHref(r.sourceUrl);
            return (
              <li key={r.id} className="grid grid-cols-1 items-center gap-x-3.5 gap-y-1.5 text-[13.5px] min-[561px]:grid-cols-[minmax(0,13rem)_1fr]" data-testid="demand-scale-row">
                <span className="min-w-0">
                  {href ? <ExternalAnchor href={href}>{r.label}</ExternalAnchor> : r.label}
                  {r.industryLabel && <span className="text-ink-600"> · {r.industryLabel}</span>}
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  <i aria-hidden className="block h-2.5 min-w-[2px] rounded-r-[4px]" style={{ width: `${barPercent(r.units, max, SCALE_BAR_MAX_PCT)}%`, backgroundColor: REPORT_COLOR.count }} />
                  <em className="whitespace-nowrap text-[13px] not-italic tabular-nums text-ink-700">
                    {r.unitsText}
                    <small className="ml-1.5 rounded-[4px] border border-ink-200 px-1.5 text-[11.5px] text-ink-700" data-testid="demand-scale-kind">
                      {r.kindLabel}
                    </small>
                  </em>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {section.hint.length > 0 && (
        <p className="mt-3 text-[12.5px] text-ink-600" data-testid="demand-scale-hint">
          <RichText parts={section.hint} />
        </p>
      )}
      {section.emptyText && section.rows.length === 0 && <p className="m-0 text-[13.5px] text-ink-600">{section.emptyText}</p>}
    </ReportSection>
  );
}
