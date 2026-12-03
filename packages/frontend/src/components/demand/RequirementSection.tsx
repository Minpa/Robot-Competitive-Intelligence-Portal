'use client';

import { cn } from '@/lib/utils';
import { DEMAND_TEXT } from '@/lib/demand-view';
import type { DemandRequirementSection } from '@/types/demand-report';
import { StanceBadge } from './ReportParts';
import { useReportNav } from './ReportNav';
import { ReportSection } from './ReportSection';
import { SpecSheet } from './SpecSheet';

/** 요구 수준 — 환산 규칙 라벨, 활용 사례 선택(누른 상태 표시), 선택한 사양서 한 장. 제안 카드의 "사양 자세히 보기"도 같은 선택을 쓴다 */
export function RequirementSection({ section }: { section: DemandRequirementSection }) {
  const nav = useReportNav();
  const sheets = section.sheets;
  const current = sheets.find((s) => s.id === nav.sheetId) ?? sheets[0] ?? null;
  return (
    <ReportSection section={section}>
      <p className="mb-2.5 w-fit rounded-full border border-dashed border-ink-400 px-2.5 py-px text-[12.5px] text-ink-700" data-testid="demand-rules-label">
        {section.rulesLabel}
      </p>
      {sheets.length === 0 || !current ? (
        <p className="m-0 rounded-[10px] border border-dashed border-ink-300 px-3 py-3 text-[13px] leading-[1.6] text-ink-600" data-testid="demand-requirement-empty">
          {section.emptyText ?? ''}
        </p>
      ) : (
        <>
          <div role="group" aria-label={DEMAND_TEXT.specUseGroup} className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-2" data-testid="demand-uses">
            {section.uses.map((u) => {
              const on = u.sheetId === current.id;
              return (
                <button
                  key={u.sheetId}
                  type="button"
                  aria-pressed={on}
                  data-sheet-id={u.sheetId}
                  onClick={() => nav.selectSheet(u.sheetId)}
                  className={cn('grid min-w-0 content-start gap-[3px] rounded-[10px] border bg-white px-3 py-2.5 text-left hover:border-ink-400', on ? 'border-ink-900 shadow-[inset_0_0_0_1px_#1F2328]' : 'border-ink-200')}
                >
                  <b className="text-[14px] font-bold text-ink-900">{u.useLabel}</b>
                  <span className="text-[12.5px] text-ink-600">
                    {u.who} · {u.joint}
                  </span>
                  <span className="mt-0.5 text-[14px] font-medium tabular-nums text-ink-900">{u.headline}</span>
                  {u.stance && <StanceBadge stance={u.stance} className="mt-0.5" />}
                </button>
              );
            })}
          </div>
          <SpecSheet sheet={current} />
        </>
      )}
    </ReportSection>
  );
}
