'use client';

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { DEMAND_LIST_FIRST, DEMAND_LIST_STEP, buildSignalQueryParams } from '@/lib/demand-view';
import type { DemandFilter, DemandMonths, DemandReport } from '@/types/demand-report';
import type { DemandSignalView } from '@/types/demand';

export const DEMAND_REPORT_KEY = ['demand', 'report'] as const;
export const DEMAND_SIGNALS_KEY = ['demand', 'signals'] as const;

/** 폼팩터별 수요 리포트 — 기간을 바꾸는 동안에는 앞선 결과를 그대로 두고 흐리게 보여 준다 */
export function useDemandReport(months: DemandMonths) {
  return useQuery<DemandReport>({
    queryKey: [...DEMAND_REPORT_KEY, months],
    queryFn: () => api.getDemandReport(months),
    placeholderData: keepPreviousData,
    retry: 1,
  });
}

/** 한 번에 가져오는 쪽 수 — 첫 번에는 한 쪽(6건), 이후 "더 보기"마다 두 쪽(12건) */
interface PageParam {
  page: number;
  pages: number;
}

/** 쪽 크기는 첫 쪽 건수(6)로 고정한다. 쪽 번호와 쪽 크기를 섞으면 건너뛰는 사례가 생기므로 12건은 6건짜리 두 쪽으로 받는다 */
const PAGE_SIZE = DEMAND_LIST_FIRST;
const PAGES_PER_STEP = DEMAND_LIST_STEP / DEMAND_LIST_FIRST;

export interface DemandCaseListPage {
  items: DemandSignalView[];
  total: number;
  loadedPages: number;
}

/**
 * 사례 목록 — 필터는 숫자와 함께 서버가 준 DemandFilter 그대로. 필터 없이 부르면 전체 사례를 최근 순으로 읽는다.
 * "더 보기"는 다음 12건을 이어 붙인다.
 */
export function useDemandCaseList(months: DemandMonths, filter: DemandFilter | null, enabled = true) {
  const key = buildSignalQueryParams({ filter, months, page: 1, limit: PAGE_SIZE });
  const q = useInfiniteQuery<DemandCaseListPage, Error, { pages: DemandCaseListPage[] }, unknown[], PageParam>({
    queryKey: [...DEMAND_SIGNALS_KEY, key],
    initialPageParam: { page: 1, pages: 1 },
    queryFn: async ({ pageParam }) => {
      const nums = Array.from({ length: pageParam.pages }, (_, i) => pageParam.page + i);
      const results = await Promise.all(nums.map((page) => api.getDemandSignals({ filter, months, page, limit: PAGE_SIZE })));
      return { items: results.flatMap((r) => r.items), total: results[0]?.total ?? 0, loadedPages: pageParam.page + pageParam.pages - 1 };
    },
    getNextPageParam: (last) => (last.loadedPages * PAGE_SIZE < last.total ? { page: last.loadedPages + 1, pages: PAGES_PER_STEP } : undefined),
    placeholderData: keepPreviousData,
    enabled,
    retry: 1,
  });
  const pages = q.data?.pages ?? [];
  const items = pages.flatMap((p) => p.items);
  const total = pages.length > 0 ? pages[pages.length - 1]!.total : 0;
  return {
    items,
    total,
    hasData: pages.length > 0,
    hasMore: q.hasNextPage === true,
    remaining: Math.max(0, total - items.length),
    loadMore: () => void q.fetchNextPage(),
    isLoading: q.isLoading,
    isFetching: q.isFetching,
    isFetchingMore: q.isFetchingNextPage,
    error: q.error,
    refetch: () => void q.refetch(),
  };
}
