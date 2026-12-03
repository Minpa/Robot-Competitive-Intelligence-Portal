'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { formatCount, jumpAriaLabel } from '@/lib/demand-view';
import type { DemandJump } from '@/types/demand-report';
import { useReportNav } from './ReportNav';

/** 숫자 클릭 요소가 어느 자리에 있었는지 돌아갈 때 찾을 수 있도록 붙이는 id */
export function useJumpId(): string {
  return useId();
}

export const JUMP_CLASS =
  'cursor-pointer rounded-[3px] px-px tabular-nums underline decoration-dotted decoration-1 underline-offset-[3px] hover:text-info hover:decoration-solid focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info';

/**
 * 밑줄 숫자 — 누르면 서버가 준 DemandFilter 그대로 아래 사례 목록에 해당 사례만 보여 준다.
 * 건수가 0이면 이동할 목록이 없으므로 버튼이 아니라 글자로만 그린다.
 */
export function JumpButton({ jump, children, label, className }: { jump: DemandJump; children?: ReactNode; label?: string; className?: string }) {
  const nav = useReportNav();
  const id = useJumpId();
  const text = children ?? formatCount(jump.count);
  if (jump.count <= 0) return <span className={cn('tabular-nums', className)}>{text}</span>;
  return (
    <button
      type="button"
      data-jump-id={id}
      data-count={jump.count}
      aria-label={jumpAriaLabel(label ?? jump.label, jump.count)}
      onClick={() => nav.jumpTo(jump, id)}
      className={cn(JUMP_CLASS, className)}
    >
      {text}
    </button>
  );
}
