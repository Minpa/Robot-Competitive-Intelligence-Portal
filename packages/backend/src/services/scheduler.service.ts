/**
 * SchedulerService - 주기적 자동화 스케줄러
 *
 * node-cron 기반으로 스코어링, 데이터 감사, 전략 브리핑을
 * 주간 자동 실행한다. 서버 시작 시 미실행 작업 보충 실행.
 */

import cron from 'node-cron';
import { desc, eq } from 'drizzle-orm';
import { db, pipelineRuns, pipelineStepLogs } from '../db/index.js';
import { scoringPipelineService } from './scoring-pipeline.service.js';
import { dataAuditService } from './data-audit.service.js';
import { strategicAIAgentService } from './strategic-ai-agent.service.js';
import { warRoomLgRobotService } from './war-room-lg-robot.service.js';
import { videoTaggingService } from './video-tagging.service.js';
import { videoDbSyncService } from './video-db-sync.service.js';
import { specEnrichmentService } from './spec-enrichment.service.js';
import { paperSummaryService } from './paper-summary.service.js';
import { applicationCaseExtractionService } from './application-case-extraction.service.js';
import { videoContentAnalysisService } from './video-content-analysis.service.js';
import { eventVideoBriefService } from './event-video-brief.service.js';
import { runTechTrendPipeline, DEFAULT_PIPELINE_CRON, PIPELINE_TASK_NAME, isStartupChainRunning, type PipelineReason } from './tech-trend-pipeline.service.js';
import { runWeeklyBrief, DEFAULT_WEEKLY_BRIEF_CRON, WEEKLY_BRIEF_TASK_NAME } from './weekly-brief.service.js';
import { runArgosIExport, setUpstreamBusyProvider } from './argos-i-export.service.js';
import { ARGOS_I_EXPORT_TASK_NAME, DEFAULT_ARGOS_I_EXPORT_CRON } from './argos-i-export-config.js';
import { runArgosIRequestsTask } from './argos-i-requests-runtime.js';
import { ARGOS_I_REQUESTS_TASK_NAME, resolveArgosIRequestsCron } from './argos-i-requests-config.js';
import { getDataCoverageService } from './data-coverage.service.js';
import { DATA_COVERAGE_SNAPSHOT_TASK_NAME, DEFAULT_DATA_COVERAGE_SNAPSHOT_CRON } from './data-coverage-snapshot.js';
import { runDemandSignalsTask } from './demand-signal-extraction.service.js';
import { DEMAND_SIGNALS_TASK_LABEL, DEMAND_SIGNALS_TASK_NAME, resolveDemandCron } from './demand-signals-config.js';
import { runDemandAnalysisTask } from './demand-analysis.service.js';
import { DEMAND_ANALYSIS_TASK_LABEL, DEMAND_ANALYSIS_TASK_NAME, resolveDemandAnalysisCron } from './demand-analysis-config.js';

// ── Types ──

interface ScheduledTask {
  name: string;
  label: string;
  cron: string;
  lastRun: Date | null;
  nextRun: Date | null;
  isRunning: boolean;
  job: cron.ScheduledTask | null;
}

export interface SchedulerStatus {
  tasks: {
    name: string;
    label: string;
    cron: string;
    lastRun: string | null;
    nextRun: string | null;
    isRunning: boolean;
  }[];
}

export interface PipelineHistoryEntry {
  id: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
  totalDurationMs: number | null;
  steps: {
    stepName: string;
    status: string;
    durationMs: number | null;
    successCount: number | null;
    failureCount: number | null;
    errorMessage: string | null;
  }[];
}

// ── Default schedules (env-overridable) ──

const SCHEDULE_SCORING = process.env.CRON_SCORING || '0 2 * * 1';       // Mon 02:00
const SCHEDULE_AUDIT = process.env.CRON_AUDIT || '0 3 * * 1';           // Mon 03:00
const SCHEDULE_BRIEFING = process.env.CRON_BRIEFING || '0 4 * * 1';     // Mon 04:00
const SCHEDULE_VIDEO_TAGGING = process.env.CRON_VIDEO_TAGGING || '0 4 * * *'; // 매일 04:00 (크롤러 수집 후)
const SCHEDULE_TECH_TREND_PIPELINE = process.env.CRON_TECH_TREND_PIPELINE || DEFAULT_PIPELINE_CRON; // 매일 05:30 KST (태깅 체인 이후)
const SCHEDULE_WEEKLY_BRIEF = process.env.CRON_WEEKLY_BRIEF || DEFAULT_WEEKLY_BRIEF_CRON; // 매주 월 08:00 KST (직전 월~일 주간 브리프)
const SCHEDULE_ARGOS_I_EXPORT = process.env.CRON_ARGOS_I_EXPORT || DEFAULT_ARGOS_I_EXPORT_CRON; // 매일 07:00 KST (ARGOS_I 일일 스냅샷 번들)
const SCHEDULE_ARGOS_I_REQUESTS = resolveArgosIRequestsCron(); // 매분 (ARGOS_I 요청 폴러, CRON_ARGOS_I_REQUESTS 로 변경)
const SCHEDULE_DATA_COVERAGE_SNAPSHOT = process.env.CRON_DATA_COVERAGE_SNAPSHOT || DEFAULT_DATA_COVERAGE_SNAPSHOT_CRON; // 매일 06:30 KST (데이터 커버리지 일일 스냅샷)
const SCHEDULE_DEMAND_SIGNALS = resolveDemandCron(); // 매일 05:50 KST (수요 사례 추출, CRON_DEMAND_SIGNALS 로 변경)
const SCHEDULE_DEMAND_ANALYSIS = resolveDemandAnalysisCron(); // 매일 06:15 KST (수요 분석 문장 생성, CRON_DEMAND_ANALYSIS 로 변경)

class SchedulerService {
  private tasks: Map<string, ScheduledTask> = new Map();
  private initialized = false;

  /**
   * Initialize scheduler — call once after server starts
   */
  init() {
    if (this.initialized) return;
    this.initialized = true;

    // Register tasks
    this.registerTask('scoring', '스코어링 파이프라인', SCHEDULE_SCORING, () => this.runScoring());
    this.registerTask('audit', '데이터 감사', SCHEDULE_AUDIT, () => this.runAudit());
    this.registerTask('briefing', '전략 AI 브리핑', SCHEDULE_BRIEFING, () => this.runBriefing());
    this.registerTask('video-tagging', '영상 AI 태깅', SCHEDULE_VIDEO_TAGGING, () => this.runVideoTagging());

    this.registerTask(PIPELINE_TASK_NAME, '기술 트렌드 분석 파이프라인', SCHEDULE_TECH_TREND_PIPELINE, async () => {
      await runTechTrendPipeline({ reason: 'cron' });
    });

    this.registerTask(WEEKLY_BRIEF_TASK_NAME, '주간 브리프 생성', SCHEDULE_WEEKLY_BRIEF, async () => {
      await runWeeklyBrief({ reason: 'cron' });
    });

    // ARGOS_I 일일 스냅샷: 상류 작업(영상 태깅 체인·기술 트렌드 파이프라인·기동 체인)이 돌면 서비스가 대기한다
    setUpstreamBusyProvider(() => this.isTaskRunning('video-tagging') || this.isTaskRunning(PIPELINE_TASK_NAME) || isStartupChainRunning());
    this.registerTask(ARGOS_I_EXPORT_TASK_NAME, 'ARGOS_I 일일 스냅샷 내보내기', SCHEDULE_ARGOS_I_EXPORT, async () => {
      await runArgosIExport({ reason: 'cron' });
    });

    // 데이터 커버리지 일일 스냅샷(읽기 전용 집계 → data_migrations 한 행). DISABLE_DATA_COVERAGE_SNAPSHOT=true 면 태스크는 등록되나 실행 시 아무것도 하지 않는다
    this.registerTask(DATA_COVERAGE_SNAPSHOT_TASK_NAME, '데이터 커버리지 일일 스냅샷', SCHEDULE_DATA_COVERAGE_SNAPSHOT, () => this.runDataCoverageSnapshot());

    // ARGOS_I 요청 폴러(큐 선점·예산·승인 게이트). ARGOS_I_REQUESTS_ENABLED 가 true 가 아니거나 DISABLE_ARGOS_I_REQUESTS=true 면 태스크는 등록되나 실행 시 아무것도 하지 않는다
    this.registerTask(ARGOS_I_REQUESTS_TASK_NAME, 'ARGOS_I 요청 처리', SCHEDULE_ARGOS_I_REQUESTS, async () => {
      await runArgosIRequestsTask();
    }, true); // 매분 실행되므로 시작·완료 로그는 생략한다 (처리 건이 있을 때 폴러가 한 줄 로그를 남긴다)

    // 수요 사례 추출(수집된 기사·영상 메타데이터 → robot_demand_signals). DISABLE_DEMAND_SIGNALS=true 면 태스크는 등록되나 실행 시 아무것도 하지 않는다
    this.registerTask(DEMAND_SIGNALS_TASK_NAME, DEMAND_SIGNALS_TASK_LABEL, SCHEDULE_DEMAND_SIGNALS, async () => {
      await runDemandSignalsTask();
    });

    // 수요 분석 문장 생성(리포트의 기술 제안 문장과 해석 초안 → robot_demand_analyses). DISABLE_DEMAND_ANALYSIS=true 면 태스크는 등록되나 실행 시 아무것도 하지 않는다
    this.registerTask(DEMAND_ANALYSIS_TASK_NAME, DEMAND_ANALYSIS_TASK_LABEL, SCHEDULE_DEMAND_ANALYSIS, async () => {
      await runDemandAnalysisTask();
    });

    console.log('[Scheduler] Initialized with 11 tasks');
  }

  private registerTask(name: string, label: string, cronExpr: string, handler: () => Promise<void>, quiet = false) {
    const job = cron.schedule(cronExpr, async () => {
      const task = this.tasks.get(name);
      if (!task || task.isRunning) return;

      task.isRunning = true;
      if (!quiet) console.log(`[Scheduler] Starting task: ${name}`);
      try {
        await handler();
        task.lastRun = new Date();
        if (!quiet) console.log(`[Scheduler] Completed task: ${name}`);
      } catch (err) {
        console.error(`[Scheduler] Task failed: ${name}`, err);
      } finally {
        task.isRunning = false;
      }
    }, { scheduled: true, timezone: 'Asia/Seoul' });

    this.tasks.set(name, {
      name,
      label,
      cron: cronExpr,
      lastRun: null,
      nextRun: null,
      isRunning: false,
      job,
    });
  }

  /**
   * Manually trigger a task by name
   */
  async trigger(taskName: string, reason: Exclude<PipelineReason, 'cron'> = 'manual'): Promise<{ success: boolean; message: string }> {
    const task = this.tasks.get(taskName);
    if (!task) {
      return { success: false, message: `Unknown task: ${taskName}` };
    }
    if (task.isRunning) {
      return { success: false, message: `Task ${taskName} is already running` };
    }

    task.isRunning = true;
    // Run async — don't await so the API responds immediately
    const run = async () => {
      try {
        switch (taskName) {
          case 'scoring': await this.runScoring(); break;
          case 'audit': await this.runAudit(); break;
          case 'briefing': await this.runBriefing(); break;
          case 'video-tagging': await this.runVideoTagging(); break;
          case PIPELINE_TASK_NAME: await runTechTrendPipeline({ reason }); break;
          case WEEKLY_BRIEF_TASK_NAME: await runWeeklyBrief({ reason }); break;
          case ARGOS_I_EXPORT_TASK_NAME: await runArgosIExport({ reason }); break;
          case DATA_COVERAGE_SNAPSHOT_TASK_NAME: await this.runDataCoverageSnapshot(); break;
          case ARGOS_I_REQUESTS_TASK_NAME: await runArgosIRequestsTask(); break;
          case DEMAND_SIGNALS_TASK_NAME: await runDemandSignalsTask(); break;
          case DEMAND_ANALYSIS_TASK_NAME: await runDemandAnalysisTask(); break;
        }
        task.lastRun = new Date();
      } catch (err) {
        console.error(`[Scheduler] Manual trigger failed: ${taskName}`, err);
      } finally {
        task.isRunning = false;
      }
    };
    run().catch(() => {});

    return { success: true, message: `Task ${taskName} triggered` };
  }

  /**
   * 태스크 실행 중 여부 (등록되지 않은 태스크는 false)
   */
  isTaskRunning(name: string): boolean {
    return this.tasks.get(name)?.isRunning ?? false;
  }

  /**
   * Get status of all scheduled tasks
   */
  getStatus(): SchedulerStatus {
    const tasks = Array.from(this.tasks.values()).map(t => ({
      name: t.name,
      label: t.label,
      cron: t.cron,
      lastRun: t.lastRun?.toISOString() || null,
      nextRun: null as string | null,
      isRunning: t.isRunning,
    }));
    return { tasks };
  }

  /**
   * Get recent pipeline execution history
   */
  async getPipelineHistory(limit = 20): Promise<PipelineHistoryEntry[]> {
    const runs = await db
      .select()
      .from(pipelineRuns)
      .orderBy(desc(pipelineRuns.startedAt))
      .limit(limit);

    const entries: PipelineHistoryEntry[] = [];

    for (const run of runs) {
      const steps = await db
        .select({
          stepName: pipelineStepLogs.stepName,
          completedAt: pipelineStepLogs.completedAt,
          durationMs: pipelineStepLogs.durationMs,
          successCount: pipelineStepLogs.successCount,
          failureCount: pipelineStepLogs.failureCount,
          errorMessage: pipelineStepLogs.errorMessage,
        })
        .from(pipelineStepLogs)
        .where(eq(pipelineStepLogs.runId, run.id));

      entries.push({
        id: run.id,
        status: run.status,
        startedAt: run.startedAt.toISOString(),
        completedAt: run.completedAt?.toISOString() || null,
        totalDurationMs: run.totalDurationMs,
        steps: steps.map(s => ({
          stepName: s.stepName,
          status: s.completedAt ? (s.errorMessage ? 'error' : 'success') : 'running',
          durationMs: s.durationMs,
          successCount: s.successCount,
          failureCount: s.failureCount,
          errorMessage: s.errorMessage,
        })),
      });
    }

    return entries;
  }

  // ── Task Implementations ──

  private async runScoring() {
    await scoringPipelineService.runFullPipeline('scheduler');
  }

  private async runDataCoverageSnapshot() {
    const r = await getDataCoverageService().runSnapshotTask();
    console.log(`[DataCoverage] snapshot task: ${r.outcome}`);
  }

  private async runAudit() {
    await dataAuditService.runFullAudit();
  }

  private async runVideoTagging() {
    await videoTaggingService.run();
    // 태깅 직후 카탈로그 연동 (기업 자동생성/영상-로봇 링크/후보큐)
    try {
      await videoDbSyncService.run();
    } catch (err) {
      console.error('[Scheduler] Video DB sync failed:', err);
    }
    // 연동 직후 스펙 미확보 로봇 자동 보강
    try {
      await specEnrichmentService.run();
    } catch (err) {
      console.error('[Scheduler] Spec enrichment failed:', err);
    }
    // arXiv 논문 한글 요약 보강
    try {
      await paperSummaryService.run();
    } catch (err) {
      console.error('[Scheduler] Paper summary failed:', err);
    }
    // 기사·영상에서 도입/적용 사례 추출 → 후보큐
    try {
      await applicationCaseExtractionService.run();
    } catch (err) {
      console.error('[Scheduler] App case extraction failed:', err);
    }
    // 영상 내용 상세 분석 (Gemini) — 텍스트 태깅 이후 실행
    try {
      await videoContentAnalysisService.run();
    } catch (err) {
      console.error('[Scheduler] Video content analysis failed:', err);
    }
    // 이벤트 특집 영상 브리프 (예: WRC 2026)
    try {
      await eventVideoBriefService.run();
    } catch (err) {
      console.error('[Scheduler] Event video brief failed:', err);
    }
  }

  private async runBriefing() {
    try {
      const lgRobots = await warRoomLgRobotService.getLgRobots();
      for (const robot of lgRobots) {
        await strategicAIAgentService.generateBriefing(robot.id, 'scheduled');
      }
    } catch (err) {
      console.error('[Scheduler] Briefing generation failed:', err);
    }
  }
}

export const schedulerService = new SchedulerService();
