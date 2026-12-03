/**
 * 수요 사례 추출 — 배포 직후 따라잡기의 실행부 (부팅 뒤 한 번).
 *
 * 관리자가 버튼을 누르지 않아도 배포되면 서버가 스스로 밀린 자료를 처리한다.
 * 시작 조건과 반복·중단 규칙은 demand-signal-catchup.ts (순수), 잠금은 추출 서비스가 쥔다
 * (따라잡기 중 수동 실행은 409, 상태의 running 은 true).
 * 실패해도 부팅을 막지 않는다 — 경고 로그만 남긴다.
 */

import { dataMigrationService } from './data-migration.service.js';
import { formatCatchupLog, shouldBootCatchup, type BootCatchupDecision, type CatchupResult } from './demand-signal-catchup.js';
import { demandSignalExtractionService } from './demand-signal-extraction.service.js';
import { demandSignalStore } from './demand-signal-store.js';
import {
  DEMAND_LAST_RUN_KEY,
  isDemandSignalsDisabled,
  isTestRuntime,
  resolveDemandBootCatchupRounds,
  resolveDemandBootDelayMs,
  resolveDemandLookbackDays,
  resolveDemandMaxPerRun,
} from './demand-signals-config.js';

type Env = Record<string, string | undefined>;

export interface BootCatchupDeps {
  env?: Env;
  isApiKeyConfigured?: () => boolean;
  countBacklog?: (lookbackDays: number) => Promise<number>;
  getLastRun?: () => Promise<Record<string, unknown> | null>;
  runCatchup?: (opts: { rounds: number; limit: number }) => Promise<CatchupResult | { outcome: 'already_running' }>;
  log?: (line: string) => void;
}

export type BootCatchupOutcome =
  | { started: false; reason: BootCatchupDecision['reason'] | 'already_running' }
  | { started: true; reason: BootCatchupDecision['reason']; result: CatchupResult };

/** 조건을 확인하고, 만족하면 따라잡기를 돈다 (끝날 때까지 기다린다 — 호출자는 await 하지 않고 백그라운드로 둔다) */
export async function demandSignalBootCatchup(deps: BootCatchupDeps = {}): Promise<BootCatchupOutcome> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? ((line: string) => console.log(line));
  const disabled = isDemandSignalsDisabled(env);
  const apiKeyConfigured = (deps.isApiKeyConfigured ?? (() => demandSignalExtractionService.isConfigured()))();
  const rounds = resolveDemandBootCatchupRounds(env);
  const maxPerRun = resolveDemandMaxPerRun(env);
  const skip = (reason: BootCatchupOutcome['reason']): BootCatchupOutcome => {
    log(`[DemandSignals] boot catch-up: skipped=${reason}`);
    return { started: false, reason } as BootCatchupOutcome;
  };

  // DB 를 읽기 전에 가를 수 있는 조건부터 본다
  const early = shouldBootCatchup({ disabled, apiKeyConfigured, rounds, backlog: 1, maxPerRun, lastRun: null });
  if (!early.run) return skip(early.reason);

  const backlog = await (deps.countBacklog ?? ((days: number) => demandSignalStore.countBacklog(days)))(resolveDemandLookbackDays(env));
  const lastRun = await (deps.getLastRun ?? (async () => (await dataMigrationService.get(DEMAND_LAST_RUN_KEY))?.summary ?? null))();
  const decision = shouldBootCatchup({ disabled, apiKeyConfigured, rounds, backlog, maxPerRun, lastRun });
  if (!decision.run) return skip(decision.reason);

  log(`[DemandSignals] boot catch-up: starting reason=${decision.reason} backlog=${backlog} rounds<=${rounds} perRound=${maxPerRun}`);
  const result = await (deps.runCatchup ?? ((o) => demandSignalExtractionService.runCatchup(o)))({ rounds, limit: maxPerRun });
  if ('outcome' in result) return skip('already_running');
  log(formatCatchupLog(result));
  return { started: true, reason: decision.reason, result };
}

export interface BootScheduleDeps {
  env?: Env;
  setTimer?: (fn: () => void, ms: number) => unknown;
  run?: () => Promise<unknown>;
  log?: (line: string) => void;
  warn?: (line: string) => void;
}

/**
 * 부팅 체인에서 호출: 지연(기본 90초) 뒤 따라잡기를 백그라운드로 시작한다. 기다리지 않고, 실패는 경고 로그만 남긴다.
 * 테스트 실행 환경이거나 라운드 수가 0 이면 스케줄하지 않는다.
 */
export function scheduleDemandSignalBootCatchup(deps: BootScheduleDeps = {}): { scheduled: boolean; delayMs?: number; reason?: 'test_runtime' | 'rounds_zero' } {
  const env = deps.env ?? process.env;
  const log = deps.log ?? ((line: string) => console.log(line));
  const warn = deps.warn ?? ((line: string) => console.warn(line));
  if (isTestRuntime(env)) return { scheduled: false, reason: 'test_runtime' };
  if (resolveDemandBootCatchupRounds(env) === 0) {
    log('[DemandSignals] boot catch-up: disabled (DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS=0)');
    return { scheduled: false, reason: 'rounds_zero' };
  }
  const delayMs = resolveDemandBootDelayMs(env);
  const run = deps.run ?? (() => demandSignalBootCatchup({ env }));
  (deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms)))(() => {
    void Promise.resolve()
      .then(run)
      .catch((err) => warn(`[DemandSignals] boot catch-up failed: ${(err as Error)?.message ?? err}`));
  }, delayMs);
  log(`[DemandSignals] boot catch-up scheduled in ${Math.round(delayMs / 1000)}s`);
  return { scheduled: true, delayMs };
}
