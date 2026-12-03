'use client';

import { cn } from '@/lib/utils';
import { DEMAND_TEXT, REPORT_COLOR, safeExternalHref } from '@/lib/demand-view';
import { calcLineText, requirementText } from '@/lib/demand-report-view';
import type { DemandCondition, DemandNumericItem, DemandSheet, DemandTextItem } from '@/types/demand-report';
import { ExternalAnchor } from './DemandShared';
import { JumpButton } from './JumpButton';
import { RangeBar } from './RangeBar';
import { StanceBadge } from './ReportParts';

const H4 = 'mb-2 font-mono text-[11.5px] font-medium tracking-[0.06em] text-ink-600';
/** 항목 행의 열 — 항목, 요구 수준, 경쟁 제품의 공개 범위, 비교 */
const ROW = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-t border-ink-200 py-2 text-[13.5px] min-[721px]:grid-cols-[8.5rem_8rem_minmax(0,1fr)_9.5rem]';

function ConditionItem({ c }: { c: DemandCondition }) {
  const href = c.source?.url ? safeExternalHref(c.source.url) : '';
  return (
    <li className="grid gap-px" data-testid="demand-condition" data-kind={c.kind}>
      <span className="flex items-baseline gap-2">
        <span className={cn('flex-none whitespace-nowrap rounded-[4px] border px-[5px] text-[11px] text-ink-600', c.kind === 'assumed' ? 'border-dashed border-ink-400' : 'border-ink-300')}>{c.kindLabel}</span>
        <span className="min-w-0">{c.text}</span>
      </span>
      <span className="pl-[2.6rem] text-[12px] leading-[1.5] text-ink-600">
        {c.rationale}
        {c.source && (
          <>
            {' '}
            · {href ? <ExternalAnchor href={href}>{c.source.label}</ExternalAnchor> : c.source.label}
          </>
        )}
      </span>
    </li>
  );
}

function NumericRow({ item }: { item: DemandNumericItem }) {
  const v = item.verdict;
  return (
    <div className={ROW} data-testid="demand-numeric-row" data-key={item.isKey ? 'true' : 'false'} data-verdict={v.id}>
      <span className="font-medium text-ink-900">
        {item.label}
        {item.isKey && <span className="ml-1.5 rounded-[3px] bg-ink-900 px-1 align-[1px] text-[10.5px] font-bold text-[#fff]">{DEMAND_TEXT.specKeyBadge}</span>}
      </span>
      <span className="font-bold tabular-nums text-ink-900 max-[720px]:col-start-2 max-[720px]:row-start-1 max-[720px]:text-right">
        {requirementText(item)}
        <small className="ml-0.5 text-[12px] font-normal text-ink-600">{item.dirLabel}</small>
      </span>
      <span className="min-w-0 max-[720px]:col-span-full">
        <RangeBar item={item} />
      </span>
      <span className={cn('text-[12.5px] max-[720px]:col-span-full', v.isTop ? 'font-bold text-ink-900' : 'text-ink-700')}>
        {v.isTop ? '▲ ' : ''}
        {v.label}
      </span>
    </div>
  );
}

function TextRow({ item }: { item: DemandTextItem }) {
  return (
    <div className={ROW} data-testid="demand-text-row">
      <span className="font-medium text-ink-900">{item.label}</span>
      <span className="grid min-w-0 gap-1 min-[721px]:col-span-2 min-[721px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] min-[721px]:gap-x-3.5 max-[720px]:col-span-full">
        <span>{item.requirement}</span>
        <span className="text-[12.5px] text-ink-600">
          {DEMAND_TEXT.specCompetitor}: {item.competitor}
        </span>
      </span>
      <span aria-hidden className="hidden min-[721px]:block" />
    </div>
  );
}

/** 요구 수준 사양서 한 장 — 헤더, 핵심 검토 항목, 작업 조건과 환산 근거, 항목별 요구 수준 대 경쟁 제품의 공개 범위, 문장 항목 */
export function SpecSheet({ sheet }: { sheet: DemandSheet }) {
  return (
    <div
      role="region"
      aria-label={`${sheet.useLabel} 사양서`}
      id="demand-sheet"
      data-testid="demand-sheet"
      data-sheet-id={sheet.id}
      className="mt-3.5 grid gap-[18px] rounded-[12px] border border-ink-200 p-3.5 min-[640px]:p-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <b className="text-[16px] font-bold text-ink-900">
          {sheet.useLabel} · {sheet.joint}
        </b>
        {sheet.stance && <StanceBadge stance={sheet.stance} />}
        <span className="text-[13px] text-ink-600">
          {sheet.who} · {DEMAND_TEXT.specRelated} <JumpButton jump={sheet.cases} label={sheet.useLabel} />건
        </span>
      </div>

      {sheet.keyItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]" data-testid="demand-key-items">
          <span className="mr-0.5 font-mono text-[11.5px] text-ink-600">{DEMAND_TEXT.specKeyLabel}</span>
          {sheet.keyItems.map((k) => (
            <b key={k} className="rounded-[4px] bg-ink-900 px-[9px] py-px text-[12.5px] font-bold text-[#fff]">
              {k}
            </b>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-x-7 gap-y-4 min-[721px]:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="min-w-0">
          <h4 className={H4}>{DEMAND_TEXT.specConditions}</h4>
          <ul className="m-0 grid list-none gap-2 p-0 text-[13.5px]">
            {sheet.conditions.map((c) => (
              <ConditionItem key={c.text} c={c} />
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <h4 className={H4}>{DEMAND_TEXT.specCalc}</h4>
          <ol className="m-0 grid list-none gap-1.5 rounded-[8px] bg-ink-50 px-3 py-2.5 font-mono text-[12.5px] leading-[1.55] text-ink-700 [overflow-wrap:anywhere]" data-testid="demand-calc">
            {sheet.calc.map((c) => (
              <li key={c.label}>
                <b className="font-medium text-ink-900">{c.label}</b> {calcLineText(c.text, c.label)}
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div>
        <h4 className={H4}>{DEMAND_TEXT.specItems}</h4>
        <div className="mb-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-600">
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden className="inline-block h-2 w-[22px] rounded-[4px]" style={{ backgroundColor: REPORT_COLOR.pilot }} />
            {DEMAND_TEXT.specLegendRange}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden className="inline-block h-3.5 w-[3px] rounded-[1px] bg-ink-900" />
            {DEMAND_TEXT.specLegendRequirement}
          </span>
        </div>
        <div>
          <div className="hidden grid-cols-[8.5rem_8rem_minmax(0,1fr)_9.5rem] gap-x-3.5 pb-1.5 text-[12px] text-ink-500 min-[721px]:grid" aria-hidden>
            <span>{DEMAND_TEXT.specColItem}</span>
            <span>{DEMAND_TEXT.specColRequirement}</span>
            <span>{DEMAND_TEXT.specColRange}</span>
            <span>{DEMAND_TEXT.specColVerdict}</span>
          </div>
          {sheet.items.map((it) => (
            <NumericRow key={it.id} item={it} />
          ))}
          {sheet.textItems.map((it) => (
            <TextRow key={it.id} item={it} />
          ))}
        </div>
        {sheet.competitorNote && <p className="mt-3 text-[12.5px] leading-[1.6] text-ink-600">{sheet.competitorNote}</p>}
      </div>
    </div>
  );
}
