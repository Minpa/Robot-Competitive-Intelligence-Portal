/**
 * 수요 분석 문장 저장소 — robot_demand_analyses 의 DB 접근을 한곳에 모은다 (테스트에서는 가짜 저장소로 바꾼다).
 * 기간(months)당 활성 초안 1개, 발행본 1개는 부분 유니크 인덱스가 지킨다. 여러 행을 바꾸는 일은 한 트랜잭션에서 한다.
 */

import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { robotDemandAnalyses } from '../db/schema.js';
import type { DemandEditHistoryEntry } from './demand-analysis-edit.js';

export type DemandAnalysisRow = typeof robotDemandAnalyses.$inferSelect;
export type NewDemandAnalysis = typeof robotDemandAnalyses.$inferInsert;

export type SaveResult = 'ok' | 'conflict' | 'not_found' | 'not_draft';

export interface DemandAnalysisStore {
  getById(id: string): Promise<DemandAnalysisRow | null>;
  /** 한 기간의 최근 행 (generated_at 내림차순) */
  list(months: number, limit: number): Promise<DemandAnalysisRow[]>;
  active(months: number): Promise<{ draft: DemandAnalysisRow | null; published: DemandAnalysisRow | null }>;
  /** 같은 기간의 기존 활성 초안을 retired 로 바꾸고 새 초안을 넣는다 (한 트랜잭션). 새 행의 id */
  insertDraft(row: NewDemandAnalysis): Promise<string>;
  /** 실패 행 (publish_state 는 retired). 새 행의 id */
  insertFailed(row: NewDemandAnalysis): Promise<string>;
  /** 편집 저장 — edit_rev 가 기대값과 같을 때만 */
  saveEdits(args: { id: string; expectedRev: number; edits: Record<string, string>; history: DemandEditHistoryEntry[]; by: string | null; at: Date }): Promise<SaveResult>;
  /** 발행 — 같은 기간의 이전 발행본은 retired 로 바꾼다 (한 트랜잭션) */
  publish(args: { id: string; expectedRev: number; payload: Record<string, unknown>; history: DemandEditHistoryEntry[]; by: string | null; at: Date }): Promise<SaveResult>;
  /** 발행 취소 → draft. 같은 기간에 다른 활성 초안이 있으면 그것을 retired 로 바꾼다 */
  unpublish(args: { id: string; history: DemandEditHistoryEntry[] }): Promise<'ok' | 'not_found' | 'not_published'>;
  /** 이 시각 이후에 만든 행의 수 (일일 호출 한도) */
  countGeneratedSince(since: Date): Promise<number>;
  /** 발행본의 published_payload (화면과 ARGOS_I 용). 없으면 null */
  getPublishedPayload(months: number): Promise<Record<string, unknown> | null>;
}


export const demandAnalysisStore: DemandAnalysisStore = {
  async getById(id) {
    const [row] = await db.select().from(robotDemandAnalyses).where(eq(robotDemandAnalyses.id, id)).limit(1);
    return row ?? null;
  },

  async list(months, limit) {
    return db.select().from(robotDemandAnalyses).where(eq(robotDemandAnalyses.months, months)).orderBy(desc(robotDemandAnalyses.generatedAt)).limit(limit);
  },

  async active(months) {
    const rows = await db
      .select()
      .from(robotDemandAnalyses)
      .where(and(eq(robotDemandAnalyses.months, months), sql`${robotDemandAnalyses.publishState} IN ('draft','published')`))
      .orderBy(desc(robotDemandAnalyses.generatedAt));
    return { draft: rows.find((r) => r.publishState === 'draft') ?? null, published: rows.find((r) => r.publishState === 'published') ?? null };
  },

  async insertDraft(row) {
    return db.transaction(async (tx) => {
      await tx
        .update(robotDemandAnalyses)
        .set({ publishState: 'retired' })
        .where(and(eq(robotDemandAnalyses.months, row.months), eq(robotDemandAnalyses.publishState, 'draft')));
      const [r] = await tx.insert(robotDemandAnalyses).values({ ...row, publishState: 'draft' }).returning({ id: robotDemandAnalyses.id });
      return r!.id;
    });
  },

  async insertFailed(row) {
    const [r] = await db.insert(robotDemandAnalyses).values({ ...row, publishState: 'retired' }).returning({ id: robotDemandAnalyses.id });
    return r!.id;
  },

  async saveEdits({ id, expectedRev, edits, history, by, at }) {
    const updated = await db
      .update(robotDemandAnalyses)
      .set({ edits, editRev: expectedRev + 1, editedBy: by, editedAt: at, history })
      .where(and(eq(robotDemandAnalyses.id, id), eq(robotDemandAnalyses.editRev, expectedRev), eq(robotDemandAnalyses.publishState, 'draft')))
      .returning({ id: robotDemandAnalyses.id });
    if (updated.length > 0) return 'ok';
    const [cur] = await db.select({ state: robotDemandAnalyses.publishState }).from(robotDemandAnalyses).where(eq(robotDemandAnalyses.id, id)).limit(1);
    if (!cur) return 'not_found';
    return cur.state === 'draft' ? 'conflict' : 'not_draft';
  },

  async publish({ id, expectedRev, payload, history, by, at }) {
    return db.transaction(async (tx) => {
      const [cur] = await tx.select().from(robotDemandAnalyses).where(eq(robotDemandAnalyses.id, id)).for('update').limit(1);
      if (!cur) return 'not_found' as const;
      if (cur.publishState !== 'draft') return 'not_draft' as const;
      if (cur.editRev !== expectedRev) return 'conflict' as const;
      await tx
        .update(robotDemandAnalyses)
        .set({ publishState: 'retired' })
        .where(and(eq(robotDemandAnalyses.months, cur.months), eq(robotDemandAnalyses.publishState, 'published')));
      await tx
        .update(robotDemandAnalyses)
        .set({ publishState: 'published', publishedAt: at, publishedBy: by, publishedRev: cur.editRev, publishedPayload: payload, history })
        .where(eq(robotDemandAnalyses.id, id));
      return 'ok' as const;
    });
  },

  async unpublish({ id, history }) {
    return db.transaction(async (tx) => {
      const [cur] = await tx.select().from(robotDemandAnalyses).where(eq(robotDemandAnalyses.id, id)).for('update').limit(1);
      if (!cur) return 'not_found' as const;
      if (cur.publishState !== 'published') return 'not_published' as const;
      await tx
        .update(robotDemandAnalyses)
        .set({ publishState: 'retired' })
        .where(and(eq(robotDemandAnalyses.months, cur.months), eq(robotDemandAnalyses.publishState, 'draft')));
      await tx.update(robotDemandAnalyses).set({ publishState: 'draft', publishedAt: null, publishedBy: null, publishedRev: null, publishedPayload: null, history }).where(eq(robotDemandAnalyses.id, id));
      return 'ok' as const;
    });
  },

  async countGeneratedSince(since) {
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(robotDemandAnalyses).where(gte(robotDemandAnalyses.generatedAt, since));
    return Number(row?.n ?? 0);
  },

  async getPublishedPayload(months) {
    const [row] = await db
      .select({ payload: robotDemandAnalyses.publishedPayload })
      .from(robotDemandAnalyses)
      .where(and(eq(robotDemandAnalyses.months, months), eq(robotDemandAnalyses.publishState, 'published')))
      .limit(1);
    return (row?.payload ?? null) as Record<string, unknown> | null;
  },
};
