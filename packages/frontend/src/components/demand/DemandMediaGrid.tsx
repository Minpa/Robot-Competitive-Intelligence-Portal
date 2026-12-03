'use client';

import { useId, useState } from 'react';
import { cn } from '@/lib/utils';
import { DEMAND_TEXT, allCasesLabel, moreLabel, rowFromCard, safeExternalHref } from '@/lib/demand-view';
import type { DemandCaseCard, DemandMedia } from '@/types/demand-report';
import { CaseThumb } from './CaseThumb';
import { ExternalAnchor } from './DemandShared';
import { JumpButton } from './JumpButton';

function MediaCard({ card }: { card: DemandCaseCard }) {
  const row = rowFromCard(card);
  const href = safeExternalHref(card.sourceUrl);
  return (
    <li className={cn('grid min-w-0 content-start gap-2', 'max-[640px]:gap-x-2.5', card.isVideo ? 'max-[640px]:grid-cols-[132px_minmax(0,1fr)]' : '')} data-testid="demand-media-card">
      {card.isVideo && <CaseThumb thumbnailUrl={card.thumbnailUrl} sourceUrl={card.sourceUrl} title={card.title} isNew={card.isNew} />}
      <div className="min-w-0">
        <p className="text-[14px] font-medium leading-[1.45] text-ink-900">
          {!card.isVideo && card.isNew && <span className="mr-1.5 rounded-[4px] border border-info px-1.5 text-[11.5px] font-medium text-info">{DEMAND_TEXT.listNew}</span>}
          {href ? (
            <ExternalAnchor href={href} className="no-underline hover:underline">
              {card.title}
            </ExternalAnchor>
          ) : (
            card.title
          )}
        </p>
        <span className="mt-0.5 block text-[12.5px] text-ink-600">
          {row.dateText} · {row.sourceLabel}
        </span>
      </div>
    </li>
  );
}

const GRID = 'm-0 grid list-none grid-cols-1 gap-3 p-0 min-[641px]:grid-cols-3 min-[641px]:gap-[14px]';

/**
 * 대표 자료 — 3건을 먼저 보이고 "더 보기 +n"이 같은 자리에서 다음 6건을 펼친다(접기도 같은 단추).
 * 대표 자료가 풀 전체보다 많을 때만 "모두 목록에서 보기"가 펼친 뒤에 나온다. 영상이 아닌 자료는 썸네일 자리를 만들지 않는다.
 */
export function DemandMediaGrid({ media }: { media: DemandMedia }) {
  const [open, setOpen] = useState(false);
  const extraId = useId();
  if (media.reps.length === 0) return null;
  return (
    <div className="mt-[18px] border-t border-ink-200 pt-3.5" data-testid="demand-media">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12.5px] text-ink-600">
        <span>{media.label}</span>
        {media.more.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={extraId}
            onClick={() => setOpen((v) => !v)}
            className="rounded-full border border-ink-200 bg-white px-3 py-[3px] text-[12.5px] text-ink-700 hover:border-ink-400"
          >
            {open ? DEMAND_TEXT.mediaLess : moreLabel(media.more.length)}
          </button>
        )}
      </div>
      <ul className={GRID}>
        {media.reps.map((c) => (
          <MediaCard key={c.id} card={c} />
        ))}
      </ul>
      {media.more.length > 0 && (
        <div id={extraId} hidden={!open}>
          <ul className={cn(GRID, 'mt-3.5')}>
            {media.more.map((c) => (
              <MediaCard key={c.id} card={c} />
            ))}
          </ul>
          {media.allJump && (
            <div className="mt-3 text-[13px]">
              <JumpButton jump={media.allJump} label={media.allJump.label} className="text-info no-underline hover:underline">
                {allCasesLabel(media.allJump.count)}
              </JumpButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
