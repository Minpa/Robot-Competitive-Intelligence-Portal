'use client';

import type { DemandKpi } from '@/types/demand-report';
import { InfoTip } from './InfoTip';
import { JumpButton } from './JumpButton';

/** 핵심 숫자 4개 — 숫자 크게, 아래 한 줄, 설명은 i 안에. 숫자를 누르면 해당 사례 목록으로 이동 */
export function KeyFigures({ kpis }: { kpis: DemandKpi[] }) {
  return (
    <section aria-label="핵심 숫자" data-testid="demand-kpis" className="grid grid-cols-2 gap-x-7 gap-y-1 border-y border-ink-200 py-1 min-[760px]:grid-cols-4">
      {kpis.map((k) => (
        <div key={k.key} className="min-w-0 py-3" data-testid="demand-kpi" data-key={k.key}>
          <div className="flex items-center gap-1.5 text-[13px] text-ink-600">
            {k.label}
            <InfoTip text={k.info} />
          </div>
          <div className="mt-0.5 text-[28px] font-bold leading-[1.15] tracking-tight text-ink-900 tabular-nums">
            {k.jump ? <JumpButton jump={k.jump} label={k.label}>{k.valueText}</JumpButton> : k.valueText}
            {k.unit && <small className="ml-[3px] text-[14px] font-medium tracking-normal text-ink-600">{k.unit}</small>}
          </div>
          <div className="mt-0.5 text-[12.5px] text-ink-700">{k.note}</div>
        </div>
      ))}
    </section>
  );
}
