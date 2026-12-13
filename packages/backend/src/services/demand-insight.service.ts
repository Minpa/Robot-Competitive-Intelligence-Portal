/**
 * 폼팩터별 수요 조회·관리 서비스.
 *
 *  - getDemandOverview(months)   : 공개 대상 사례의 기간 집계 + 눈에 띄는 흐름 + 마지막 실행 요약 (view_cache 10분)
 *  - listDemandSignals(query)    : 공개 대상 사례 목록 (필터·페이지)
 *  - 관리자: 상태, 전체 목록, 수동 등록, 수정, 승인, 반려
 *
 * "공개 대상" = review_state 가 auto_accepted 또는 approved. 조회·집계는 공개 대상만 쓴다.
 * 변경 뒤에는 집계 캐시를 무효화한다.
 */

import {
  FORM_FACTOR_IDS,
  INDUSTRY_IDS,
  REGION_IDS,
  SIGNAL_TYPE_IDS,
  TASK_IDS,
  UNITS_KIND_IDS,
  EVIDENCE_GRADE_IDS,
  type EvidenceGradeId,
  type FormFactorId,
  type IndustryId,
  type RegionId,
  type SignalTypeId,
  type TaskId,
  type UnitsKindId,
} from '../types/demand-taxonomy.js';
import {
  DEMAND_PUBLIC_STATES,
  type DemandAdminStatus,
  type DemandMonths,
  type DemandOrigin,
  type DemandOverview,
  type DemandReviewState,
  type DemandRunSummary,
  type DemandSignalAdminListResponse,
  type DemandSignalAdminView,
  type DemandSignalListItem,
  type DemandSignalListResponse,
  type DemandSignalView,
} from '../types/demand-signals.js';
import type { DemandFilter, DemandMonths as ReportMonths, DemandReport } from '../types/demand-report.js';
import { dataMigrationService } from './data-migration.service.js';
import { loadRequirementRulesTolerant } from './demand-requirement-rules.js';
import { buildDemandReport } from './demand-report-build.js';
import { applyFilter, periodForFilter, sortForList, type FilterContext } from './demand-filter.js';
import { isNewCase, minCreatedAtMs, newCaseContext, type NewCaseContext, type ReportSignal } from './demand-report-defs.js';
import type { PublishedAnalysis } from './demand-analysis-types.js';
import { EMPTY_SPEC_FACTS, type SpecFacts } from './demand-requirement.js';
import { demandSpecFactsStore } from './demand-spec-facts.store.js';
import { demandAnalysisStore } from './demand-analysis-store.js';
import { demandReportCacheKey } from './demand-signals-config.js';
import { resolveAnalysisMaxAgeDays } from './demand-analysis-config.js';
import { matchCatalog } from './demand-form-factor.js';
import { buildDemandOverview, toLastRunBrief } from './demand-overview.js';
import { invalidateDemandOverviewCache } from './demand-overview-cache.js';
import { demandSignalExtractionService } from './demand-signal-extraction.service.js';
import { addDaysYmd, addMonthsYmd, isValidYmd, ymdKst } from './demand-shared.js';
import { buildDedupeKey } from './demand-signal-dedupe.js';
import { MAX_FUTURE_DAYS, MIN_EVENT_YMD } from './demand-signal-grounding.js';
import { isAutoAcceptEnabled, isYoutubeUrl } from './demand-signal-review.js';
import { demandSignalStore, type DemandSignalRow, type DemandSignalStore, type NewDemandSignal, type SignalListFilter } from './demand-signal-store.js';
import { buildSummaryKo } from './demand-signal-summary.js';
import { DEMAND_LAST_RUN_KEY, demandOverviewCacheKey, isDemandSignalsDisabled, resolveDemandLookbackDays } from './demand-signals-config.js';
import { safeHttpsUrl } from './llm-output-guard.js';
import { viewCacheService } from './view-cache.service.js';
import { resolveThumbnail } from './weekly-brief-compose.js';

// ── 순수 변환 ─────────────────────────────────────────────────────

const pick = <T extends string>(value: string | null | undefined, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(value ?? '') ? (value as T) : fallback;

/** YouTube 영상이면 썸네일 주소 (기존 썸네일 유틸의 영상 id 추출을 쓰고 hqdefault 로 맞춘다) */
export function demandThumbnailUrl(sourceUrl: string): string | null {
  if (!isYoutubeUrl(sourceUrl)) return null;
  const thumb = resolveThumbnail(null, sourceUrl);
  return thumb ? thumb.replace(/\/mqdefault\.jpg$/, '/hqdefault.jpg') : null;
}

function toIso(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** DB 행 → 관리자 형식 (공개 형식은 여기서 관리자 전용 필드를 뺀 것) */
export function toAdminView(row: DemandSignalRow): DemandSignalAdminView {
  const extraSources = (Array.isArray(row.extraSources) ? row.extraSources : [])
    .map((s) => ({ url: safeHttpsUrl(s?.url) ?? '', title: typeof s?.title === 'string' ? s.title : '' }))
    .filter((s) => s.url !== '');
  return {
    id: row.id,
    signalType: pick<SignalTypeId>(row.signalType, SIGNAL_TYPE_IDS, 'announcement'),
    formFactor: pick<FormFactorId>(row.formFactor, FORM_FACTOR_IDS, 'other'),
    formFactorBasis: pick(row.formFactorBasis, ['catalog', 'ai', 'manual'] as const, 'ai'),
    robotId: row.robotId ?? null,
    robotName: row.robotName ?? null,
    vendorCompanyId: row.vendorCompanyId ?? null,
    vendorName: row.vendorName ?? null,
    customerName: row.customerName ?? null,
    industry: pick<IndustryId>(row.industry, INDUSTRY_IDS, 'other'),
    task: pick<TaskId>(row.task, TASK_IDS, 'other'),
    region: pick<RegionId>(row.region, REGION_IDS, 'unknown'),
    units: typeof row.units === 'number' ? row.units : null,
    unitsKind: (UNITS_KIND_IDS as readonly string[]).includes(row.unitsKind ?? '') ? (row.unitsKind as UnitsKindId) : null,
    eventDate: String(row.eventDate).slice(0, 10),
    eventDateBasis: row.eventDateBasis === 'stated' ? 'stated' : 'published',
    summaryKo: row.summaryKo,
    evidenceGrade: pick<EvidenceGradeId>(row.evidenceGrade, EVIDENCE_GRADE_IDS, 'C'),
    sourceUrl: row.sourceUrl,
    sourceTitle: row.sourceTitle,
    sourcePublishedAt: toIso(row.sourcePublishedAt),
    sourceIsVideo: isYoutubeUrl(row.sourceUrl),
    thumbnailUrl: demandThumbnailUrl(row.sourceUrl),
    extraSources,
    sourceCount: 1 + extraSources.length,
    reviewState: pick<DemandReviewState>(row.reviewState, ['auto_accepted', 'pending', 'approved', 'rejected'], 'pending'),
    reviewReasons: Array.isArray(row.reviewReasons) ? row.reviewReasons.filter((r): r is string => typeof r === 'string') : [],
    origin: pick<DemandOrigin>(row.origin, ['ai', 'manual', 'application_case'], 'ai'),
  };
}

export function toPublicView(row: DemandSignalRow): DemandSignalView {
  const { reviewReasons: _reasons, origin: _origin, reviewState, ...rest } = toAdminView(row);
  return { ...rest, reviewState: reviewState === 'approved' ? 'approved' : 'auto_accepted' };
}

// ── 조회 ──────────────────────────────────────────────────────────

export interface DemandSignalsQuery {
  formFactor?: FormFactorId;
  industry?: IndustryId;
  task?: TaskId;
  signalType?: SignalTypeId;
  region?: RegionId;
  months: DemandMonths | 'all';
  q?: string;
  ids?: string[];
  /** 다중 값과 새 조건(공급사, 신규, 대수 공개, 분기)까지 담은 필터. 없으면 위의 단일 값 필드만 쓴다 */
  filter?: DemandFilter;
  /** true 면 공개 대상 행 전체를 메모리에서 거른다 (새 조건이 있을 때) */
  memory?: boolean;
  page: number;
  limit: number;
}

export interface DemandManualInput {
  signalType: SignalTypeId;
  formFactor: FormFactorId;
  sourceUrl: string;
  sourceTitle: string;
  eventDate: string;
  robotName?: string | null;
  vendorName?: string | null;
  customerName?: string | null;
  industry?: IndustryId;
  task?: TaskId;
  region?: RegionId;
  units?: number | null;
  unitsKind?: UnitsKindId | null;
  evidenceGrade?: EvidenceGradeId;
}

export type DemandPatchInput = Partial<Omit<DemandManualInput, 'sourceUrl'>> & { sourceUrl?: string };

export type DemandMutationResult =
  | { ok: true; item: DemandSignalAdminView }
  | { ok: false; error: 'not_found' | 'duplicate' | 'invalid_event_date' | 'name_required' | 'units_kind_required' };

export interface DemandInsightDeps {
  store?: DemandSignalStore;
  now?: () => Date;
  getLastRun?: () => Promise<Record<string, unknown> | null>;
  cache?: { getOrCompute<T>(key: string, fn: () => Promise<T>): Promise<{ data: T }> };
  invalidateCache?: () => Promise<void>;
  isExtractionRunning?: () => boolean;
  isApiKeyConfigured?: () => boolean;
  /** 리포트용: 공개 사양과 발행된 분석 */
  loadSpecFacts?: () => Promise<SpecFacts>;
  loadPublishedAnalysis?: (months: ReportMonths) => Promise<PublishedAnalysis | null>;
}

/** DB 행 → 리포트용 사례 */
export function rowToReportSignal(row: DemandSignalRow): ReportSignal {
  const view = toAdminView(row);
  return {
    id: view.id,
    signalType: view.signalType,
    formFactor: view.formFactor,
    vendorName: view.vendorName,
    robotName: view.robotName,
    customerName: view.customerName,
    industry: view.industry,
    task: view.task,
    units: view.units,
    unitsKind: view.unitsKind,
    eventDate: view.eventDate,
    sourceCount: view.sourceCount,
    region: view.region,
    eventDateBasis: view.eventDateBasis,
    evidenceGrade: view.evidenceGrade,
    summaryKo: view.summaryKo,
    sourceUrl: view.sourceUrl,
    sourceTitle: view.sourceTitle,
    createdAt: (row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt as unknown as string)).toISOString(),
  };
}

function toListItem(row: DemandSignalRow, newCases: NewCaseContext): DemandSignalListItem {
  const createdAt = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt as unknown as string);
  const iso = createdAt.toISOString();
  return { ...toPublicView(row), isNew: isNewCase({ createdAt: iso }, newCases), firstSeenAt: iso };
}

export class DemandInsightService {
  private readonly store: DemandSignalStore;
  private readonly now: () => Date;
  private readonly getLastRun: () => Promise<Record<string, unknown> | null>;
  private readonly cache: NonNullable<DemandInsightDeps['cache']>;
  private readonly invalidateCache: () => Promise<void>;
  private readonly isExtractionRunning: () => boolean;
  private readonly isApiKeyConfigured: () => boolean;
  private readonly loadSpecFacts: () => Promise<SpecFacts>;
  private readonly loadPublishedAnalysis: (months: ReportMonths) => Promise<PublishedAnalysis | null>;

  constructor(deps: DemandInsightDeps = {}) {
    this.store = deps.store ?? demandSignalStore;
    this.now = deps.now ?? (() => new Date());
    this.getLastRun = deps.getLastRun ?? (async () => (await dataMigrationService.get(DEMAND_LAST_RUN_KEY))?.summary ?? null);
    this.cache = deps.cache ?? viewCacheService;
    this.invalidateCache = deps.invalidateCache ?? invalidateDemandOverviewCache;
    this.isExtractionRunning = deps.isExtractionRunning ?? (() => false);
    this.isApiKeyConfigured = deps.isApiKeyConfigured ?? (() => Boolean(process.env.ANTHROPIC_API_KEY));
    this.loadSpecFacts = deps.loadSpecFacts ?? (async () => (await demandSpecFactsStore.load()).facts);
    this.loadPublishedAnalysis =
      deps.loadPublishedAnalysis ??
      (async (months) => ((await demandAnalysisStore.getPublishedPayload(months)) as { analysis?: PublishedAnalysis } | null)?.analysis ?? null);
  }

  /** GET /api/demand/report — 규칙 계산 + 발행된 분석 (view_cache 10분) */
  async getReport(months: ReportMonths): Promise<DemandReport> {
    const { rules } = loadRequirementRulesTolerant();
    const result = await this.cache.getOrCompute(demandReportCacheKey(rules.version, months), async () => {
      const [rows, lastRun, specFacts, analysis] = await Promise.all([
        this.store.listPublicRows(),
        this.getLastRun().catch(() => null),
        this.loadSpecFacts().catch(() => EMPTY_SPEC_FACTS),
        this.loadPublishedAnalysis(months).catch(() => null),
      ]);
      return buildDemandReport({
        signals: rows.map(rowToReportSignal),
        now: this.now(),
        months,
        specFacts,
        rules,
        analysis,
        analysisMaxAgeDays: resolveAnalysisMaxAgeDays(),
        lastRun: toLastRunBrief(lastRun),
      });
    });
    return result.data;
  }

  async getOverview(months: DemandMonths): Promise<DemandOverview> {
    const result = await this.cache.getOrCompute(demandOverviewCacheKey(months), async () => {
      const [all, lastRun] = await Promise.all([this.store.listPublicAggSignals(), this.getLastRun().catch(() => null)]);
      return buildDemandOverview(all, { months, now: this.now(), lastRun: toLastRunBrief(lastRun) });
    });
    return result.data;
  }

  async listSignals(query: DemandSignalsQuery): Promise<DemandSignalListResponse> {
    const now = this.now();
    const byIds = !!query.ids && query.ids.length > 0;
    const since = byIds || query.months === 'all' ? undefined : addMonthsYmd(ymdKst(now), -query.months);
    const until = since === undefined ? undefined : ymdKst(now);

    if (query.memory && query.filter) {
      // 새 조건이 있으면 공개 대상 행 전체를 메모리에서 거른다 (리포트의 숫자와 같은 함수)
      const rows = await this.store.listPublicRows();
      const signals = rows.map(rowToReportSignal);
      const newCases = newCaseContext(minCreatedAtMs(signals), now);
      const ctx: FilterContext = { period: since && until ? { periodStart: since, periodEnd: until } : null, newCases, q: query.q?.toLowerCase() };
      const effective = { ...query.filter, ...(byIds ? { ids: query.ids } : {}) };
      const matched = sortForList(applyFilter(signals, effective, { ...ctx, period: periodForFilter(effective, ctx.period) }));
      const byId = new Map(rows.map((r) => [r.id, r]));
      const pageItems = matched.slice((query.page - 1) * query.limit, query.page * query.limit);
      return { items: pageItems.map((s) => toListItem(byId.get(s.id)!, newCases)), total: matched.length, page: query.page, limit: query.limit };
    }

    const filter: SignalListFilter = {
      states: DEMAND_PUBLIC_STATES,
      formFactor: query.formFactor,
      industry: query.industry,
      task: query.task,
      signalType: query.signalType,
      region: query.region,
      // 흐름의 근거 보기(ids)는 기간 밖의 사례(먼저 있었던 실증 등)도 보여야 하므로 기간 조건을 걸지 않는다
      sinceYmd: since,
      untilYmd: until,
      q: query.q,
      ids: query.ids,
      page: query.page,
      limit: query.limit,
    };
    const [{ rows, total }, minCreated] = await Promise.all([this.store.listSignals(filter), this.store.minPublicCreatedAt()]);
    const newCases = newCaseContext(minCreated ? minCreated.getTime() : null, now);
    return { items: rows.map((r) => toListItem(r, newCases)), total, page: query.page, limit: query.limit };
  }

  // ── 관리자 ──────────────────────────────────────────────────────

  async getAdminStatus(): Promise<DemandAdminStatus> {
    const [lastRun, backlog, counts] = await Promise.all([
      this.getLastRun().catch(() => null),
      this.store.countBacklog(resolveDemandLookbackDays()),
      this.store.countByState(),
    ]);
    return {
      enabled: !isDemandSignalsDisabled(),
      apiKeyConfigured: this.isApiKeyConfigured(),
      autoAccept: isAutoAcceptEnabled(),
      lastRun: lastRun && typeof lastRun.ranAt === 'string' ? (lastRun as unknown as DemandRunSummary) : null,
      backlog,
      counts,
      running: this.isExtractionRunning(),
    };
  }

  async listAdmin(query: { state: DemandReviewState | 'all'; page: number; limit: number }): Promise<DemandSignalAdminListResponse> {
    const states: readonly DemandReviewState[] = query.state === 'all' ? ['auto_accepted', 'pending', 'approved', 'rejected'] : [query.state];
    const { rows, total } = await this.store.listSignals({ states, page: query.page, limit: query.limit });
    return { items: rows.map(toAdminView), total, page: query.page, limit: query.limit };
  }

  /** 사례 날짜가 받을 수 있는 범위(2015년 이후, 오늘 + 7일 이내)인지 */
  private isAcceptableEventDate(ymd: string): boolean {
    return isValidYmd(ymd) && ymd >= MIN_EVENT_YMD && ymd <= addDaysYmd(ymdKst(this.now()), MAX_FUTURE_DAYS);
  }

  /** 수동 등록 — 승인 상태로 바로 들어간다. 로봇·공급사 이름은 카탈로그에 맞으면 id 를 연결한다 */
  async createManual(input: DemandManualInput, actor: string | null): Promise<DemandMutationResult> {
    if (!input.vendorName && !input.robotName) return { ok: false, error: 'name_required' };
    if (!this.isAcceptableEventDate(input.eventDate)) return { ok: false, error: 'invalid_event_date' };
    const units = input.units ?? null;
    if (units !== null && !input.unitsKind) return { ok: false, error: 'units_kind_required' };
    const catalog = await this.store.loadCatalog();
    const match = matchCatalog({ robotName: input.robotName ?? null, vendorName: input.vendorName ?? null }, catalog.robots, catalog.companies);
    const industry = input.industry ?? 'other';
    const task = input.task ?? 'other';
    const unitsKind = units === null ? null : (input.unitsKind ?? null);
    const customerName = input.customerName ?? null;
    const now = this.now();
    const row: NewDemandSignal = {
      signalType: input.signalType,
      formFactor: input.formFactor,
      formFactorBasis: 'manual',
      robotId: match.robot?.id ?? null,
      robotName: match.robotName,
      vendorCompanyId: match.vendorCompany?.id ?? null,
      vendorName: match.vendorName,
      customerName,
      industry,
      task,
      region: input.region ?? 'unknown',
      units,
      unitsKind,
      eventDate: input.eventDate,
      eventDateBasis: 'stated',
      summaryKo: buildSummaryKo({ signalType: input.signalType, vendorName: match.vendorName, robotName: match.robotName, customerName, industry, task, units, unitsKind }),
      evidenceGrade: input.evidenceGrade ?? 'C',
      sourceArticleId: null,
      sourceUrl: input.sourceUrl,
      sourceTitle: input.sourceTitle,
      sourcePublishedAt: null,
      extraSources: [],
      reviewState: 'approved',
      reviewReasons: [],
      reviewedBy: actor,
      reviewedAt: now,
      origin: 'manual',
      dedupeKey: buildDedupeKey({ vendorName: match.vendorName, robotName: match.robotName, customerName, signalType: input.signalType, industry, eventDate: input.eventDate }),
    };
    const id = await this.store.insertSignal(row);
    if (id === null) return { ok: false, error: 'duplicate' };
    await this.invalidateCache().catch(() => {});
    const saved = await this.store.getSignal(id);
    return saved ? { ok: true, item: toAdminView(saved) } : { ok: false, error: 'not_found' };
  }

  /** 필드 수정 — 요약 문장과 중복 키를 다시 만든다 (적용 사례에서 온 행의 키는 그대로 둔다) */
  async patch(id: string, input: DemandPatchInput): Promise<DemandMutationResult> {
    const existing = await this.store.getSignal(id);
    if (!existing) return { ok: false, error: 'not_found' };
    const cur = toAdminView(existing);
    const has = <K extends keyof DemandPatchInput>(k: K) => Object.prototype.hasOwnProperty.call(input, k) && input[k] !== undefined;
    const next = {
      signalType: input.signalType ?? cur.signalType,
      formFactor: input.formFactor ?? cur.formFactor,
      robotName: has('robotName') ? (input.robotName ?? null) : cur.robotName,
      vendorName: has('vendorName') ? (input.vendorName ?? null) : cur.vendorName,
      customerName: has('customerName') ? (input.customerName ?? null) : cur.customerName,
      industry: input.industry ?? cur.industry,
      task: input.task ?? cur.task,
      region: input.region ?? cur.region,
      units: has('units') ? (input.units ?? null) : cur.units,
      unitsKind: has('unitsKind') ? (input.unitsKind ?? null) : cur.unitsKind,
      eventDate: input.eventDate ?? cur.eventDate,
    };
    if (!next.vendorName && !next.robotName) return { ok: false, error: 'name_required' };
    if (input.eventDate !== undefined && !this.isAcceptableEventDate(input.eventDate)) return { ok: false, error: 'invalid_event_date' };
    if (next.units === null) next.unitsKind = null;
    else if (!next.unitsKind) return { ok: false, error: 'units_kind_required' };

    const patch: Partial<NewDemandSignal> = { ...next };
    if (input.formFactor !== undefined && input.formFactor !== cur.formFactor) patch.formFactorBasis = 'manual';
    if (input.eventDate !== undefined && input.eventDate !== cur.eventDate) patch.eventDateBasis = 'stated';
    if (has('robotName') || has('vendorName')) {
      // 이름을 바꿨으면 카탈로그 연결을 다시 맞춘다 (표기는 관리자가 넣은 그대로 둔다)
      const catalog = await this.store.loadCatalog();
      const match = matchCatalog({ robotName: next.robotName, vendorName: next.vendorName }, catalog.robots, catalog.companies);
      patch.robotId = match.robot?.id ?? null;
      patch.vendorCompanyId = match.vendorCompany?.id ?? null;
    }
    if (input.sourceUrl !== undefined) patch.sourceUrl = input.sourceUrl;
    if (input.sourceTitle !== undefined) patch.sourceTitle = input.sourceTitle;
    if (input.evidenceGrade !== undefined) patch.evidenceGrade = input.evidenceGrade;
    patch.summaryKo = buildSummaryKo(next);
    if (cur.origin !== 'application_case') patch.dedupeKey = buildDedupeKey(next);

    const saved = await this.store.updateSignal(id, patch);
    if (saved === 'duplicate') return { ok: false, error: 'duplicate' };
    if (!saved) return { ok: false, error: 'not_found' };
    await this.invalidateCache().catch(() => {});
    return { ok: true, item: toAdminView(saved) };
  }

  /** 승인(pending·auto_accepted·rejected → approved) 또는 반려(어느 상태에서든 → rejected) */
  async review(id: string, decision: 'approved' | 'rejected', actor: string | null): Promise<DemandMutationResult> {
    const saved = await this.store.updateSignal(id, { reviewState: decision, reviewedBy: actor, reviewedAt: this.now() });
    if (!saved || saved === 'duplicate') return { ok: false, error: 'not_found' };
    await this.invalidateCache().catch(() => {});
    return { ok: true, item: toAdminView(saved) };
  }
}

export const demandInsightService = new DemandInsightService({
  isExtractionRunning: () => demandSignalExtractionService.isRunning(),
  isApiKeyConfigured: () => demandSignalExtractionService.isConfigured(),
});
