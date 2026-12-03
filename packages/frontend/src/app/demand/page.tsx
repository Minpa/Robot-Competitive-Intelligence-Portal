'use client';

/**
 * 폼팩터별 수요 — 공개 자료에서 모은 수요 사례를 폼팩터·산업·작업·분기별로 보여 주는 화면.
 *
 * 구성(위→아래): 머리말(기간 선택·마지막 수집·기간 요약) → 집계 방법 안내 → 눈에 띄는 흐름 → 폼팩터 카드
 * → 분기별 추이 그래프 → 폼팩터 × 산업 표 → 사례 목록. 반영된 사례가 0건이면 빈 상태 화면을 보여 준다.
 * 폼팩터 선택은 사례 목록의 폼팩터 조건과 같은 값이며, 그래프와 표도 그 값을 따른다.
 */

import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw, X } from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { PageHeader } from '@/components/layout/PageHeader';
import { SegmentedToggle } from '@/components/share/timeline-shared';
import { formatKst } from '@/lib/argos-i-export-view';
import {
  DEMAND_DEFAULT_MONTHS,
  DEMAND_MONTH_OPTIONS,
  DEMAND_PAGE_SIZE,
  DEMAND_TEXT,
  EMPTY_LIST_FILTERS,
  buildMatrixView,
  buildQuarterChartRows,
  evidenceModeSentence,
  findingEvidenceIds,
  lastRunSentence,
  monthsLabel,
  periodSentence,
  selectionSentence,
  totalsStats,
  type DemandListFilters,
} from '@/lib/demand-view';
import type { FormFactorId, IndustryId } from '@/types/demand-taxonomy';
import type { DemandFinding, DemandMonths, DemandSignalQuery } from '@/types/demand';
import { DemandCaseList } from '@/components/demand/DemandCaseList';
import { DemandEmptyState } from '@/components/demand/DemandEmptyState';
import { DemandFindings } from '@/components/demand/DemandFindings';
import { DemandFormFactorCards } from '@/components/demand/DemandFormFactorCards';
import { DemandIndustryMatrix } from '@/components/demand/DemandIndustryMatrix';
import { DemandMethodBox } from '@/components/demand/DemandMethodBox';
import { DemandQuarterChart } from '@/components/demand/DemandQuarterChart';
import { useDemandOverview, useDemandSignals } from '@/components/demand/useDemand';

interface EvidenceMode {
  findingId: string;
  headline: string;
  ids: string[];
}

const MONTH_TOGGLE_OPTIONS = DEMAND_MONTH_OPTIONS.map((m) => ({ value: String(m), label: monthsLabel(m) }));

function scrollToCases() {
  if (typeof document === 'undefined') return;
  document.getElementById('demand-cases')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export default function DemandPage() {
  const [months, setMonths] = useState<DemandMonths>(DEMAND_DEFAULT_MONTHS);
  const [filters, setFilters] = useState<DemandListFilters>(EMPTY_LIST_FILTERS);
  const [evidence, setEvidence] = useState<EvidenceMode | null>(null);
  const [page, setPage] = useState(1);

  const overview = useDemandOverview(months);
  const o = overview.data;
  const selected = filters.formFactor;

  const listQuery: DemandSignalQuery = evidence ? { ids: evidence.ids, page, limit: DEMAND_PAGE_SIZE } : { ...filters, months, page, limit: DEMAND_PAGE_SIZE };
  const list = useDemandSignals(listQuery, Boolean(o) && !o?.empty);

  const chartRows = useMemo(() => (o ? buildQuarterChartRows(o, selected) : []), [o, selected]);
  const matrix = useMemo(() => (o ? buildMatrixView(o, selected) : { industries: [], rows: [], omitted: [] }), [o, selected]);
  const stats = useMemo(() => (o ? totalsStats(o) : []), [o]);

  const changeFilters = useCallback((next: DemandListFilters) => {
    setFilters(next);
    setEvidence(null);
    setPage(1);
  }, []);

  const selectFormFactor = (id: FormFactorId | null) => changeFilters({ ...filters, formFactor: id });

  const pickCell = (formFactor: FormFactorId, industry: IndustryId) => {
    changeFilters({ ...EMPTY_LIST_FILTERS, formFactor, industry });
    scrollToCases();
  };

  const showEvidence = (f: DemandFinding) => {
    setEvidence({ findingId: f.id, headline: f.headlineKo, ids: findingEvidenceIds(f) });
    setPage(1);
    scrollToCases();
  };

  const changeMonths = (v: string) => {
    setMonths(Number(v) as DemandMonths);
    setEvidence(null);
    setPage(1);
  };

  return (
    <AuthGuard>
      <div className="mx-auto min-w-0 max-w-[1480px]" data-testid="demand-page">
        {/* 영문 제목은 좁은 화면에서 한글 제목을 글자 중간에서 끊으므로 위쪽 꼬리표에 둔다 */}
        <PageHeader module={`PRODUCTION WATCH · ${DEMAND_TEXT.pageTitleEn}`} titleKo={DEMAND_TEXT.pageTitle} />

        <div className="-mt-3 space-y-10">
          {/* 1. 머리말 */}
          <header className="min-w-0">
            <div className="max-w-[820px] space-y-1.5 text-[14.5px] leading-[1.75] text-ink-700">
              {DEMAND_TEXT.intro.map((s) => (
                <p key={s}>{s}</p>
              ))}
            </div>

            <div className="mt-5 flex min-w-0 flex-col gap-3 rounded-[10px] border border-ink-200 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <SegmentedToggle label={DEMAND_TEXT.periodLabel} value={String(months)} options={MONTH_TOGGLE_OPTIONS} onChange={changeMonths} />
                {overview.isFetching && o && (
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                    다시 계산하는 중입니다.
                  </span>
                )}
              </div>
              <p className="text-[12.5px] leading-[1.65] text-ink-600">{DEMAND_TEXT.periodHelp}</p>
              {o && (
                <div className="space-y-1 border-t border-ink-100 pt-3 text-[12.5px] leading-[1.65] text-ink-600">
                  <p data-testid="demand-period">{periodSentence(o)}</p>
                  <p data-testid="demand-last-run">{lastRunSentence(o.lastRun)}</p>
                  <p>이 화면의 집계는 {formatKst(o.generatedAt)}(한국 시간)에 계산한 것입니다.</p>
                </div>
              )}
            </div>
          </header>

          {overview.isLoading && (
            <div className="flex items-center gap-2 rounded-[10px] border border-ink-200 bg-white px-4 py-8 text-[13.5px] text-ink-600" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              {DEMAND_TEXT.loading}
            </div>
          )}

          {overview.error && !o && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-neg bg-neg-soft px-4 py-4 text-[13.5px] text-ink-900" role="alert">
              <span className="flex min-w-0 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-neg" aria-hidden />
                <span className="min-w-0">
                  {DEMAND_TEXT.error} ({(overview.error as Error).message})
                </span>
              </span>
              <button type="button" onClick={() => overview.refetch()} className="inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-ink-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-ink-900 hover:bg-ink-50">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                {DEMAND_TEXT.retry}
              </button>
            </div>
          )}

          {o && o.empty && (
            <>
              {/* 8. 빈 상태 */}
              <DemandEmptyState />
              <DemandMethodBox defaultOpen={false} />
            </>
          )}

          {o && !o.empty && (
            <div className={`space-y-10 transition-opacity ${overview.isPlaceholderData ? 'opacity-60' : ''}`}>
              <section aria-labelledby="demand-totals-title" className="min-w-0">
                <h2 id="demand-totals-title" className="font-serif text-[19px] font-semibold tracking-tight text-ink-900">
                  {DEMAND_TEXT.totalsTitle}
                </h2>
                <p className="mt-1.5 max-w-[820px] text-[13.5px] leading-[1.7] text-ink-600">{DEMAND_TEXT.totalsIntro}</p>
                <dl className="mt-4 grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 xl:grid-cols-5">
                  {stats.map((s) => (
                    <div key={s.key} className="min-w-0 rounded-[10px] border border-ink-200 bg-white p-4" data-testid="demand-stat">
                      <dt className="text-[12.5px] font-bold text-ink-700">{s.label}</dt>
                      <dd className="m-0">
                        <span className="mt-1 block text-[28px] font-bold leading-tight text-ink-900">
                          {s.value}
                          <span className="ml-1 text-[14px] font-semibold text-ink-600">{s.unit}</span>
                        </span>
                        <span className="mt-1.5 block text-[12.5px] leading-[1.6] text-ink-600">{s.help}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
                {o.totals.signals === 0 && <p className="mt-3 text-[13.5px] leading-[1.7] text-ink-700">{DEMAND_TEXT.periodEmpty}</p>}
              </section>

              {/* 2. 집계 방법 안내 */}
              <DemandMethodBox />

              {/* 3. 눈에 띄는 흐름 */}
              <DemandFindings findings={o.findings} activeFindingId={evidence?.findingId ?? null} onShowEvidence={showEvidence} />

              {/* 4. 폼팩터 카드 */}
              <DemandFormFactorCards formFactors={o.formFactors} months={o.months} selected={selected} onSelect={selectFormFactor} />

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-ink-200 bg-ink-50 px-4 py-3 text-[13px] leading-[1.6] text-ink-800" aria-live="polite" data-testid="demand-selection">
                <span className="min-w-0">{selectionSentence(selected)}</span>
                {selected && (
                  <button type="button" onClick={() => selectFormFactor(null)} className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-ink-200 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-100">
                    <X className="h-3.5 w-3.5" aria-hidden />
                    선택 해제
                  </button>
                )}
              </div>

              {/* 5. 분기별 추이 그래프 */}
              <DemandQuarterChart rows={chartRows} formFactor={selected} months={o.months} />

              {/* 6. 폼팩터 × 산업 표 */}
              <DemandIndustryMatrix view={matrix} activeFormFactor={evidence ? null : filters.formFactor} activeIndustry={evidence ? null : filters.industry} onPick={pickCell} />

              {/* 7. 사례 목록 */}
              <DemandCaseList
                filters={filters}
                onFiltersChange={changeFilters}
                onClear={() => changeFilters(EMPTY_LIST_FILTERS)}
                evidenceNotice={evidence ? evidenceModeSentence(evidence.headline, evidence.ids.length) : null}
                onExitEvidence={() => {
                  setEvidence(null);
                  setPage(1);
                }}
                data={list.data}
                isLoading={list.isLoading}
                isFetching={list.isFetching}
                error={list.error as Error | null}
                page={page}
                onPageChange={(p) => {
                  setPage(p);
                  scrollToCases();
                }}
              />

              <p className="border-t border-ink-200 pt-4 text-[12.5px] leading-[1.7] text-ink-500">{DEMAND_TEXT.limitsNote}</p>
            </div>
          )}
        </div>
      </div>
    </AuthGuard>
  );
}
