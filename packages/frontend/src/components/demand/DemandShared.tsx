'use client';

/**
 * 폼팩터별 수요 화면의 공용 조각 — 구역 틀, 단계 점·배지, 단계 구성 막대, 선택 상자.
 * 색은 단계에 고정된 색(STAGE_COLOR)만 쓰고, 글자는 항상 본문 색으로 둔다(색만으로 구분하지 않는다).
 */

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { STAGE_COLOR, formatCount, stageSegments, stageSummaryText, type SelectOption } from '@/lib/demand-view';
import { SIGNAL_TYPES, type SignalTypeId } from '@/types/demand-taxonomy';
import type { DemandTypeCounts } from '@/types/demand';

/** 구역 틀 — 제목 + 그 구역이 무엇을 보여 주는지 적은 첫 문단 + 내용 */
export function DemandSection({
  id,
  title,
  intro,
  right,
  children,
}: {
  id?: string;
  title: string;
  intro: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className="min-w-0 scroll-mt-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 max-w-[820px]">
          <h2 id={id ? `${id}-title` : undefined} className="font-serif text-[19px] font-semibold tracking-tight text-ink-900">
            {title}
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-[1.7] text-ink-600">{intro}</p>
        </div>
        {right}
      </div>
      <div className="mt-4 min-w-0">{children}</div>
    </section>
  );
}

/** 단계 색 점 (장식 — 옆에 항상 글자가 있다) */
export function StageDot({ type, muted = false }: { type: SignalTypeId; muted?: boolean }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: STAGE_COLOR[type], opacity: muted ? 0.45 : 1 }} />;
}

/** 단계 배지 — 색 점 + 단계 이름 */
export function StageBadge({ type }: { type: SignalTypeId }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-ink-200 bg-white px-2 py-0.5 text-[12px] font-semibold text-ink-800" title={SIGNAL_TYPES[type].definitionKo}>
      <StageDot type={type} />
      {SIGNAL_TYPES[type].labelKo}
    </span>
  );
}

/**
 * 단계 구성 막대 — 한 폼팩터의 사례를 단계별로 나눈 얇은 막대와, 단계 이름·건수를 적은 범례.
 * 막대 조각 사이는 바탕색 2px 틈으로 가르고, 0건인 단계는 막대에 그리지 않되 범례에는 0건으로 남긴다.
 */
export function StageBar({ byType, className }: { byType: DemandTypeCounts; className?: string }) {
  const segments = stageSegments(byType);
  const visible = segments.filter((s) => s.count > 0);
  return (
    <div className={className}>
      <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-ink-100" role="img" aria-label={`단계 구성: ${stageSummaryText(byType)}`}>
        {visible.map((s) => (
          <span key={s.id} className="h-full min-w-[3px]" style={{ flexGrow: s.count, flexBasis: 0, backgroundColor: s.color }} />
        ))}
      </div>
      <ul className="mt-2 grid list-none grid-cols-1 gap-x-4 gap-y-1 p-0 text-[12px] text-ink-700 min-[420px]:grid-cols-2">
        {segments.map((s) => (
          <li key={s.id} className={cn('flex min-w-0 items-center gap-1.5', s.count === 0 && 'text-ink-400')}>
            <StageDot type={s.id} muted={s.count === 0} />
            <span className="min-w-0 truncate">{s.label}</span>
            <span className="ml-auto shrink-0 font-semibold tabular-nums">{formatCount(s.count)}건</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 라벨이 붙은 선택 상자 — 첫 항목은 "전체" */
export function LabeledSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: readonly SelectOption<T>[];
  onChange: (v: T | null) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[11.5px] font-semibold text-ink-600">
      {label}
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : (e.target.value as T))}
        className="h-9 w-full min-w-0 rounded-[8px] border border-ink-200 bg-white px-2 text-[13px] font-normal text-ink-900 focus:border-ink-500 focus:outline-none"
      >
        <option value="">전체</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** 외부 링크 — 항상 새 탭, noopener noreferrer */
export function ExternalAnchor({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn('underline decoration-ink-300 underline-offset-2 hover:decoration-ink-700', className)}>
      {children}
    </a>
  );
}
