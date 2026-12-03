/**
 * demand-analysis.ddl.ts — 0034 SQL 과 런타임 ensure 가 같은 문장인지, journal 미등록, 계약 컬럼·인덱스(부분 유니크),
 * 덤프 제외 목록에 있는지, 기동 시 ensure 호출, drizzle 정의와의 일치
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getTableConfig } from 'drizzle-orm/pg-core';

const h = vi.hoisted(() => ({ executed: [] as unknown[] }));
vi.mock('../../db/index.js', () => ({
  db: { execute: vi.fn(async (q: unknown) => { h.executed.push(q); }) },
}));

import { DEMAND_ANALYSIS_DDL_STATEMENTS, ensureDemandAnalysisTables, runDemandAnalysisDdl } from '../../db/demand-analysis.ddl.js';
import { robotDemandAnalyses } from '../../db/schema.js';
import { EXCLUDED_TABLES, isExcludedTable } from '../../services/argos-i-full-db-config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sqlFile = path.resolve(here, '../../../drizzle/0034_add_robot_demand_analyses.sql');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

const COLUMNS = [
  'id UUID PRIMARY KEY DEFAULT gen_random_uuid()',
  'months SMALLINT NOT NULL CHECK (months IN (6,12,24))',
  'rules_version VARCHAR(20) NOT NULL',
  'facts_hash CHAR(64) NOT NULL',
  'generated_at TIMESTAMPTZ NOT NULL',
  "status VARCHAR(10) NOT NULL CHECK (status IN ('ok','partial','failed'))",
  'facts JSONB NOT NULL',
  'ai_payload JSONB NOT NULL',
  "edits JSONB NOT NULL DEFAULT '{}'::jsonb",
  'edit_rev INTEGER NOT NULL DEFAULT 0',
  'edited_by VARCHAR(100)',
  'edited_at TIMESTAMPTZ',
  "history JSONB NOT NULL DEFAULT '[]'::jsonb",
  "publish_state VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (publish_state IN ('draft','published','retired'))",
  'published_at TIMESTAMPTZ',
  'published_by VARCHAR(100)',
  'published_rev INTEGER',
  'published_payload JSONB',
  "stats JSONB NOT NULL DEFAULT '{}'::jsonb",
  'model VARCHAR(100)',
  'input_tokens INTEGER NOT NULL DEFAULT 0',
  'output_tokens INTEGER NOT NULL DEFAULT 0',
  'cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0',
  'error TEXT',
  'created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()',
];

describe('robot_demand_analyses DDL', () => {
  it('declares the table with the contract columns, IF NOT EXISTS', () => {
    const ddl = squash(DEMAND_ANALYSIS_DDL_STATEMENTS[0]!);
    expect(ddl).toMatch(/^CREATE TABLE IF NOT EXISTS robot_demand_analyses/);
    for (const col of COLUMNS) expect(ddl, col).toContain(col);
    const declared = [...DEMAND_ANALYSIS_DDL_STATEMENTS[0]!.matchAll(/^\s{2}([a-z_]+) [A-Z]/gm)].map((m) => m[1]!);
    expect(declared).toEqual(COLUMNS.map((c) => c.split(' ')[0]));
  });

  it('declares the lookup index and the two partial unique indexes, every statement idempotent', () => {
    const all = DEMAND_ANALYSIS_DDL_STATEMENTS.map(squash);
    expect(all).toHaveLength(4);
    expect(all.join('\n')).toContain('ON robot_demand_analyses (months, generated_at DESC)');
    expect(all.join('\n')).toContain("CREATE UNIQUE INDEX IF NOT EXISTS robot_demand_analyses_one_published_idx ON robot_demand_analyses (months) WHERE publish_state = 'published'");
    expect(all.join('\n')).toContain("CREATE UNIQUE INDEX IF NOT EXISTS robot_demand_analyses_one_draft_idx ON robot_demand_analyses (months) WHERE publish_state = 'draft'");
    for (const s of all) expect(s).toMatch(/^CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS/);
  });

  it('drizzle/0034 contains exactly the same statements as the runtime ensure', () => {
    const sqlText = fs.readFileSync(sqlFile, 'utf-8');
    const statements = sqlText
      .split('--> statement-breakpoint')
      .map((s) => s.replace(/^--.*$/gm, '').replace(/;\s*$/, '').trim())
      .filter(Boolean);
    expect(statements.map(squash)).toEqual(DEMAND_ANALYSIS_DDL_STATEMENTS.map(squash));
  });

  it('is not registered in the drizzle journal', () => {
    const journal = fs.readFileSync(path.resolve(here, '../../../drizzle/meta/_journal.json'), 'utf-8');
    expect(journal).not.toContain('0034_add_robot_demand_analyses');
  });

  it('is excluded from the full-DB dump (unpublished drafts and editor identity)', () => {
    expect(EXCLUDED_TABLES.map((t) => t.name)).toContain('robot_demand_analyses');
    expect(isExcludedTable('robot_demand_analyses')).toBe(true);
  });

  it('the drizzle table definition has the same columns and nullability as the DDL', () => {
    const cfg = getTableConfig(robotDemandAnalyses);
    expect(cfg.name).toBe('robot_demand_analyses');
    expect(cfg.columns.map((c) => c.name)).toEqual(COLUMNS.map((c) => c.split(' ')[0]));
    const notNullInDdl = COLUMNS.filter((c) => /NOT NULL|PRIMARY KEY/.test(c)).map((c) => c.split(' ')[0]);
    expect(cfg.columns.filter((c) => c.notNull).map((c) => c.name)).toEqual(notNullInDdl);
    expect(cfg.indexes.map((i) => i.config.name).sort()).toEqual([
      'robot_demand_analyses_months_generated_idx',
      'robot_demand_analyses_one_draft_idx',
      'robot_demand_analyses_one_published_idx',
    ]);
  });

  it('ensureDemandAnalysisTables runs each statement; running twice is safe', async () => {
    h.executed.length = 0;
    await ensureDemandAnalysisTables();
    await ensureDemandAnalysisTables();
    expect(h.executed).toHaveLength(DEMAND_ANALYSIS_DDL_STATEMENTS.length * 2);
    const tx = { execute: vi.fn(async () => undefined) };
    await runDemandAnalysisDdl(tx);
    expect(tx.execute).toHaveBeenCalledTimes(DEMAND_ANALYSIS_DDL_STATEMENTS.length);
  });

  it('index.ts calls ensureDemandAnalysisTables at startup (non-fatal)', () => {
    const src = fs.readFileSync(path.resolve(here, '../../index.ts'), 'utf-8');
    expect(src).toContain("import { ensureDemandAnalysisTables } from './db/demand-analysis.ddl.js'");
    expect(src).toMatch(/await ensureDemandAnalysisTables\(\)\.catch/);
  });
});
