/**
 * 수요 분석 문장 테이블 DDL.
 *
 * 모든 문장이 `IF NOT EXISTS` 이며 `drizzle/0034_add_robot_demand_analyses.sql` 과 문장이 동일하다
 * (어느 쪽이 먼저 만들어도 충돌 없음). 정식 생성 경로는 기동 시 `ensureDemandAnalysisTables()` (index.ts).
 *
 *  - robot_demand_analyses : AI 가 쓴 기술 제안 문장과 해석의 초안·편집본·발행본. 기간(months)당 활성 초안 1개, 발행본 1개.
 *
 * 미발행 초안과 편집자 식별자가 있어 ARGOS_I 전체 DB 덤프에서 제외한다(argos-i-full-db-config EXCLUDED_TABLES).
 * 발행된 내용은 published_payload 스냅샷으로만 ARGOS_I 내보내기 영역(demand-signals)에 실린다.
 */

import { sql } from 'drizzle-orm';
import { db } from './index.js';

export const DEMAND_ANALYSIS_DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS robot_demand_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  months SMALLINT NOT NULL CHECK (months IN (6,12,24)),
  rules_version VARCHAR(20) NOT NULL,
  facts_hash CHAR(64) NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(10) NOT NULL CHECK (status IN ('ok','partial','failed')),
  facts JSONB NOT NULL,
  ai_payload JSONB NOT NULL,
  edits JSONB NOT NULL DEFAULT '{}'::jsonb,
  edit_rev INTEGER NOT NULL DEFAULT 0,
  edited_by VARCHAR(100),
  edited_at TIMESTAMPTZ,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  publish_state VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (publish_state IN ('draft','published','retired')),
  published_at TIMESTAMPTZ,
  published_by VARCHAR(100),
  published_rev INTEGER,
  published_payload JSONB,
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  model VARCHAR(100),
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
  `CREATE INDEX IF NOT EXISTS robot_demand_analyses_months_generated_idx ON robot_demand_analyses (months, generated_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS robot_demand_analyses_one_published_idx ON robot_demand_analyses (months) WHERE publish_state = 'published'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS robot_demand_analyses_one_draft_idx ON robot_demand_analyses (months) WHERE publish_state = 'draft'`,
];

/** 트랜잭션(또는 db) 위에서 DDL 실행에 쓰는 최소 인터페이스 */
export interface DemandAnalysisSqlExecutor {
  execute(query: ReturnType<typeof sql.raw>): PromiseLike<unknown>;
}

export async function runDemandAnalysisDdl(executor: DemandAnalysisSqlExecutor): Promise<void> {
  for (const stmt of DEMAND_ANALYSIS_DDL_STATEMENTS) {
    await executor.execute(sql.raw(stmt));
  }
}

/** 기동 시 호출 — 테이블이 없으면 만든다 (멱등). */
export async function ensureDemandAnalysisTables(): Promise<void> {
  await runDemandAnalysisDdl(db);
}
