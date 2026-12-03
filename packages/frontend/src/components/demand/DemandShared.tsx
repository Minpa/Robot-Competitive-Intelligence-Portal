'use client';

/** 폼팩터별 수요 화면의 공용 조각 — 외부 링크 */

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** 외부 링크 — 항상 새 탭, noopener noreferrer */
export function ExternalAnchor({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn('underline decoration-ink-300 underline-offset-2 hover:decoration-ink-700', className)}>
      {children}
    </a>
  );
}
