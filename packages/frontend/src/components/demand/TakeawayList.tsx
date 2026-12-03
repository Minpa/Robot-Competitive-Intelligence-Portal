'use client';

import { DEMAND_TEXT } from '@/lib/demand-view';
import { SUMMARY_SECTION_ID } from '@/lib/demand-report-view';
import type { DemandTakeaway } from '@/types/demand-report';
import { CaseThumb } from './CaseThumb';
import { EvidenceWeightLine } from './ReportParts';

/** 핵심 요약 — 중요한 순서로 최대 3개. 번호, 굵은 문장, 아래 한 줄, 근거의 무게, 대표 영상 썸네일 */
export function TakeawayList({ takeaways }: { takeaways: DemandTakeaway[] }) {
  return (
    <section id={SUMMARY_SECTION_ID} data-testid={SUMMARY_SECTION_ID} aria-label="핵심 요약" className="min-w-0 scroll-mt-4">
      {takeaways.length === 0 ? (
        <p className="rounded-[10px] bg-ink-50 px-3.5 py-3 text-[13.5px] leading-[1.7] text-ink-700" data-testid="demand-takeaways-empty">
          {DEMAND_TEXT.summaryEmpty}
        </p>
      ) : (
        <ol className="m-0 grid list-none gap-2.5 p-0" data-testid="demand-takeaways">
          {takeaways.map((t) => (
            <li key={t.rank} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[10px] bg-ink-50 px-3.5 py-3" data-testid="demand-takeaway">
              <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-ink-900 font-mono text-[13px] text-[#fff]">
                {t.rank}
              </span>
              <div className="min-w-0">
                <b className="block text-[16px] font-bold leading-[1.5] text-ink-900">{t.text}</b>
                <span className="block text-[13px] text-ink-600">{t.basis}</span>
                {t.weight && <EvidenceWeightLine weight={t.weight} label={t.text} className="mt-1.5" />}
              </div>
              {t.thumb && t.thumb.isVideo && <CaseThumb thumbnailUrl={t.thumb.thumbnailUrl} sourceUrl={t.thumb.sourceUrl} title={t.thumb.title} className="w-[84px] min-[520px]:w-[112px]" />}
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-[12.5px] text-ink-600">{DEMAND_TEXT.summaryHint}</p>
    </section>
  );
}
