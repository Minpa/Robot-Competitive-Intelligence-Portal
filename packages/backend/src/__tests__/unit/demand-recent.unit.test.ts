/**
 * 최근 변화(슬로프 차트) 구역 — 형태별 방향과의 일치, 6건 경계, 변화율 표기, 강조, 기간 선택과 무관한 값,
 * 제목 분기, 문구 규칙, 그리고 모든 DemandJump.count = /signals 의 total (months=6 포함)
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../db/index.js', () => ({ db: {}, viewCache: {}, dataMigrations: {} }));
vi.mock('../../services/demand-signal-extraction.service.js', () => ({ demandSignalExtractionService: { isRunning: () => false, isConfigured: () => false } }));
vi.mock('../../services/demand-signal-store.js', () => ({ demandSignalStore: {} }));
vi.mock('../../services/demand-spec-facts.store.js', () => ({ demandSpecFactsStore: {} }));

import { DemandInsightService, rowToReportSignal } from '../../services/demand-insight.service.js';
import type { DemandSignalRow, DemandSignalStore } from '../../services/demand-signal-store.js';
import { buildDemandReport } from '../../services/demand-report-build.js';
import { resolvePeriod, summarizeFormFactor } from '../../services/demand-aggregate.js';
import { recentTitle, recentHow, isEarlyInQuarter, quarterRangeLabel, slopeChangeText } from '../../services/demand-report-text.js';
import { quarterProgress } from '../../services/demand-shared.js';
import { REQUIREMENT_RULES_VERSION } from '../../services/demand-requirement-rules.js';
import { DEMAND_REPORT_SCHEMA_VERSION_FOR_CACHE } from '../../services/demand-signals-config.js';
import { VIEW_CACHE_CONFIGS } from '../../services/view-cache.service.js';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import { EMPTY_SPEC_FACTS } from '../../services/demand-requirement.js';
import { DEMAND_BANNED_WORDS, wordingProblems } from '../../services/demand-shared.js';
import { demandReportCacheKey } from '../../services/demand-signals-config.js';
import { parseSignalsQuery } from '../../routes/demand.js';
import { DEMAND_REPORT_SCHEMA_VERSION, type DemandFilter, type DemandJump, type DemandReport } from '../../types/demand-report.js';
import type { FormFactorId } from '../../types/demand-taxonomy.js';
import { REPORT_NOW, makeRow, sampleRows } from './demand-report-fixture.js';

const rules = loadRequirementRules('v1');
const sig = (rows: DemandSignalRow[]) => rows.map(rowToReportSignal);
const build = (rows: DemandSignalRow[], months: 6 | 12 | 24 = 12): DemandReport =>
  buildDemandReport({ signals: sig(rows), now: REPORT_NOW, months, specFacts: EMPTY_SPEC_FACTS, rules, analysis: null });

/** 앞 2분기(2026-Q1·Q2)에 p건, 최근 2분기(Q3·Q4)에 r건. 날짜는 모두 오늘(2026-12-03) 이전 */
function rowsFor(ff: FormFactorId, p: number, r: number): DemandSignalRow[] {
  const out: DemandSignalRow[] = [];
  for (let i = 0; i < p; i++) out.push(makeRow({ type: 'deployment', ff, ind: 'logistics', date: i % 2 ? '2026-02-10' : '2026-05-10', vendor: `V${ff}${i}` }));
  for (let i = 0; i < r; i++) out.push(makeRow({ type: i % 2 ? 'pilot' : 'deployment', ff, ind: 'logistics', date: i % 2 ? '2026-08-10' : '2026-11-10', vendor: `W${ff}${i}` }));
  return out;
}

function queryOf(filter: DemandFilter, months: number): Record<string, string> {
  const q: Record<string, string> = { months: String(months), limit: '1' };
  for (const k of ['formFactor', 'quarter'] as const) {
    const v = filter[k];
    if (v && v.length) q[k] = v.join(',');
  }
  if (filter.fullQuarters && filter.quarter?.length) q.fullQuarters = 'true';
  return q;
}
function serviceFor(rows: DemandSignalRow[]) {
  const store = { listPublicRows: async () => rows, minPublicCreatedAt: async () => new Date('2026-06-01T00:00:00Z'), listSignals: async () => { throw new Error('sql path not expected'); } } as unknown as DemandSignalStore;
  return new DemandInsightService({ store, now: () => REPORT_NOW, getLastRun: async () => null, cache: { getOrCompute: async (_k, fn) => ({ data: await fn() }) }, invalidateCache: async () => {} });
}

describe('same calculation as the form-factor cards', () => {
  const rows = [...sampleRows(), ...rowsFor('cobot_arm', 8, 12), ...rowsFor('quadruped', 1, 2), ...rowsFor('wheeled_mobile_manipulator', 10, 4)];
  for (const months of [6, 12, 24] as const) {
    it(`direction and counts equal summarizeFormFactor (${months} months)`, () => {
      const r = build(rows, months);
      const period = resolvePeriod(months, REPORT_NOW);
      const all = sig(rows);
      expect(r.sections.recent.rows.length).toBeGreaterThan(0);
      for (const row of r.sections.recent.rows) {
        const d = summarizeFormFactor(row.formFactor, all, period).direction;
        expect(row.direction.id).toBe(d.label);
        expect(row.previous.count).toBe(d.previous);
        expect(row.recent.count).toBe(d.recent);
        const card = r.sections.form.rows.find((f) => f.formFactor === row.formFactor);
        if (card) expect(row.direction.id).toBe(card.flow.id);
      }
      for (const h of r.sections.recent.holds) {
        const d = summarizeFormFactor(h.formFactor, all, period).direction;
        expect(d.label).toBe('insufficient');
        expect([h.previous.count, h.recent.count]).toEqual([d.previous, d.recent]);
        expect(h.total).toBeGreaterThan(0);
        expect(h.total).toBeLessThan(6);
      }
    });
  }
  it('the section is identical for 6, 12 and 24 months apart from the jump filters being the same too', () => {
    const a = build(rows, 6).sections.recent;
    expect(build(rows, 12).sections.recent).toEqual(a);
    expect(build(rows, 24).sections.recent).toEqual(a);
  });
  it('the section id, schema version and labels', () => {
    const r = build(rows);
    expect(r.schemaVersion).toBe(3);
    expect(DEMAND_REPORT_SCHEMA_VERSION).toBe(3);
    expect(r.sections.recent).toMatchObject({ id: 'demand-recent', navLabel: '최근 변화', previousLabel: '26년 1~2분기', recentLabel: '26년 3~4분기', recentOngoing: true, interpretation: null, media: null, vendors: null });
  });
});

describe('boundaries', () => {
  it('a total of 5 is on hold and 6 is drawn', () => {
    const r = build([...rowsFor('cobot_arm', 2, 3), ...rowsFor('quadruped', 3, 3)]).sections.recent;
    expect(r.holds.map((h) => h.formFactor)).toEqual(['cobot_arm']);
    expect(r.holds[0]!.text).toBe('협동로봇 팔은 앞 2분기 2건, 최근 2분기 3건(합계 5건)으로 6건에 못 미쳐 판단 보류입니다.');
    expect(r.rows.map((x) => x.formFactor)).toEqual(['quadruped']);
  });
  it('0 total goes to the no-case sentence, not the hold list', () => {
    const r = build(rowsFor('cobot_arm', 4, 4)).sections.recent;
    expect(r.holds).toEqual([]);
    expect(r.noCaseText).toMatch(/두 기간 모두 사례가 없습니다\.$/);
    expect(r.noCaseText).toContain('이족 휴머노이드');
    expect(r.noCaseText).not.toContain('협동로봇 팔');
  });
  it('change rate: 30% is rising, 20% is steady, truncation keeps 29.9% below 30%, zero base has its own text', () => {
    const r = build([...rowsFor('cobot_arm', 10, 13), ...rowsFor('quadruped', 10, 12), ...rowsFor('biped_humanoid', 10, 5), ...rowsFor('wheeled_humanoid', 0, 6)]).sections.recent;
    const by = (id: string) => r.rows.find((x) => x.formFactor === id)!;
    expect(by('cobot_arm').direction.id).toBe('rising');
    expect(by('cobot_arm').changeText).toBe('▲ +30%');
    expect(by('quadruped').direction.id).toBe('steady');
    expect(by('quadruped').changeText).toBe('비슷 +20%');
    expect(by('biped_humanoid').changeText).toBe('▼ −50%');
    expect(by('wheeled_humanoid').changeText).toBe('▲ 0건에서 증가');
    expect(slopeChangeText('steady', 1299, 1000)).toBe('비슷 +29%');
    expect(slopeChangeText('steady', 10, 10)).toBe('비슷 0%');
    expect(slopeChangeText('falling', 0, 8)).toBe('▼ −100%');
  });
  it('emphasis is at most one: the largest increase among rising rows, ties by recent count', () => {
    const r = build([...rowsFor('cobot_arm', 4, 12), ...rowsFor('quadruped', 0, 8), ...rowsFor('biped_humanoid', 10, 2)]).sections.recent;
    expect(r.rows.filter((x) => x.emphasis).map((x) => x.formFactor)).toEqual(['cobot_arm']);
    const tie = build([...rowsFor('cobot_arm', 2, 10), ...rowsFor('quadruped', 4, 12)]).sections.recent;
    expect(tie.rows.filter((x) => x.emphasis).map((x) => x.formFactor)).toEqual(['quadruped']);
    const none = build([...rowsFor('cobot_arm', 10, 2)]).sections.recent;
    expect(none.rows.some((x) => x.emphasis)).toBe(false);
  });
  it('rows are ordered by recent count, then taxonomy order', () => {
    const r = build([...rowsFor('quadruped', 3, 9), ...rowsFor('cobot_arm', 3, 9), ...rowsFor('biped_humanoid', 3, 12)]).sections.recent;
    expect(r.rows.map((x) => x.formFactor)).toEqual(['biped_humanoid', 'quadruped', 'cobot_arm']);
  });
  it('a case dated after today in the current quarter is not counted', () => {
    const rows = [...rowsFor('cobot_arm', 4, 4), makeRow({ type: 'deployment', ff: 'cobot_arm', ind: 'logistics', date: '2026-12-20' })];
    const row = build(rows).sections.recent.rows[0]!;
    expect(row.recent.count).toBe(4);
  });
});

describe('titles', () => {
  const t = (rising: string[], steady: string[], falling: string[], holdCount = 0) => recentTitle({ rising, steady, falling, holdCount });
  it('covers every branch', () => {
    expect(t(['협동로봇 팔'], ['이족 휴머노이드'], [])).toBe('최근 2분기에 협동로봇 팔 사례는 늘고 이족 휴머노이드는 비슷합니다');
    expect(t(['협동로봇 팔'], [], ['이족 휴머노이드'])).toBe('최근 2분기에 협동로봇 팔 사례는 늘고 이족 휴머노이드는 줄었습니다');
    expect(t(['협동로봇 팔'], [], [])).toBe('최근 2분기에 협동로봇 팔 사례가 늘었습니다');
    expect(t(['협동로봇 팔', '사족 보행 로봇'], [], [])).toBe('최근 2분기에 협동로봇 팔 외 1개 형태 사례가 늘었습니다');
    expect(t([], ['이족 휴머노이드'], ['사족 보행 로봇'])).toBe('최근 2분기에 늘어난 형태는 없고 사족 보행 로봇 사례는 줄었습니다');
    expect(t([], ['이족 휴머노이드'], [])).toBe('최근 2분기에 판단할 수 있는 형태는 모두 앞 2분기와 비슷한 수준입니다');
    expect(t([], [], [], 2)).toBe('사례가 아직 적어 최근 변화를 판단하기 어렵습니다');
    expect(t([], [], [], 0)).toBe('앞 2분기와 최근 2분기에 확인된 사례가 없어 변화를 비교할 수 없습니다');
  });
  it('names the emphasized form first, the largest drop for falling, the largest recent count for steady', () => {
    // 늘어난 형태: 이족(앞 3 → 12, +9), 자율이동(앞 2 → 20, +18, 강조), 협동(앞 4 → 6, +2). rows 는 최근 건수 순이라 자율이동이 맨 앞이지만 이족이 그 다음이어야 한다
    // 줄어든 형태: 사족(앞 10 → 6, -4), 모바일 매니퓰레이터(앞 20 → 8, -12)
    const rows = [...rowsFor('biped_humanoid', 3, 12), ...rowsFor('amr', 2, 20), ...rowsFor('cobot_arm', 4, 6), ...rowsFor('quadruped', 10, 6), ...rowsFor('mobile_manipulator', 20, 8)];
    const r = build(rows).sections.recent;
    const emph = r.rows.find((x) => x.emphasis)!;
    expect(emph.formFactor).toBe('amr');
    expect(r.title.startsWith(`최근 2분기에 ${emph.label} 외 2개 형태 사례는 늘고`)).toBe(true);
    expect(r.title).toContain('모바일 매니퓰레이터 외 1개 형태는 줄었습니다');
    expect(r.rows[0]!.formFactor).toBe('amr');
    expect(r.info).toContain('가장 많이 줄어든 형태');
    // 비슷한 형태: 최근 건수가 가장 많은 형태가 대표
    const steady = build([...rowsFor('cobot_arm', 10, 10), ...rowsFor('quadruped', 12, 12), ...rowsFor('amr', 2, 20)]).sections.recent;
    expect(steady.title).toContain('사족 보행 로봇 외 1개 형태는 비슷합니다');
    expect(recentTitle({ rising: ['가', '나'], steady: [], falling: ['다'], holdCount: 0 })).toBe('최근 2분기에 가 외 1개 형태 사례는 늘고 다는 줄었습니다');
  });
  it('the report uses them (all hold, empty)', () => {
    expect(build(rowsFor('cobot_arm', 1, 2)).sections.recent.title).toBe('사례가 아직 적어 최근 변화를 판단하기 어렵습니다');
    const empty = build([]).sections.recent;
    expect(empty.title).toMatch(/비교할 수 없습니다$/);
    expect(empty.emptyText).toBe('앞 2분기(26년 1~2분기)와 최근 2분기(26년 3~4분기)에는 확인된 사례가 없습니다.');
    expect(empty.noCaseText).toBeNull();
    expect(empty.rows).toEqual([]);
  });
  it('quarter range labels', () => {
    expect(quarterRangeLabel(['2026-Q1', '2026-Q2'])).toBe('26년 1~2분기');
    expect(quarterRangeLabel(['2025-Q4', '2026-Q1'])).toBe('25년 4분기~26년 1분기');
  });
});

describe('wording', () => {
  it('no banned word, question or request, and the sentences are formal', () => {
    const r = build([...sampleRows(), ...rowsFor('cobot_arm', 8, 12), ...rowsFor('quadruped', 1, 2)]).sections.recent;
    const strings: string[] = [];
    const walk = (v: unknown, key = ''): void => {
      if (typeof v === 'string') { if (key !== 'id' && key !== 'formFactor' && key !== 'quarter') strings.push(v); }
      else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
    };
    walk(r);
    expect(strings.length).toBeGreaterThan(10);
    for (const s of strings) {
      for (const w of DEMAND_BANNED_WORDS) expect(s, s).not.toContain(w);
      expect(s).not.toMatch(/\?|주세요|하십시오/);
    }
    expect(r.title).not.toMatch(/\.$/);
    for (const s of [r.title + '.', r.how, r.info, ...r.holds.map((h) => h.text), r.noCaseText ?? '']) if (s) expect(wordingProblems(s), s).toEqual([]);
    expect(r.info).toContain('30%');
    expect(r.info).toContain('6건');
  });
});

describe('every recent DemandJump count equals the /signals total (including months=6)', () => {
  const rows = [...sampleRows(), ...rowsFor('cobot_arm', 8, 12), ...rowsFor('quadruped', 1, 2), ...rowsFor('wheeled_mobile_manipulator', 3, 0),
    makeRow({ type: 'deployment', ff: 'cobot_arm', ind: 'logistics', date: '2026-12-20' })];
  for (const months of [6, 12, 24] as const) {
    it(`${months} months`, async () => {
      const r = build(rows, months).sections.recent;
      const svc = serviceFor(rows);
      const jumps: DemandJump[] = [...r.rows.flatMap((x) => [x.previous, x.recent]), ...r.holds.flatMap((x) => [x.previous, x.recent])];
      expect(jumps.length).toBeGreaterThan(6);
      for (const j of jumps) {
        expect(j.filter.fullQuarters).toBe(true);
        const q = parseSignalsQuery(queryOf(j.filter, months));
        expect(q).not.toBeNull();
        const res = await svc.listSignals({ ...q!, memory: true, filter: q!.filter ?? j.filter });
        expect(res.total, `${j.label} ${JSON.stringify(j.filter)}`).toBe(j.count);
      }
      // 6개월에서도 앞 2분기 건수가 방향 계산 값이다
      expect(r.rows.find((x) => x.formFactor === 'cobot_arm')!.previous.count).toBe(summarizeFormFactor('cobot_arm', sig(rows), resolvePeriod(months, REPORT_NOW)).direction.previous);
      expect(r.rows.find((x) => x.formFactor === 'cobot_arm')!.previous.count).toBeGreaterThanOrEqual(8);
    });
  }
});

describe('cache key', () => {
  it('starts with demand-report:3:', () => {
    expect(demandReportCacheKey('v1', 12).startsWith('demand-report:3:')).toBe(true);
  });
});

describe('quarter progress (early in the quarter)', () => {
  it('counts days in KST, first day = day 1', () => {
    expect(quarterProgress('2026-10-01')).toEqual({ elapsedDays: 1, totalDays: 92 });
    expect(quarterProgress('2026-11-14')).toEqual({ elapsedDays: 45, totalDays: 92 });
    expect(quarterProgress('2026-11-15')).toEqual({ elapsedDays: 46, totalDays: 92 });
    expect(quarterProgress('2026-12-31')).toEqual({ elapsedDays: 92, totalDays: 92 });
    expect(quarterProgress('2026-01-01').totalDays).toBe(90);
    expect(quarterProgress('2024-03-31')).toEqual({ elapsedDays: 91, totalDays: 91 });
    expect(quarterProgress('2026-04-01').totalDays).toBe(91);
    expect(quarterProgress('2026-07-10').totalDays).toBe(92);
  });
  it('less than half is early (45 of 92 yes, 46 of 92 no)', () => {
    expect(isEarlyInQuarter({ elapsedDays: 1, totalDays: 92 })).toBe(true);
    expect(isEarlyInQuarter({ elapsedDays: 45, totalDays: 92 })).toBe(true);
    expect(isEarlyInQuarter({ elapsedDays: 46, totalDays: 92 })).toBe(false);
    expect(isEarlyInQuarter({ elapsedDays: 92, totalDays: 92 })).toBe(false);
    expect(isEarlyInQuarter({ elapsedDays: 46, totalDays: 91 })).toBe(false);
  });
  it('how sentence has the real days, the half warning only when early, and no left/right wording without a chart', () => {
    const early = recentHow({ elapsedDays: 1, totalDays: 92 }, true);
    expect(early).toBe('왼쪽은 앞 2분기, 오른쪽은 최근 2분기의 사례 건수입니다. 이번 분기는 92일 가운데 1일이 지났습니다. 이번 분기가 절반도 지나지 않아 최근 건수가 실제보다 작게 보일 수 있습니다.');
    expect(recentHow({ elapsedDays: 76, totalDays: 92 }, true)).toBe('왼쪽은 앞 2분기, 오른쪽은 최근 2분기의 사례 건수입니다. 이번 분기는 92일 가운데 76일이 지났습니다.');
    const none = recentHow({ elapsedDays: 76, totalDays: 92 }, false);
    expect(none).toBe('앞 2분기와 최근 2분기의 사례 건수를 비교합니다. 이번 분기는 92일 가운데 76일이 지났습니다.');
    expect(none).not.toContain('왼쪽');
    for (const t of [early, none]) {
      expect(wordingProblems(t), t).toEqual([]);
      for (const w of DEMAND_BANNED_WORDS) expect(t).not.toContain(w);
    }
  });
  it('title leaves out the falling clause when early, and says so when nothing else is left', () => {
    const t = (r: string[], s: string[], f: string[], early: boolean) => recentTitle({ rising: r, steady: s, falling: f, holdCount: 0, early });
    expect(t(['협동로봇 팔'], [], ['사족 보행 로봇'], true)).toBe('최근 2분기에 협동로봇 팔 사례가 늘었습니다');
    expect(t(['협동로봇 팔'], ['이족 휴머노이드'], ['사족 보행 로봇'], true)).toBe('최근 2분기에 협동로봇 팔 사례는 늘고 이족 휴머노이드는 비슷합니다');
    expect(t([], ['이족 휴머노이드'], ['사족 보행 로봇'], true)).toBe('이번 분기가 아직 초반이어서 줄어든 형태를 판단하기 이릅니다');
    expect(t([], [], ['사족 보행 로봇'], true)).toBe('이번 분기가 아직 초반이어서 줄어든 형태를 판단하기 이릅니다');
    // 줄어든 형태가 없으면 early 여도 기존 문장
    expect(t(['협동로봇 팔'], ['이족 휴머노이드'], [], true)).toBe(t(['협동로봇 팔'], ['이족 휴머노이드'], [], false));
    expect(t(['협동로봇 팔'], [], ['사족 보행 로봇'], false)).toBe('최근 2분기에 협동로봇 팔 사례는 늘고 사족 보행 로봇은 줄었습니다');
  });
  it('the report: first day, just before half, just after half, last day (same cases, KST clock injected)', () => {
    // 앞 2분기(Q1·Q2)에 많고 최근(Q3)에도 있는 사례. 모두 2026-09-30 이전이라 어느 시계에서도 같은 건수
    const rows = [...rowsFor('cobot_arm', 4, 0).slice(0, 4), ...Array.from({ length: 12 }, (_, i) => makeRow({ type: 'deployment', ff: 'cobot_arm', ind: 'logistics', date: '2026-08-1' + (i % 9), vendor: 'C' + i })),
      ...Array.from({ length: 12 }, (_, i) => makeRow({ type: 'deployment', ff: 'quadruped', ind: 'logistics', date: '2026-03-1' + (i % 9), vendor: 'Q' + i })),
      ...Array.from({ length: 3 }, (_, i) => makeRow({ type: 'deployment', ff: 'quadruped', ind: 'logistics', date: '2026-08-2' + i, vendor: 'Qr' + i }))];
    const at = (iso: string) => buildDemandReport({ signals: sig(rows), now: new Date(iso), months: 12, specFacts: EMPTY_SPEC_FACTS, rules, analysis: null }).sections.recent;
    const out: Record<string, { title: string; how: string; progress: unknown }> = {};
    for (const [k, iso] of Object.entries({ first: '2026-09-30T15:00:00Z', before: '2026-11-14T03:00:00Z', after: '2026-11-15T03:00:00Z', last: '2026-12-31T03:00:00Z' })) {
      const r = at(iso);
      out[k] = { title: r.title, how: r.how, progress: r.recentProgress };
      // 기간 라벨은 이번 분기(Q4)가 최근 구간에 들어가 있다
      expect(r.recentLabel).toBe('26년 3~4분기');
    }
    expect(out.first!.progress).toEqual({ elapsedDays: 1, totalDays: 92 });
    expect(out.before!.progress).toEqual({ elapsedDays: 45, totalDays: 92 });
    expect(out.after!.progress).toEqual({ elapsedDays: 46, totalDays: 92 });
    expect(out.last!.progress).toEqual({ elapsedDays: 92, totalDays: 92 });
    for (const k of ['first', 'before']) {
      expect(out[k]!.title, k).not.toContain('줄었습니다');
      expect(out[k]!.how, k).toContain('절반도 지나지 않아');
    }
    for (const k of ['after', 'last']) {
      expect(out[k]!.title, k).toContain('사족 보행 로봇은 줄었습니다');
      expect(out[k]!.how, k).not.toContain('절반도 지나지 않아');
    }
    // 그림·방향은 시계와 무관하게 같다(카드와의 숫자 일치 유지)
    expect(at('2026-09-30T15:00:00Z').rows.map((x) => [x.formFactor, x.direction.id, x.recent.count])).toEqual(at('2026-12-31T03:00:00Z').rows.map((x) => [x.formFactor, x.direction.id, x.recent.count]));
  });
  it('the empty section talks about the periods and days only', () => {
    const r = build([]).sections.recent;
    expect(r.how).toBe('앞 2분기와 최근 2분기의 사례 건수를 비교합니다. 이번 분기는 92일 가운데 64일이 지났습니다.');
    const hold = build(rowsFor('cobot_arm', 1, 2)).sections.recent;
    expect(hold.rows).toEqual([]);
    expect(hold.how).not.toContain('왼쪽');
  });
});

describe('view cache config for the report', () => {
  it('every key made by demandReportCacheKey is registered with a 10 minute ttl, and nothing else is', () => {
    for (const m of [6, 12, 24]) {
      expect(VIEW_CACHE_CONFIGS[demandReportCacheKey(REQUIREMENT_RULES_VERSION, m)], `months ${m}`).toEqual({ ttlMs: 600_000, staleBadge: true, fallbackType: 'cache' });
    }
    expect(Object.keys(VIEW_CACHE_CONFIGS).filter((k) => k.startsWith('demand-report:')).sort()).toEqual([6, 12, 24].map((m) => demandReportCacheKey(REQUIREMENT_RULES_VERSION, m)).sort());
    expect(DEMAND_REPORT_SCHEMA_VERSION_FOR_CACHE).toBe(DEMAND_REPORT_SCHEMA_VERSION);
  });
});
