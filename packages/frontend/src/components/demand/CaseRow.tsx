'use client';

import { ExternalLink } from 'lucide-react';
import { DEMAND_TEXT, extraSourcesLabel, safeExternalHref, type CaseRowView } from '@/lib/demand-view';
import { CaseThumb } from './CaseThumb';
import { ExternalAnchor } from './DemandShared';

/** 사례 한 줄 — 목록과 "반대되는 움직임"이 같은 모양을 쓴다. 영상이면 썸네일, 칩(신규·단계·형태·산업), 날짜와 출처, 원문 링크 */
export function CaseRow({ row }: { row: CaseRowView }) {
  const href = safeExternalHref(row.sourceUrl);
  const extras = row.extras.map((e) => ({ title: e.title, href: safeExternalHref(e.url) })).filter((e) => e.href);
  return (
    <li className="grid min-w-0 grid-cols-1 gap-3 border-b border-ink-200 py-2.5 min-[480px]:grid-cols-[104px_minmax(0,1fr)] min-[480px]:gap-3" data-testid="demand-case">
      {row.isVideo ? (
        <CaseThumb thumbnailUrl={row.thumbnailUrl} sourceUrl={row.sourceUrl} title={row.title} className="max-w-[260px] min-[480px]:max-w-none" />
      ) : (
        <span className="hidden min-[480px]:block" aria-hidden />
      )}
      <div className="min-w-0">
        <p className="text-[14px] font-medium leading-[1.45] text-ink-900">{row.title}</p>
        <div className="mt-[5px] flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-ink-600">
          {row.isNew && <span className="rounded-[4px] border border-info px-1.5 font-medium text-info">{DEMAND_TEXT.listNew}</span>}
          {row.chips.map((c) => (
            <span key={c} className="rounded-[4px] border border-ink-200 px-1.5 text-ink-700">
              {c}
            </span>
          ))}
          <span title={row.dateText.includes(DEMAND_TEXT.listPublishedBasis) ? DEMAND_TEXT.listPublishedBasisHelp : undefined}>
            {row.dateText} · {row.sourceLabel}
          </span>
          {href && (
            <ExternalAnchor href={href} className="inline-flex items-center gap-0.5 text-info">
              {DEMAND_TEXT.listSourceOpen}
              <ExternalLink className="h-3 w-3" aria-label={DEMAND_TEXT.mediaOpenNote} />
            </ExternalAnchor>
          )}
        </div>
        {extras.length > 0 && (
          <details className="mt-1.5 text-[12.5px] text-ink-700">
            <summary className="w-fit cursor-pointer select-none font-semibold">{extraSourcesLabel(extras.length)}</summary>
            <ul className="m-0 mt-1 list-disc space-y-0.5 pl-5">
              {extras.map((e) => (
                <li key={e.href} className="break-words">
                  <ExternalAnchor href={e.href}>{e.title || e.href}</ExternalAnchor>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </li>
  );
}
