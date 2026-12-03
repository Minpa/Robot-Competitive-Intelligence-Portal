'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { buildSignalQueryParams } from '@/lib/demand-view';
import type { DemandMonths, DemandOverview, DemandSignalListResponse, DemandSignalQuery } from '@/types/demand';

export const DEMAND_OVERVIEW_KEY = ['demand', 'overview'] as const;
export const DEMAND_SIGNALS_KEY = ['demand', 'signals'] as const;

/** 폼팩터별 수요 집계 — 기간을 바꾸는 동안에는 앞선 결과를 그대로 두고 흐리게 보여 준다 */
export function useDemandOverview(months: DemandMonths) {
  return useQuery<DemandOverview>({
    queryKey: [...DEMAND_OVERVIEW_KEY, months],
    queryFn: () => api.getDemandOverview(months),
    placeholderData: keepPreviousData,
    retry: 1,
  });
}

/** 수요 사례 목록 — 쿼리 키는 실제로 보내는 값(조립된 쿼리)으로 만든다 */
export function useDemandSignals(query: DemandSignalQuery, enabled = true) {
  const params = buildSignalQueryParams(query);
  return useQuery<DemandSignalListResponse>({
    queryKey: [...DEMAND_SIGNALS_KEY, params],
    queryFn: () => api.getDemandSignals(query),
    placeholderData: keepPreviousData,
    enabled,
    retry: 1,
  });
}
