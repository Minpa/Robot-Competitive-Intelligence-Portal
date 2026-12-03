/**
 * 배포 직후 따라잡기 — 시작 판단(조건별), 라운드 반복의 중단 조건(상한·대기 0·처리 0·전 배치 실패·킬 스위치),
 * 추출 서비스의 잠금 공유(따라잡기 중 다른 실행은 already_running), 부팅 실행부와 스케줄(테스트 환경에서는 스케줄하지 않음)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const h = vi.hoisted(() => ({ invalidate: vi.fn(async () => {}) }));
vi.mock('../../services/ai-usage.service.js', () => ({ aiUsageService: { logUsage: vi.fn(async () => {}) } }));
vi.mock('../../services/data-migration.service.js', () => ({ dataMigrationService: { upsert: vi.fn(async () => {}), get: vi.fn(async () => null) } }));
vi.mock('../../services/demand-overview-cache.js', () => ({ invalidateDemandOverviewCache: h.invalidate }));
vi.mock('../../services/demand-signal-store.js', () => ({ demandSignalStore: {} }));

import { CATCHUP_PAUSE_MS, formatCatchupLog, hasRealRun, runCatchupRounds, shouldBootCatchup, type BootCatchupInput } from '../../services/demand-signal-catchup.js';
import { demandSignalBootCatchup, scheduleDemandSignalBootCatchup } from '../../services/demand-signal-boot.js';
import { DemandSignalExtractionService } from '../../services/demand-signal-extraction.service.js';
import { isTestRuntime, resolveDemandBootCatchupRounds, resolveDemandBootDelayMs } from '../../services/demand-signals-config.js';
import type { DemandSignalStore, PendingArticle } from '../../services/demand-signal-store.js';
import type { DemandRunSummary } from '../../types/demand-signals.js';
import { fakeAnthropic } from '../fixtures/llm-guard-test-kit.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const summary = (over: Partial<DemandRunSummary> = {}): DemandRunSummary => ({
  ranAt: '2026-12-03T00:00:00.000Z', scanned: 300, extracted: 10, autoAccepted: 6, pending: 4, merged: 0, dropped: 0, appCasesSynced: 0, backlog: 1000, ...over,
});

beforeEach(() => {
  h.invalidate.mockClear();
  delete process.env.DISABLE_DEMAND_SIGNALS;
  delete process.env.DEMAND_SIGNALS_MAX_PER_RUN;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('shouldBootCatchup', () => {
  const ok: BootCatchupInput = { disabled: false, apiKeyConfigured: true, rounds: 5, backlog: 40, maxPerRun: 300, lastRun: null };

  it('never ran (no summary) with something waiting -> run', () => {
    expect(shouldBootCatchup(ok)).toEqual({ run: true, reason: 'never_ran' });
    expect(shouldBootCatchup({ ...ok, backlog: 1 })).toEqual({ run: true, reason: 'never_ran' });
  });

  it('a summary that only records a skipped run counts as never ran', () => {
    expect(shouldBootCatchup({ ...ok, lastRun: { ranAt: '2026-12-01T00:00:00.000Z', skipped: 'no_api_key', scanned: 0 } })).toEqual({ run: true, reason: 'never_ran' });
    expect(shouldBootCatchup({ ...ok, lastRun: { ranAt: '2026-12-01T00:00:00.000Z', skipped: 'disabled' } })).toEqual({ run: true, reason: 'never_ran' });
    expect(shouldBootCatchup({ ...ok, lastRun: { scanned: 3 } })).toEqual({ run: true, reason: 'never_ran' }); // ranAt 없는 깨진 요약
    expect(hasRealRun({ ranAt: '2026-12-01T00:00:00.000Z', scanned: 0 })).toBe(true);
    expect(hasRealRun(null)).toBe(false);
  });

  it('ran before: only when the backlog is larger than one run (boundary: maxPerRun + 1 runs, maxPerRun does not)', () => {
    const lastRun = { ranAt: '2026-12-01T00:00:00.000Z', scanned: 300 };
    expect(shouldBootCatchup({ ...ok, lastRun, backlog: 301 })).toEqual({ run: true, reason: 'backlog_exceeds_daily_run' });
    expect(shouldBootCatchup({ ...ok, lastRun, backlog: 300 })).toEqual({ run: false, reason: 'backlog_fits_daily_run' });
    expect(shouldBootCatchup({ ...ok, lastRun, backlog: 1 })).toEqual({ run: false, reason: 'backlog_fits_daily_run' });
  });

  it.each([
    ['kill switch on', { disabled: true }, 'disabled'],
    ['no API key', { apiKeyConfigured: false }, 'no_api_key'],
    ['rounds = 0 (switched off)', { rounds: 0 }, 'rounds_zero'],
    ['nothing waiting', { backlog: 0 }, 'no_backlog'],
  ] as const)('%s -> do not run', (_name, over, reason) => {
    expect(shouldBootCatchup({ ...ok, ...over })).toEqual({ run: false, reason });
    // 다른 조건이 아무리 좋아도 마찬가지다
    expect(shouldBootCatchup({ ...ok, backlog: 99999, ...over }).run).toBe(false);
  });
});

describe('runCatchupRounds', () => {
  const loop = (summaries: DemandRunSummary[], over: Partial<Parameters<typeof runCatchupRounds>[0]> = {}) => {
    const runRound = vi.fn(async (round: number) => summaries[Math.min(round, summaries.length - 1)]!);
    const sleep = vi.fn(async () => {});
    return { runRound, sleep, result: runCatchupRounds({ rounds: 5, runRound, isDisabled: () => false, sleep, ...over }) };
  };

  it('stops at the round limit and sums the rounds', async () => {
    const x = loop([summary({ backlog: 5000 })]);
    expect(await x.result).toEqual({ rounds: 5, scanned: 1500, extracted: 50, autoAccepted: 30, pending: 20, backlog: 5000, stopped: 'max_rounds' });
    expect(x.runRound).toHaveBeenCalledTimes(5);
    expect(x.runRound.mock.calls.map((c) => c[0])).toEqual([0, 1, 2, 3, 4]);
    // 라운드 사이에만 2초 쉰다 (첫 라운드 앞과 마지막 라운드 뒤에는 쉬지 않는다)
    expect(x.sleep).toHaveBeenCalledTimes(4);
    expect(x.sleep).toHaveBeenCalledWith(2000);
    expect(CATCHUP_PAUSE_MS).toBe(2000);
  });

  it('a limit of N runs exactly N rounds (1, 3, 20)', async () => {
    for (const rounds of [1, 3, 20]) {
      const x = loop([summary({ backlog: 99999 })], { rounds });
      expect((await x.result).rounds).toBe(rounds);
      expect(x.runRound).toHaveBeenCalledTimes(rounds);
    }
  });

  it('stops as soon as the backlog is empty', async () => {
    const x = loop([summary({ backlog: 500 }), summary({ scanned: 200, backlog: 0 }), summary()]);
    expect(await x.result).toMatchObject({ rounds: 2, scanned: 500, backlog: 0, stopped: 'backlog_empty' });
    expect(x.runRound).toHaveBeenCalledTimes(2);
    expect(x.sleep).toHaveBeenCalledTimes(1);
  });

  it('stops when every batch of a round failed (LLM outage) instead of resending the same items', async () => {
    const x = loop([summary({ scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, failedBatches: 25, backlog: 1000 })]);
    expect(await x.result).toMatchObject({ rounds: 1, scanned: 0, backlog: 1000, stopped: 'all_batches_failed' });
    expect(x.runRound).toHaveBeenCalledTimes(1);
  });

  it('a round with some failed batches but some progress continues', async () => {
    const x = loop([summary({ scanned: 12, failedBatches: 3, backlog: 900 }), summary({ scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, failedBatches: 5, backlog: 900 })]);
    expect(await x.result).toMatchObject({ rounds: 2, stopped: 'all_batches_failed' });
  });

  it('stops when a round scanned nothing, or when the run skipped extraction', async () => {
    expect(await loop([summary({ scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, backlog: 40 })]).result).toMatchObject({ rounds: 1, stopped: 'nothing_scanned' });
    expect(await loop([summary({ scanned: 0, skipped: 'no_api_key', backlog: 40 })]).result).toMatchObject({ rounds: 1, stopped: 'skipped' });
  });

  it('stops when the kill switch is turned on between rounds (and never starts when it is already on)', async () => {
    let disabled = false;
    const runRound = vi.fn(async () => {
      disabled = true;
      return summary();
    });
    expect(await runCatchupRounds({ rounds: 5, runRound, isDisabled: () => disabled, sleep: async () => {} })).toMatchObject({ rounds: 1, stopped: 'disabled' });
    expect(runRound).toHaveBeenCalledTimes(1);
    const never = loop([summary()], { isDisabled: () => true });
    expect(await never.result).toEqual({ rounds: 0, scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, backlog: null, stopped: 'disabled' });
    expect(never.runRound).not.toHaveBeenCalled();
  });

  it('rounds = 0 does nothing', async () => {
    const x = loop([summary()], { rounds: 0 });
    expect(await x.result).toMatchObject({ rounds: 0, stopped: 'max_rounds' });
    expect(x.runRound).not.toHaveBeenCalled();
  });

  it('the log line carries the totals', () => {
    expect(formatCatchupLog({ rounds: 3, scanned: 700, extracted: 40, autoAccepted: 25, pending: 15, backlog: 0, stopped: 'backlog_empty' })).toBe(
      '[DemandSignals] boot catch-up: rounds=3, scanned=700, extracted=40, autoAccepted=25, pending=15, backlog=0, stopped=backlog_empty',
    );
  });
});

describe('extraction service: catch-up shares the process lock with manual and scheduled runs', () => {
  const NOW = new Date('2026-04-05T03:00:00Z');
  const article = (n: number): PendingArticle => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, title: 'Robot deployed at a warehouse', source: 'Robot News', url: `https://news.example.com/a/${n}`,
    publishedAt: new Date('2026-04-02T01:00:00Z'), collectedAt: new Date('2026-04-02T05:00:00Z'), summary: 'A robot was deployed.', productType: 'robot', meta: null,
  });

  function setup(total: number) {
    const articles = Array.from({ length: total }, (_, i) => article(i + 1));
    const checked = new Set<string>();
    const store = {
      listPendingArticles: vi.fn(async ({ limit }: { limit: number }) => articles.filter((a) => !checked.has(a.id)).slice(0, limit)),
      countBacklog: vi.fn(async () => articles.filter((a) => !checked.has(a.id)).length),
      markArticlesChecked: vi.fn(async (ids: readonly string[]) => { for (const id of ids) checked.add(id); }),
      loadCatalog: vi.fn(async () => ({ robots: [], companies: [] })),
      listApplicationCases: vi.fn(async () => []),
      insertSignal: vi.fn(async () => null),
      findMergeCandidates: vi.fn(async () => []),
    } as unknown as DemandSignalStore;
    const fake = fakeAnthropic('[]');
    const saved: DemandRunSummary[] = [];
    const svc = new DemandSignalExtractionService({ client: fake.client, store, now: () => NOW, saveSummary: async (s) => { saved.push({ ...s }); }, invalidateCache: h.invalidate });
    return { svc, store, fake, saved, checked };
  }

  it('repeats normal runs until the backlog is empty: a summary is saved and the cache invalidated every round; application cases are synced in the first round only', async () => {
    const x = setup(50);
    const sleep = vi.fn(async () => {});
    const r = await x.svc.runCatchup({ rounds: 5, limit: 20, sleep, isDisabled: () => false });
    expect(r).toEqual({ rounds: 3, scanned: 50, extracted: 0, autoAccepted: 0, pending: 0, backlog: 0, stopped: 'backlog_empty' });
    expect(x.saved.map((s) => [s.scanned, s.backlog])).toEqual([[20, 30], [20, 10], [10, 0]]);
    // 요약 형식은 일반 실행과 같다
    expect(Object.keys(x.saved[0]!).sort()).toEqual(['appCasesSynced', 'autoAccepted', 'backlog', 'dropped', 'extracted', 'merged', 'pending', 'ranAt', 'scanned']);
    expect(h.invalidate).toHaveBeenCalledTimes(3);
    expect(x.store.listApplicationCases).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(x.svc.isRunning()).toBe(false);
  });

  it('respects the round limit', async () => {
    const x = setup(100);
    expect(await x.svc.runCatchup({ rounds: 2, limit: 12, sleep: async () => {}, isDisabled: () => false })).toMatchObject({ rounds: 2, scanned: 24, backlog: 76, stopped: 'max_rounds' });
  });

  it('stops after one round when the LLM is down (every batch failed) and marks nothing', async () => {
    const x = setup(30);
    x.fake.create.mockRejectedValue(new Error('overloaded'));
    expect(await x.svc.runCatchup({ rounds: 5, limit: 30, sleep: async () => {}, isDisabled: () => false })).toMatchObject({ rounds: 1, scanned: 0, backlog: 30, stopped: 'all_batches_failed' });
    expect(x.checked.size).toBe(0);
    expect(x.fake.create).toHaveBeenCalledTimes(3); // 30건 = 12건 배치 3개, 한 번씩만
  });

  it('holds the lock for the whole catch-up, also while pausing between rounds: other runs get already_running and the status reads running', async () => {
    const x = setup(40);
    let releasePause!: () => void;
    const sleep = vi.fn(() => new Promise<void>((resolve) => { releasePause = resolve; }));
    const catchup = x.svc.runCatchup({ rounds: 5, limit: 20, sleep, isDisabled: () => false });
    await vi.waitFor(() => expect(sleep).toHaveBeenCalledTimes(1)); // 1라운드가 끝나고 쉬는 중
    expect(x.svc.isRunning()).toBe(true);
    expect(await x.svc.run()).toEqual({ outcome: 'already_running' });
    expect(await x.svc.runCatchup({ rounds: 1, isDisabled: () => false })).toEqual({ outcome: 'already_running' });
    expect(x.saved).toHaveLength(1);
    releasePause();
    expect(await catchup).toMatchObject({ rounds: 2, scanned: 40, stopped: 'backlog_empty' });
    expect(x.svc.isRunning()).toBe(false);
    expect(await x.svc.run()).toMatchObject({ outcome: 'ok' });
  });

  it('does not start while another run is in progress, and releases the lock when a round throws', async () => {
    const x = setup(5);
    let release!: () => void;
    x.fake.create.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ content: [{ type: 'text', text: '[]' }], usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' }); }));
    const manual = x.svc.run();
    await vi.waitFor(() => expect(x.fake.create).toHaveBeenCalledTimes(1));
    expect(await x.svc.runCatchup({ rounds: 5, isDisabled: () => false })).toEqual({ outcome: 'already_running' });
    release();
    await manual;
    (x.store.listPendingArticles as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('db down'));
    await expect(x.svc.runCatchup({ rounds: 5, isDisabled: () => false })).rejects.toThrow('db down');
    expect(x.svc.isRunning()).toBe(false);
  });

  it('the kill switch stops it between rounds (default check reads DISABLE_DEMAND_SIGNALS)', async () => {
    const x = setup(60);
    const sleep = vi.fn(async () => { process.env.DISABLE_DEMAND_SIGNALS = 'true'; });
    expect(await x.svc.runCatchup({ rounds: 5, limit: 20, sleep })).toMatchObject({ rounds: 1, scanned: 20, stopped: 'disabled' }); // 쉬는 사이에 켜지면 다음 라운드를 돌지 않는다
  });
});

describe('demandSignalBootCatchup', () => {
  const deps = (over: Parameters<typeof demandSignalBootCatchup>[0] = {}) => {
    const lines: string[] = [];
    const runCatchup = vi.fn(async () => ({ rounds: 2, scanned: 340, extracted: 12, autoAccepted: 7, pending: 5, backlog: 0, stopped: 'backlog_empty' as const }));
    const countBacklog = vi.fn(async () => 340);
    const getLastRun = vi.fn(async () => null as Record<string, unknown> | null);
    return { lines, runCatchup, countBacklog, getLastRun, all: { env: {}, isApiKeyConfigured: () => true, countBacklog, getLastRun, runCatchup, log: (l: string) => lines.push(l), ...over } };
  };

  it('starts with rounds = 5 and limit = max per run by default, and logs one totals line', async () => {
    const x = deps();
    const r = await demandSignalBootCatchup(x.all);
    expect(r).toMatchObject({ started: true, reason: 'never_ran', result: { rounds: 2, scanned: 340 } });
    expect(x.runCatchup).toHaveBeenCalledWith({ rounds: 5, limit: 300 });
    expect(x.countBacklog).toHaveBeenCalledWith(365);
    expect(x.lines.at(-1)).toBe('[DemandSignals] boot catch-up: rounds=2, scanned=340, extracted=12, autoAccepted=7, pending=5, backlog=0, stopped=backlog_empty');
  });

  it('reads the round count and the per-run limit from the environment', async () => {
    const x = deps({ env: { DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS: '2', DEMAND_SIGNALS_MAX_PER_RUN: '50', DEMAND_SIGNALS_LOOKBACK_DAYS: '30' } });
    await demandSignalBootCatchup(x.all);
    expect(x.runCatchup).toHaveBeenCalledWith({ rounds: 2, limit: 50 });
    expect(x.countBacklog).toHaveBeenCalledWith(30);
  });

  it.each([
    ['kill switch', { env: { DISABLE_DEMAND_SIGNALS: 'true' } }, 'disabled'],
    ['no API key', { isApiKeyConfigured: () => false }, 'no_api_key'],
    ['rounds = 0', { env: { DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS: '0' } }, 'rounds_zero'],
  ] as const)('%s: skipped without touching the database', async (_name, over, reason) => {
    const x = deps(over as Parameters<typeof demandSignalBootCatchup>[0]);
    expect(await demandSignalBootCatchup(x.all)).toEqual({ started: false, reason });
    expect(x.countBacklog).not.toHaveBeenCalled();
    expect(x.getLastRun).not.toHaveBeenCalled();
    expect(x.runCatchup).not.toHaveBeenCalled();
    expect(x.lines).toEqual([`[DemandSignals] boot catch-up: skipped=${reason}`]);
  });

  it('skipped when nothing is waiting, or when it ran before and the backlog fits one run', async () => {
    const empty = deps();
    empty.countBacklog.mockResolvedValue(0);
    expect(await demandSignalBootCatchup(empty.all)).toEqual({ started: false, reason: 'no_backlog' });
    const small = deps();
    small.countBacklog.mockResolvedValue(300);
    small.getLastRun.mockResolvedValue({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 300 });
    expect(await demandSignalBootCatchup(small.all)).toEqual({ started: false, reason: 'backlog_fits_daily_run' });
    expect(small.runCatchup).not.toHaveBeenCalled();
    const big = deps();
    big.countBacklog.mockResolvedValue(301);
    big.getLastRun.mockResolvedValue({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 300 });
    expect(await demandSignalBootCatchup(big.all)).toMatchObject({ started: true, reason: 'backlog_exceeds_daily_run' });
  });

  it('another run already in progress: reported, not an error', async () => {
    const x = deps();
    x.runCatchup.mockResolvedValue({ outcome: 'already_running' } as never);
    expect(await demandSignalBootCatchup(x.all)).toEqual({ started: false, reason: 'already_running' });
  });
});

describe('scheduleDemandSignalBootCatchup', () => {
  it('is never scheduled in the test runtime (this process)', () => {
    expect(isTestRuntime()).toBe(true);
    const setTimer = vi.fn();
    expect(scheduleDemandSignalBootCatchup({ setTimer })).toEqual({ scheduled: false, reason: 'test_runtime' });
    expect(setTimer).not.toHaveBeenCalled();
    expect(isTestRuntime({ NODE_ENV: 'test' })).toBe(true);
    expect(isTestRuntime({ VITEST: 'true' })).toBe(true);
    expect(isTestRuntime({ NODE_ENV: 'production' })).toBe(false);
    expect(isTestRuntime({})).toBe(false);
  });

  it('outside tests: schedules one background start after the delay (default 90s), does not wait for it', () => {
    const setTimer = vi.fn();
    const run = vi.fn(async () => {});
    const lines: string[] = [];
    expect(scheduleDemandSignalBootCatchup({ env: { NODE_ENV: 'production' }, setTimer, run, log: (l) => lines.push(l) })).toEqual({ scheduled: true, delayMs: 90_000 });
    expect(setTimer).toHaveBeenCalledTimes(1);
    expect(setTimer.mock.calls[0]![1]).toBe(90_000);
    expect(run).not.toHaveBeenCalled(); // 아직 시작하지 않았다
    expect(lines).toEqual(['[DemandSignals] boot catch-up scheduled in 90s']);
    expect(scheduleDemandSignalBootCatchup({ env: { DEMAND_SIGNALS_BOOT_DELAY_MS: '10' }, setTimer, run, log: () => {} })).toEqual({ scheduled: true, delayMs: 10 });
  });

  it('a failing catch-up only logs a warning (the boot is never blocked)', async () => {
    let fire!: () => void;
    const warn = vi.fn();
    scheduleDemandSignalBootCatchup({ env: {}, setTimer: (fn) => { fire = fn; }, run: async () => { throw new Error('db down'); }, log: () => {}, warn });
    expect(() => fire()).not.toThrow();
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith('[DemandSignals] boot catch-up failed: db down'));
  });

  it('rounds = 0 disables scheduling', () => {
    const setTimer = vi.fn();
    expect(scheduleDemandSignalBootCatchup({ env: { DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS: '0' }, setTimer, log: () => {} })).toEqual({ scheduled: false, reason: 'rounds_zero' });
    expect(setTimer).not.toHaveBeenCalled();
  });

  it('environment values: rounds default 5 clamped to 0..20, delay default 90000 clamped to 0..1h', () => {
    expect(resolveDemandBootCatchupRounds({})).toBe(5);
    expect(resolveDemandBootCatchupRounds({ DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS: '0' })).toBe(0);
    expect(resolveDemandBootCatchupRounds({ DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS: '20' })).toBe(20);
    expect(resolveDemandBootCatchupRounds({ DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS: '21' })).toBe(20);
    expect(resolveDemandBootCatchupRounds({ DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS: '-1' })).toBe(0);
    expect(resolveDemandBootCatchupRounds({ DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS: 'abc' })).toBe(5);
    expect(resolveDemandBootDelayMs({})).toBe(90_000);
    expect(resolveDemandBootDelayMs({ DEMAND_SIGNALS_BOOT_DELAY_MS: '0' })).toBe(0);
    expect(resolveDemandBootDelayMs({ DEMAND_SIGNALS_BOOT_DELAY_MS: '99999999' })).toBe(3_600_000);
  });

  it('index.ts schedules it after listen, inside the scheduler block, without awaiting', () => {
    const src = fs.readFileSync(path.resolve(here, '../../index.ts'), 'utf-8');
    expect(src).toContain("import { scheduleDemandSignalBootCatchup } from './services/demand-signal-boot.js'");
    const listenAt = src.indexOf('await fastify.listen(');
    const callAt = src.indexOf('scheduleDemandSignalBootCatchup();');
    expect(listenAt).toBeGreaterThan(0);
    expect(callAt).toBeGreaterThan(listenAt);
    expect(callAt).toBeGreaterThan(src.indexOf("process.env.DISABLE_SCHEDULER !== 'true'"));
    expect(callAt).toBeLessThan(src.indexOf("[Scheduler] Disabled via DISABLE_SCHEDULER env"));
    expect(src).not.toMatch(/await\s+scheduleDemandSignalBootCatchup|await\s+demandSignalBootCatchup/);
  });
});
