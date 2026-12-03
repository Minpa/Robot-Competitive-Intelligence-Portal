-- 수요 분석 문장 (AI 가 쓴 기술 제안 문장과 해석의 초안·편집본·발행본)
-- 런타임 ensureDemandAnalysisTables() (src/db/demand-analysis.ddl.ts) 와 동일 DDL (어느 쪽이 먼저 만들어도 충돌 없음).
-- drizzle _journal 에는 등록하지 않는다 (0027~0033 과 동일: 수동 migrate 호환용).
-- 미발행 초안과 편집자 식별자가 있어 ARGOS_I 전체 DB 덤프에서 제외된다 (argos-i-full-db-config EXCLUDED_TABLES).
CREATE TABLE IF NOT EXISTS robot_demand_analyses (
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS robot_demand_analyses_months_generated_idx ON robot_demand_analyses (months, generated_at DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS robot_demand_analyses_one_published_idx ON robot_demand_analyses (months) WHERE publish_state = 'published';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS robot_demand_analyses_one_draft_idx ON robot_demand_analyses (months) WHERE publish_state = 'draft';
