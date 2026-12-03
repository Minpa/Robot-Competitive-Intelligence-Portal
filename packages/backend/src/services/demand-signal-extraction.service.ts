/**
 * DemandSignalExtractionService — 이미 수집된 기사·영상의 메타데이터에서 수요 사례를 뽑는다.
 *
 * 한 번 실행의 흐름
 *  1. 기존 적용 사례(application_cases) 중 영상 주소가 https 인 행을 수요 사례로 옮긴다 (멱등, LLM 불필요).
 *  2. 사전 필터(DEMAND_PREFILTER)에 걸리고 아직 처리하지 않은 자료를 최신순으로 골라 12건씩 LLM 에 보낸다.
 *  3. LLM 은 enum·이름·숫자·날짜만 돌려준다. 문장과 URL 은 받지 않는다 (요약 문장은 규칙으로 조립하고, 출처는 DB 의 자료 주소를 쓴다).
 *  4. 근거 대조(원문에 없는 값은 null) → 카탈로그 매칭 → 폼팩터 결정 → 근거 등급 → 자동 반영 판단 → 중복 병합 또는 새 행.
 *  5. 처리한 자료는 사례든 아니든 extracted_metadata.demandChecked 로 표시한다. LLM 호출이 실패한 배치는 표시하지 않아 다음 실행에서 다시 시도한다.
 *  6. 실행 요약을 data_migrations `demand-signals:last` 에 저장하고 집계 캐시를 무효화한다.
 *
 * 안전 원칙
 *  - 새 크롤링 없음. 기사 원문(content)은 읽지 않는다.
 *  - 프롬프트 인젝션 방어: 지시문은 시스템 영역에만, 외부 텍스트는 데이터 블록에만 둔다. 입력 가드가 지시문 패턴을 탐지한 자료의 사례는 자동 반영하지 않는다.
 *  - 출력은 스키마(enum·길이·범위)로 걸러 통과한 값만 쓴다.
 *  - ANTHROPIC_API_KEY 없으면 추출은 하지 않는다 (`skipped: 'no_api_key'`).
 *  - 같은 프로세스에서 동시에 두 번 돌지 않는다.
 */

import Anthropic from '@anthropic-ai/sdk';
import {
  FORM_FACTORS,
  FORM_FACTOR_IDS,
  INDUSTRIES,
  INDUSTRY_IDS,
  REGION_IDS,
  REGION_LABEL_KO,
  SIGNAL_TYPES,
  SIGNAL_TYPE_IDS,
  TASKS,
  TASK_IDS,
  UNITS_KIND_IDS,
  UNITS_KIND_LABEL_KO,
  isIndustryId,
  isRegionId,
  isSignalTypeId,
  isTaskId,
  type SignalTypeId,
} from '../types/demand-taxonomy.js';
import type { DemandRunSummary } from '../types/demand-signals.js';
import { LLM_INPUT_LIMITS, buildUserMessage, fitItemsToBudget, sanitizeExternalText, type SanitizeResult } from './llm-input-guard.js';
import { parseJsonStrict, sanitizeObject, safeHttpsUrl, type FieldRule } from './llm-output-guard.js';
import { composeSystemPrompt, JSON_ONLY_NOTICE, NO_URL_NOTICE } from './llm-guard-prompts.js';
import { createRejectCollector, recordInputGuard, recordOutputReject } from './llm-guard-metrics.js';
import { aiUsageService } from './ai-usage.service.js';
import { extractText, type AnthropicMessagesClient } from './anthropic-models.js';
import { DEFAULT_EXTRACTION_MODEL } from './llm-default-models.js';
import { dataMigrationService } from './data-migration.service.js';
import { invalidateDemandOverviewCache } from './demand-overview-cache.js';
import { mapAppCaseToSignal } from './demand-app-case-map.js';
import { catalogNameKeys, decideFormFactor, matchCatalog, type CatalogCompany, type CatalogRobot } from './demand-form-factor.js';
import { ymdKst } from './demand-shared.js';
import { buildMergePatch, chooseMergeTarget, dedupeKeyParts, joinDedupeKey, type ExtraSource } from './demand-signal-dedupe.js';
import { groundSignal, prepareGroundingText, type GroundingText } from './demand-signal-grounding.js';
import { decideEvidenceGrade, decideReviewState, isAutoAcceptEnabled } from './demand-signal-review.js';
import { corroboratesSignalType } from './demand-signal-rules.js';
import { runCatchupRounds, type CatchupResult } from './demand-signal-catchup.js';
import { demandSignalStore, type DemandSignalStore, type PendingArticle } from './demand-signal-store.js';
import { buildSummaryKo, type SummaryInput } from './demand-signal-summary.js';
import {
  DEMAND_BATCH_SIZE,
  DEMAND_LAST_RUN_KEY,
  DEMAND_MAX_PER_RUN_LIMIT,
  DEMAND_MAX_SIGNALS_PER_ITEM,
  isDemandSignalsDisabled,
  resolveDemandLookbackDays,
  resolveDemandMaxPerRun,
} from './demand-signals-config.js';

// 사전 필터는 순수 모듈(demand-signal-rules)에 두고 여기서 다시 내보낸다 (SQL 과 테스트가 같은 규칙을 쓴다)
export { DEMAND_PREFILTER, DEMAND_PREFILTER_SOURCE } from './demand-signal-rules.js';

const MODEL = process.env.DEMAND_SIGNAL_MODEL || DEFAULT_EXTRACTION_MODEL;
const POINT = 'demand_signals';
/** 한 배치 데이터 블록의 직렬화 길이 상한 (12건 × 제목·요약·설명·영상 요약 상한 합보다 조금 크게) */
const ITEM_BUDGET = 26_000;
const MAX_OUTPUT_TOKENS = 4000;
const NAME_MAX = 120;

// ── 지시문 ────────────────────────────────────────────────────────

const glossary = <T extends string>(ids: readonly T[], label: (id: T) => string) => ids.map((id) => `${id}=${label(id)}`).join(', ');

/** 지시문에는 외부 텍스트가 들어가지 않는다 (분류 체계의 id 와 이름만 쓴다) */
export const DEMAND_SYSTEM_PROMPT = composeSystemPrompt(
  `로봇 관련 기사·영상의 제목과 요약 텍스트 목록을 받는다. 사용자 메시지의 데이터 블록에 items 가 있고, 각 항목은 id, title, summary, description, videoSummary 를 가진다.

각 항목이 로봇의 실제 도입 계획·실증·현장 배치·수주·양산·중단 중 하나를 다루는지 판단하라. 해당하면 아래 필드를 **항목의 텍스트에 적힌 내용만으로** 채운다. 텍스트에 없는 값은 null 로 둔다 (추측 금지). 펀딩·논문·주가·단순 제품 소개·전시 시연은 사례가 아니므로 결과에서 생략한다.

필드:
- id: 항목의 id 그대로
- signalType: ${glossary(SIGNAL_TYPE_IDS, (id) => SIGNAL_TYPES[id].labelKo)}
- formFactor: ${glossary(FORM_FACTOR_IDS, (id) => FORM_FACTORS[id].labelKo)}
- robotName: 텍스트에 적힌 로봇 모델 이름
- vendorName: 로봇을 만든(공급한) 회사 이름
- customerName: 로봇을 들인 회사 이름 (텍스트에 적힌 경우만)
- industry: ${glossary(INDUSTRY_IDS, (id) => INDUSTRIES[id].labelKo)}
- task: ${glossary(TASK_IDS, (id) => TASKS[id].labelKo)}
- region: 로봇이 쓰이는 현장의 지역. ${glossary(REGION_IDS, (id) => REGION_LABEL_KO[id])}
- units: 텍스트에 숫자로 적힌 로봇 대수 (정수). 없으면 null
- unitsKind: units 가 무엇을 센 것인지. ${glossary(UNITS_KIND_IDS, (id) => UNITS_KIND_LABEL_KO[id])}
- eventDate: 텍스트에 적힌 사건 날짜 (YYYY-MM-DD). 없으면 null

이름은 텍스트에 적힌 표기 그대로 쓴다. 문장이나 설명은 쓰지 않는다. 한 항목에서 사례는 최대 ${DEMAND_MAX_SIGNALS_PER_ITEM}건이다.

${JSON_ONLY_NOTICE} ${NO_URL_NOTICE}
JSON 배열로만 응답하라. 사례가 하나도 없으면 []:
[{"id":"i1","signalType":"deployment","formFactor":"biped_humanoid","robotName":"...","vendorName":"...","customerName":null,"industry":"logistics","task":"tote_transport","region":"us","units":null,"unitsKind":null,"eventDate":null}]`,
);

/** 출력 스키마 — 스키마에 없는 키는 버리고, enum·길이·범위를 벗어난 값은 폐기한다 */
function outputShape(itemIds: readonly string[]): Readonly<Record<string, FieldRule>> {
  return {
    id: { type: 'enum', allowed: itemIds },
    signalType: { type: 'enum', allowed: SIGNAL_TYPE_IDS },
    formFactor: { type: 'enum', allowed: FORM_FACTOR_IDS },
    robotName: { type: 'text', max: NAME_MAX },
    vendorName: { type: 'text', max: NAME_MAX },
    customerName: { type: 'text', max: NAME_MAX },
    industry: { type: 'enum', allowed: INDUSTRY_IDS },
    task: { type: 'enum', allowed: TASK_IDS },
    region: { type: 'enum', allowed: REGION_IDS },
    units: { type: 'number', min: 1, max: 10_000_000, integer: true },
    unitsKind: { type: 'enum', allowed: UNITS_KIND_IDS },
    eventDate: { type: 'text', max: 10 },
  };
}

interface AiCase {
  id: string;
  signalType: SignalTypeId;
  formFactor?: string;
  robotName?: string;
  vendorName?: string;
  customerName?: string;
  industry?: string;
  task?: string;
  region?: string;
  units?: number;
  unitsKind?: string;
  eventDate?: string;
}

interface PreparedItem {
  article: PendingArticle;
  /** LLM 에 보내는 정제 사본 */
  llmItem: { id: string; title: string; summary: string; description: string; videoSummary: string };
  guardResults: SanitizeResult[];
  /** 입력 가드가 지시문 패턴을 탐지했는지 */
  inputFlagged: boolean;
  grounding: GroundingText;
}

const stripMarks = (s: string) => s.replace(/\[\[|\]\]/g, '');

/** 자료 한 건을 LLM 입력과 근거 대조용 텍스트로 준비한다 (DB 원본은 바꾸지 않는다) */
export function prepareItem(article: PendingArticle, shortId: string): PreparedItem {
  const meta = article.meta ?? {};
  const gemini = meta.geminiAnalysis as { summaryKo?: unknown } | null | undefined;
  const title = sanitizeExternalText(article.title, { maxChars: LLM_INPUT_LIMITS.title });
  const summary = sanitizeExternalText(article.summary ?? '', { maxChars: LLM_INPUT_LIMITS.summary });
  const description = sanitizeExternalText(typeof meta.description === 'string' ? meta.description : '', { maxChars: LLM_INPUT_LIMITS.description });
  const videoSummary = sanitizeExternalText(typeof gemini?.summaryKo === 'string' ? gemini.summaryKo : '', { maxChars: LLM_INPUT_LIMITS.abstract });
  const guardResults = [title, summary, description, videoSummary];
  return {
    article,
    llmItem: { id: shortId, title: title.text, summary: summary.text, description: description.text, videoSummary: videoSummary.text },
    guardResults,
    inputFlagged: guardResults.some((r) => r.hits.length > 0),
    grounding: prepareGroundingText(guardResults.map((r) => stripMarks(r.text))),
  };
}

// ── 서비스 ────────────────────────────────────────────────────────

/**
 * 사례를 버린 사유. 실행 요약의 `dropped` 는 이 사유들을 합친 값이다 (요약에는 합계만 저장하고, 사유별 건수는 로그와 실행 결과로만 낸다).
 *  - no_vendor_or_robot   : 근거 대조 뒤 로봇과 공급사가 모두 비었다
 *  - bad_source_url       : 자료 주소가 https 공개 주소가 아니다
 *  - rejected_reappeared  : 반려된 사건이 다시 나왔다 (되살리지 않는다)
 *  - key_conflict         : 저장하는 사이 같은 키가 생겼다
 *  - store_failed         : 저장 중 오류
 *  - flagged_source       : 지시문 패턴이 탐지된 자료가 기존 행과 같은 사건이다 (출처 목록에도 붙이지 않는다)
 */
export type DemandDropReason = 'no_vendor_or_robot' | 'bad_source_url' | 'rejected_reappeared' | 'key_conflict' | 'store_failed' | 'flagged_source';
export type DemandDropCounts = Partial<Record<DemandDropReason, number>>;

export type DemandRunResult = { outcome: 'ok'; summary: DemandRunSummary; droppedReasons: DemandDropCounts } | { outcome: 'already_running' };

/** 한 번 실행 동안의 집계 (요약 + 버린 사유별 건수) */
interface RunTally {
  summary: DemandRunSummary;
  droppedReasons: DemandDropCounts;
}

interface RunCatalog {
  robots: CatalogRobot[];
  companies: CatalogCompany[];
  robotKeys: ReadonlySet<string>;
  vendorKeys: ReadonlySet<string>;
}

function drop(tally: RunTally, reason: DemandDropReason): void {
  tally.summary.dropped++;
  tally.droppedReasons[reason] = (tally.droppedReasons[reason] ?? 0) + 1;
}

export interface DemandExtractionDeps {
  /** 테스트용 선택 주입. 생략하면 환경 설정 기반으로 만든다. null 이면 키가 없는 것으로 본다 */
  client?: AnthropicMessagesClient | null;
  store?: DemandSignalStore;
  now?: () => Date;
  saveSummary?: (summary: DemandRunSummary) => Promise<void>;
  invalidateCache?: () => Promise<void>;
}

/** 로그용: ` droppedReasons=no_vendor_or_robot:2,flagged_source:1` (없으면 빈 문자열). 건수와 사유 코드만 남긴다 */
function formatDropReasons(counts: DemandDropCounts): string {
  const parts = Object.entries(counts).filter(([, n]) => (n ?? 0) > 0).map(([k, n]) => `${k}:${n}`);
  return parts.length > 0 ? ` droppedReasons=${parts.join(',')}` : '';
}

function emptySummary(ranAt: string): DemandRunSummary {
  return { ranAt, scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, merged: 0, dropped: 0, appCasesSynced: 0, backlog: 0 };
}

export class DemandSignalExtractionService {
  private client: AnthropicMessagesClient | null = null;
  private readonly store: DemandSignalStore;
  private readonly now: () => Date;
  private readonly saveSummary: (summary: DemandRunSummary) => Promise<void>;
  private readonly invalidateCache: () => Promise<void>;
  private running = false;

  constructor(deps: DemandExtractionDeps = {}) {
    if (deps.client !== undefined) {
      this.client = deps.client;
    } else if (process.env.ANTHROPIC_API_KEY) {
      this.client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }) as unknown as AnthropicMessagesClient;
    }
    this.store = deps.store ?? demandSignalStore;
    this.now = deps.now ?? (() => new Date());
    this.saveSummary = deps.saveSummary ?? ((summary) => dataMigrationService.upsert(DEMAND_LAST_RUN_KEY, summary as unknown as Record<string, unknown>));
    this.invalidateCache = deps.invalidateCache ?? invalidateDemandOverviewCache;
  }

  /** AI 키(Anthropic)가 설정되어 있는지 */
  isConfigured(): boolean {
    return this.client !== null;
  }

  isRunning(): boolean {
    return this.running;
  }

  /** 한 번 실행. 이미 실행 중이면 아무것도 하지 않고 already_running 을 돌려준다 */
  async run(opts: { limit?: number } = {}): Promise<DemandRunResult> {
    if (this.running) return { outcome: 'already_running' };
    this.running = true;
    try {
      return await this.runOnce(opts);
    } finally {
      this.running = false;
    }
  }

  /**
   * 배포 직후 따라잡기: 일반 실행을 최대 rounds 번 반복한다 (중단 조건은 runCatchupRounds).
   * 수동 실행·스케줄 실행과 같은 잠금을 쓴다 — 라운드 사이에 쉬는 동안에도 잠금을 쥐고 있어, 그동안 다른 실행은 already_running 이 된다.
   * 라운드마다 실행 요약을 저장하고 집계 캐시를 무효화한다. 적용 사례 동기화는 첫 라운드에서만 한다.
   */
  async runCatchup(opts: { rounds: number; limit?: number; sleep?: (ms: number) => Promise<void>; pauseMs?: number; isDisabled?: () => boolean }): Promise<CatchupResult | { outcome: 'already_running' }> {
    if (this.running) return { outcome: 'already_running' };
    this.running = true;
    try {
      return await runCatchupRounds({
        rounds: opts.rounds,
        runRound: async (round) => (await this.runOnce({ limit: opts.limit, syncAppCases: round === 0 })).summary,
        isDisabled: opts.isDisabled ?? (() => isDemandSignalsDisabled()),
        sleep: opts.sleep,
        pauseMs: opts.pauseMs,
      });
    } finally {
      this.running = false;
    }
  }

  /** 실행 한 번의 본체 (잠금은 호출자가 쥔다) */
  private async runOnce(opts: { limit?: number; syncAppCases?: boolean } = {}): Promise<Extract<DemandRunResult, { outcome: 'ok' }>> {
    const tally: RunTally = { summary: emptySummary(this.now().toISOString()), droppedReasons: {} };
    const summary = tally.summary;
    if (opts.syncAppCases !== false) {
      await this.syncApplicationCases(summary).catch((err) => {
        console.error('[DemandSignals] application case sync failed:', (err as Error).message);
      });
    }
    if (this.client) {
      const limit = Math.min(DEMAND_MAX_PER_RUN_LIMIT, Math.max(1, Math.trunc(opts.limit ?? resolveDemandMaxPerRun())));
      await this.extractFromArticles(tally, limit);
    } else {
      summary.skipped = 'no_api_key';
    }
    summary.backlog = await this.store.countBacklog(resolveDemandLookbackDays()).catch(() => 0);
    await this.saveSummary(summary).catch((err) => {
      console.error('[DemandSignals] saving run summary failed:', (err as Error).message);
    });
    await this.invalidateCache().catch(() => {});
    console.log(
      `[DemandSignals] scanned=${summary.scanned} extracted=${summary.extracted} autoAccepted=${summary.autoAccepted} pending=${summary.pending} merged=${summary.merged} dropped=${summary.dropped} appCasesSynced=${summary.appCasesSynced} backlog=${summary.backlog}${summary.skipped ? ` skipped=${summary.skipped}` : ''}${formatDropReasons(tally.droppedReasons)}`,
    );
    return { outcome: 'ok', summary, droppedReasons: tally.droppedReasons };
  }

  /**
   * 킬 스위치가 켜진 상태에서 관리자가 수동 실행을 눌렀을 때: 아무것도 처리하지 않고, 그 사실만 실행 요약에 남긴다
   * (관리자 화면이 마지막 실행 요약으로 결과를 보여 주기 때문에, 조용히 무시하지 않는다).
   */
  async recordDisabledRun(): Promise<DemandRunSummary> {
    const summary = emptySummary(this.now().toISOString());
    summary.skipped = 'disabled';
    summary.backlog = await this.store.countBacklog(resolveDemandLookbackDays()).catch(() => 0);
    await this.saveSummary(summary).catch((err) => {
      console.error('[DemandSignals] saving run summary failed:', (err as Error).message);
    });
    await this.invalidateCache().catch(() => {});
    console.log('[DemandSignals] skipped=disabled');
    return summary;
  }

  /** 기존 적용 사례 → 수요 사례 (이미 옮긴 행은 dedupe_key 충돌로 건너뛴다) */
  private async syncApplicationCases(summary: DemandRunSummary): Promise<void> {
    const cases = await this.store.listApplicationCases();
    let skippedNoUrl = 0;
    for (const c of cases) {
      const url = safeHttpsUrl(c.videoUrl);
      if (!url) {
        skippedNoUrl++;
        continue;
      }
      const id = await this.store.insertSignal(mapAppCaseToSignal(c, url));
      if (id) summary.appCasesSynced++;
    }
    if (skippedNoUrl > 0) summary.appCasesSkippedNoUrl = skippedNoUrl;
  }

  private async extractFromArticles(tally: RunTally, limit: number): Promise<void> {
    const summary = tally.summary;
    const pending = await this.store.listPendingArticles({ limit, lookbackDays: resolveDemandLookbackDays() });
    if (pending.length === 0) return;
    const loaded = await this.store.loadCatalog();
    const catalog: RunCatalog = { ...loaded, ...catalogNameKeys(loaded.robots, loaded.companies) };
    const todayYmd = ymdKst(this.now());
    const queue = [...pending];
    while (queue.length > 0) {
      const batch = queue.splice(0, DEMAND_BATCH_SIZE);
      const prepared = batch.map((article, i) => prepareItem(article, `i${i + 1}`));
      const fit = fitItemsToBudget(prepared.map((p) => p.llmItem), ITEM_BUDGET);
      if (fit.items.length === 0) {
        // 한 건이 예산을 넘는 일은 필드 상한 때문에 없지만, 있더라도 같은 자료에서 멈추지 않도록 처리 완료로 둔다
        await this.store.markArticlesChecked([batch[0]!.id], this.now().toISOString());
        summary.scanned++;
        queue.unshift(...batch.slice(1));
        continue;
      }
      const sent = prepared.slice(0, fit.items.length);
      // 예산 때문에 빠진 뒤쪽 자료는 다음 배치의 앞에 둔다 (이번 실행 안에서 처리한다)
      queue.unshift(...batch.slice(fit.items.length));
      recordInputGuard(POINT, sent.flatMap((p) => p.guardResults));

      const cases = await this.callLlm(sent);
      if (cases === null) {
        // 실패한 배치는 표시하지 않는다 — 다음 실행에서 다시 시도한다
        summary.failedBatches = (summary.failedBatches ?? 0) + 1;
        continue;
      }
      for (const item of sent) {
        for (const ai of cases.get(item.llmItem.id) ?? []) {
          try {
            await this.processCase(item, ai, catalog, todayYmd, tally);
          } catch (err) {
            drop(tally, 'store_failed');
            console.error('[DemandSignals] storing a case failed:', (err as Error).message);
          }
        }
      }
      await this.store.markArticlesChecked(sent.map((p) => p.article.id), this.now().toISOString());
      summary.scanned += sent.length;
    }
  }

  /** LLM 한 번 호출 → 자료 id 별 사례 목록. 호출·파싱이 실패하면 null */
  private async callLlm(sent: readonly PreparedItem[]): Promise<Map<string, AiCase[]> | null> {
    const system = DEMAND_SYSTEM_PROMPT;
    const itemIds = sent.map((p) => p.llmItem.id);
    try {
      const response = await this.client!.messages.create({
        model: MODEL,
        max_tokens: MAX_OUTPUT_TOKENS,
        system,
        messages: [{ role: 'user', content: buildUserMessage(POINT, { items: sent.map((p) => p.llmItem) }) }],
      });
      aiUsageService
        .logUsage({ provider: 'claude', model: MODEL, webSearch: false, inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0, query: '[demand-signals] extract' })
        .catch(() => {});
      const parsed = parseJsonStrict(extractText(response.content), 'array');
      if (!Array.isArray(parsed)) {
        recordOutputReject(POINT, 'schema');
        return null;
      }
      const shape = outputShape(itemIds);
      const collector = createRejectCollector(POINT);
      const out = new Map<string, AiCase[]>();
      let rejected = 0;
      for (const element of parsed) {
        const clean = sanitizeObject(element, shape, { systemText: system, onReject: collector.onReject });
        rejected += clean.unknownKeys;
        const v = clean.value;
        if (typeof v.id !== 'string' || !isSignalTypeId(v.signalType)) {
          rejected++;
          continue;
        }
        const list = out.get(v.id) ?? [];
        if (list.length >= DEMAND_MAX_SIGNALS_PER_ITEM) continue;
        list.push(v as unknown as AiCase);
        out.set(v.id, list);
      }
      collector.flush();
      if (rejected > 0) recordOutputReject(POINT, 'schema', rejected);
      return out;
    } catch (err) {
      console.error('[DemandSignals] LLM batch failed:', (err as Error).message);
      return null;
    }
  }

  /** 사례 한 건: 근거 대조 → 카탈로그 매칭 → 등급·자동 반영 판단 → 병합 또는 새 행 */
  private async processCase(
    item: PreparedItem,
    ai: AiCase,
    catalog: RunCatalog,
    todayYmd: string,
    tally: RunTally,
  ): Promise<void> {
    const summary = tally.summary;
    const article = item.article;
    const sourceUrl = safeHttpsUrl(article.url);
    if (!sourceUrl) {
      drop(tally, 'bad_source_url');
      return;
    }
    const grounded = groundSignal(ai, item.grounding, {
      publishedYmd: ymdKst(article.publishedAt ?? article.collectedAt),
      todayYmd,
      knownRobotKeys: catalog.robotKeys,
      knownVendorKeys: catalog.vendorKeys,
    });
    if (grounded.drop) {
      drop(tally, 'no_vendor_or_robot');
      return;
    }
    // 축약 이름으로만 걸린 공급사는 원문에 전체 이름이 있어야 그 회사로 인정한다 (없으면 회사 연결 없이 검토 대기)
    const match = matchCatalog({ robotName: grounded.robotName, vendorName: grounded.vendorName }, catalog.robots, catalog.companies, item.grounding);
    const form = decideFormFactor({ robot: match.robot, aiFormFactor: ai.formFactor });
    const industry = isIndustryId(ai.industry) ? ai.industry : 'other';
    const task = isTaskId(ai.task) ? ai.task : 'other';
    const region = isRegionId(ai.region) ? ai.region : 'unknown';
    const evidenceGrade = decideEvidenceGrade({ url: sourceUrl, productType: article.productType, meta: article.meta }, match.vendorCompany);
    const review = decideReviewState({
      autoAcceptEnabled: isAutoAcceptEnabled(),
      robotId: match.robot?.id ?? null,
      vendorCompanyId: match.vendorCompany?.id ?? null,
      abbreviatedVendor: match.abbreviatedVendorUnconfirmed,
      ungrounded: grounded.reasons,
      typeCorroborated: corroboratesSignalType(ai.signalType, item.grounding.raw),
      evidenceGrade,
      inputFlagged: item.inputFlagged,
    });

    const parts = dedupeKeyParts({
      vendorName: match.vendorName,
      robotName: match.robotName,
      customerName: grounded.customerName,
      signalType: ai.signalType,
      industry,
      eventDate: grounded.eventDate,
    });
    const dedupeKey = joinDedupeKey(parts);
    const sourceTitle = sanitizeExternalText(article.title, { maxChars: 500, mark: false }).text || '제목 없음';
    const source: ExtraSource = { url: sourceUrl, title: sourceTitle, publishedAt: article.publishedAt ? article.publishedAt.toISOString() : null, articleId: article.id };
    const summaryInput: SummaryInput = {
      signalType: ai.signalType,
      vendorName: match.vendorName,
      robotName: match.robotName,
      customerName: grounded.customerName,
      industry,
      task,
      units: grounded.units,
      unitsKind: grounded.unitsKind,
    };

    const target = chooseMergeTarget(parts, await this.store.findMergeCandidates(parts));
    if (target.action === 'ignore_rejected') {
      // 반려된 사건이 다시 나왔다 — 되살리지 않는다
      drop(tally, 'rejected_reappeared');
      return;
    }
    if (target.action === 'merge') {
      const existing = target.existing;
      // 지시문 패턴이 탐지된 자료는 이미 있는 행(공개됐을 수 있다)에 아무것도 더하지 않는다 — 값도, "다른 자료" 링크도
      if (item.inputFlagged) {
        drop(tally, 'flagged_source');
        return;
      }
      const patch = buildMergePatch(
        existing,
        { source, units: grounded.units, unitsKind: grounded.unitsKind, customerName: grounded.customerName, dedupeKey },
        { fillCustomer: target.fillCustomer },
      );
      if (patch) {
        if ((patch.units !== undefined || patch.customerName !== undefined) && isSignalTypeId(existing.signalType)) {
          patch.summaryKo = buildSummaryKo({
            signalType: existing.signalType,
            vendorName: existing.vendorName ?? null,
            robotName: existing.robotName ?? null,
            customerName: patch.customerName ?? existing.customerName,
            industry: isIndustryId(existing.industry) ? existing.industry : 'other',
            task: isTaskId(existing.task) ? existing.task : 'other',
            units: patch.units ?? existing.units,
            unitsKind: patch.units !== undefined ? (patch.unitsKind ?? null) : ((existing.unitsKind as SummaryInput['unitsKind']) ?? null),
          });
        }
        await this.store.applyMergePatch(existing.id, patch);
      }
      summary.merged++;
      summary.extracted++;
      return;
    }

    const id = await this.store.insertSignal({
      signalType: ai.signalType,
      formFactor: form.formFactor,
      formFactorBasis: form.basis,
      robotId: match.robot?.id ?? null,
      robotName: match.robotName,
      vendorCompanyId: match.vendorCompany?.id ?? null,
      vendorName: match.vendorName,
      customerName: grounded.customerName,
      industry,
      task,
      region,
      units: grounded.units,
      unitsKind: grounded.unitsKind,
      eventDate: grounded.eventDate,
      eventDateBasis: grounded.eventDateBasis,
      summaryKo: buildSummaryKo(summaryInput),
      evidenceGrade,
      sourceArticleId: article.id,
      sourceUrl,
      sourceTitle,
      sourcePublishedAt: article.publishedAt,
      extraSources: [],
      reviewState: review.state,
      reviewReasons: review.reasons,
      origin: 'ai',
      dedupeKey,
    });
    if (id === null) {
      // 그 사이 같은 키가 생겼다 (다른 실행과의 경합)
      drop(tally, 'key_conflict');
      return;
    }
    summary.extracted++;
    if (review.state === 'auto_accepted') summary.autoAccepted++;
    else summary.pending++;
  }
}

export const demandSignalExtractionService = new DemandSignalExtractionService();

/** 스케줄러 진입점. 킬 스위치가 켜져 있으면 아무것도 하지 않는다 */
export async function runDemandSignalsTask(): Promise<DemandRunResult | { outcome: 'disabled' }> {
  if (isDemandSignalsDisabled()) {
    console.log('[DemandSignals] skipped=disabled');
    return { outcome: 'disabled' };
  }
  return demandSignalExtractionService.run();
}

export type DemandStartResult = { started: true } | { started: false; reason: 'already_running' };

/**
 * 관리자 수동 실행: 시작만 하고 바로 돌아온다 (결과는 마지막 실행 요약으로 본다).
 * 킬 스위치가 켜져 있으면 자료는 처리하지 않고 요약에 `skipped: 'disabled'` 만 남긴다.
 */
export function startDemandSignalsRun(limit?: number): DemandStartResult {
  if (demandSignalExtractionService.isRunning()) return { started: false, reason: 'already_running' };
  if (isDemandSignalsDisabled()) {
    void demandSignalExtractionService.recordDisabledRun().catch(() => {});
    return { started: true };
  }
  void demandSignalExtractionService.run({ limit }).catch((err) => {
    console.error('[DemandSignals] manual run failed:', (err as Error).message);
  });
  return { started: true };
}
