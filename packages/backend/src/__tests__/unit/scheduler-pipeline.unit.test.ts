/**
 * scheduler.service — tech-trend-pipeline / weekly-brief / argos-i-export 태스크 등록/수동 트리거/가드, 기존 태스크 불변
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  schedule: vi.fn(),
  runPipeline: vi.fn(),
  runWeeklyBrief: vi.fn(),
  runArgosIExport: vi.fn(),
  runCoverageSnapshot: vi.fn(),
  runRequestsTask: vi.fn(),
  runDemandSignals: vi.fn(),
  runDemandAnalysis: vi.fn(),
  setUpstreamBusyProvider: vi.fn(),
  chainRunning: vi.fn(),
}));

vi.mock('node-cron', () => ({ default: { schedule: h.schedule } }));
vi.mock('../../db/index.js', () => ({ db: {}, pipelineRuns: {}, pipelineStepLogs: {} }));
vi.mock('../../services/scoring-pipeline.service.js', () => ({ scoringPipelineService: {} }));
vi.mock('../../services/data-audit.service.js', () => ({ dataAuditService: {} }));
vi.mock('../../services/strategic-ai-agent.service.js', () => ({ strategicAIAgentService: {} }));
vi.mock('../../services/war-room-lg-robot.service.js', () => ({ warRoomLgRobotService: {} }));
vi.mock('../../services/video-tagging.service.js', () => ({ videoTaggingService: {} }));
vi.mock('../../services/video-db-sync.service.js', () => ({ videoDbSyncService: {} }));
vi.mock('../../services/spec-enrichment.service.js', () => ({ specEnrichmentService: {} }));
vi.mock('../../services/paper-summary.service.js', () => ({ paperSummaryService: {} }));
vi.mock('../../services/application-case-extraction.service.js', () => ({ applicationCaseExtractionService: {} }));
vi.mock('../../services/video-content-analysis.service.js', () => ({ videoContentAnalysisService: {} }));
vi.mock('../../services/event-video-brief.service.js', () => ({ eventVideoBriefService: {} }));
vi.mock('../../services/tech-trend-pipeline.service.js', () => ({
  runTechTrendPipeline: h.runPipeline,
  DEFAULT_PIPELINE_CRON: '30 5 * * *',
  PIPELINE_TASK_NAME: 'tech-trend-pipeline',
  isStartupChainRunning: h.chainRunning,
}));
vi.mock('../../services/weekly-brief.service.js', () => ({
  runWeeklyBrief: h.runWeeklyBrief,
  DEFAULT_WEEKLY_BRIEF_CRON: '0 8 * * 1',
  WEEKLY_BRIEF_TASK_NAME: 'weekly-brief',
}));
vi.mock('../../services/argos-i-export.service.js', () => ({
  runArgosIExport: h.runArgosIExport,
  setUpstreamBusyProvider: h.setUpstreamBusyProvider,
}));
vi.mock('../../services/argos-i-requests-runtime.js', () => ({ runArgosIRequestsTask: h.runRequestsTask }));
vi.mock('../../services/demand-signal-extraction.service.js', () => ({ runDemandSignalsTask: h.runDemandSignals }));
vi.mock('../../services/demand-analysis.service.js', () => ({ runDemandAnalysisTask: h.runDemandAnalysis }));
vi.mock('../../services/data-coverage.service.js', () => ({
  getDataCoverageService: () => ({ runSnapshotTask: h.runCoverageSnapshot }),
}));

async function load() {
  vi.resetModules();
  const mod = await import('../../services/scheduler.service.js');
  return mod.schedulerService;
}

const cronCalls = () => h.schedule.mock.calls.map((c) => ({ expr: c[0] as string, fn: c[1] as () => Promise<void>, opts: c[2] }));

beforeEach(() => {
  h.schedule.mockReset().mockImplementation(() => ({ stop: vi.fn() }));
  h.runPipeline.mockReset().mockResolvedValue(null);
  h.runWeeklyBrief.mockReset().mockResolvedValue({ outcome: 'created' });
  h.runArgosIExport.mockReset().mockResolvedValue({ outcome: 'created' });
  h.runCoverageSnapshot.mockReset().mockResolvedValue({ outcome: 'saved' });
  h.runRequestsTask.mockReset().mockResolvedValue({ outcome: 'ok', processed: 0 });
  h.runDemandSignals.mockReset().mockResolvedValue({ outcome: 'disabled' });
  h.runDemandAnalysis.mockReset().mockResolvedValue({ outcome: 'disabled', analysisId: null });
  h.setUpstreamBusyProvider.mockReset();
  h.chainRunning.mockReset().mockReturnValue(false);
  delete process.env.CRON_TECH_TREND_PIPELINE;
  delete process.env.CRON_WEEKLY_BRIEF;
  delete process.env.CRON_ARGOS_I_EXPORT;
  delete process.env.CRON_DATA_COVERAGE_SNAPSHOT;
  delete process.env.CRON_ARGOS_I_REQUESTS;
  delete process.env.CRON_DEMAND_SIGNALS;
  delete process.env.CRON_DEMAND_ANALYSIS;
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('scheduler: tech-trend-pipeline', () => {
  it('registers 11 tasks; pipeline defaults to 30 5 * * * in KST; weekly brief 0 8 * * 1; argos-i-export 0 7 * * *; data-coverage-snapshot 30 6 * * *; argos-i-requests every minute; demand-signals 50 5 * * *; demand-analysis 15 6 * * *; existing 4 unchanged', async () => {
    const log = vi.spyOn(console, 'log');
    const s = await load();
    s.init();
    const status = s.getStatus().tasks;
    expect(status.map((t) => t.name)).toEqual(['scoring', 'audit', 'briefing', 'video-tagging', 'tech-trend-pipeline', 'weekly-brief', 'argos-i-export', 'data-coverage-snapshot', 'argos-i-requests', 'demand-signals', 'demand-analysis']);
    expect(Object.fromEntries(status.map((t) => [t.name, t.cron]))).toEqual({
      scoring: '0 2 * * 1', audit: '0 3 * * 1', briefing: '0 4 * * 1', 'video-tagging': '0 4 * * *', 'tech-trend-pipeline': '30 5 * * *',
      'weekly-brief': '0 8 * * 1', 'argos-i-export': '0 7 * * *', 'data-coverage-snapshot': '30 6 * * *', 'argos-i-requests': '* * * * *', 'demand-signals': '50 5 * * *',
      'demand-analysis': '15 6 * * *',
    });
    expect(log).toHaveBeenCalledWith('[Scheduler] Initialized with 11 tasks');
    for (const c of cronCalls()) expect(c.opts).toMatchObject({ timezone: 'Asia/Seoul' });
  });

  it('argos-i-requests: the cron handler and trigger() run the requests task; CRON_ARGOS_I_REQUESTS overrides the schedule', async () => {
    process.env.CRON_ARGOS_I_REQUESTS = '*/2 * * * *';
    const s = await load();
    s.init();
    expect(s.getStatus().tasks.find((t) => t.name === 'argos-i-requests')?.cron).toBe('*/2 * * * *');
    const c = cronCalls().find((x) => x.expr === '*/2 * * * *')!;
    await c.fn();
    expect(h.runRequestsTask).toHaveBeenCalledTimes(1);
    expect(s.isTaskRunning('argos-i-requests')).toBe(false);
    expect(await s.trigger('argos-i-requests')).toMatchObject({ success: true });
    await vi.waitFor(() => expect(h.runRequestsTask).toHaveBeenCalledTimes(2));
  });

  it('demand-signals: label, cron handler and trigger() run the task; CRON_DEMAND_SIGNALS overrides the schedule; no second run while one is in progress', async () => {
    process.env.CRON_DEMAND_SIGNALS = '10 3 * * *';
    const s = await load();
    s.init();
    const task = s.getStatus().tasks.find((t) => t.name === 'demand-signals')!;
    expect(task).toMatchObject({ label: '수요 사례 추출', cron: '10 3 * * *' });
    const c = cronCalls().find((x) => x.expr === '10 3 * * *')!;
    expect(c.opts).toMatchObject({ timezone: 'Asia/Seoul' });
    await c.fn();
    expect(h.runDemandSignals).toHaveBeenCalledTimes(1);
    expect(s.isTaskRunning('demand-signals')).toBe(false);
    let release!: () => void;
    h.runDemandSignals.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    expect(await s.trigger('demand-signals')).toMatchObject({ success: true });
    await vi.waitFor(() => expect(h.runDemandSignals).toHaveBeenCalledTimes(2));
    expect(await s.trigger('demand-signals')).toEqual({ success: false, message: 'Task demand-signals is already running' });
    await c.fn();
    expect(h.runDemandSignals).toHaveBeenCalledTimes(2);
    release();
    await vi.waitFor(() => expect(s.isTaskRunning('demand-signals')).toBe(false));
  });

  it('demand-analysis: label, cron handler and trigger() run the task; CRON_DEMAND_ANALYSIS overrides the schedule; no second run while one is in progress', async () => {
    process.env.CRON_DEMAND_ANALYSIS = '20 7 * * *';
    const s = await load();
    s.init();
    const task = s.getStatus().tasks.find((t) => t.name === 'demand-analysis')!;
    expect(task).toMatchObject({ label: '수요 분석 문장 생성', cron: '20 7 * * *' });
    const c = cronCalls().find((x) => x.expr === '20 7 * * *')!;
    expect(c.opts).toMatchObject({ timezone: 'Asia/Seoul' });
    await c.fn();
    expect(h.runDemandAnalysis).toHaveBeenCalledTimes(1);
    expect(s.isTaskRunning('demand-analysis')).toBe(false);
    let release!: () => void;
    h.runDemandAnalysis.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    expect(await s.trigger('demand-analysis')).toMatchObject({ success: true });
    await vi.waitFor(() => expect(h.runDemandAnalysis).toHaveBeenCalledTimes(2));
    expect(await s.trigger('demand-analysis')).toEqual({ success: false, message: 'Task demand-analysis is already running' });
    release();
    await vi.waitFor(() => expect(s.isTaskRunning('demand-analysis')).toBe(false));
  });

  it('CRON_TECH_TREND_PIPELINE overrides the schedule', async () => {
    process.env.CRON_TECH_TREND_PIPELINE = '15 6 * * *';
    const s = await load();
    s.init();
    expect(s.getStatus().tasks.find((t) => t.name === 'tech-trend-pipeline')?.cron).toBe('15 6 * * *');
  });

  it('the cron handler runs the pipeline with reason=cron', async () => {
    const s = await load();
    s.init();
    const pipelineCron = cronCalls().find((c) => c.expr === '30 5 * * *')!;
    await pipelineCron.fn();
    expect(h.runPipeline).toHaveBeenCalledWith({ reason: 'cron' });
    expect(s.isTaskRunning('tech-trend-pipeline')).toBe(false);
  });

  it('trigger() reaches the pipeline (switch case) with manual / startup reason', async () => {
    const s = await load();
    s.init();
    expect(await s.trigger('tech-trend-pipeline')).toMatchObject({ success: true });
    await vi.waitFor(() => expect(h.runPipeline).toHaveBeenCalledWith({ reason: 'manual' }));
    await vi.waitFor(() => expect(s.isTaskRunning('tech-trend-pipeline')).toBe(false));
    await s.trigger('tech-trend-pipeline', 'startup');
    await vi.waitFor(() => expect(h.runPipeline).toHaveBeenLastCalledWith({ reason: 'startup' }));
  });

  it('does not start a second run while one is in progress (trigger and cron)', async () => {
    const s = await load();
    s.init();
    let release!: () => void;
    h.runPipeline.mockImplementation(() => new Promise<null>((r) => { release = () => r(null); }));
    expect((await s.trigger('tech-trend-pipeline')).success).toBe(true);
    await vi.waitFor(() => expect(h.runPipeline).toHaveBeenCalledTimes(1));
    expect(s.isTaskRunning('tech-trend-pipeline')).toBe(true);
    expect(await s.trigger('tech-trend-pipeline')).toEqual({ success: false, message: 'Task tech-trend-pipeline is already running' });
    await cronCalls().find((c) => c.expr === '30 5 * * *')!.fn();
    expect(h.runPipeline).toHaveBeenCalledTimes(1);
    release();
    await vi.waitFor(() => expect(s.isTaskRunning('tech-trend-pipeline')).toBe(false));
  });

  it('isTaskRunning is false for unknown tasks; unknown trigger is rejected', async () => {
    const s = await load();
    s.init();
    expect(s.isTaskRunning('nope')).toBe(false);
    expect((await s.trigger('nope')).success).toBe(false);
  });

  it('weekly-brief: CRON_WEEKLY_BRIEF overrides the schedule', async () => {
    process.env.CRON_WEEKLY_BRIEF = '30 9 * * 1';
    const s = await load();
    s.init();
    expect(s.getStatus().tasks.find((t) => t.name === 'weekly-brief')?.cron).toBe('30 9 * * 1');
  });

  it('weekly-brief: the cron handler runs with reason=cron', async () => {
    const s = await load();
    s.init();
    await cronCalls().find((c) => c.expr === '0 8 * * 1')!.fn();
    expect(h.runWeeklyBrief).toHaveBeenCalledWith({ reason: 'cron' });
    expect(s.isTaskRunning('weekly-brief')).toBe(false);
  });

  it('weekly-brief: trigger() reaches the service (switch case) with startup reason', async () => {
    const s = await load();
    s.init();
    expect(await s.trigger('weekly-brief', 'startup')).toMatchObject({ success: true });
    await vi.waitFor(() => expect(h.runWeeklyBrief).toHaveBeenCalledWith({ reason: 'startup' }));
  });

  it('argos-i-export: CRON_ARGOS_I_EXPORT overrides the schedule', async () => {
    process.env.CRON_ARGOS_I_EXPORT = '30 7 * * *';
    const s = await load();
    s.init();
    expect(s.getStatus().tasks.find((t) => t.name === 'argos-i-export')?.cron).toBe('30 7 * * *');
  });

  it('argos-i-export: the cron handler runs with reason=cron in Asia/Seoul', async () => {
    const s = await load();
    s.init();
    const call = cronCalls().find((c) => c.expr === '0 7 * * *')!;
    expect(call.opts).toMatchObject({ timezone: 'Asia/Seoul' });
    await call.fn();
    expect(h.runArgosIExport).toHaveBeenCalledWith({ reason: 'cron' });
    expect(s.isTaskRunning('argos-i-export')).toBe(false);
  });

  it('argos-i-export: trigger() reaches the service (switch case) with manual / startup reason', async () => {
    const s = await load();
    s.init();
    expect(await s.trigger('argos-i-export', 'startup')).toMatchObject({ success: true });
    await vi.waitFor(() => expect(h.runArgosIExport).toHaveBeenCalledWith({ reason: 'startup' }));
    await vi.waitFor(() => expect(s.isTaskRunning('argos-i-export')).toBe(false));
    await s.trigger('argos-i-export');
    await vi.waitFor(() => expect(h.runArgosIExport).toHaveBeenLastCalledWith({ reason: 'manual' }));
  });

  it('argos-i-export: the upstream-busy provider covers video-tagging, the pipeline and the startup chain', async () => {
    const s = await load();
    s.init();
    expect(h.setUpstreamBusyProvider).toHaveBeenCalledTimes(1);
    const busy = h.setUpstreamBusyProvider.mock.calls[0]![0] as () => boolean;
    expect(busy()).toBe(false);
    h.chainRunning.mockReturnValue(true);
    expect(busy()).toBe(true);
    h.chainRunning.mockReturnValue(false);
    let release!: () => void;
    h.runPipeline.mockImplementation(() => new Promise<null>((r) => { release = () => r(null); }));
    await s.trigger('tech-trend-pipeline');
    await vi.waitFor(() => expect(busy()).toBe(true));
    release();
    await vi.waitFor(() => expect(busy()).toBe(false));
  });
  it('data-coverage-snapshot: CRON_DATA_COVERAGE_SNAPSHOT overrides the schedule', async () => {
    process.env.CRON_DATA_COVERAGE_SNAPSHOT = '45 6 * * *';
    const s = await load();
    s.init();
    expect(s.getStatus().tasks.find((t) => t.name === 'data-coverage-snapshot')?.cron).toBe('45 6 * * *');
  });

  it('data-coverage-snapshot: the cron handler runs the snapshot task in Asia/Seoul; trigger() reaches it', async () => {
    const s = await load();
    s.init();
    const call = cronCalls().find((c) => c.expr === '30 6 * * *')!;
    expect(call.opts).toMatchObject({ timezone: 'Asia/Seoul' });
    await call.fn();
    expect(h.runCoverageSnapshot).toHaveBeenCalledTimes(1);
    expect(s.isTaskRunning('data-coverage-snapshot')).toBe(false);
    expect(await s.trigger('data-coverage-snapshot')).toMatchObject({ success: true });
    await vi.waitFor(() => expect(h.runCoverageSnapshot).toHaveBeenCalledTimes(2));
  });
});
