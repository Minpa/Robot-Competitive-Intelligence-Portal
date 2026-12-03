'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { DEMAND_TEXT } from '@/lib/demand-view';

const POPOVER_MAX = 300;
const EDGE = 8;

let attached = 0;
function onDocClick(e: MouseEvent) {
  document.querySelectorAll<HTMLDetailsElement>('details[data-info-tip][open]').forEach((d) => {
    if (!d.contains(e.target as Node)) d.open = false;
  });
}
function onDocKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  document.querySelectorAll<HTMLDetailsElement>('details[data-info-tip][open]').forEach((d) => {
    d.open = false;
    // 키보드로 열었다면 포커스를 설명 단추로 되돌린다
    if (d.contains(document.activeElement)) d.querySelector('summary')?.focus();
  });
}
function attach() {
  if (attached++ === 0) {
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onDocKey);
  }
}
function detach() {
  if (--attached === 0) {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onDocKey);
  }
}

/**
 * i 단추 — 누르면 설명이 열린다. 한 번에 하나만 열리고, 바깥을 누르거나 Escape 를 누르면 닫힌다.
 * 열릴 때 화면 가장자리를 넘지 않도록 설명 상자의 가로 위치를 조정한다.
 */
export function InfoTip({ text, label = DEMAND_TEXT.infoLabel, className }: { text: string; label?: string; className?: string }) {
  const [shift, setShift] = useState(-EDGE);
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    attach();
    return detach;
  }, []);

  const place = () => {
    const d = ref.current;
    if (!d || typeof window === 'undefined') return;
    const vw = document.documentElement.clientWidth;
    const width = Math.min(POPOVER_MAX, vw * 0.78);
    const left = d.getBoundingClientRect().left;
    const desired = Math.min(Math.max(left - EDGE, EDGE), Math.max(EDGE, vw - width - EDGE));
    setShift(desired - left);
  };

  return (
    <details
      ref={ref}
      data-info-tip=""
      className={cn('group relative inline-block shrink-0', className)}
      onToggle={(e) => {
        if (e.currentTarget.open) place();
      }}
    >
      <summary
        aria-label={label}
        className="mt-[3px] grid h-5 w-5 cursor-pointer list-none place-items-center rounded-full border border-ink-500 font-mono text-[11px] leading-none text-ink-600 transition-colors hover:border-ink-700 group-open:border-ink-900 group-open:bg-ink-900 group-open:text-[#fff] [&::-webkit-details-marker]:hidden"
      >
        i
      </summary>
      <div
        style={{ left: shift }}
        className="absolute top-7 z-20 w-[min(300px,78vw)] rounded-[10px] border border-ink-200 bg-white px-3 py-2.5 text-left text-[13px] font-normal leading-[1.55] tracking-normal text-ink-700 shadow-[0_8px_24px_rgba(0,0,0,0.14)]"
      >
        {text}
      </div>
    </details>
  );
}
