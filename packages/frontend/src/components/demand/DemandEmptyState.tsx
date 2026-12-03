'use client';

import Link from 'next/link';
import { ArrowRight, Inbox } from 'lucide-react';
import { DEMAND_TEXT } from '@/lib/demand-view';
import { FORM_FACTORS, FORM_FACTOR_IDS } from '@/types/demand-taxonomy';

/**
 * 빈 상태 — 반영된 수요 사례가 한 건도 없을 때(배포 직후가 이 상태다).
 * 왜 비어 있는지, 사례가 어떻게 만들어지는지, 쌓이면 무엇이 보이는지, 그 전에 볼 수 있는 화면을 차례로 적는다.
 * 마지막 수집 기록은 바로 위 머리말 상자에 있으므로 여기서 되풀이하지 않는다.
 */
export function DemandEmptyState() {
  return (
    <section aria-labelledby="demand-empty-title" className="min-w-0 rounded-[10px] border border-ink-200 bg-white" data-testid="demand-empty">
      <div className="flex min-w-0 items-start gap-3 border-b border-ink-200 px-4 py-5 sm:px-6">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-ink-100">
          <Inbox className="h-5 w-5 text-ink-600" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="demand-empty-title" className="font-serif text-[19px] font-semibold tracking-tight text-ink-900">
            {DEMAND_TEXT.emptyTitle}
          </h2>
          <p className="mt-1.5 text-[14px] leading-[1.7] text-ink-700">{DEMAND_TEXT.emptyBody}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-8 gap-y-6 px-4 py-5 sm:px-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="text-[14px] font-bold text-ink-900">{DEMAND_TEXT.emptyStepsTitle}</h3>
          <ol className="m-0 mt-2 list-none space-y-2.5 p-0">
            {DEMAND_TEXT.emptySteps.map((step, i) => (
              <li key={i} className="flex min-w-0 gap-2.5 text-[13px] leading-[1.7] text-ink-700">
                <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink-100 text-[11px] font-bold text-ink-700">
                  {i + 1}
                </span>
                <span className="min-w-0">{step}</span>
              </li>
            ))}
          </ol>

          <h3 className="mt-6 text-[14px] font-bold text-ink-900">{DEMAND_TEXT.emptyLinksTitle}</h3>
          <ul className="m-0 mt-2 list-none space-y-1.5 p-0">
            {DEMAND_TEXT.emptyLinks.map((l) => (
              <li key={l.href} className="text-[13px] leading-[1.7] text-ink-700">
                <Link href={l.href} className="inline-flex items-center gap-1 font-semibold text-ink-900 underline decoration-ink-300 underline-offset-2 hover:decoration-ink-700">
                  {l.label}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
                <span className="ml-2 text-ink-600">{l.help}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0">
          <h3 className="text-[14px] font-bold text-ink-900">{DEMAND_TEXT.emptyPreviewTitle}</h3>
          <p className="mt-2 text-[13px] leading-[1.7] text-ink-700">{DEMAND_TEXT.emptyPreview}</p>
          <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {FORM_FACTOR_IDS.map((id) => (
              <div key={id} className="min-w-0 rounded-[8px] border border-dashed border-ink-300 px-3 py-2">
                <dt className="text-[13px] font-bold text-ink-800">{FORM_FACTORS[id].labelKo}</dt>
                <dd className="m-0 mt-0.5 text-[12.5px] leading-[1.6] text-ink-600">{FORM_FACTORS[id].definitionKo}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
