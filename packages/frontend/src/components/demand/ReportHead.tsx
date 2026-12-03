'use client';

import { Loader2 } from 'lucide-react';
import { SegmentedToggle } from '@/components/share/timeline-shared';
import { cn } from '@/lib/utils';
import { DEMAND_MONTH_OPTIONS, DEMAND_TEXT, monthsLabel } from '@/lib/demand-view';
import type { DemandHead, DemandMonths } from '@/types/demand-report';
import { JumpButton } from './JumpButton';
import { useReportNav } from './ReportNav';

const MONTH_TOGGLE_OPTIONS = DEMAND_MONTH_OPTIONS.map((m) => ({ value: String(m), label: monthsLabel(m) }));

/** 집계 기간 선택 — 6, 12, 24개월 */
export function PeriodToggle({ months, onChange, busy }: { months: DemandMonths; onChange: (m: DemandMonths) => void; busy?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <SegmentedToggle label={DEMAND_TEXT.periodLabel} value={String(months)} options={MONTH_TOGGLE_OPTIONS} onChange={(v) => onChange(Number(v) as DemandMonths)} />
      {busy && (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-500" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          {DEMAND_TEXT.periodRecalc}
        </span>
      )}
    </div>
  );
}

/**
 * 머리 — 결론 제목은 위의 PageHeader 가 그리고, 여기에는 메타 한 줄(기간·갱신일·근거 자료), 새로 확인된 사례 단추, 구역 목차를 둔다.
 * 새로 확인된 사례가 0건이면 단추는 보이되 비활성이고, 서버가 단추를 주지 않으면(수집 시작 30일 미만) 숨긴다.
 */
export function ReportHead({ head, months, onMonthsChange, busy, showToc = true }: { head: DemandHead; months: DemandMonths; onMonthsChange: (m: DemandMonths) => void; busy?: boolean; showToc?: boolean }) {
  const nav = useReportNav();
  const nc = head.newCases;
  return (
    <section className="min-w-0" data-testid="demand-head" aria-label="리포트 머리">
      <div className="flex flex-wrap items-center gap-x-0 gap-y-2 text-[13px] [&>*]:mr-3.5 text-ink-600">
        {head.meta.map((m, i) => (
          <span key={m} className="whitespace-nowrap">
            {m}
            {i < head.meta.length - 1 && (
              <span aria-hidden className="ml-3.5 text-ink-400">
                ·
              </span>
            )}
          </span>
        ))}
        {nc &&
          (nc.jump.count > 0 ? (
            <JumpButton
              jump={nc.jump}
              label={nc.jump.label}
              className="rounded-full border border-info px-[11px] py-px text-[12.5px] text-info no-underline hover:bg-info-soft hover:text-info"
            >
              {nc.label}
            </JumpButton>
          ) : (
            <span className="rounded-full border border-ink-300 px-[11px] py-px text-[12.5px] text-ink-500" title={DEMAND_TEXT.newCasesNone} data-testid="demand-new-chip-disabled">
              {nc.label}
            </span>
          ))}
      </div>
      <div className="mt-3">
        <PeriodToggle months={months} onChange={onMonthsChange} busy={busy} />
      </div>
      {showToc && (
      <nav aria-label={DEMAND_TEXT.tocLabel} className="mt-4 flex flex-wrap gap-1.5" data-testid="demand-toc">
        {head.toc.map((t) => (
          <button
            key={t.id}
            type="button"
            data-go={t.id}
            onClick={() => nav.goToSection(t.id)}
            className={cn('rounded-[6px] border border-ink-200 bg-ink-50 px-2.5 py-[3px] text-[12.5px] text-ink-700 hover:border-ink-400')}
          >
            {t.label}
          </button>
        ))}
      </nav>
      )}
    </section>
  );
}
