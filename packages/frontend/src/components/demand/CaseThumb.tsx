'use client';

import { useState } from 'react';
import { Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DEMAND_TEXT, safeExternalHref, safeThumbnailSrc } from '@/lib/demand-view';

/**
 * 영상 썸네일 — i.ytimg.com 의 https 주소만 쓰고, 늦게 불러오며(lazy) 참조 주소를 보내지 않는다.
 * 주소가 맞지 않거나 불러오지 못하면 재생 아이콘 자리를 그린다. 원문이 있으면 새 탭으로 연다.
 */
export function CaseThumb({
  thumbnailUrl,
  sourceUrl,
  title,
  isNew = false,
  className,
}: {
  thumbnailUrl: string | null;
  sourceUrl: string;
  title: string;
  isNew?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = safeThumbnailSrc(thumbnailUrl);
  const href = safeExternalHref(sourceUrl);
  const box = cn('relative block aspect-video w-full overflow-hidden rounded-[8px] bg-ink-800', className);
  const inner = (
    <>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <span className="block h-full w-full" data-testid="demand-thumb-placeholder" />
      )}
      <span aria-hidden className="absolute inset-0 grid place-items-center">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-black/60">
          <Play className="h-3.5 w-3.5 fill-white text-[#fff]" />
        </span>
      </span>
      <span className="absolute left-1.5 top-1.5 rounded-[4px] bg-black/65 px-1.5 font-mono text-[10.5px] leading-[1.5] text-[#fff]">{DEMAND_TEXT.listVideo}</span>
      {isNew && <span className="absolute right-1.5 top-1.5 rounded-[4px] bg-white px-1.5 text-[10.5px] font-bold leading-[1.5] text-ink-800">{DEMAND_TEXT.listNew}</span>}
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={box} aria-label={`${title} (영상 원문, ${DEMAND_TEXT.mediaOpenNote})`}>
      {inner}
    </a>
  ) : (
    <div className={box}>{inner}</div>
  );
}

/** 영상이 아닌 사례의 자리 표시 — 썸네일과 같은 크기·바탕이라 왼쪽 칸이 비어 보이지 않고 글이 같은 줄에서 시작한다. 좁은 화면에서는 숨긴다 */
export function CaseThumbPlaceholder({ className }: { className?: string }) {
  return <span aria-hidden className={cn('hidden aspect-video w-full rounded-[8px] bg-ink-800 min-[480px]:block', className)} data-testid="demand-thumb-placeholder" />;
}
