-- 폼팩터별 수요 사례 (공개 자료에 근거한 로봇 도입 계획·실증·현장 배치·수주·양산·중단 기록)
-- 런타임 ensureDemandSignalTables() (src/db/demand-signals.ddl.ts) 와 동일 DDL (어느 쪽이 먼저 만들어도 충돌 없음).
-- drizzle _journal 에는 등록하지 않는다 (0027~0032 와 동일: 수동 migrate 호환용).
-- 공개 자료의 메타데이터와 규칙으로 조립한 요약만 담으므로 ARGOS_I 전체 DB 덤프에 포함된다.
CREATE TABLE IF NOT EXISTS robot_demand_signals (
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS robot_demand_signals_review_state_idx ON robot_demand_signals (review_state);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS robot_demand_signals_form_factor_date_idx ON robot_demand_signals (form_factor, event_date);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS robot_demand_signals_industry_idx ON robot_demand_signals (industry);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS robot_demand_signals_signal_type_idx ON robot_demand_signals (signal_type);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS robot_demand_signals_source_article_idx ON robot_demand_signals (source_article_id);
