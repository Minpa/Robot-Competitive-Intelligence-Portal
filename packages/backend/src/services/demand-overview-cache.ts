/**
 * 폼팩터별 수요 집계 캐시(view_cache `demand-overview:<기간>`) 무효화.
 * 추출 실행 뒤와 관리자 변경 뒤에 호출한다. 실패해도 호출자의 작업은 계속된다 (캐시는 10분 뒤 스스로 만료된다).
 */

import { DEMAND_MONTHS } from '../types/demand-signals.js';
import { demandOverviewCacheKey } from './demand-signals-config.js';
import { viewCacheService } from './view-cache.service.js';

export async function invalidateDemandOverviewCache(): Promise<void> {
  for (const months of DEMAND_MONTHS) {
    await viewCacheService.invalidate(demandOverviewCacheKey(months)).catch(() => {});
  }
}
