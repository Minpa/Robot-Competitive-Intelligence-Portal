/**
 * 수요 사례 저장소 — robot_demand_signals 와 그 주변 테이블의 DB 접근을 한곳에 모은다.
 * 추출·집계·관리자 서비스는 이 인터페이스에만 의존한다 (테스트에서는 가짜 저장소로 바꾼다).
 *
 * 기사 원문(articles.content)은 어디에서도 읽지 않는다. 제목·요약·설명·영상 요약 같은 메타데이터만 읽는다.
 */

import { and, asc, desc, eq, gte, ilike, inArray, like, lte, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/index.js';
import { applicationCases, articles, companies, humanoidRobots, robotDemandSignals } from '../db/schema.js';
import { DEMAND_PUBLIC_STATES, type DemandReviewState } from '../types/demand-signals.js';
import type { AggSignal } from './demand-aggregate.js';
import type { CatalogCompany, CatalogRobot } from './demand-form-factor.js';
import { dedupeKeyLikePattern, type DedupeKeyParts, type ExistingSignal, type MergePatch } from './demand-signal-dedupe.js';
import { DEMAND_PREFILTER_SOURCE } from './demand-signal-rules.js';

export type DemandSignalRow = typeof robotDemandSignals.$inferSelect;
export type NewDemandSignal = typeof robotDemandSignals.$inferInsert;

/** 추출 대상 자료 (원문 제외) */
export interface PendingArticle {
  id: string;
  title: string;
  source: string;
  url: string;
  publishedAt: Date | null;
  collectedAt: Date;
  summary: string | null;
  productType: string | null;
  meta: Record<string, unknown> | null;
}

/** 적용 사례 동기화에 쓰는 행 */
export interface AppCaseForSync {
  id: string;
  robotId: string;
  robotName: string | null;
  locomotionType: string | null;
  robotRegion: string | null;
  companyId: string | null;
  companyName: string | null;
  environmentType: string | null;
  taskType: string | null;
  deploymentStatus: string | null;
  demoDate: string | null;
  videoUrl: string | null;
  createdAt: Date;
  /** 같은 주소의 수집 자료가 있으면 그 제목·게시일·id */
  articleId: string | null;
  articleTitle: string | null;
  articlePublishedAt: Date | null;
}

export interface SignalListFilter {
  /** 이 상태들만 */
  states: readonly DemandReviewState[];
  formFactor?: string;
  industry?: string;
  task?: string;
  signalType?: string;
  region?: string;
  /** 사례 날짜가 이 날짜(YYYY-MM-DD) 이후 */
  sinceYmd?: string;
  /** 사례 날짜가 이 날짜(YYYY-MM-DD) 이전 (기간을 건 조회에서 오늘까지) */
  untilYmd?: string;
  /** 로봇·공급사·고객 부분 일치 */
  q?: string;
  ids?: readonly string[];
  page: number;
  limit: number;
}

export interface DemandSignalStore {
  listPendingArticles(opts: { limit: number; lookbackDays: number }): Promise<PendingArticle[]>;
  countBacklog(lookbackDays: number): Promise<number>;
  markArticlesChecked(articleIds: readonly string[], iso: string): Promise<void>;
  loadCatalog(): Promise<{ robots: CatalogRobot[]; companies: CatalogCompany[] }>;
  findMergeCandidates(parts: DedupeKeyParts): Promise<ExistingSignal[]>;
  /** 새 행의 id. 같은 dedupe_key 가 이미 있으면 null (아무것도 바꾸지 않는다) */
  insertSignal(row: NewDemandSignal): Promise<string | null>;
  applyMergePatch(id: string, patch: MergePatch): Promise<void>;
  listApplicationCases(): Promise<AppCaseForSync[]>;
  listPublicAggSignals(): Promise<AggSignal[]>;
  /** 공개 대상 사례 전체 행 (리포트와 신규 조건 목록용) */
  listPublicRows(): Promise<DemandSignalRow[]>;
  /** 공개 대상 사례가 처음 수집된 가장 이른 시각. 없으면 null */
  minPublicCreatedAt(): Promise<Date | null>;
  listSignals(filter: SignalListFilter): Promise<{ rows: DemandSignalRow[]; total: number }>;
  getSignal(id: string): Promise<DemandSignalRow | null>;
  /** 바뀐 행. 없으면 null. dedupe_key 충돌이면 'duplicate' */
  updateSignal(id: string, patch: Partial<NewDemandSignal>): Promise<DemandSignalRow | null | 'duplicate'>;
  countByState(): Promise<Record<DemandReviewState, number>>;
}

/** LIKE 와일드카드 이스케이프 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * 하위 쿼리로 읽은 `timestamp`(시간대 없음, UTC 로 저장) 값 → Date. 드라이버가 문자열로 줄 때 로컬 시간대로 읽히지 않게 UTC 로 해석한다.
 */
export function utcTimestampToDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value).trim().replace(' ', 'T');
  const d = new Date(/(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(text) ? text : `${text}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === '23505';
}

const NON_NEWS_SOURCES_SQL = sql`${articles.source} NOT IN ('arxiv','github','sec_edgar','patent')`;

/** 추출 대상 조건: 논문·코드·공시·특허가 아니고, 아직 처리하지 않았고, 기간 안이고, 사전 필터에 걸리는 자료 */
function pendingArticleWhere(lookbackDays: number): SQL {
  const re = DEMAND_PREFILTER_SOURCE;
  return and(
    NON_NEWS_SOURCES_SQL,
    sql`(${articles.extractedMetadata}->>'demandChecked') IS NULL`,
    sql`COALESCE(${articles.publishedAt}, ${articles.collectedAt}) >= NOW() - make_interval(days => ${lookbackDays}::int)`,
    sql`(${articles.title} ~* ${re} OR COALESCE(${articles.summary}, '') ~* ${re} OR COALESCE(${articles.extractedMetadata}->>'description', '') ~* ${re} OR COALESCE(${articles.extractedMetadata}#>>'{geminiAnalysis,summaryKo}', '') ~* ${re})`,
  )!;
}

function listWhere(f: SignalListFilter): SQL {
  const conds: SQL[] = [inArray(robotDemandSignals.reviewState, [...f.states])];
  if (f.formFactor) conds.push(eq(robotDemandSignals.formFactor, f.formFactor));
  if (f.industry) conds.push(eq(robotDemandSignals.industry, f.industry));
  if (f.task) conds.push(eq(robotDemandSignals.task, f.task));
  if (f.signalType) conds.push(eq(robotDemandSignals.signalType, f.signalType));
  if (f.region) conds.push(eq(robotDemandSignals.region, f.region));
  if (f.sinceYmd) conds.push(gte(robotDemandSignals.eventDate, f.sinceYmd));
  if (f.untilYmd) conds.push(lte(robotDemandSignals.eventDate, f.untilYmd));
  if (f.ids && f.ids.length > 0) conds.push(inArray(robotDemandSignals.id, [...f.ids]));
  if (f.q) {
    const pat = `%${escapeLike(f.q)}%`;
    conds.push(or(ilike(robotDemandSignals.robotName, pat), ilike(robotDemandSignals.vendorName, pat), ilike(robotDemandSignals.customerName, pat))!);
  }
  return and(...conds)!;
}

export const demandSignalStore: DemandSignalStore = {
  async listPendingArticles({ limit, lookbackDays }) {
    const rows = await db
      .select({
        id: articles.id,
        title: articles.title,
        source: articles.source,
        url: articles.url,
        publishedAt: articles.publishedAt,
        collectedAt: articles.collectedAt,
        summary: articles.summary,
        productType: articles.productType,
        meta: articles.extractedMetadata,
      })
      .from(articles)
      .where(pendingArticleWhere(lookbackDays))
      .orderBy(sql`COALESCE(${articles.publishedAt}, ${articles.collectedAt}) DESC`, asc(articles.id))
      .limit(limit);
    return rows.map((r) => ({ ...r, meta: (r.meta ?? null) as Record<string, unknown> | null }));
  },

  async countBacklog(lookbackDays) {
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(articles).where(pendingArticleWhere(lookbackDays));
    return Number(row?.n ?? 0);
  },

  async markArticlesChecked(articleIds, iso) {
    if (articleIds.length === 0) return;
    await db
      .update(articles)
      .set({ extractedMetadata: sql`COALESCE(${articles.extractedMetadata}, '{}'::jsonb) || jsonb_build_object('demandChecked', ${iso}::text)` })
      .where(inArray(articles.id, [...articleIds]));
  },

  async loadCatalog() {
    const robots = await db
      .select({ id: humanoidRobots.id, name: humanoidRobots.name, companyId: humanoidRobots.companyId, locomotionType: humanoidRobots.locomotionType, region: humanoidRobots.region })
      .from(humanoidRobots);
    const companyRows = await db.select({ id: companies.id, name: companies.name, homepageUrl: companies.homepageUrl }).from(companies);
    return { robots, companies: companyRows };
  },

  async findMergeCandidates(parts) {
    const rows = await db
      .select({
        id: robotDemandSignals.id,
        dedupeKey: robotDemandSignals.dedupeKey,
        reviewState: robotDemandSignals.reviewState,
        sourceUrl: robotDemandSignals.sourceUrl,
        extraSources: robotDemandSignals.extraSources,
        units: robotDemandSignals.units,
        unitsKind: robotDemandSignals.unitsKind,
        customerName: robotDemandSignals.customerName,
        signalType: robotDemandSignals.signalType,
        vendorName: robotDemandSignals.vendorName,
        robotName: robotDemandSignals.robotName,
        industry: robotDemandSignals.industry,
        task: robotDemandSignals.task,
      })
      .from(robotDemandSignals)
      .where(like(robotDemandSignals.dedupeKey, dedupeKeyLikePattern(parts)))
      .orderBy(asc(robotDemandSignals.createdAt), asc(robotDemandSignals.id))
      .limit(50);
    return rows.map((r) => ({ ...r, extraSources: Array.isArray(r.extraSources) ? r.extraSources : [] }));
  },

  async insertSignal(row) {
    const inserted = await db.insert(robotDemandSignals).values(row).onConflictDoNothing({ target: robotDemandSignals.dedupeKey }).returning({ id: robotDemandSignals.id });
    return inserted[0]?.id ?? null;
  },

  async applyMergePatch(id, patch) {
    const set: Partial<NewDemandSignal> = { updatedAt: new Date() };
    if (patch.extraSources) set.extraSources = patch.extraSources;
    if (patch.units !== undefined) {
      set.units = patch.units;
      set.unitsKind = patch.unitsKind ?? null;
    }
    if (patch.customerName !== undefined) set.customerName = patch.customerName;
    if (patch.dedupeKey !== undefined) set.dedupeKey = patch.dedupeKey;
    if (patch.summaryKo !== undefined) set.summaryKo = patch.summaryKo;
    try {
      await db.update(robotDemandSignals).set(set).where(eq(robotDemandSignals.id, id));
    } catch (err) {
      // 고객을 채우며 바꾼 키가 다른 행과 겹치면, 키·고객·요약은 그대로 두고 자료 목록만 반영한다
      if (!isUniqueViolation(err) || patch.dedupeKey === undefined) throw err;
      const { dedupeKey: _k, customerName: _c, summaryKo: _s, units: _u, unitsKind: _uk, ...rest } = set;
      await db.update(robotDemandSignals).set(rest).where(eq(robotDemandSignals.id, id));
    }
  },

  async listApplicationCases() {
    const rows = await db
      .select({
        id: applicationCases.id,
        robotId: applicationCases.robotId,
        robotName: humanoidRobots.name,
        locomotionType: humanoidRobots.locomotionType,
        robotRegion: humanoidRobots.region,
        companyId: humanoidRobots.companyId,
        companyName: companies.name,
        environmentType: applicationCases.environmentType,
        taskType: applicationCases.taskType,
        deploymentStatus: applicationCases.deploymentStatus,
        demoDate: applicationCases.demoDate,
        videoUrl: applicationCases.videoUrl,
        createdAt: applicationCases.createdAt,
        articleId: sql<string | null>`(SELECT a.id FROM articles a WHERE a.url = ${applicationCases.videoUrl} ORDER BY a.collected_at LIMIT 1)`,
        articleTitle: sql<string | null>`(SELECT a.title FROM articles a WHERE a.url = ${applicationCases.videoUrl} ORDER BY a.collected_at LIMIT 1)`,
        articlePublishedAt: sql<Date | string | null>`(SELECT a.published_at FROM articles a WHERE a.url = ${applicationCases.videoUrl} ORDER BY a.collected_at LIMIT 1)`,
      })
      .from(applicationCases)
      .leftJoin(humanoidRobots, eq(humanoidRobots.id, applicationCases.robotId))
      .leftJoin(companies, eq(companies.id, humanoidRobots.companyId))
      .orderBy(asc(applicationCases.id));
    return rows.map((r) => ({ ...r, articlePublishedAt: utcTimestampToDate(r.articlePublishedAt) }));
  },

  async listPublicAggSignals() {
    const rows = await db
      .select({
        id: robotDemandSignals.id,
        signalType: robotDemandSignals.signalType,
        formFactor: robotDemandSignals.formFactor,
        vendorName: robotDemandSignals.vendorName,
        robotName: robotDemandSignals.robotName,
        customerName: robotDemandSignals.customerName,
        industry: robotDemandSignals.industry,
        task: robotDemandSignals.task,
        units: robotDemandSignals.units,
        unitsKind: robotDemandSignals.unitsKind,
        eventDate: robotDemandSignals.eventDate,
        extraCount: sql<number>`jsonb_array_length(${robotDemandSignals.extraSources})`,
      })
      .from(robotDemandSignals)
      .where(inArray(robotDemandSignals.reviewState, [...DEMAND_PUBLIC_STATES]));
    return rows.map(({ extraCount, ...r }) => ({ ...r, sourceCount: 1 + Number(extraCount ?? 0) })) as AggSignal[];
  },

  async listPublicRows() {
    return db.select().from(robotDemandSignals).where(inArray(robotDemandSignals.reviewState, [...DEMAND_PUBLIC_STATES]));
  },

  async minPublicCreatedAt() {
    const [row] = await db
      .select({ at: sql<Date | string | null>`min(${robotDemandSignals.createdAt})` })
      .from(robotDemandSignals)
      .where(inArray(robotDemandSignals.reviewState, [...DEMAND_PUBLIC_STATES]));
    return utcTimestampToDate(row?.at ?? null);
  },

  async listSignals(filter) {
    const where = listWhere(filter);
    const [countRow] = await db.select({ n: sql<number>`count(*)::int` }).from(robotDemandSignals).where(where);
    const rows = await db
      .select()
      .from(robotDemandSignals)
      .where(where)
      .orderBy(desc(robotDemandSignals.eventDate), desc(robotDemandSignals.createdAt), asc(robotDemandSignals.id))
      .limit(filter.limit)
      .offset((filter.page - 1) * filter.limit);
    return { rows, total: Number(countRow?.n ?? 0) };
  },

  async getSignal(id) {
    const [row] = await db.select().from(robotDemandSignals).where(eq(robotDemandSignals.id, id)).limit(1);
    return row ?? null;
  },

  async updateSignal(id, patch) {
    try {
      const [row] = await db
        .update(robotDemandSignals)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(robotDemandSignals.id, id))
        .returning();
      return row ?? null;
    } catch (err) {
      if (isUniqueViolation(err)) return 'duplicate';
      throw err;
    }
  },

  async countByState() {
    const rows = await db
      .select({ state: robotDemandSignals.reviewState, n: sql<number>`count(*)::int` })
      .from(robotDemandSignals)
      .groupBy(robotDemandSignals.reviewState);
    const out: Record<DemandReviewState, number> = { auto_accepted: 0, approved: 0, pending: 0, rejected: 0 };
    for (const r of rows) if (r.state in out) out[r.state as DemandReviewState] = Number(r.n);
    return out;
  },
};
