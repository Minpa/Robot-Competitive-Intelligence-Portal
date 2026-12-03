/**
 * 수요 사례 추출 설정 — 상수와 환경변수 해석 (순수, DB·네트워크 접근 없음).
 *
 *  - DEMAND_SIGNALS_MAX_PER_RUN   한 번 실행에 처리할 자료 수 (기본 300, 1~1000)
 *  - DEMAND_SIGNALS_LOOKBACK_DAYS 며칠 전 자료까지 볼지 (기본 365, 1~3650)
 *  - CRON_DEMAND_SIGNALS          스케줄 (기본 매일 05:50 KST)
 *  - DISABLE_DEMAND_SIGNALS=true  킬 스위치 (태스크는 등록되지만 실행 시 아무것도 하지 않는다)
 *  - DEMAND_SIGNAL_AUTO_ACCEPT    false 면 추출 결과를 모두 검토 대기로 둔다 (demand-signal-review.ts)
 *  - DEMAND_SIGNAL_MODEL          추출 모델 (demand-signal-extraction.service.ts)
 *  - DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS 배포 직후 따라잡기의 최대 라운드 수 (기본 5, 0~20, 0 이면 비활성)
 *  - DEMAND_SIGNALS_BOOT_DELAY_MS       부팅 뒤 따라잡기를 시작하기까지의 지연 (기본 90000ms)
 */

type Env = Record<string, string | undefined>;

export const DEMAND_SIGNALS_TASK_NAME = 'demand-signals';
export const DEMAND_SIGNALS_TASK_LABEL = '수요 사례 추출';
/** 매일 05:50 KST — 영상 태깅 체인(04:00) 뒤, 커버리지 스냅샷(06:30)·ARGOS_I 내보내기(07:00) 앞 */
export const DEFAULT_DEMAND_SIGNALS_CRON = '50 5 * * *';

/** data_migrations 키: 마지막 실행 요약 */
export const DEMAND_LAST_RUN_KEY = 'demand-signals:last';
/** view_cache 키 접두 — 뒤에 기간(6|12|24)이 붙는다 */
export const DEMAND_OVERVIEW_CACHE_PREFIX = 'demand-overview:';

export const DEMAND_BATCH_SIZE = 12;
export const DEMAND_MAX_PER_RUN_DEFAULT = 300;
export const DEMAND_MAX_PER_RUN_LIMIT = 1000;
export const DEMAND_LOOKBACK_DAYS_DEFAULT = 365;
/** 자료 한 건에서 받는 사례 수 상한 */
export const DEMAND_MAX_SIGNALS_PER_ITEM = 2;

function intEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = parseInt(raw ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function resolveDemandCron(env: Env = process.env): string {
  return env.CRON_DEMAND_SIGNALS?.trim() || DEFAULT_DEMAND_SIGNALS_CRON;
}

export function isDemandSignalsDisabled(env: Env = process.env): boolean {
  return (env.DISABLE_DEMAND_SIGNALS ?? '').trim().toLowerCase() === 'true';
}

export function resolveDemandMaxPerRun(env: Env = process.env): number {
  return intEnv(env.DEMAND_SIGNALS_MAX_PER_RUN, DEMAND_MAX_PER_RUN_DEFAULT, 1, DEMAND_MAX_PER_RUN_LIMIT);
}

export function resolveDemandLookbackDays(env: Env = process.env): number {
  return intEnv(env.DEMAND_SIGNALS_LOOKBACK_DAYS, DEMAND_LOOKBACK_DAYS_DEFAULT, 1, 3650);
}

export const demandOverviewCacheKey = (months: number) => `${DEMAND_OVERVIEW_CACHE_PREFIX}${months}`;

/** 리포트 캐시 키: demand-report:<스키마 버전>:<규칙 버전>:<기간>. 규칙을 새로 배포하면 키가 바뀌어 자동으로 갱신된다 */
export const DEMAND_REPORT_CACHE_PREFIX = 'demand-report:';
export const DEMAND_REPORT_SCHEMA_VERSION_FOR_CACHE = 1;
export const demandReportCacheKey = (rulesVersion: string, months: number) => `${DEMAND_REPORT_CACHE_PREFIX}${DEMAND_REPORT_SCHEMA_VERSION_FOR_CACHE}:${rulesVersion}:${months}`;

// ── 배포 직후 따라잡기 ────────────────────────────────────────────

export const DEMAND_BOOT_CATCHUP_ROUNDS_DEFAULT = 5;
export const DEMAND_BOOT_CATCHUP_ROUNDS_LIMIT = 20;
export const DEMAND_BOOT_DELAY_MS_DEFAULT = 90_000;

/** 따라잡기 최대 라운드 수 — 기본 5, 0~20. 0 이면 따라잡기를 하지 않는다 */
export function resolveDemandBootCatchupRounds(env: Env = process.env): number {
  return intEnv(env.DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS, DEMAND_BOOT_CATCHUP_ROUNDS_DEFAULT, 0, DEMAND_BOOT_CATCHUP_ROUNDS_LIMIT);
}

/** 부팅 뒤 따라잡기를 시작하기까지의 지연(ms) — 기본 90초, 0~1시간 */
export function resolveDemandBootDelayMs(env: Env = process.env): number {
  return intEnv(env.DEMAND_SIGNALS_BOOT_DELAY_MS, DEMAND_BOOT_DELAY_MS_DEFAULT, 0, 3_600_000);
}

/** 테스트 실행 환경인지 (vitest) — 테스트에서는 부팅 따라잡기를 스케줄하지 않는다 */
export function isTestRuntime(env: Env = process.env): boolean {
  return env.NODE_ENV === 'test' || (env.VITEST ?? '') !== '';
}
