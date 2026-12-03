'use client';

import { ArrowDown } from 'lucide-react';
import { DEMAND_TEXT, findingEvidenceButton, findingEvidenceIds, findingKindLabel, findingScopeLabel } from '@/lib/demand-view';
import type { DemandFinding } from '@/types/demand';
import { DemandSection } from './DemandShared';

/**
 * 눈에 띄는 흐름 — 번호 붙인 문장 목록.
 * 항목 하나 = 머리 문장(굵게) + 무엇을 세어 나온 결과인지 적은 설명 문장 + "근거 사례 보기"(아래 사례 목록을 그 사례들로 좁힌다).
 */
export function DemandFindings({
  findings,
  activeFindingId,
  onShowEvidence,
}: {
  findings: readonly DemandFinding[];
  activeFindingId: string | null;
  onShowEvidence: (finding: DemandFinding) => void;
}) {
  return (
    <DemandSection id="demand-findings" title={DEMAND_TEXT.findingsTitle} intro={DEMAND_TEXT.findingsIntro}>
      {findings.length === 0 ? (
        <p className="rounded-[10px] border border-dashed border-ink-300 bg-white px-4 py-5 text-[13.5px] leading-[1.7] text-ink-600" data-testid="demand-findings-empty">
          {DEMAND_TEXT.findingsEmpty}
        </p>
      ) : (
        <ol className="m-0 list-none divide-y divide-ink-100 rounded-[10px] border border-ink-200 bg-white p-0">
          {findings.map((f, i) => {
            const ids = findingEvidenceIds(f);
            const active = activeFindingId === f.id;
            return (
              <li key={f.id} className="flex min-w-0 gap-3 px-4 py-3.5 sm:px-5">
                <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-100 text-[12px] font-bold tabular-nums text-ink-700">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-bold leading-[1.55] text-ink-900">{f.headlineKo}</p>
                  <p className="mt-1 text-[13px] leading-[1.7] text-ink-700">{f.explainKo}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-ink-500">
                    <span className="rounded-[6px] bg-ink-100 px-1.5 py-0.5 font-semibold text-ink-700">{findingKindLabel(f.kind)}</span>
                    <span>{findingScopeLabel(f)}</span>
                    {ids.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onShowEvidence(f)}
                        aria-pressed={active}
                        className={`inline-flex items-center gap-1 rounded-[8px] border px-2.5 py-1 font-semibold transition-colors ${active ? 'border-brand bg-brand text-white' : 'border-ink-200 bg-white text-ink-800 hover:bg-ink-50'}`}
                      >
                        {findingEvidenceButton(f)}
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </DemandSection>
  );
}
