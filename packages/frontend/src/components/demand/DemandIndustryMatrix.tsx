'use client';

import { cn } from '@/lib/utils';
import { DEMAND_TEXT, MATRIX_HUE, formatCount, matrixOmittedSentence, type MatrixView } from '@/lib/demand-view';
import type { FormFactorId, IndustryId } from '@/types/demand-taxonomy';
import { DemandSection } from './DemandShared';

/** '#1F4A7A' + 0..1 → 'rgba(31, 74, 122, a)' — 표 칸 바탕(건수가 많을수록 짙게, 글자가 읽히도록 옅은 범위만 쓴다) */
function tint(hex: string, intensity: number): string {
  const n = parseInt(hex.slice(1), 16);
  const alpha = 0.06 + 0.2 * Math.max(0, Math.min(1, intensity));
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha.toFixed(3)})`;
}

/**
 * 폼팩터 × 산업 표 — 행은 폼팩터, 열은 사례가 있는 산업(건수 순).
 * 칸에는 사례 건수와 "실증 n · 현장 n"을 적고, 칸을 누르면 아래 사례 목록이 그 조합으로 좁혀진다.
 * 넓은 표는 이 상자 안에서만 좌우로 움직인다.
 */
export function DemandIndustryMatrix({
  view,
  activeFormFactor,
  activeIndustry,
  onPick,
}: {
  view: MatrixView;
  activeFormFactor: FormFactorId | null;
  activeIndustry: IndustryId | null;
  onPick: (formFactor: FormFactorId, industry: IndustryId) => void;
}) {
  const omitted = matrixOmittedSentence(view.omitted);
  return (
    <DemandSection id="demand-matrix" title={DEMAND_TEXT.matrixTitle} intro={DEMAND_TEXT.matrixIntro}>
      <div className="min-w-0 rounded-[10px] border border-ink-200 bg-white p-4 sm:p-5">
        <p className="text-[13px] leading-[1.7] text-ink-700">{DEMAND_TEXT.matrixHowTo}</p>
        {view.rows.length === 0 ? (
          <p className="mt-4 rounded-[8px] border border-dashed border-ink-300 px-4 py-6 text-center text-[13px] text-ink-600">{DEMAND_TEXT.matrixEmpty}</p>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto" data-testid="demand-matrix-scroll">
              <table className="border-separate border-spacing-1 text-[12.5px]">
                <thead>
                  <tr>
                    <th scope="col" className="sticky left-0 z-10 min-w-[132px] bg-white px-2 py-1.5 text-left text-[11.5px] font-semibold text-ink-500">
                      폼팩터 ＼ 산업
                    </th>
                    {view.industries.map((ind) => (
                      <th key={ind.id} scope="col" className="min-w-[96px] px-2 py-1.5 text-center align-bottom">
                        <span className="block font-bold text-ink-900">{ind.label}</span>
                        <span className="block text-[11px] font-normal text-ink-500">모두 {formatCount(ind.total)}건</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.rows.map((row) => (
                    <tr key={row.formFactor}>
                      <th scope="row" className="sticky left-0 z-10 bg-white px-2 py-1.5 text-left align-middle">
                        <span className="block font-bold text-ink-900">{row.label}</span>
                        <span className="block text-[11px] font-normal text-ink-500">모두 {formatCount(row.total)}건</span>
                      </th>
                      {row.cells.map((cell, i) => {
                        const ind = view.industries[i]!;
                        if (!cell) {
                          return (
                            <td key={ind.id} className="rounded-[6px] bg-ink-50 px-2 py-1.5 text-center text-ink-300" aria-label={`${row.label}, ${ind.label}: 사례 없음`}>
                              –
                            </td>
                          );
                        }
                        const active = activeFormFactor === cell.formFactor && activeIndustry === cell.industry;
                        return (
                          <td key={ind.id} className="p-0">
                            <button
                              type="button"
                              onClick={() => onPick(cell.formFactor, cell.industry)}
                              aria-pressed={active}
                              aria-label={cell.explain}
                              title={cell.explain}
                              className={cn(
                                'block w-full rounded-[6px] px-2 py-1.5 text-center transition-shadow hover:shadow-report-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ink-500',
                                active && 'ring-2 ring-brand'
                              )}
                              style={{ backgroundColor: tint(MATRIX_HUE, cell.intensity) }}
                            >
                              <span className="block text-[15px] font-bold leading-tight text-ink-900">
                                {formatCount(cell.count)}
                                <span className="text-[11.5px] font-semibold">건</span>
                              </span>
                              <span className="block whitespace-nowrap text-[11px] text-ink-700">
                                실증 {formatCount(cell.pilot)} · 현장 {formatCount(cell.field)}
                              </span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[12px] leading-[1.6] text-ink-500">
              {DEMAND_TEXT.matrixScrollHint} 산업 이름과 폼팩터 이름 아래의 &ldquo;모두 n건&rdquo;은 그 열과 그 행의 사례를 더한 수입니다.
              {omitted ? ` ${omitted}` : ''}
            </p>
          </>
        )}
      </div>
    </DemandSection>
  );
}
