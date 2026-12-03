'use client';

import { DEMAND_TEXT } from '@/lib/demand-view';
import type { DemandMethod } from '@/types/demand-report';

/** 집계 방법과 한계 — 기본은 접혀 있다. 방법 문장, 단계 여섯 가지의 뜻, 마지막 수집 문장 */
export function MethodDetails({ method }: { method: DemandMethod }) {
  return (
    <details className="min-w-0 border-t border-ink-200 pt-3.5 text-[13.5px] text-ink-600" data-testid="demand-method">
      <summary className="w-fit cursor-pointer font-medium text-ink-700">{method.title}</summary>
      <ul className="m-0 mt-2.5 grid list-disc gap-1 pl-[18px]">
        {method.items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      {method.stages.length > 0 && (
        <>
          <h4 className="mb-1.5 mt-4 text-[13px] font-bold text-ink-800">{DEMAND_TEXT.methodStages}</h4>
          <dl className="m-0 grid gap-1.5">
            {method.stages.map((s) => (
              <div key={s.label} className="grid gap-0.5 min-[640px]:grid-cols-[11rem_minmax(0,1fr)] min-[640px]:gap-3">
                <dt className="font-medium text-ink-800">{s.label}</dt>
                <dd className="m-0">{s.definition}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {method.lastRunSentence && <p className="mt-3.5" data-testid="demand-last-run">{method.lastRunSentence}</p>}
    </details>
  );
}
