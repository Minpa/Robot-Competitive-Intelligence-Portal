/**
 * 폼팩터별 수요 집계 캐시(view_cache `demand-overview:<기간>`)와 리포트 캐시(`demand-report:<스키마>:<규칙>:<기간>`) 무효화.
 * 추출 실행 뒤와 관리자 변경 뒤에 호출한다. 실패해도 호출자의 작업은 계속된다 (캐시는 10분 뒤 스스로 만료된다).
 */

import { DEMAND_MONTHS } from '../types/demand-signals.js';
import { loadRequirementRules } from './demand-requirement-rules.js';
import { demandOverviewCacheKey, demandReportCacheKey } from './demand-signals-config.js';
import { viewCacheService } from './view-cache.service.js';

export async function invalidateDemandOverviewCache(): Promise<void> {
  let rulesVersion = 'v1';
  try {
    rulesVersion = loadRequirementRules().version;
  } catch {
    /* 규칙 파일을 읽지 못해도 집계 캐시는 지운다 */
  }
  for (const months of DEMAND_MONTHS) {
    await viewCacheService.invalidate(demandOverviewCacheKey(months)).catch(() => {});
    await viewCacheService.invalidate(demandReportCacheKey(rulesVersion, months)).catch(() => {});
  }
}
