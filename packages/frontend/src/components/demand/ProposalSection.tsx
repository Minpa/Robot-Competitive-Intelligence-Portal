'use client';

import { DEMAND_TEXT } from '@/lib/demand-view';
import { PROPOSALS_SECTION_ID, titleIdOf } from '@/lib/demand-report-view';
import type { DemandProposalCard, DemandProposalColumn, DemandProposals } from '@/types/demand-report';
import { SectionTitle } from './ReportSection';
import { EvidenceWeightLine, StanceBadge } from './ReportParts';
import { useReportNav } from './ReportNav';

/** 사양 카드의 항목 칩 — 마지막은 "추정" 점선 칩 */
export function SpecChips({ chips }: { chips: DemandProposalCard['chips'] }) {
  if (chips.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-[5px] p-0" data-testid="demand-spec-chips">
      {chips.map((c) => (
        <li key={c.label} className={c.estimate ? 'rounded-[4px] border border-dashed border-ink-500 px-[7px] text-[12px] text-ink-600' : 'rounded-[4px] bg-ink-50 px-[7px] text-[12px] tabular-nums text-ink-700'}>
          {c.label}
        </li>
      ))}
    </ul>
  );
}

function ProposalCard({ card }: { card: DemandProposalCard }) {
  const nav = useReportNav();
  // 기술 칸은 발행 전에 문장이 없다 — 규칙이 정한 주제명과 사실 한 줄만 보인다
  const headline = card.text ?? card.topicLabel ?? '';
  const detail = card.why ?? card.factLine ?? '';
  return (
    <li className="grid min-w-0 content-start gap-[7px] rounded-[10px] border border-ink-200 px-[13px] py-3" data-testid="demand-proposal-card" data-category={card.category} data-source={card.textSource}>
      <StanceBadge stance={card.stance} />
      <b className="text-[14.5px] font-bold leading-[1.5] text-ink-900">{headline}</b>
      {detail && <p className="m-0 text-[13px] leading-[1.55] text-ink-600">{detail}</p>}
      <SpecChips chips={card.chips} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <EvidenceWeightLine weight={card.weight} label={headline} />
        {card.sheetId && (
          <button type="button" data-sheet-go={card.sheetId} onClick={() => nav.showSheet(card.sheetId as string)} className="cursor-pointer text-[13px] text-info hover:underline">
            {DEMAND_TEXT.specMore}
          </button>
        )}
      </div>
    </li>
  );
}

function Column({ column }: { column: DemandProposalColumn }) {
  return (
    <div className="grid min-w-0 content-start gap-2.5" data-testid="demand-proposal-column" data-category={column.category}>
      <h4 className="m-0 border-b-2 border-ink-900 pb-1.5 font-mono text-[11.5px] font-medium tracking-[0.06em] text-ink-600">{column.title}</h4>
      {column.notice && (
        <p className="m-0 rounded-[8px] border border-dashed border-ink-400 px-2.5 py-1.5 text-[12.5px] leading-[1.55] text-ink-600" data-testid="demand-proposal-notice">
          {column.notice}
        </p>
      )}
      {column.cards.length > 0 ? (
        <ul className="m-0 grid list-none gap-2.5 p-0">
          {column.cards.map((c) => (
            <ProposalCard key={c.id} card={c} />
          ))}
        </ul>
      ) : (
        column.emptyText && <p className="m-0 rounded-[10px] border border-dashed border-ink-300 px-3 py-3 text-[13px] leading-[1.6] text-ink-600">{column.emptyText}</p>
      )}
    </div>
  );
}

/** 검토 제안 — 산업, 기술, 액추에이터 사양 3칸(좁은 화면에서는 1열). 카드마다 경쟁 상황 표시와 근거의 무게가 붙는다 */
export function ProposalSection({ proposals }: { proposals: DemandProposals }) {
  return (
    <section id={PROPOSALS_SECTION_ID} data-testid={PROPOSALS_SECTION_ID} aria-labelledby={titleIdOf(PROPOSALS_SECTION_ID)} className="min-w-0 scroll-mt-4">
      <SectionTitle id={PROPOSALS_SECTION_ID} info={proposals.info}>
        {proposals.title}
      </SectionTitle>
      <p className="mt-1 max-w-[70ch] text-[13px] leading-[1.6] text-ink-600">{proposals.sub}</p>
      <div className="mt-3.5 grid grid-cols-1 gap-3.5 min-[761px]:grid-cols-3">
        {proposals.columns.map((c) => (
          <Column key={c.category} column={c} />
        ))}
      </div>
    </section>
  );
}
