'use client';

import { cn } from '@/lib/utils';
import {
  DEMAND_TEXT,
  DIRECTION_GLYPH,
  caseCountLead,
  companiesSentence,
  disclosedUnitsSentence,
  formatCount,
  rankedGroups,
  sortFormFactorCards,
} from '@/lib/demand-view';
import { DIRECTION_LABEL_KO, FORM_FACTORS, MATURITY_LABEL_KO, type FormFactorId } from '@/types/demand-taxonomy';
import type { DemandFormFactorSummary, DemandMonths } from '@/types/demand';
import { DemandSection, StageBar } from './DemandShared';

/**
 * 폼팩터 카드 8종 — 사례 많은 순, 0건은 뒤로.
 * 카드를 누르면 그 폼팩터가 선택되어 아래 그래프·표·사례 목록이 그 폼팩터의 사례만 보여 준다(다시 누르면 해제).
 */
export function DemandFormFactorCards({
  formFactors,
  months,
  selected,
  onSelect,
}: {
  formFactors: readonly DemandFormFactorSummary[];
  months: DemandMonths;
  selected: FormFactorId | null;
  onSelect: (id: FormFactorId | null) => void;
}) {
  const sorted = sortFormFactorCards(formFactors);
  const withCases = sorted.filter((f) => f.signals > 0);
  const withoutCases = sorted.filter((f) => f.signals <= 0);
  return (
    <DemandSection id="demand-cards" title={DEMAND_TEXT.cardsTitle} intro={DEMAND_TEXT.cardsIntro}>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        {withCases.map((ff) => (
          <FormFactorCard key={ff.id} ff={ff} months={months} selected={selected === ff.id} onToggle={() => onSelect(selected === ff.id ? null : ff.id)} />
        ))}
      </div>
      {withoutCases.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {withoutCases.map((ff) => (
            <div key={ff.id} className="min-w-0 rounded-[10px] border border-dashed border-ink-300 bg-white/60 px-4 py-3" data-testid="demand-card-empty">
              <h3 className="text-[14px] font-bold text-ink-700">{FORM_FACTORS[ff.id].labelKo}</h3>
              <p className="mt-0.5 text-[12.5px] leading-[1.6] text-ink-500">{FORM_FACTORS[ff.id].definitionKo}</p>
              <p className="mt-2 text-[12.5px] font-semibold text-ink-600">{DEMAND_TEXT.cardEmpty}</p>
            </div>
          ))}
        </div>
      )}
    </DemandSection>
  );
}

function FormFactorCard({ ff, months, selected, onToggle }: { ff: DemandFormFactorSummary; months: DemandMonths; selected: boolean; onToggle: () => void }) {
  const def = FORM_FACTORS[ff.id];
  const groups = rankedGroups(ff);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      data-testid="demand-card"
      className={cn(
        'flex min-w-0 cursor-pointer flex-col gap-3.5 rounded-[10px] border bg-white p-4 text-left transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-ink-500 sm:p-5',
        selected ? 'border-brand shadow-report-lg ring-1 ring-brand' : 'border-ink-200 hover:shadow-report-lg'
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="text-[16px] font-bold text-ink-900">{def.labelKo}</h3>
          {selected && <span className="rounded-[6px] bg-brand px-1.5 py-0.5 text-[11px] font-semibold text-white">선택됨</span>}
        </div>
        <p className="mt-0.5 text-[12.5px] leading-[1.6] text-ink-600">{def.definitionKo}</p>
      </div>

      <p className="text-[13px] text-ink-700">
        {caseCountLead(months)} <strong className="text-[22px] font-bold leading-none text-ink-900">{formatCount(ff.signals)}</strong>
        <span className="ml-0.5 font-semibold text-ink-900">건</span>
      </p>

      <div className="min-w-0">
        <div className="text-[12px] font-bold text-ink-900">{DEMAND_TEXT.cardStageLabel}</div>
        <p className="mb-2 mt-0.5 text-[12px] leading-[1.55] text-ink-500">{DEMAND_TEXT.cardStageHelp}</p>
        <StageBar byType={ff.byType} />
      </div>

      <div className="grid grid-cols-1 gap-3 border-t border-ink-100 pt-3 sm:grid-cols-2">
        <div className="min-w-0">
          <div className="text-[12px] font-bold text-ink-900">
            {DEMAND_TEXT.cardMaturityLabel} · <span className="font-semibold text-ink-800">{MATURITY_LABEL_KO[ff.maturity.level]}</span>
          </div>
          <p className="mt-0.5 text-[12.5px] leading-[1.6] text-ink-600">{ff.maturity.explainKo}</p>
        </div>
        <div className="min-w-0">
          <div className="text-[12px] font-bold text-ink-900">
            {DEMAND_TEXT.cardDirectionLabel} ·{' '}
            <span className="font-semibold text-ink-800">
              {DIRECTION_GLYPH[ff.direction.label] && <span aria-hidden>{DIRECTION_GLYPH[ff.direction.label]} </span>}
              {DIRECTION_LABEL_KO[ff.direction.label]}
            </span>
          </div>
          <p className="mt-0.5 text-[12.5px] leading-[1.6] text-ink-600">{ff.direction.explainKo}</p>
        </div>
      </div>

      <div className="border-t border-ink-100 pt-3 text-[12.5px] leading-[1.6] text-ink-700">
        <p className="font-semibold text-ink-900">{companiesSentence(ff.customers, ff.vendors)}</p>
        <p className="text-ink-500">{DEMAND_TEXT.cardCompaniesHelp}</p>
        {ff.disclosedUnits > 0 && <p className="mt-1.5">{disclosedUnitsSentence(ff.disclosedUnits)}</p>}
      </div>

      {groups.length > 0 && (
        <div className="border-t border-ink-100 pt-3 text-[12.5px] leading-[1.55]">
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
            {groups.map((g) => (
              <div key={g.key} className="min-w-0" title={g.help}>
                <dt className="font-bold text-ink-900">{g.label}</dt>
                <dd className="m-0 break-words text-ink-700">{g.items.map((it) => `${it.label} ${formatCount(it.count)}건`).join(', ')}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-ink-500">{DEMAND_TEXT.cardRankHelp}</p>
        </div>
      )}

      <p className="mt-auto text-[11.5px] text-ink-500">{selected ? DEMAND_TEXT.cardSelectedHint : DEMAND_TEXT.cardSelectHint}</p>
    </div>
  );
}
