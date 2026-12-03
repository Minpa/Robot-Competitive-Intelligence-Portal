'use client';

import { cn } from '@/lib/utils';
import { REPORT_COLOR, DEMAND_TEXT } from '@/lib/demand-view';
import { FORM_BAR_MAX_PCT, barPercent, maxCount, splitFlex } from '@/lib/demand-report-view';
import type { DemandFormSection } from '@/types/demand-report';
import { JumpButton } from './JumpButton';
import { ReportSection } from './ReportSection';

function LegendSwatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <i aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

/** 형태별 비교 — 사례 막대, 실증·현장 사용 분할 막대, 흐름 배지. 숫자는 모두 누를 수 있다 */
export function FormCompareFigure({ section }: { section: DemandFormSection }) {
  const max = maxCount(section.rows.map((r) => r.cases.count));
  const cols = section.columns;
  return (
    <ReportSection section={section}>
      <div className="mb-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-ink-600">
        <LegendSwatch color={REPORT_COLOR.count} label={section.legend.cases} />
        <LegendSwatch color={REPORT_COLOR.pilot} label={section.legend.pilot} />
        <LegendSwatch color={REPORT_COLOR.field} label={section.legend.field} />
      </div>
      <div data-testid="demand-form-rows">
        <div className="hidden grid-cols-[9.5rem_1fr_1fr_6.5rem] gap-x-[18px] pb-1.5 text-[12px] text-ink-500 min-[641px]:grid" aria-hidden>
          {cols.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        {section.rows.map((r) => {
          const [pf, ff] = splitFlex(r.pilot.count, r.field.count);
          return (
            <div
              key={r.formFactor}
              data-testid="demand-form-row"
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[18px] gap-y-2 border-t border-ink-200 py-2.5 min-[641px]:grid-cols-[9.5rem_1fr_1fr_6.5rem]"
            >
              <span className="font-medium text-ink-900 max-[640px]:row-start-1" title={r.definition}>
                {r.label}
              </span>
              <span className="flex min-w-0 items-center gap-2 max-[640px]:col-span-full max-[640px]:row-start-2">
                <i
                  aria-hidden
                  className="block h-2.5 min-w-[2px] rounded-r-[4px]"
                  style={{ width: `${barPercent(r.cases.count, max, FORM_BAR_MAX_PCT)}%`, backgroundColor: REPORT_COLOR.count }}
                />
                <em className="whitespace-nowrap text-[13px] not-italic text-ink-700">
                  <JumpButton jump={r.cases} label={r.label} />
                  {r.newCount > 0 && <small className="ml-1 text-[11.5px] text-info">{DEMAND_TEXT.formColumnNew} {r.newCount}</small>}
                </em>
              </span>
              <span className="flex min-w-0 items-center gap-2 max-[640px]:col-span-full max-[640px]:row-start-3">
                <span className="flex h-2.5 min-w-[40px] flex-1 gap-[2px]" aria-hidden>
                  <i className="block h-2.5 min-w-[2px] rounded-l-[4px]" style={{ flex: pf, backgroundColor: REPORT_COLOR.pilot }} />
                  <i className="block h-2.5 min-w-[2px] rounded-r-[4px]" style={{ flex: ff, backgroundColor: REPORT_COLOR.field }} />
                </span>
                <em className="whitespace-nowrap text-[13px] not-italic text-ink-700">
                  <JumpButton jump={r.pilot} label={r.pilot.label} /> · <JumpButton jump={r.field} label={r.field.label} />
                </em>
              </span>
              <span
                data-flow={r.flow.id}
                className={cn(
                  'w-fit justify-self-start whitespace-nowrap rounded-full border px-[9px] py-0.5 text-[12.5px] max-[640px]:col-start-2 max-[640px]:row-start-1',
                  r.flow.id === 'rising' ? 'border-ink-900 bg-ink-900 text-[#fff]' : 'border-ink-200 text-ink-700'
                )}
              >
                {r.flow.glyph ? `${r.flow.glyph} ` : ''}
                {r.flow.label}
              </span>
            </div>
          );
        })}
      </div>
    </ReportSection>
  );
}
