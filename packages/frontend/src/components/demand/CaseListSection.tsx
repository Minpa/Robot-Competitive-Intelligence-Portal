'use client';

import { Loader2 } from 'lucide-react';
import { DEMAND_TEXT, listAllSentence, listFilterSentence, moreLabel, rowFromSignal } from '@/lib/demand-view';
import { LIST_SECTION_ID, titleIdOf } from '@/lib/demand-report-view';
import { CaseRow } from './CaseRow';
import { useReportNav } from './ReportNav';
import { SectionTitle } from './ReportSection';

/**
 * 사례 목록 — 위의 숫자를 누르면 이곳이 그 숫자에 해당하는 사례만 보여 준다. 조건을 직접 고르는 입력칸은 없다.
 * "전체 보기"는 조건을 풀고, "↑ 보던 곳으로"는 눌렀던 숫자 자리로 돌아가며, "더 보기 +n"은 다음 사례를 이어 붙인다.
 */
export function CaseListSection() {
  const nav = useReportNav();
  const list = nav.list;
  const total = list?.total ?? 0;
  const filtered = nav.active !== null;
  return (
    <section id={LIST_SECTION_ID} data-testid={LIST_SECTION_ID} aria-labelledby={titleIdOf(LIST_SECTION_ID)} className="min-w-0 scroll-mt-4 border-t border-ink-200 pt-7">
      <SectionTitle id={LIST_SECTION_ID}>{DEMAND_TEXT.listTitle}</SectionTitle>
      <div
        id={`${LIST_SECTION_ID}-filterbar`}
        className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-[8px] bg-ink-50 px-3 py-2 text-[13.5px] text-ink-800"
        aria-live="polite"
        data-testid="demand-filterbar"
      >
        {list && !list.hasData ? (
          <span className="text-ink-600">{list.isLoading ? DEMAND_TEXT.listLoading : ''}</span>
        ) : filtered && nav.active ? (
          <>
            <span data-testid="demand-filter-sentence">{listFilterSentence(nav.active.label, total)}</span>
            <button type="button" onClick={nav.clearFilter} className="text-[13px] text-info hover:underline" data-testid="demand-reset">
              {DEMAND_TEXT.listReset}
            </button>
          </>
        ) : (
          <span data-testid="demand-filter-sentence">{listAllSentence(total)}</span>
        )}
        {nav.hasOrigin && (
          <button type="button" onClick={nav.goBack} className="text-[13px] text-info hover:underline" data-testid="demand-back">
            {DEMAND_TEXT.listBack}
          </button>
        )}
      </div>

      {list?.error && !list.hasData && (
        <p className="mt-3 text-[13px] text-neg" role="alert">
          {DEMAND_TEXT.listError} ({(list.error as Error).message})
        </p>
      )}
      {list && list.hasData && list.items.length === 0 && (
        <p className="mt-3 rounded-[10px] border border-dashed border-ink-300 bg-white px-4 py-5 text-[13.5px] leading-[1.7] text-ink-600" data-testid="demand-list-empty">
          {DEMAND_TEXT.listEmpty}
        </p>
      )}
      {list && list.items.length > 0 && (
        <ul className={`m-0 mt-2.5 grid list-none p-0 ${list.isFetching && !list.isFetchingMore ? 'opacity-60' : ''}`} data-testid="demand-list-rows">
          {list.items.map((s) => (
            <CaseRow key={s.id} row={rowFromSignal(s)} />
          ))}
        </ul>
      )}
      {list && list.hasMore && (
        <div className="mt-3">
          <button
            type="button"
            onClick={list.loadMore}
            disabled={list.isFetchingMore}
            className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-[3px] text-[12.5px] text-ink-700 hover:border-ink-400 disabled:opacity-60"
            data-testid="demand-more"
          >
            {list.isFetchingMore && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
            {moreLabel(list.remaining)}
          </button>
        </div>
      )}
    </section>
  );
}
