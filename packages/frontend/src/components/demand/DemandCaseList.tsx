'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, Play, Search, X } from 'lucide-react';
import {
  DEMAND_TEXT,
  FORM_FACTOR_OPTIONS,
  INDUSTRY_OPTIONS,
  REGION_OPTIONS,
  STAGE_OPTIONS,
  TASK_OPTIONS,
  caseChips,
  caseParties,
  evidenceGradeText,
  eventDateText,
  extraSourcesLabel,
  hasActiveFilters,
  listRangeSentence,
  pageSentence,
  safeExternalHref,
  safeThumbnailSrc,
  totalPages,
  unitsText,
  type DemandListFilters,
} from '@/lib/demand-view';
import type { DemandSignalListResponse, DemandSignalView } from '@/types/demand';
import { DemandSection, ExternalAnchor, LabeledSelect, StageBadge } from './DemandShared';

/**
 * 사례 목록 — 조건(폼팩터·산업·작업·단계·지역·이름 검색)과 쪽 넘김, 사례 카드.
 * 흐름의 "근거 사례 보기"로 들어오면(evidenceNotice) 조건 대신 그 사례들만 보여 주고, 전체 목록으로 돌아가는 버튼을 둔다.
 */
export function DemandCaseList({
  filters,
  onFiltersChange,
  onClear,
  evidenceNotice,
  onExitEvidence,
  data,
  isLoading,
  isFetching,
  error,
  page,
  onPageChange,
}: {
  filters: DemandListFilters;
  onFiltersChange: (next: DemandListFilters) => void;
  onClear: () => void;
  evidenceNotice: string | null;
  onExitEvidence: () => void;
  data: DemandSignalListResponse | undefined;
  isLoading: boolean;
  isFetching: boolean;
  error: Error | null;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const [search, setSearch] = useState(filters.q);
  // 늦게 반영되는 검색어가 그사이 바뀐 다른 조건을 덮어쓰지 않도록 최신 조건을 따로 들고 있는다
  const latest = useRef({ filters, onFiltersChange });
  latest.current = { filters, onFiltersChange };
  // 바깥에서 조건이 지워지면 입력란도 맞춘다
  useEffect(() => setSearch(filters.q), [filters.q]);
  // 입력을 멈춘 뒤 0.4초가 지나면 검색어를 조건에 반영한다
  useEffect(() => {
    if (search === latest.current.filters.q) return;
    const id = setTimeout(() => latest.current.onFiltersChange({ ...latest.current.filters, q: search }), 400);
    return () => clearTimeout(id);
  }, [search]);

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const limit = data?.limit ?? 12;
  const pages = totalPages(total, limit);
  const set = <K extends keyof DemandListFilters>(key: K, value: DemandListFilters[K]) => onFiltersChange({ ...filters, [key]: value });

  return (
    <DemandSection id="demand-cases" title={DEMAND_TEXT.listTitle} intro={DEMAND_TEXT.listIntro}>
      {evidenceNotice ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-ink-300 bg-white px-4 py-3 text-[13px] leading-[1.6] text-ink-800" data-testid="demand-evidence-notice">
          <span className="min-w-0">{evidenceNotice}</span>
          <button type="button" onClick={onExitEvidence} className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-ink-200 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50">
            <X className="h-3.5 w-3.5" aria-hidden />
            전체 목록으로
          </button>
        </div>
      ) : (
        <div className="rounded-[10px] border border-ink-200 bg-white p-4">
          <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            <LabeledSelect label="폼팩터" value={filters.formFactor} options={FORM_FACTOR_OPTIONS} onChange={(v) => set('formFactor', v)} />
            <LabeledSelect label="산업" value={filters.industry} options={INDUSTRY_OPTIONS} onChange={(v) => set('industry', v)} />
            <LabeledSelect label="작업" value={filters.task} options={TASK_OPTIONS} onChange={(v) => set('task', v)} />
            <LabeledSelect label="단계" value={filters.signalType} options={STAGE_OPTIONS} onChange={(v) => set('signalType', v)} />
            <LabeledSelect label="지역" value={filters.region} options={REGION_OPTIONS} onChange={(v) => set('region', v)} />
            <label className="flex min-w-0 flex-col gap-1 text-[11.5px] font-semibold text-ink-600">
              {DEMAND_TEXT.listSearchLabel}
              <span className="relative block">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
                <input
                  type="search"
                  value={search}
                  maxLength={100}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={DEMAND_TEXT.listSearchPlaceholder}
                  className="h-9 w-full min-w-0 rounded-[8px] border border-ink-200 bg-white pl-8 pr-2 text-[13px] font-normal text-ink-900 placeholder:text-ink-400 focus:border-ink-500 focus:outline-none"
                />
              </span>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-500">
            <span>{DEMAND_TEXT.listSearchHelp} 조건을 여러 개 고르면 모두 맞는 사례만 남습니다.</span>
            {hasActiveFilters(filters) && (
              <button type="button" onClick={onClear} className="inline-flex items-center gap-1 rounded-[8px] border border-ink-200 bg-white px-2.5 py-1.5 font-semibold text-ink-800 hover:bg-ink-50">
                <X className="h-3.5 w-3.5" aria-hidden />
                {DEMAND_TEXT.listClear}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-700" aria-live="polite">
        {isLoading ? (
          <span className="inline-flex items-center gap-2 text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {DEMAND_TEXT.listLoading}
          </span>
        ) : error ? (
          <span className="text-neg">
            {DEMAND_TEXT.listError} ({error.message})
          </span>
        ) : (
          <span data-testid="demand-list-range">{listRangeSentence(total, data?.page ?? page, limit, items.length)}</span>
        )}
      </div>

      {!isLoading && !error && items.length === 0 && (
        <p className="mt-3 rounded-[10px] border border-dashed border-ink-300 bg-white px-4 py-6 text-[13.5px] leading-[1.7] text-ink-600" data-testid="demand-list-empty">
          {DEMAND_TEXT.listEmpty}
        </p>
      )}

      <ul className={`m-0 mt-3 grid list-none grid-cols-1 gap-3 p-0 2xl:grid-cols-2 ${isFetching && !isLoading ? 'opacity-60' : ''}`}>
        {items.map((s) => (
          <li key={s.id} className="min-w-0">
            <CaseCard s={s} />
          </li>
        ))}
      </ul>

      {pages > 1 && (
        <nav className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[13px] text-ink-700" aria-label="사례 목록 쪽 넘김">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page <= 1}
            className="inline-flex items-center gap-1 rounded-[8px] border border-ink-200 bg-white px-3 py-1.5 font-semibold text-ink-800 hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
            이전
          </button>
          <span className="tabular-nums">{pageSentence(page, pages)}</span>
          <button
            type="button"
            onClick={() => onPageChange(Math.min(pages, page + 1))}
            disabled={page >= pages}
            className="inline-flex items-center gap-1 rounded-[8px] border border-ink-200 bg-white px-3 py-1.5 font-semibold text-ink-800 hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            다음
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </nav>
      )}
    </DemandSection>
  );
}

/** 영상 썸네일 — i.ytimg.com 주소만, 늦게 불러오고(lazy) 참조 주소를 보내지 않는다. 불러오지 못하면 재생 아이콘 자리 */
function CaseThumb({ src, href, title }: { src: string; href: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const inner =
    src && !failed ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailed(true)} />
    ) : (
      <span className="flex h-full w-full items-center justify-center text-ink-400" data-testid="demand-thumb-placeholder">
        <Play className="h-6 w-6" aria-hidden />
      </span>
    );
  const box = 'relative block aspect-video w-full overflow-hidden rounded-[8px] border border-ink-200 bg-ink-100';
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={box} aria-label={`${title} (영상 원문, 새 탭)`}>
      {inner}
      <span className="absolute bottom-1 left-1 inline-flex items-center gap-1 rounded-[4px] bg-ink-900/80 px-1.5 py-0.5 text-[10.5px] font-semibold text-white">
        <Play className="h-3 w-3" aria-hidden />
        {DEMAND_TEXT.listVideoLabel}
      </span>
    </a>
  ) : (
    <div className={box}>{inner}</div>
  );
}

function CaseCard({ s }: { s: DemandSignalView }) {
  const href = safeExternalHref(s.sourceUrl);
  const thumb = s.sourceIsVideo ? safeThumbnailSrc(s.thumbnailUrl) : '';
  const units = unitsText(s.units, s.unitsKind);
  const parties = caseParties(s);
  const extras = (s.extraSources ?? []).map((e) => ({ ...e, href: safeExternalHref(e.url) })).filter((e) => e.href);
  return (
    <article className="flex h-full min-w-0 flex-col gap-3 rounded-[10px] border border-ink-200 bg-white p-4 sm:flex-row" data-testid="demand-case">
      {s.sourceIsVideo && (
        <div className="w-full max-w-[260px] shrink-0 sm:w-[184px]">
          <CaseThumb src={thumb} href={href} title={s.sourceTitle} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <StageBadge type={s.signalType} />
          <span className="text-[12px] tabular-nums text-ink-600" title={s.eventDateBasis === 'published' ? DEMAND_TEXT.listPublishedBasisHelp : undefined}>
            {eventDateText(s)}
          </span>
        </div>
        <p className="mt-2 text-[14.5px] font-semibold leading-[1.6] text-ink-900">{s.summaryKo}</p>

        {parties.length > 0 && (
          <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-ink-700">
            {parties.map((p) => (
              <div key={p.kind} className="flex min-w-0 gap-1">
                <dt className="shrink-0 text-ink-500">{p.kind}</dt>
                <dd className="m-0 min-w-0 break-words font-semibold">{p.name}</dd>
              </div>
            ))}
          </dl>
        )}

        <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0 text-[12px]">
          {caseChips(s).map((c) => (
            <li key={c.key} className="rounded-[6px] bg-ink-100 px-1.5 py-0.5 text-ink-800">
              <span className="text-ink-500">{c.kind} </span>
              {c.label}
            </li>
          ))}
          {units && <li className="rounded-[6px] bg-info-soft px-1.5 py-0.5 font-semibold text-info">{units}</li>}
          <li className="rounded-[6px] border border-ink-200 px-1.5 py-0.5 text-ink-700">{evidenceGradeText(s.evidenceGrade)}</li>
        </ul>

        <p className="mt-2.5 flex min-w-0 items-start gap-1.5 text-[12.5px] leading-[1.55] text-ink-700">
          <span className="shrink-0 text-ink-500">{DEMAND_TEXT.listSourceLabel}</span>
          {href ? (
            <ExternalAnchor href={href} className="min-w-0 break-words">
              {s.sourceTitle}
              <ExternalLink className="ml-1 inline h-3 w-3 align-[-1px]" aria-label="새 탭에서 열림" />
            </ExternalAnchor>
          ) : (
            <span className="min-w-0 break-words">{s.sourceTitle}</span>
          )}
        </p>

        {extras.length > 0 && (
          <details className="mt-1.5 text-[12.5px] text-ink-700">
            <summary className="cursor-pointer select-none font-semibold text-ink-700">{extraSourcesLabel(extras.length)}</summary>
            <ul className="m-0 mt-1 list-disc space-y-0.5 pl-5">
              {extras.map((e) => (
                <li key={e.href} className="break-words">
                  <ExternalAnchor href={e.href}>{e.title || e.href}</ExternalAnchor>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </article>
  );
}
