/**
 * 수요 사례 추출의 "배포 직후 따라잡기" — 판단과 반복 규칙 (순수: DB·LLM·시계·환경변수 접근 없음).
 *
 * 배포 직후에는 관리자가 버튼을 누르지 않아도 서버가 스스로 밀린 자료를 처리하도록, 부팅 뒤 한 번 따라잡기를 돈다.
 * 각 자료는 한 번만 처리되므로(처리 표시 demandChecked) 밀린 자료가 있을 때만 돈다.
 */

import type { DemandRunSummary } from '../types/demand-signals.js';

// ── 시작할지 판단 ─────────────────────────────────────────────────

export interface BootCatchupInput {
  /** 킬 스위치(DISABLE_DEMAND_SIGNALS)가 켜져 있는지 */
  disabled: boolean;
  apiKeyConfigured: boolean;
  /** 최대 라운드 수 (0 이면 비활성) */
  rounds: number;
  /** 사전 필터에 걸리고 아직 처리하지 않은 자료 수 */
  backlog: number;
  /** 한 번 실행에 처리하는 자료 수 */
  maxPerRun: number;
  /** data_migrations `demand-signals:last` 의 요약 (없으면 null) */
  lastRun: Record<string, unknown> | null;
}

export type BootCatchupSkipReason = 'disabled' | 'no_api_key' | 'rounds_zero' | 'no_backlog' | 'backlog_fits_daily_run';

export interface BootCatchupDecision {
  run: boolean;
  /** run 이 true 면 시작하는 이유, false 면 건너뛰는 이유 */
  reason: 'never_ran' | 'backlog_exceeds_daily_run' | BootCatchupSkipReason;
}

/** 실제로 자료를 처리한 실행 기록이 있는지 — 요약이 없거나 건너뛴(skipped) 기록뿐이면 없는 것으로 본다 */
export function hasRealRun(lastRun: Record<string, unknown> | null | undefined): boolean {
  return !!lastRun && typeof lastRun.ranAt === 'string' && !lastRun.skipped;
}

/**
 * 부팅 따라잡기를 시작할지. 전부 만족해야 한다.
 *  - 킬 스위치 꺼짐, AI 키 설정됨, 라운드 수 > 0
 *  - 처리 대기 자료가 1건 이상이고, 한 번도 실행한 적이 없거나 대기 자료가 한 번 실행분(maxPerRun)보다 많다
 *    (한 번 실행분 이하로 밀린 것은 매일 도는 정기 실행이 처리한다)
 */
export function shouldBootCatchup(input: BootCatchupInput): BootCatchupDecision {
  if (input.disabled) return { run: false, reason: 'disabled' };
  if (!input.apiKeyConfigured) return { run: false, reason: 'no_api_key' };
  if (!(input.rounds > 0)) return { run: false, reason: 'rounds_zero' };
  if (!(input.backlog >= 1)) return { run: false, reason: 'no_backlog' };
  if (!hasRealRun(input.lastRun)) return { run: true, reason: 'never_ran' };
  if (input.backlog > input.maxPerRun) return { run: true, reason: 'backlog_exceeds_daily_run' };
  return { run: false, reason: 'backlog_fits_daily_run' };
}

// ── 라운드 반복 ───────────────────────────────────────────────────

export type CatchupStopReason =
  /** 처리 대기 자료가 0 이 됐다 */
  | 'backlog_empty'
  /** 한 라운드가 아무 자료도 처리하지 못했다 */
  | 'nothing_scanned'
  /** 한 라운드의 모든 배치가 실패했다 (LLM 장애 — 같은 자료를 계속 다시 보내지 않는다) */
  | 'all_batches_failed'
  /** 킬 스위치가 켜졌다 */
  | 'disabled'
  /** 실행이 추출을 건너뛰었다 (AI 키 없음 등) */
  | 'skipped'
  /** 라운드 상한에 닿았다 */
  | 'max_rounds';

export interface CatchupResult {
  /** 실제로 돈 라운드 수 */
  rounds: number;
  scanned: number;
  extracted: number;
  autoAccepted: number;
  pending: number;
  /** 마지막 라운드 뒤의 처리 대기 자료 수 (한 라운드도 돌지 않았으면 null) */
  backlog: number | null;
  stopped: CatchupStopReason;
}

export const CATCHUP_PAUSE_MS = 2000;

export interface CatchupLoopDeps {
  /** 최대 라운드 수 */
  rounds: number;
  /** 한 라운드 실행 (round 는 0 부터) — 일반 실행 한 번과 같고, 실행 요약을 돌려준다 */
  runRound: (round: number) => Promise<DemandRunSummary>;
  isDisabled: () => boolean;
  sleep?: (ms: number) => Promise<void>;
  pauseMs?: number;
}

/**
 * 일반 실행을 최대 rounds 번 반복한다. 라운드 사이에 pauseMs(기본 2초) 쉰다.
 * 중단: 대기 자료 0, 한 라운드의 처리 건수 0(모든 배치 실패 포함), 실행이 건너뜀, 킬 스위치 켜짐, 라운드 상한.
 */
export async function runCatchupRounds(deps: CatchupLoopDeps): Promise<CatchupResult> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const pauseMs = deps.pauseMs ?? CATCHUP_PAUSE_MS;
  const max = Math.max(0, Math.trunc(deps.rounds));
  const total: CatchupResult = { rounds: 0, scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, backlog: null, stopped: 'max_rounds' };
  for (let round = 0; round < max; round++) {
    if (round > 0) await sleep(pauseMs);
    // 쉬는 사이에 킬 스위치가 켜졌을 수 있으므로 쉰 뒤에 확인한다
    if (deps.isDisabled()) {
      total.stopped = 'disabled';
      return total;
    }
    const s = await deps.runRound(round);
    total.rounds++;
    total.scanned += s.scanned;
    total.extracted += s.extracted;
    total.autoAccepted += s.autoAccepted;
    total.pending += s.pending;
    total.backlog = s.backlog;
    if (s.skipped) {
      total.stopped = 'skipped';
      return total;
    }
    if (s.scanned === 0) {
      total.stopped = (s.failedBatches ?? 0) > 0 ? 'all_batches_failed' : 'nothing_scanned';
      return total;
    }
    if (s.backlog <= 0) {
      total.stopped = 'backlog_empty';
      return total;
    }
  }
  return total;
}

/** 전체 합계 로그 한 줄 */
export function formatCatchupLog(r: CatchupResult): string {
  return `[DemandSignals] boot catch-up: rounds=${r.rounds}, scanned=${r.scanned}, extracted=${r.extracted}, autoAccepted=${r.autoAccepted}, pending=${r.pending}, backlog=${r.backlog ?? 'unknown'}, stopped=${r.stopped}`;
}
