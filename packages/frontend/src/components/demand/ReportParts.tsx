'use client';

/** 리포트 구역이 함께 쓰는 작은 조각 — 근거의 무게 줄, 경쟁 상황 표시, 문장 속 숫자, 주요 공급사, 해석 상자 */

import { Fragment } from 'react';
import { cn } from '@/lib/utils';
import { DEMAND_TEXT } from '@/lib/demand-view';
import { stanceText, weightDots } from '@/lib/demand-report-view';
import type { DemandEvidenceWeight, DemandInterpretation, DemandRich, DemandStanceId, DemandVendors } from '@/types/demand-report';
import { JumpButton } from './JumpButton';

/** 근거의 무게 — 점 3개(켜진 개수가 단계), 문장, "근거 보기". 색이 아니라 점 개수와 글자로 읽힌다 */
export function EvidenceWeightLine({ weight, label, className }: { weight: DemandEvidenceWeight; label?: string; className?: string }) {
  const dots = weightDots(weight.level);
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-600', className)} data-testid="demand-weight" data-level={weight.level}>
      <span className="inline-flex items-start gap-1.5">
        <span aria-hidden className="mt-[5px] inline-flex flex-none gap-[2px]">
          {dots.map((on, i) => (
            <i key={i} className={cn('block h-[7px] w-[7px] rounded-full border border-ink-700', on && 'bg-ink-700')} />
          ))}
        </span>
        {weight.sentence}
      </span>
      {weight.jump && (
        <JumpButton jump={weight.jump} label={label ?? weight.jump.label} className="text-ink-700">
          {DEMAND_TEXT.weightBasis}
        </JumpButton>
      )}
    </div>
  );
}

/** 경쟁 상황 표시 — 선점 가능(채움)과 경쟁사 대응(테두리)만. 문구는 분류 체계의 두 라벨에서 가져온다 */
export function StanceBadge({ stance, className }: { stance: DemandStanceId; className?: string }) {
  const lead = stance === 'lead';
  return (
    <span
      data-stance={stance}
      className={cn(
        'inline-block w-fit whitespace-nowrap rounded-[4px] border border-ink-900 px-[9px] py-px text-[12px] font-medium',
        lead ? 'bg-ink-900 text-[#fff]' : 'bg-transparent text-ink-900',
        className
      )}
    >
      {lead ? `▲ ${stanceText(stance)}` : stanceText(stance)}
    </span>
  );
}

/** 문장 안에 클릭 숫자가 끼는 글 */
export function RichText({ parts }: { parts: DemandRich }) {
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>{'jump' in p ? <JumpButton jump={p.jump} /> : p.text}</Fragment>
      ))}
    </>
  );
}

/** 주요 공급사 — 이름 옆 숫자를 누르면 그 공급사의 사례만 목록에 나온다 */
export function VendorsLine({ vendors }: { vendors: DemandVendors }) {
  if (vendors.items.length === 0) return null;
  return (
    <div className="mt-3.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-[13px] text-ink-700" data-testid="demand-vendors">
      <span className="mr-0.5 font-mono text-[11.5px] text-ink-600">{vendors.label}</span>
      {vendors.items.map((v, i) => (
        <Fragment key={v.name}>
          {i > 0 && (
            <span aria-hidden className="mx-1.5 text-ink-400">
              ·
            </span>
          )}
          <span>
            {v.name} <JumpButton jump={v.jump} label={v.name} />
          </span>
        </Fragment>
      ))}
    </div>
  );
}

/** 해석 상자 — 사실과 구분되도록 점선 테두리. 발행 전에는 자리만 보인다 */
export function InterpretationBox({ interpretation }: { interpretation: DemandInterpretation }) {
  const published = interpretation.state === 'published';
  return (
    <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-0.5 rounded-[8px] border border-dashed border-ink-500 px-3 py-[9px] text-[13.5px] text-ink-700" data-testid="demand-interpretation" data-state={interpretation.state}>
      <b className="whitespace-nowrap font-mono text-[11.5px] font-medium text-ink-600">{DEMAND_TEXT.interpretation}</b>
      <span className={published ? '' : 'text-ink-600'}>{published ? interpretation.text : interpretation.notice}</span>
      {published && <small className="col-start-2 text-[12px] text-ink-600">{interpretation.notice}</small>}
    </div>
  );
}
