'use client';

import { DEMAND_TEXT, rowFromCard } from '@/lib/demand-view';
import { titleIdOf } from '@/lib/demand-report-view';
import type { DemandCounter } from '@/types/demand-report';
import { CaseRow } from './CaseRow';
import { RichText } from './ReportParts';
import { SectionTitle } from './ReportSection';

/** 반대되는 움직임 — 중단·축소 사례가 있으면 건수(누를 수 있다)와 줄 목록, 없으면 없다고 밝힌다 */
export function CounterSection({ counter }: { counter: DemandCounter }) {
  return (
    <section id={counter.id} data-testid={counter.id} aria-labelledby={titleIdOf(counter.id)} className="min-w-0 scroll-mt-4">
      <SectionTitle id={counter.id} info={DEMAND_TEXT.counterInfo}>
        <RichText parts={counter.title} />
      </SectionTitle>
      {counter.how && <p className="mt-1 max-w-[70ch] text-[13px] leading-[1.6] text-ink-600">{counter.how}</p>}
      {counter.rows.length > 0 && (
        <ul className="m-0 mt-2.5 grid list-none p-0" data-testid="demand-counter-rows">
          {counter.rows.map((c) => (
            <CaseRow key={c.id} row={rowFromCard(c)} />
          ))}
        </ul>
      )}
      {counter.noneText && <p className="mt-2.5 text-[13.5px] text-ink-600">{counter.noneText}</p>}
    </section>
  );
}
