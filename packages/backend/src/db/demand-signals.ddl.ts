/**
 * 폼팩터별 수요 사례 테이블 DDL.
 *
 * 모든 문장이 `IF NOT EXISTS` 이며 `drizzle/0033_add_robot_demand_signals.sql` 과 문장이 동일하다
 * (어느 쪽이 먼저 만들어도 충돌 없음). 정식 생성 경로는 기동 시 `ensureDemandSignalTables()` (index.ts).
 *
 *  - robot_demand_signals : 공개 자료 한 건 이상에 근거한 수요 사례 한 건 ("어떤 형태의 로봇이, 어느 산업의, 어떤 작업에, 어느 단계까지")
 *
 * 공개 자료에서 뽑은 메타데이터와 규칙으로 조립한 요약 문장만 담는다 (원문 없음).
 * 그래서 ARGOS_I 전체 DB 덤프의 제외 목록(EXCLUDED_TABLES)에 넣지 않는다.
 * 조회 API·집계·내보내기는 review_state 가 auto_accepted 또는 approved 인 행만 쓴다.
 */

import { sql } from 'drizzle-orm';
import { db } from './index.js';

export const DEMAND_SIGNALS_DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS robot_demand_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signal_type VARCHAR(30) NOT NULL,
  form_factor VARCHAR(30) NOT NULL,
  form_factor_basis VARCHAR(20) NOT NULL,
  robot_id UUID REFERENCES humanoid_robots(id) ON DELETE SET NULL,
  robot_name VARCHAR(255),
  vendor_company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
  vendor_name VARCHAR(255),
  customer_name VARCHAR(255),
  industry VARCHAR(30) NOT NULL DEFAULT 'other',
  task VARCHAR(40) NOT NULL DEFAULT 'other',
  region VARCHAR(20) NOT NULL DEFAULT 'unknown',
  units INTEGER,
  units_kind VARCHAR(20),
  event_date DATE NOT NULL,
  event_date_basis VARCHAR(20) NOT NULL,
  summary_ko VARCHAR(300) NOT NULL,
  evidence_grade VARCHAR(1) NOT NULL,
  source_article_id UUID REFERENCES articles(id) ON DELETE SET NULL,
  source_url VARCHAR(1000) NOT NULL,
  source_title VARCHAR(500) NOT NULL,
  source_published_at TIMESTAMP,
  extra_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_state VARCHAR(20) NOT NULL,
  review_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  reviewed_by VARCHAR(255),
  reviewed_at TIMESTAMP,
  origin VARCHAR(20) NOT NULL,
  dedupe_key VARCHAR(300) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
)`,
  `CREATE INDEX IF NOT EXISTS robot_demand_signals_review_state_idx ON robot_demand_signals (review_state)`,
  `CREATE INDEX IF NOT EXISTS robot_demand_signals_form_factor_date_idx ON robot_demand_signals (form_factor, event_date)`,
  `CREATE INDEX IF NOT EXISTS robot_demand_signals_industry_idx ON robot_demand_signals (industry)`,
  `CREATE INDEX IF NOT EXISTS robot_demand_signals_signal_type_idx ON robot_demand_signals (signal_type)`,
  `CREATE INDEX IF NOT EXISTS robot_demand_signals_source_article_idx ON robot_demand_signals (source_article_id)`,
];

/** 트랜잭션(또는 db) 위에서 DDL 실행에 쓰는 최소 인터페이스 */
export interface DemandSignalsSqlExecutor {
  execute(query: ReturnType<typeof sql.raw>): PromiseLike<unknown>;
}

export async function runDemandSignalsDdl(executor: DemandSignalsSqlExecutor): Promise<void> {
  for (const stmt of DEMAND_SIGNALS_DDL_STATEMENTS) {
    await executor.execute(sql.raw(stmt));
  }
}

/** 기동 시 호출 — 테이블이 없으면 만든다 (멱등). */
export async function ensureDemandSignalTables(): Promise<void> {
  await runDemandSignalsDdl(db);
}
