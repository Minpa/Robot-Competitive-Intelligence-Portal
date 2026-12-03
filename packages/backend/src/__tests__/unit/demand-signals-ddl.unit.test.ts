/**
 * demand-signals.ddl.ts — 0033 SQL 과 런타임 ensure 가 같은 문장인지, journal 미등록, 계약 컬럼·인덱스,
 * 컬럼명이 덤프 제외 패턴에 걸리지 않는지, 덤프 제외 목록에 없는지(공개 정보), 기동 시 ensure 호출, drizzle 정의와의 일치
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

import { DEMAND_SIGNALS_DDL_STATEMENTS, ensureDemandSignalTables, runDemandSignalsDdl } from '../../db/demand-signals.ddl.js';
import { robotDemandSignals } from '../../db/schema.js';
import { EXCLUDED_COLUMN_PATTERNS, EXCLUDED_TABLES, isExcludedTable } from '../../services/argos-i-full-db-config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sqlFile = path.resolve(here, '../../../drizzle/0033_add_robot_demand_signals.sql');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

const COLUMNS = [
  'id UUID PRIMARY KEY DEFAULT gen_random_uuid()',
  'signal_type VARCHAR(30) NOT NULL',
  'form_factor VARCHAR(30) NOT NULL',
  'form_factor_basis VARCHAR(20) NOT NULL',
  'robot_id UUID REFERENCES humanoid_robots(id) ON DELETE SET NULL',
  'robot_name VARCHAR(255)',
  'vendor_company_id UUID REFERENCES companies(id) ON DELETE SET NULL',
  'vendor_name VARCHAR(255)',
  'customer_name VARCHAR(255)',
  "industry VARCHAR(30) NOT NULL DEFAULT 'other'",
  "task VARCHAR(40) NOT NULL DEFAULT 'other'",
  "region VARCHAR(20) NOT NULL DEFAULT 'unknown'",
  'units INTEGER',
  'units_kind VARCHAR(20)',
  'event_date DATE NOT NULL',
  'event_date_basis VARCHAR(20) NOT NULL',
  'summary_ko VARCHAR(300) NOT NULL',
  'evidence_grade VARCHAR(1) NOT NULL',
  'source_article_id UUID REFERENCES articles(id) ON DELETE SET NULL',
  'source_url VARCHAR(1000) NOT NULL',
  'source_title VARCHAR(500) NOT NULL',
  'source_published_at TIMESTAMP',
  "extra_sources JSONB NOT NULL DEFAULT '[]'::jsonb",
  'review_state VARCHAR(20) NOT NULL',
  "review_reasons JSONB NOT NULL DEFAULT '[]'::jsonb",
  'reviewed_by VARCHAR(255)',
  'reviewed_at TIMESTAMP',
  'origin VARCHAR(20) NOT NULL',
  'dedupe_key VARCHAR(300) NOT NULL UNIQUE',
  'created_at TIMESTAMP NOT NULL DEFAULT NOW()',
  'updated_at TIMESTAMP NOT NULL DEFAULT NOW()',
];

describe('robot_demand_signals DDL', () => {
  it('declares the table with the contract columns, IF NOT EXISTS', () => {
    const ddl = squash(DEMAND_SIGNALS_DDL_STATEMENTS[0]!);
    expect(ddl).toMatch(/^CREATE TABLE IF NOT EXISTS robot_demand_signals/);
    for (const col of COLUMNS) expect(ddl, col).toContain(col);
    // 선언한 컬럼 수와 계약 컬럼 수가 같다 (빠지거나 더해진 컬럼이 없다)
    const declared = [...DEMAND_SIGNALS_DDL_STATEMENTS[0]!.matchAll(/^\s{2}([a-z_]+) [A-Z]/gm)].map((m) => m[1]!);
    expect(declared).toEqual(COLUMNS.map((c) => c.split(' ')[0]));
  });

  it('declares the five indexes and every statement is idempotent', () => {
    const all = DEMAND_SIGNALS_DDL_STATEMENTS.map(squash).join('\n');
    expect(all).toContain('ON robot_demand_signals (review_state)');
    expect(all).toContain('ON robot_demand_signals (form_factor, event_date)');
    expect(all).toContain('ON robot_demand_signals (industry)');
    expect(all).toContain('ON robot_demand_signals (signal_type)');
    expect(all).toContain('ON robot_demand_signals (source_article_id)');
    expect(DEMAND_SIGNALS_DDL_STATEMENTS).toHaveLength(6);
    for (const s of DEMAND_SIGNALS_DDL_STATEMENTS) expect(squash(s)).toMatch(/^CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS/);
  });

  it('drizzle/0033 contains exactly the same statements as the runtime ensure', () => {
    const sqlText = fs.readFileSync(sqlFile, 'utf-8');
    const statements = sqlText
      .split('--> statement-breakpoint')
      .map((s) => s.replace(/^--.*$/gm, '').replace(/;\s*$/, '').trim())
      .filter(Boolean);
    expect(statements.map(squash)).toEqual(DEMAND_SIGNALS_DDL_STATEMENTS.map(squash));
  });

  it('is not registered in the drizzle journal', () => {
    const journal = fs.readFileSync(path.resolve(here, '../../../drizzle/meta/_journal.json'), 'utf-8');
    expect(journal).not.toContain('0033_add_robot_demand_signals');
  });

  it('no column name matches the full-DB dump auto-exclusion patterns, and the table is NOT excluded from the dump (public data)', () => {
    const cols = COLUMNS.map((c) => c.split(' ')[0]!);
    for (const c of cols) for (const p of EXCLUDED_COLUMN_PATTERNS) expect(c).not.toContain(p);
    expect(EXCLUDED_TABLES.map((t) => t.name)).not.toContain('robot_demand_signals');
    expect(isExcludedTable('robot_demand_signals')).toBe(false);
  });

  it('the drizzle table definition has the same columns, nullability and indexes as the DDL', () => {
    const cfg = getTableConfig(robotDemandSignals);
    expect(cfg.name).toBe('robot_demand_signals');
    expect(cfg.columns.map((c) => c.name)).toEqual(COLUMNS.map((c) => c.split(' ')[0]));
    const notNullInDdl = COLUMNS.filter((c) => /NOT NULL|PRIMARY KEY/.test(c)).map((c) => c.split(' ')[0]);
    expect(cfg.columns.filter((c) => c.notNull).map((c) => c.name)).toEqual(notNullInDdl);
    expect(cfg.columns.find((c) => c.name === 'dedupe_key')!.isUnique).toBe(true);
    expect(cfg.indexes.map((i) => i.config.name).sort()).toEqual([
      'robot_demand_signals_form_factor_date_idx',
      'robot_demand_signals_industry_idx',
      'robot_demand_signals_review_state_idx',
      'robot_demand_signals_signal_type_idx',
      'robot_demand_signals_source_article_idx',
    ]);
    expect(cfg.foreignKeys).toHaveLength(3);
  });

  it('ensureDemandSignalTables runs each statement; runDemandSignalsDdl works on any executor (running twice is safe)', async () => {
    h.executed.length = 0;
    await ensureDemandSignalTables();
    await ensureDemandSignalTables();
    expect(h.executed).toHaveLength(DEMAND_SIGNALS_DDL_STATEMENTS.length * 2);
    const tx = { execute: vi.fn(async () => undefined) };
    await runDemandSignalsDdl(tx);
    expect(tx.execute).toHaveBeenCalledTimes(DEMAND_SIGNALS_DDL_STATEMENTS.length);
  });

  it('index.ts calls ensureDemandSignalTables at startup (non-fatal)', () => {
    const src = fs.readFileSync(path.resolve(here, '../../index.ts'), 'utf-8');
    expect(src).toContain("import { ensureDemandSignalTables } from './db/demand-signals.ddl.js'");
    expect(src).toMatch(/await ensureDemandSignalTables\(\)\.catch/);
  });
});
