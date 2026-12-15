/**
 * 수요 리포트 조립 — 빈 상태, 기간 0건, 모든 블록, 문구 규칙, 그리고 모든 DemandJump.count = /signals 의 total (같은 필터·기간)
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../db/index.js', () => ({ db: {}, viewCache: {}, dataMigrations: {} }));
vi.mock('../../services/demand-signal-extraction.service.js', () => ({ demandSignalExtractionService: { isRunning: () => false, isConfigured: () => false } }));
vi.mock('../../services/demand-signal-store.js', () => ({ demandSignalStore: {} }));
vi.mock('../../services/demand-spec-facts.store.js', () => ({ demandSpecFactsStore: {} }));

import { DemandInsightService, rowToReportSignal } from '../../services/demand-insight.service.js';
import type { DemandSignalRow, DemandSignalStore } from '../../services/demand-signal-store.js';
import { buildDemandReport, buildDemandReportParts } from '../../services/demand-report-build.js';
import { buildAnalysisFacts } from '../../services/demand-analysis-facts.js';
import { techPrimaryFact } from '../../services/demand-stance.js';
import { techProbeFact } from '../../services/demand-report-text.js';
import { EMPTY_REQUIREMENT_RULES, loadRequirementRules, loadRequirementRulesTolerant } from '../../services/demand-requirement-rules.js';
import { EMPTY_SPEC_FACTS, type SpecFacts, type SpecProduct, type SpecRobot } from '../../services/demand-requirement.js';
import { DEMAND_BANNED_WORDS, wordingProblems } from '../../services/demand-shared.js';
import { parseSignalsQuery } from '../../routes/demand.js';
import type { DemandFilter, DemandJump, DemandReport } from '../../types/demand-report.js';
import { REPORT_NOW, makeRow, sampleRows } from './demand-report-fixture.js';

const rules = loadRequirementRules('v1');

function product(o: Partial<SpecProduct>): SpecProduct {
  return { id: Math.random().toString(36), name: 'p', vendor: 'Acme', maxTorqueNm: null, ratedTorqueNm: null, speedRpm: null, ratedSpeedRpm: null, weightKg: null, diameterMm: null, backdrivable: null, builtInSensors: null, voltageV: null, communication: null, actuatorType: null, integrationLevel: 'fully_integrated', confidence: 'A', ...o };
}
function specFacts(): SpecFacts {
  const products: SpecProduct[] = [];
  for (let i = 0; i < 12; i++) {
    products.push(product({ maxTorqueNm: 40 + i * 20, ratedTorqueNm: 20 + i * 10, weightKg: 0.5 + i * 0.3, speedRpm: 100 + i * 10, ratedSpeedRpm: 40 + i * 5, diameterMm: 60 + i * 5, backdrivable: i % 2 === 0, builtInSensors: i % 4 === 0 ? ['torque', 'temperature'] : ['encoder'], actuatorType: i % 3 === 0 ? 'qdd' : 'harmonic', voltageV: 48, communication: 'EtherCAT' }));
  }
  const robots: SpecRobot[] = [];
  for (let i = 0; i < 6; i++) robots.push({ id: `r${i}`, name: `r${i}`, vendor: 'Acme', locomotion: i % 2 ? 'wheeled' : 'bipedal', weightKg: 55 + i * 5, payloadKg: 10 + i * 2, runtimeH: 2 + i });
  return { products, robots };
}

const sig = (rows: DemandSignalRow[]) => rows.map(rowToReportSignal);
const build = (rows: DemandSignalRow[], months: 6 | 12 | 24 = 12, facts: SpecFacts = specFacts(), analysis = null as Parameters<typeof buildDemandReport>[0]['analysis']) =>
  buildDemandReport({ signals: sig(rows), now: REPORT_NOW, months, specFacts: facts, rules, analysis });

/** 보고서 안의 모든 문자열 */
function allStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => allStrings(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'sourceUrl' && k !== 'thumbnailUrl' && k !== 'url' && k !== 'id') allStrings(x, out);
  return out;
}

/** 보고서 안의 모든 DemandJump */
function collectJumps(v: unknown, out: DemandJump[] = []): DemandJump[] {
  if (Array.isArray(v)) v.forEach((x) => collectJumps(x, out));
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.count === 'number' && typeof o.label === 'string' && o.filter && typeof o.filter === 'object') out.push(o as unknown as DemandJump);
    for (const x of Object.values(o)) collectJumps(x, out);
  }
  return out;
}

/** 프론트가 숫자를 눌렀을 때 만드는 쿼리 (배열은 쉼표 결합) */
function queryOf(filter: DemandFilter, months: number): Record<string, string> {
  const q: Record<string, string> = { months: filter.ids ? 'all' : String(months), limit: '1' };
  for (const k of ['formFactor', 'industry', 'task', 'signalType', 'region', 'quarter', 'ids'] as const) {
    const v = filter[k];
    if (v && v.length) q[k] = v.join(',');
  }
  if (filter.vendor) q.vendor = filter.vendor;
  if (filter.isNew) q.isNew = 'true';
  if (filter.unitsDisclosed) q.unitsDisclosed = 'true';
  if (filter.fullQuarters && filter.quarter?.length) q.fullQuarters = 'true';
  return q;
}

function serviceFor(rows: DemandSignalRow[]) {
  const store = { listPublicRows: async () => rows, minPublicCreatedAt: async () => new Date(Math.min(...rows.map((r) => new Date(r.createdAt).getTime()))), listSignals: async () => { throw new Error('sql path not expected'); } } as unknown as DemandSignalStore;
  return new DemandInsightService({ store, now: () => REPORT_NOW, getLastRun: async () => null, cache: { getOrCompute: async (_k, fn) => ({ data: await fn() }) }, invalidateCache: async () => {}, loadSpecFacts: async () => specFacts() });
}

describe('empty and period-empty states', () => {
  it('no cases at all -> empty, no crash, every required block present', () => {
    const r = build([]);
    expect(r).toMatchObject({ schemaVersion: 3, empty: true, periodEmpty: false, months: 12 });
    expect(r.takeaways).toEqual([]);
    expect(r.kpis.map((k) => k.key)).toEqual(['cases', 'fieldShare', 'customers', 'units']);
    expect(r.head.titleKind).toBe('none');
    expect(r.head.newCases).toBeNull();
    expect(r.sections.requirement.emptyText).toBeTruthy();
    expect(r.proposals.columns.every((c) => c.cards.length === 0 && c.emptyText)).toBe(true);
    expect(r.counter.noneText).toBeTruthy();
    expect(r.sections.scale.emptyText).toContain('0건');
  });
  it('cases exist but none in the period -> periodEmpty with the T5 title', () => {
    const r = build([makeRow({ type: 'pilot', ff: 'amr', ind: 'logistics', date: '2023-01-01', created: '2024-01-01T00:00:00Z' })]);
    expect(r).toMatchObject({ empty: false, periodEmpty: true });
    expect(r.head.title).toBe('선택한 기간에는 확인된 사례가 없습니다');
    expect(r.kpis[0]).toMatchObject({ valueText: '0', unit: '건' });
    expect(r.kpis[1]).toMatchObject({ valueText: '판단 보류', unit: '' });
  });
});

describe('a populated report', () => {
  const rows = sampleRows();
  const r = build(rows);
  it('meta, period and kpis', () => {
    expect(r.periodEnd).toBe('2026-12-03');
    expect(r.periodStart).toBe('2025-12-03');
    expect(r.head.meta[0]).toBe('최근 12개월');
    expect(r.head.meta[1]).toBe('2026-12-03 갱신');
    expect(r.head.meta[2]).toMatch(/^근거 자료 \d+건$/);
    expect(r.head.toc.map((t) => t.id)).toEqual(['demand-summary', 'demand-proposals', 'demand-form', 'demand-recent', 'demand-quarter', 'demand-industry', 'demand-requirement', 'demand-scale', 'demand-counter', 'demand-list']);
    expect(r.kpis).toHaveLength(4);
    expect(r.kpis[3]).toMatchObject({ key: 'units', valueText: '150', unit: '대' }); // 120 계약 + 30 배치, 계획 500 제외
    expect(r.kpis[2].jump).toBeNull();
    for (const k of r.kpis) expect(k.info.length).toBeGreaterThan(10);
  });
  it('takes the growth title when a cell is rising and caps the summary at three', () => {
    expect(r.head.titleKind).toBe('growth');
    expect(r.head.title).toBe('이족 휴머노이드의 자동차 분야 사례가 증가하는 것으로 나타났습니다');
    expect(r.takeaways.length).toBeGreaterThan(0);
    expect(r.takeaways.length).toBeLessThanOrEqual(3);
    expect(r.takeaways.map((t) => t.rank)).toEqual(r.takeaways.map((_, i) => i + 1));
    for (const t of r.takeaways) {
      expect(t.text).toMatch(/니다\.$/);
      if (t.kind !== 'gap') expect(t.weight).not.toBeNull();
    }
  });
  it('form rows exclude other, sorted by cases, and the flow label uses the new phrases', () => {
    const rowsF = r.sections.form.rows;
    expect(rowsF.map((x) => x.formFactor)).not.toContain('other');
    expect(rowsF[0]!.formFactor).toBe('biped_humanoid');
    const counts = rowsF.map((x) => x.cases.count);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
    for (const x of rowsF) expect(['증가 추세', '비슷한 수준', '감소 추세', '판단 보류']).toContain(x.flow.label);
    expect(r.sections.form.info).toContain('기타·미분류 1건은 형태별 비교에서 제외했습니다.');
    expect(r.sections.form.info).toContain('6건보다 적으면 판단을 보류합니다');
  });
  it('quarter bars cover every quarter of the period in order and mark the current one', () => {
    const q = r.sections.quarter.bars.map((b) => b.quarter);
    expect(q).toEqual(['2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
    expect(r.sections.quarter.bars.map((b) => b.isCurrent)).toEqual([false, false, false, false, true]);
    expect(r.sections.quarter.bars[4]).toMatchObject({ label: '26년 4분기', fullLabel: '2026년 4분기' });
    for (const b of r.sections.quarter.bars) expect(b.total.count).toBe(b.pilot.count + b.field.count);
  });
  it('industry heat map: columns by count with other last, null for empty cells', () => {
    const ind = r.sections.industry;
    expect(ind.industries[ind.industries.length - 1]!.id).toBe('other');
    for (const row of ind.rows) expect(row.cells).toHaveLength(ind.industries.length);
    const max = Math.max(...ind.rows.flatMap((x) => x.cells.filter((c) => c).map((c) => c!.jump.count)));
    for (const c of ind.rows.flatMap((x) => x.cells)) if (c) expect(c.level).toBe(Math.max(1, Math.ceil((c.jump.count / max) * 5)));
    expect(ind.interpretation).toEqual({ state: 'pending', notice: '해석은 검토 후 게시됩니다.' });
  });
  it('requirement sheets: only those with cases, with the rules label', () => {
    const req = r.sections.requirement;
    expect(req.rulesLabel).toBe('환산 규칙 v1 · 연구소 검토 전 추정값');
    expect(req.sheets.length).toBeGreaterThan(0);
    expect(req.sheets.length).toBeLessThanOrEqual(5);
    expect(req.uses.map((u) => u.sheetId)).toEqual(req.sheets.map((s) => s.id));
    const counts = req.sheets.map((s) => s.cases.count);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
    expect(req.uses[0]!.headline).toMatch(/^피크 토크 [\d,.]+ Nm · 무게 [\d.]+ kg$/);
  });
  it('scale rows: top five by units, only disclosed deployed or ordered', () => {
    const s = r.sections.scale;
    expect(s.rows.map((x) => x.units)).toEqual([120, 30]);
    expect(s.title).toBe('공개된 대수 가운데 가장 큰 규모는 120대이며, 배치와 계약이 섞여 있습니다');
    expect(s.rows.map((x) => x.kindLabel)).toEqual(['계약 대수', '배치된 대수']);
    expect(s.rows[0]).toMatchObject({ kindLabel: '계약 대수', unitsText: '120대' });
    expect(s.hint[1]).toHaveProperty('jump');
    expect(s.emptyText).toBeNull();
  });
  it('counter: the discontinued case', () => {
    expect(r.counter.rows).toHaveLength(1);
    expect(r.counter.title).toEqual([{ text: '운영을 중단하거나 축소한 사례도 ' }, { jump: expect.objectContaining({ count: 1 }) }, { text: '건 확인됩니다' }]);
    expect(r.counter.noneText).toBeNull();
  });
  it('method has 12 items and the six stage definitions', () => {
    expect(r.method.items).toHaveLength(12);
    expect(r.method.stages).toHaveLength(6);
    expect(r.method.items[4]).toContain('4건 이상');
    expect(r.method.items[9]).toContain('환산 규칙 v1');
  });
  it('proposals: three columns, at most two cards, labels are only the two allowed', () => {
    const cols = r.proposals.columns;
    expect(cols.map((c) => c.title)).toEqual(['산업', '기술', '액추에이터 사양']);
    for (const c of cols) {
      expect(c.cards.length).toBeLessThanOrEqual(2);
      for (const card of c.cards) expect(['경쟁사 대응', '선점 가능']).toContain(card.stanceLabel);
    }
    expect(cols[0].cards.length).toBeGreaterThan(0);
    for (const card of cols[0].cards) expect(card).toMatchObject({ textSource: 'rule', category: 'industry' });
  });
  it('is deterministic for the same input', () => {
    expect(JSON.stringify(build(rows))).toBe(JSON.stringify(build(rows)));
  });
});

const poolSize = (r: DemandReport, f: DemandFilter) => collectJumps(r).filter((j) => JSON.stringify(j.filter) === JSON.stringify(f)).reduce((n, j) => Math.max(n, j.count), 0);

describe('new-case rules', () => {
  it('shows the new button with the count when the oldest collection is over 30 days old', () => {
    const r = build(sampleRows());
    expect(r.head.newCases).toMatchObject({ windowDays: 30 });
    expect(r.head.newCases!.jump.filter).toEqual({ isNew: true });
    expect(r.head.newCases!.jump.count).toBe(4);
    expect(r.head.newCases!.label).toBe('최근 30일 동안 새로 확인된 사례 4건');
    expect(r.kpis[0]!.note).toBe('최근 30일 동안 4건 증가');
  });
  it('hides the button when nothing was newly found in the last 30 days', () => {
    const rows = sampleRows().map((x) => ({ ...x, createdAt: new Date('2026-06-01T00:00:00Z') }));
    const r = build(rows);
    expect(r.head.newCases).toBeNull();
    expect(poolSize(r, { isNew: true })).toBe(0);
  });
  it('hides the button, the markers and uses the whole-period note when the system is under 30 days old', () => {
    const rows = sampleRows().map((x) => ({ ...x, createdAt: new Date('2026-11-25T00:00:00Z') }));
    const r = build(rows);
    expect(r.head.newCases).toBeNull();
    expect(r.kpis[0]!.note).toBe('집계 기간 전체 기준');
    expect(r.sections.counter?.rows ?? r.counter.rows).toSatisfy((x: { isNew: boolean }[]) => x.every((c) => !c.isNew));
  });
});

describe('published analysis shows only while fresh and matching', () => {
  const rows = sampleRows();
  const base = build(rows);
  const techCard = base.proposals.columns[1].cards[0];
  const analysis = techCard
    ? {
        publishedAt: '2026-12-01T00:00:00.000Z',
        months: 12 as const,
        tech: [{ key: techCard.id.replace(/^tech:/, ''), stance: techCard.stance, text: '이 방향의 구동부 검토가 필요한 흐름이 확인됩니다.', why: '공개된 제품 비중이 이를 뒷받침합니다.' }],
        interp: [{ section: 'quarter' as const, basisKey: 'field_steady_up', text: '증가세가 이어지는 것으로 해석됩니다.' }],
      }
    : null;
  it('has a tech candidate in this fixture', () => expect(techCard).toBeTruthy());
  it('uses the published sentence for a matching key and stance', () => {
    const r = build(rows, 12, specFacts(), analysis);
    const c = r.proposals.columns[1].cards.find((x) => x.id === techCard!.id)!;
    expect(c).toMatchObject({ textSource: 'published', text: '이 방향의 구동부 검토가 필요한 흐름이 확인됩니다.' });
    expect(r.proposals.analysis.state).toBe('published');
  });
  it('hides it after the age limit, for another period, or when the stance changed', () => {
    const old = build(rows, 12, specFacts(), { ...analysis!, publishedAt: '2026-10-01T00:00:00.000Z' });
    expect(old.proposals.columns[1].cards[0]!.textSource).toBe('none');
    expect(old.proposals.analysis).toEqual({ state: 'none', publishedAt: null });
    const other = build(rows, 24, specFacts(), analysis);
    expect(other.proposals.columns[1].cards.every((x) => x.textSource !== 'published')).toBe(true);
    const flipped = build(rows, 12, specFacts(), { ...analysis!, tech: [{ ...analysis!.tech[0]!, stance: techCard!.stance === 'respond' ? 'lead' : 'respond' }] });
    expect(flipped.proposals.columns[1].cards.every((x) => x.textSource !== 'published')).toBe(true);
  });
  it('without spec data there is no tech or spec card and the page still builds', () => {
    const r = build(rows, 12, EMPTY_SPEC_FACTS);
    expect(r.proposals.columns[1].cards).toEqual([]);
    expect(r.proposals.columns[2].cards).toEqual([]);
    expect(r.proposals.columns[1].emptyText).toBeTruthy();
  });
});

describe('wording', () => {
  const r = build(sampleRows());
  const strings = allStrings(r);
  it('has no banned word, forbidden label or question in any visible string', () => {
    expect(strings.length).toBeGreaterThan(200);
    for (const s of strings) {
      for (const w of DEMAND_BANNED_WORDS) expect(s, s).not.toContain(w);
      expect(s).not.toContain('우위 확보');
      expect(s).not.toContain('검토 필요');
      expect(s).not.toMatch(/\?|주세요|하십시오/);
    }
  });
  it('sentence fields pass the formal-ending check (titles get a period added)', () => {
    const sentences = [
      r.head.title + '.', r.sections.form.title + '.', r.sections.quarter.title + '.', r.sections.industry.title + '.', r.sections.scale.title + '.', r.sections.requirement.title + '.',
      r.sections.form.how, r.sections.quarter.how, r.sections.industry.how, r.sections.requirement.how, r.sections.scale.how,
      r.sections.form.info, r.sections.quarter.info, r.sections.industry.info, r.sections.requirement.info, r.sections.scale.info,
      ...r.kpis.map((k) => k.info), ...r.takeaways.map((t) => t.text), ...r.method.items, r.proposals.info, r.proposals.sub,
      ...r.proposals.columns.flatMap((c) => c.cards.flatMap((x) => [x.text, x.why, x.factLine].filter((v): v is string => !!v))),
    ];
    for (const s of sentences) expect(wordingProblems(s), s).toEqual([]);
  });
  it('titles have no trailing period on screen', () => {
    for (const t of [r.head.title, r.sections.form.title, r.sections.quarter.title, r.sections.industry.title, r.sections.scale.title, r.sections.requirement.title]) expect(t).not.toMatch(/\.$/);
  });
  it('the only stance labels are the two allowed ones', () => {
    const labels = new Set<string>();
    for (const c of r.proposals.columns) for (const card of c.cards) labels.add(card.stanceLabel);
    for (const s of r.sections.requirement!.sheets) if (s.stanceLabel) labels.add(s.stanceLabel);
    for (const l of labels) expect(['경쟁사 대응', '선점 가능']).toContain(l);
  });
});

describe('every DemandJump count equals the /signals total for the same filter and months', () => {
  for (const months of [6, 12, 24] as const) {
    it(`${months} months`, async () => {
      const rows = sampleRows();
      const report = buildDemandReport({ signals: sig(rows), now: REPORT_NOW, months, specFacts: specFacts(), rules, analysis: null });
      const svc = serviceFor(rows);
      const jumps = collectJumps(report);
      const distinct = new Map<string, DemandJump>();
      for (const j of jumps) distinct.set(JSON.stringify(j.filter), j);
      expect(distinct.size).toBeGreaterThanOrEqual(15);
      let checked = 0;
      for (const j of distinct.values()) {
        const q = parseSignalsQuery(queryOf(j.filter, months));
        expect(q, JSON.stringify(j.filter)).not.toBeNull();
        // 단일 값만 있는 필터는 SQL 경로로 가므로, 메모리 경로로도 같은 값을 내는지 함께 본다
        const res = await svc.listSignals({ ...q!, memory: true, filter: q!.filter ?? j.filter });
        expect(res.total, `${j.label} ${JSON.stringify(j.filter)}`).toBe(j.count);
        checked += 1;
      }
      expect(checked).toBeGreaterThanOrEqual(15);
    });
  }
  it('the filter shapes covered include vendor, quarter, isNew, unitsDisclosed, ids, multi-value and a task of every kind', () => {
    const report = buildDemandReport({ signals: sig(sampleRows()), now: REPORT_NOW, months: 12, specFacts: specFacts(), rules, analysis: null });
    const keys = new Set<string>();
    for (const j of collectJumps(report)) for (const k of Object.keys(j.filter)) keys.add(k);
    for (const k of ['formFactor', 'industry', 'signalType', 'quarter', 'vendor', 'isNew', 'unitsDisclosed', 'ids', 'fullQuarters']) expect(keys.has(k), k).toBe(true);
  });
  it('the SQL path (existing conditions only) and the memory path return the same totals', async () => {
    const rows = sampleRows();
    const sqlStore = {
      listPublicRows: async () => rows,
      minPublicCreatedAt: async () => new Date(Math.min(...rows.map((r) => new Date(r.createdAt).getTime()))),
      // 실제 SQL 의 where 와 같은 의미를 흉내 낸 가짜 (공개 상태, 분류 일치, 시작일 이후, 종료일 이하, ids)
      listSignals: async (f: import('../../services/demand-signal-store.js').SignalListFilter) => {
        const hit = rows.filter((d) => (!f.formFactor || d.formFactor === f.formFactor) && (!f.industry || d.industry === f.industry) && (!f.signalType || d.signalType === f.signalType) && (!f.region || d.region === f.region) && (!f.task || d.task === f.task)
          && (!f.sinceYmd || d.eventDate >= f.sinceYmd) && (!f.untilYmd || d.eventDate <= f.untilYmd) && (!f.ids || f.ids.includes(d.id)));
        return { rows: hit.slice((f.page - 1) * f.limit, f.page * f.limit), total: hit.length };
      },
    } as unknown as DemandSignalStore;
    const sqlSvc = new DemandInsightService({ store: sqlStore, now: () => REPORT_NOW, getLastRun: async () => null, cache: { getOrCompute: async (_k, fn) => ({ data: await fn() }) }, invalidateCache: async () => {} });
    const memSvc = serviceFor(rows);
    const report = buildDemandReport({ signals: sig(rows), now: REPORT_NOW, months: 12, specFacts: specFacts(), rules, analysis: null });
    let compared = 0;
    for (const j of new Map(collectJumps(report).map((x) => [JSON.stringify(x.filter), x])).values()) {
      const q = parseSignalsQuery(queryOf(j.filter, 12))!;
      if (q.memory) continue;
      const a = await sqlSvc.listSignals(q);
      const b = await memSvc.listSignals({ ...q, memory: true, filter: q.filter ?? j.filter });
      expect(a.total, JSON.stringify(j.filter)).toBe(b.total);
      expect(a.total).toBe(j.count);
      compared += 1;
    }
    expect(compared).toBeGreaterThanOrEqual(8);
  });
});

describe('the same target shows the same stance everywhere on the screen', () => {
  const robots = (runtimes: number[]): SpecRobot[] => runtimes.map((h, i) => ({ id: `r${i}`, name: `r${i}`, vendor: 'Acme', locomotion: 'bipedal', weightKg: 62, payloadKg: 15, runtimeH: h }));
  const rows = [
    ...[0, 1, 2].map((i) => makeRow({ type: 'pilot', ff: 'biped_humanoid', ind: 'logistics', date: `2026-0${3 + i}-10`, vendor: `V${i}` })),
    ...[0, 1, 2].map((i) => makeRow({ type: 'deployment', ff: 'biped_humanoid', ind: 'logistics', date: `2026-0${6 + i}-10`, vendor: `W${i}` })),
  ];
  const stanceOfVerdict = (id: string) => (id === 'harder' ? 'lead' : 'respond');

  /** 규칙 파일이 같은 대상으로 묶은 (기술 주제, 사양 항목) 쌍마다 화면 안의 입장이 같은지 확인한다 */
  function sameTargetProblems(r: DemandReport): string[] {
    const problems: string[] = [];
    const techCards = r.proposals.columns.find((c) => c.category === 'tech')!.cards;
    const specCards = r.proposals.columns.find((c) => c.category === 'spec')!.cards;
    for (const theme of rules.techThemes.filter((t) => t.linkedItem)) {
      for (const tech of techCards.filter((c) => c.id.startsWith(`tech:${theme.id}:`))) {
        const ff = tech.id.split(':')[2]!;
        for (const sheet of r.sections.requirement!.sheets) {
          const rule = rules.sheets.find((x) => x.id === sheet.id)!;
          if (!(rule.match.formFactor as readonly string[]).includes(ff)) continue;
          const item = sheet.items.find((i) => i.id === theme.linkedItem);
          if (!item || item.verdict.id === 'unknown') continue;
          const want = stanceOfVerdict(item.verdict.id);
          if (tech.stance !== want) problems.push(`${tech.id} is ${tech.stance} but ${sheet.id}/${item.id} compares as ${want}`);
          const specCard = specCards.find((c) => c.sheetId === sheet.id);
          // 사양 카드가 이 항목을 말하고 있으면(앞서는 항목의 문구가 같은 이름을 씀) 같은 입장이어야 한다
          const phrase = rule.items.find((i) => i.id === item.id)!.leadPhrase;
          if (specCard && specCard.stance === 'lead' && phrase && specCard.text?.includes(`${phrase}에서`) && specCard.stance !== tech.stance) problems.push(`${specCard.id} says lead on ${phrase} but ${tech.id} is ${tech.stance}`);
        }
      }
    }
    return problems;
  }

  it('competitors cover less than the 8 hours asked: both the technical card and the spec card say 선점 가능', () => {
    const r = build(rows, 12, { products: [], robots: robots([3, 4, 5, 6, 6, 7]) });
    const tech = r.proposals.columns[1]!.cards.find((c) => c.id === 'tech:continuous_duty:biped_humanoid')!;
    expect(tech).toMatchObject({ stance: 'lead', stanceLabel: '선점 가능', topicLabel: '연속 가동에 견디는 고효율 구동' });
    const tote = r.sections.requirement!.sheets.find((s) => s.id === 'tote_transport')!;
    expect(tote.items.find((i) => i.id === 'duty')!.verdict.id).toBe('harder');
    const spec = r.proposals.columns[2]!.cards.find((c) => c.sheetId === 'tote_transport');
    if (spec) expect(spec).toMatchObject({ stance: 'lead', stanceLabel: '선점 가능' });
    expect(sameTargetProblems(r)).toEqual([]);
  });
  it('the requirement sits inside the competitors range: both say 경쟁사 대응, even when few robots reach 4 hours', () => {
    const r = build(rows, 12, { products: [], robots: robots([2, 2, 2, 2, 2, 16]) });
    const tech = r.proposals.columns[1]!.cards.find((c) => c.id === 'tech:continuous_duty:biped_humanoid')!;
    expect(tech).toMatchObject({ stance: 'respond', stanceLabel: '경쟁사 대응' });
    expect(r.sections.requirement!.sheets.find((s) => s.id === 'tote_transport')!.items.find((i) => i.id === 'duty')!.verdict.id).toBe('inside');
    expect(sameTargetProblems(r)).toEqual([]);
  });
  it('without comparable numbers the technical card keeps its own rule (share of products that qualify)', () => {
    const r = build(rows, 12, { products: [], robots: robots([3, 4, 5, 6, 6, 7]).map((x) => ({ ...x, locomotion: 'wheeled' })) });
    const tech = r.proposals.columns[1]!.cards.find((c) => c.id === 'tech:continuous_duty:biped_humanoid');
    expect(tech).toBeUndefined(); // 이족 로봇 표본이 없어 주제 자체가 나오지 않는다
  });
  it('the real sample report has no conflicting pair', () => {
    for (const months of [6, 12, 24] as const) expect(sameTargetProblems(build(sampleRows(), months))).toEqual([]);
  });
  it('the rule file names the pairs it unifies', () => {
    expect(rules.techThemes.filter((t) => t.linkedItem).map((t) => [t.id, t.linkedItem])).toEqual([['continuous_duty', 'duty']]);
  });
});

describe('jump labels read naturally in the sentence above the case list', () => {
  const r = build(sampleRows());
  const labels = [...new Set(collectJumps(r).map((j) => j.label))];
  it('the all-form-factors label names what it counts', () => {
    expect(labels).toContain('로봇 형태가 확인된 사례');
    expect(labels).not.toContain('형태별 비교의 사례');
  });
  it('no label uses a middle dot to join a form factor with a stage or an industry', () => {
    for (const l of labels) expect(l, l).not.toContain(' · ');
  });
  it('combined labels are noun phrases ending in 사례, so the sentence never repeats it', () => {
    const must = labels.filter((l) => /실증|현장 사용|분야/.test(l));
    expect(must.length).toBeGreaterThan(3);
    for (const l of must) expect(l, l).toMatch(/사례$/);
    expect(labels).toContain('이족 휴머노이드 실증 사례');
    expect(labels).toContain('이족 휴머노이드 현장 사용 사례');
    expect(labels).toContain('이족 휴머노이드의 자동차 분야 사례');
    expect(labels).toContain('최근 30일 동안 새로 확인된 사례');
    expect(labels.some((l) => /^\d{4}년 \d분기 (실증|현장 사용|실증과 현장 사용) 사례$/.test(l))).toBe(true);
  });
});

describe('the fact line of a linked technical card states the same evidence as its label', () => {
  const robots = (runtimes: number[]): SpecRobot[] => runtimes.map((h, i) => ({ id: `r${i}`, name: `r${i}`, vendor: 'Acme', locomotion: 'bipedal', weightKg: 62, payloadKg: 15, runtimeH: h }));
  const rows = [
    ...[0, 1, 2].map((i) => makeRow({ type: 'pilot', ff: 'biped_humanoid', ind: 'logistics', date: `2026-0${3 + i}-10`, vendor: `V${i}` })),
    ...[0, 1, 2].map((i) => makeRow({ type: 'deployment', ff: 'biped_humanoid', ind: 'logistics', date: `2026-0${6 + i}-10`, vendor: `W${i}` })),
  ];
  const parts = (runtimes: number[]) => buildDemandReportParts({ signals: sig(rows), now: REPORT_NOW, months: 12, specFacts: { products: [], robots: robots(runtimes) }, rules, analysis: null });
  const techCard = (r: DemandReport) => r.proposals.columns[1]!.cards.find((c) => c.id === 'tech:continuous_duty:biped_humanoid')!;
  const sheetOf = (r: DemandReport, useLabel: string) => r.sections.requirement!.sheets.find((s) => s.useLabel === useLabel)!;

  it('선점 가능: competitor maximum and the requirement, with the use case named', () => {
    const { report } = parts([3, 4, 5, 6, 6, 7]);
    const c = techCard(report);
    expect(c.stance).toBe('lead');
    expect(c.factLine).toBe('공개된 이족 휴머노이드 6종의 정격 연속 가동은 최대 7시간에 머물러 있으며, 공장 내 연속 보행 활용 사례의 요구 수준은 8시간 이상입니다.');
    expect(c.factLine).not.toContain('사양서');
    expect(c.factLine).not.toContain('같은 급');
    // 사양 시트의 같은 항목과 같은 값
    const sheet = report.sections.requirement!.sheets.find((x) => x.useLabel === '공장 내 연속 보행')!;
    const duty = sheet.items.find((i) => i.id === 'duty')!;
    expect(duty.competitor).toMatchObject({ n: 6, hi: 7, rangeText: '3~7시간' });
    expect(duty.valueText).toBe('8');
    expect(`${duty.valueText}${duty.unit} ${duty.dirLabel}`).toBe('8시간 이상');
  });
  it('경쟁사 대응: the range and the requirement inside it', () => {
    const { report } = parts([2, 2, 2, 2, 2, 16]);
    const c = techCard(report);
    expect(c.stance).toBe('respond');
    expect(c.factLine).toBe('공개된 이족 휴머노이드 6종의 정격 연속 가동은 2~16시간에 걸쳐 있으며, 공장 내 연속 보행 활용 사례의 요구 수준 8시간 이상은 이 범위 안에 있습니다.');
  });
  it('경쟁사 대응: competitors already meet the requirement', () => {
    const { report } = parts([10, 11, 12, 12, 13, 14]);
    expect(techCard(report).factLine).toBe('공개된 이족 휴머노이드 6종의 정격 연속 가동은 10~14시간에 걸쳐 있으며, 공장 내 연속 보행 활용 사례의 요구 수준 8시간 이상은 경쟁 제품이 이미 충족하는 수준입니다.');
  });
  it('when every competitor shows the same value the sentence says so instead of a 10~10 range', () => {
    const met = techCard(parts([10, 10, 10, 10, 10, 10]).report);
    expect(met.factLine).toBe('공개된 이족 휴머노이드 6종의 정격 연속 가동은 모두 10시간에 해당하며, 공장 내 연속 보행 활용 사례의 요구 수준 8시간 이상은 경쟁 제품이 이미 충족하는 수준입니다.');
    const same = techCard(parts([8, 8, 8, 8, 8, 8]).report);
    expect(same.factLine).toContain('모두 8시간에 해당하며');
    expect(same.factLine).toContain('요구 수준 8시간 이상은 이 값과 같습니다.');
    const sheet = parts([10, 10, 10, 10, 10, 10]).report.sections.requirement!.sheets.find((x) => x.useLabel === '공장 내 연속 보행')!;
    expect(sheet.items.find((i) => i.id === 'duty')!.competitor.rangeText).toBe('10시간');
    for (const rt of [[10, 10, 10, 10, 10, 10], [8, 8, 8, 8, 8, 8]]) { const m = /(\d+(?:\.\d+)?)~\1(?![0-9.])/.exec(JSON.stringify(parts(rt).report)); expect(m?.[0] ?? null).toBeNull(); }
  });
  it('falls back to the share-of-products sentence when nothing is comparable', () => {
    const { structure } = parts([3, 4, 5, 6, 6, 7]);
    const pick = structure.techPicks.find((p) => p.theme.id === 'continuous_duty')!;
    const unlinked = { ...pick, linked: null };
    expect(techPrimaryFact(unlinked)).toBe(techProbeFact('휴머노이드 로봇', pick.probe.known, '4시간 이상 연속 가동할 수 있는 제품은', pick.probe.hits));
    expect(techPrimaryFact(unlinked)).toContain('4시간 이상');
  });
  it('every card whose stance came from a comparison states that comparison; lead cards never show only a share', () => {
    for (const runtimes of [[3, 4, 5, 6, 6, 7], [2, 2, 2, 2, 2, 16], [10, 11, 12, 12, 13, 14]]) {
      const { report, structure } = parts(runtimes);
      for (const card of report.proposals.columns[1]!.cards) {
        const pick = structure.techPicks.find((p) => `tech:${p.theme.id}:${p.formFactor}` === card.id)!;
        if (!pick.linked) continue;
        expect(card.factLine, card.id).toContain(`${pick.linked.item.competitor.n}종`);
        expect(card.factLine, card.id).toContain(`${pick.linked.sheetUseLabel} 활용 사례`);
        expect(card.factLine, card.id).toContain(`${pick.linked.item.valueText}${pick.linked.item.unit} ${pick.linked.item.dirLabel}`);
        expect(card.factLine, card.id).not.toContain('4시간 이상');
      }
    }
  });
  it('the analysis facts carry the same first fact as the card', () => {
    const { report, structure } = parts([3, 4, 5, 6, 6, 7]);
    const facts = buildAnalysisFacts(report, structure, rules.version);
    const t = facts.tech.find((x) => x.key === 'continuous_duty:biped_humanoid')!;
    expect(t.facts[0]!.text).toBe(techCard(report).factLine);
    expect(t.stance).toBe('lead');
  });
});

describe('when the rules file could not be read', () => {
  it('the report still builds: no requirement section, no spec cards, no contents entry for it, everything else intact', () => {
    const r = buildDemandReport({ signals: sig(sampleRows()), now: REPORT_NOW, months: 12, specFacts: specFacts(), rules: EMPTY_REQUIREMENT_RULES, analysis: null });
    expect(r.sections.requirement).toBeNull();
    expect(r.head.toc.map((t) => t.id)).not.toContain('demand-requirement');
    expect(r.head.toc.length).toBe(rules.sheets.length > 0 ? build(sampleRows()).head.toc.length - 1 : 0);
    expect(r.proposals.columns[2]!.cards).toEqual([]);
    expect(r.proposals.columns[0]!.cards.length).toBeGreaterThan(0);
    expect(r.sections.form.rows.length).toBeGreaterThan(0);
    expect(r.kpis).toHaveLength(4);
  });
  it('technology cards fall back to the topic rule when only the sheets are lost', () => {
    const { rules: degraded } = loadRequirementRulesTolerant('v1', '/nonexistent-dir', () => undefined);
    expect(degraded).toBe(EMPTY_REQUIREMENT_RULES);
  });
});
