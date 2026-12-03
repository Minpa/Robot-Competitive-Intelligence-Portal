/**
 * 번들 demand-signals 영역 — P1, requests 앞(requests 가 마지막), 공개 대상만, 최근 24개월 목록 + 12개월 요약,
 * 운영 필드 제외, 수집 SQL, 문서(영역 표·절·변경 이력), 스키마 버전 유지
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

vi.mock('../../db/index.js', () => ({ db: {} }));
vi.mock('../../services/actuator-position-map.service.js', async (importOriginal) => ({ ...(await importOriginal<object>()), actuatorPositionMapService: { getMap: vi.fn() } }));
vi.mock('../../services/data-migration.service.js', () => ({ dataMigrationService: { get: vi.fn() } }));

import { AREA_DEFS, getAreaDef } from '../../services/argos-i-export-areas.js';
import { DEMAND_AREA_ITEM_MONTHS, DEMAND_AREA_OVERVIEW_MONTHS, DEMAND_SIGNALS_AREA } from '../../services/argos-i-export-areas-demand.js';
import { REQUESTS_AREA } from '../../services/argos-i-export-areas-requests.js';
import { COLLECTABLE_AREA_IDS, createCollector, type CollectDeps } from '../../services/argos-i-export-collect.js';
import { renderArea } from '../../services/argos-i-export-build.js';
import { ARGOS_I_EXPORT_SCHEMA_VERSION } from '../../types/argos-i-export.js';
import { DEMAND_BANNED_WORDS, wordingProblems } from '../../services/demand-shared.js';
import { FORM_FACTOR_IDS } from '../../types/demand-taxonomy.js';
import { CTX, EMAIL, SENTINEL, rawByArea } from '../fixtures/argos-i-export.fixture.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dialect = new PgDialect();
const text = (f: { content: Buffer }) => f.content.toString('utf-8');
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('registration', () => {
  it('is a P1 area (schema version 1) placed in the P1 group; requests stays last; 31 areas; bundle schema version stays 1', () => {
    expect(getAreaDef('demand-signals')).toBe(DEMAND_SIGNALS_AREA);
    expect(DEMAND_SIGNALS_AREA).toMatchObject({ id: 'demand-signals', priority: 'P1', areaSchemaVersion: 1, sourceTables: ['robot_demand_signals'], derivedFrom: [] });
    expect(AREA_DEFS).toHaveLength(31);
    expect(AREA_DEFS[AREA_DEFS.length - 1]).toBe(REQUESTS_AREA);
    const idx = AREA_DEFS.indexOf(DEMAND_SIGNALS_AREA);
    expect(idx).toBeGreaterThan(0);
    expect(idx).toBeLessThan(AREA_DEFS.indexOf(REQUESTS_AREA));
    expect(AREA_DEFS[idx - 1]!.id).toBe('application-cases');
    // 우선순위 순서(P0 → P1 → P2)가 유지된다
    const order = AREA_DEFS.map((d) => d.priority).join('');
    expect(order).toMatch(/^(P0)+(P1)+(P2)+$/);
    expect(COLLECTABLE_AREA_IDS).toContain('demand-signals');
    expect([...COLLECTABLE_AREA_IDS].sort()).toEqual(AREA_DEFS.map((d) => d.id).sort());
    expect(ARGOS_I_EXPORT_SCHEMA_VERSION).toBe(1);
  });
});

describe('content', () => {
  const rendered = renderArea(DEMAND_SIGNALS_AREA, rawByArea()['demand-signals'], CTX);
  const json = JSON.parse(text(rendered.json));
  const md = text(rendered.md);
  const items = json.data.items as any[];

  it('lists only public cases of the last 24 months with an https source, newest first', () => {
    expect(DEMAND_AREA_ITEM_MONTHS).toBe(24);
    expect(json.area).toBe('demand-signals');
    expect(items.map((i) => i.id)).toEqual([U(507), U(503), U(502), U(501)]);
    expect(json.recordCount).toBe(4);
    for (const i of items) {
      expect(['auto_accepted', 'approved']).toContain(i.reviewState);
      expect(i.sourceUrl).toMatch(/^https:\/\//);
      expect(i.eventDate >= '2024-10-29').toBe(true);
    }
    // pending 행(504), 24개월보다 오래된 행(505), http 출처 행(506)은 목록에 없다
    for (const n of [504, 505, 506]) expect(items.some((i) => i.id === U(n))).toBe(false);
  });

  it('each item has the documented keys and nothing about reviewers, reasons or dedupe keys', () => {
    expect(Object.keys(items[0]).sort()).toEqual([
      'customerName', 'eventDate', 'eventDateBasis', 'evidenceGrade', 'extraSources', 'formFactor', 'formFactorBasis', 'id', 'industry', 'origin', 'region', 'reviewState', 'robot',
      'signalType', 'sourceCount', 'sourcePublishedAt', 'sourceTitle', 'sourceUrl', 'summaryKo', 'task', 'units', 'unitsKind', 'vendor',
    ]);
    const pilot = items.find((i) => i.id === U(501));
    expect(pilot).toMatchObject({
      signalType: 'pilot', formFactor: 'biped_humanoid', formFactorBasis: 'catalog', robot: { name: 'Atlas-X' }, vendor: { name: 'Acme Robotics' }, customerName: 'Globex Logistics',
      industry: 'logistics', task: 'tote_transport', region: 'us', units: null, unitsKind: null, eventDate: '2026-03-10', eventDateBasis: 'stated', evidenceGrade: 'B',
      sourcePublishedAt: '2026-03-11T02:00:00.000Z', extraSources: [{ url: 'https://other.example.com/a', title: 'Other coverage' }], sourceCount: 2, origin: 'ai',
    });
    for (const out of [text(rendered.json), md]) {
      expect(out).not.toContain(SENTINEL);
      expect(out).not.toContain(EMAIL);
      expect(out).not.toMatch(/reviewed|dedupe|reviewReasons|review_reasons/i);
      expect(out).not.toContain('http://');
    }
  });

  it('carries a 12-month overview: period, totals, all eight form factors with maturity and direction, and the findings', () => {
    const o = json.data.overview;
    expect(DEMAND_AREA_OVERVIEW_MONTHS).toBe(12);
    expect(o).toMatchObject({ months: 12, periodStart: '2025-10-29', periodEnd: '2026-10-29', currentQuarter: '2026-Q4' });
    expect(o.totals).toMatchObject({ signals: 4, disclosedUnits: 620, vendors: 3 });
    expect(o.formFactors.map((f: any) => f.id)).toEqual([...FORM_FACTOR_IDS]);
    const biped = o.formFactors.find((f: any) => f.id === 'biped_humanoid');
    expect(biped).toMatchObject({ labelKo: '이족 휴머노이드', signals: 2, disclosedUnits: 120, maturity: { level: 'insufficient', labelKo: '판단 보류' }, direction: { label: 'insufficient', labelKo: '판단 보류' } });
    expect(typeof biped.maturity.explainKo).toBe('string');
    const kinds = o.findings.map((f: any) => f.kind);
    expect(kinds).toEqual(['conversion', 'scale', 'scale', 'slowdown']);
    expect(o.findings[0]).toMatchObject({ evidenceSignalIds: [U(501), U(502)], headlineKo: 'Acme Robotics와 Globex Logistics의 실증이 현장 배치로 이어졌습니다.' });
    // 요약에는 생성 시각을 넣지 않는다 (같은 날 다시 만들어도 바이트가 같도록)
    expect(o).not.toHaveProperty('generatedAt');
    expect(o).not.toHaveProperty('lastRun');
  });

  it('every sentence in the area follows the wording rules', () => {
    const o = json.data.overview;
    const sentences = [...items.map((i) => i.summaryKo), ...o.findings.flatMap((f: any) => [f.headlineKo, f.explainKo]), ...o.formFactors.flatMap((f: any) => [f.maturity.explainKo, f.direction.explainKo])];
    expect(sentences.length).toBeGreaterThan(20);
    for (const s of sentences) expect(wordingProblems(s), s).toEqual([]);
    for (const w of DEMAND_BANNED_WORDS) expect(md, w).not.toContain(w);
  });

  it('MD: the first table has one row per item, then the form-factor summary and the findings; the units caveat is in the summary', () => {
    const lines = md.split('\n');
    const start = lines.findIndex((l) => l.startsWith('| 사례 날짜 |'));
    let n = 0;
    for (let i = start + 2; i < lines.length && lines[i]!.startsWith('|'); i++) n++;
    expect(n).toBe(4);
    expect(md).toContain('### 수요 사례 목록 (최근 24개월, 사례 날짜 최신순)');
    expect(md).toContain('### 폼팩터별 요약 (최근 12개월)');
    expect(md).toContain('### 눈에 띄는 흐름');
    expect(md).toContain('공개 대수 합계 620대');
    expect(md).toContain('밝히지 않은 사례가 더 많아 실제보다 작습니다');
    expect(md).toContain('공개 대수(대)');
    expect(md).toMatch(/\[Atlas-X goes live\]\(https:\/\/acme\.example\.com\/news\/deploy\)/);
  });

  it('an empty input gives an empty area with eight zero form factors', () => {
    const empty = renderArea(DEMAND_SIGNALS_AREA, { signals: [] }, CTX);
    const j = JSON.parse(text(empty.json));
    expect(empty.status).toBe('empty');
    expect(j.recordCount).toBe(0);
    expect(j.data.items).toEqual([]);
    expect(j.data.overview.formFactors).toHaveLength(8);
    expect(j.data.overview.findings).toEqual([]);
    expect(text(empty.md)).toContain('데이터 없음');
  });

  it('rows that are not public are ignored even if the collector handed them over', () => {
    const raw = { signals: rawByArea()['demand-signals'].signals.map((s: any) => ({ ...s, review_state: s.id === U(502) ? 'rejected' : s.review_state })) };
    const j = JSON.parse(text(renderArea(DEMAND_SIGNALS_AREA, raw, CTX).json));
    expect(j.data.items.some((i: any) => i.id === U(502))).toBe(false);
    expect(j.data.overview.totals.signals).toBe(3);
  });
});

describe('collector SQL', () => {
  it('reads only public rows and drops reviewer, reason and key columns in SQL', async () => {
    const queries: string[] = [];
    const deps: CollectDeps = {
      query: async (q: SQL) => {
        queries.push(dialect.sqlToQuery(q).sql);
        return { rows: [] };
      },
      getActuatorMap: vi.fn(async () => ({}) as any),
      getMarker: vi.fn(async () => null),
    };
    expect(await createCollector(deps).collect('demand-signals')).toEqual({ signals: [] });
    expect(queries).toHaveLength(1);
    const sql = queries[0]!;
    expect(sql).toMatch(/^\s*SELECT/);
    expect(sql).toContain('FROM robot_demand_signals');
    expect(sql).toContain("review_state IN ('auto_accepted','approved')");
    for (const dropped of ['reviewed_by', 'reviewed_at', 'review_reasons', 'dedupe_key']) expect(sql, dropped).toContain(`- '${dropped}'`);
    expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
  });
});

describe('interface document', () => {
  const doc = fs.readFileSync(path.resolve(here, '../../../../../docs/argos-i-interface.md'), 'utf-8');
  it('lists 31 areas, has the area row, the schema section and the change-history row without a schema bump', () => {
    expect(doc).toContain('아래 31개 영역');
    expect(doc).toMatch(/^\| 31 \| `demand-signals` \| 폼팩터별 수요 사례 \| P1 \|/m);
    expect(doc).toMatch(/^### 8\.31 `demand-signals`/m);
    const row = doc.split('\n').find((l) => l.startsWith('| 2026-12-03 |'))!;
    expect(row).toContain('demand-signals');
    expect(row).toContain('schemaVersion');
    expect(row).toContain('올리지 않는다');
    // 기존 영역의 번호와 절은 그대로다
    expect(doc).toMatch(/^\| 30 \| `requests` \|/m);
    expect(doc).toMatch(/^### 8\.30 `requests`/m);
  });
  it('the section documents every item key', () => {
    const section = doc.slice(doc.indexOf('### 8.31 `demand-signals`'), doc.indexOf('## 9. 수집기 구현 가이드'));
    const item = JSON.parse(text(renderArea(DEMAND_SIGNALS_AREA, rawByArea()['demand-signals'], CTX).json)).data.items[0];
    for (const key of Object.keys(item)) expect(section, key).toContain(`\`items[].${key}\``);
    for (const key of ['overview', 'formFactors', 'findings', 'maturity', 'direction', 'industryMatrix']) expect(section, key).toContain(key);
  });
});
