/**
 * 수요 조회·관리 서비스 — 공개 대상만 조회, 캐시 키와 10분 TTL, ids 조회는 기간 조건 없음, 응답 형식(썸네일·출처 수),
 * 수동 등록(승인 상태·규칙 조립 문장·중복 409), 수정(문장·키 재조립), 승인·반려, 변경 뒤 캐시 무효화
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../db/index.js', () => ({ db: {}, viewCache: {}, dataMigrations: {} }));
vi.mock('../../services/demand-signal-extraction.service.js', () => ({ demandSignalExtractionService: { isRunning: () => false, isConfigured: () => false } }));
vi.mock('../../services/demand-signal-store.js', () => ({ demandSignalStore: {} }));

import { DemandInsightService, demandThumbnailUrl, toAdminView, toPublicView } from '../../services/demand-insight.service.js';
import type { DemandSignalRow, DemandSignalStore, NewDemandSignal, SignalListFilter } from '../../services/demand-signal-store.js';
import type { AggSignal } from '../../services/demand-aggregate.js';
import { VIEW_CACHE_CONFIGS } from '../../services/view-cache.service.js';
import { DEMAND_OVERVIEW_CACHE_PREFIX, demandOverviewCacheKey } from '../../services/demand-signals-config.js';
import { wordingProblems } from '../../services/demand-shared.js';

const NOW = new Date('2026-12-03T03:00:00Z');
const ID = '00000000-0000-4000-8000-000000000001';

const row = (over: Partial<DemandSignalRow> = {}): DemandSignalRow => ({
  id: ID, signalType: 'deployment', formFactor: 'biped_humanoid', formFactorBasis: 'catalog', robotId: 'r1', robotName: 'Digit', vendorCompanyId: 'c1', vendorName: 'Agility Robotics',
  customerName: 'GXO', industry: 'logistics', task: 'tote_transport', region: 'us', units: 100, unitsKind: 'deployed', eventDate: '2026-03-15', eventDateBasis: 'stated',
  summaryKo: 'Agility Robotics의 Digit이 GXO의 물류 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다.', evidenceGrade: 'B', sourceArticleId: null,
  sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', sourceTitle: 'Digit at GXO', sourcePublishedAt: new Date('2026-03-16T01:00:00Z'),
  extraSources: [{ url: 'https://news.example.com/b', title: 'Other', publishedAt: null, articleId: null }, { url: 'http://insecure.example.com/c', title: 'bad', publishedAt: null, articleId: null }],
  reviewState: 'auto_accepted', reviewReasons: [], reviewedBy: 'someone@example.com', reviewedAt: null, origin: 'ai', dedupeKey: 'agilityrobotics|gxo|deployment|logistics|2026-03',
  createdAt: NOW, updatedAt: NOW, ...over,
});

function fakeStore(rows: DemandSignalRow[] = []) {
  const data = [...rows];
  const filters: SignalListFilter[] = [];
  const store: DemandSignalStore = {
    listPendingArticles: vi.fn(async () => []),
    countBacklog: vi.fn(async () => 7),
    markArticlesChecked: vi.fn(async () => {}),
    loadCatalog: vi.fn(async () => ({
      robots: [{ id: 'r-digit', name: 'Digit', companyId: 'c-agility', locomotionType: 'bipedal' }],
      companies: [{ id: 'c-agility', name: 'Agility Robotics', homepageUrl: null }],
    })),
    findMergeCandidates: vi.fn(async () => []),
    insertSignal: vi.fn(async (r: NewDemandSignal) => {
      if (data.some((d) => d.dedupeKey === r.dedupeKey)) return null;
      const id = `00000000-0000-4000-8000-${String(100 + data.length).padStart(12, '0')}`;
      data.push({ ...row(), reviewedBy: null, reviewedAt: null, ...(r as Partial<DemandSignalRow>), id });
      return id;
    }),
    applyMergePatch: vi.fn(async () => {}),
    listApplicationCases: vi.fn(async () => []),
    listPublicAggSignals: vi.fn(async () =>
      data
        .filter((d) => d.reviewState === 'auto_accepted' || d.reviewState === 'approved')
        .map((d) => ({ id: d.id, signalType: d.signalType, formFactor: d.formFactor, vendorName: d.vendorName, robotName: d.robotName, customerName: d.customerName, industry: d.industry, task: d.task, units: d.units, unitsKind: d.unitsKind, eventDate: d.eventDate, sourceCount: 1 }) as AggSignal),
    ),
    listPublicRows: vi.fn(async () => data.filter((d) => d.reviewState === 'auto_accepted' || d.reviewState === 'approved')),
    minPublicCreatedAt: vi.fn(async () => {
      const t = data.filter((d) => d.reviewState === 'auto_accepted' || d.reviewState === 'approved').map((d) => new Date(d.createdAt).getTime());
      return t.length ? new Date(Math.min(...t)) : null;
    }),
    listSignals: vi.fn(async (f: SignalListFilter) => {
      filters.push(f);
      const hit = data.filter((d) => (f.states as readonly string[]).includes(d.reviewState));
      return { rows: hit, total: hit.length };
    }),
    getSignal: vi.fn(async (id: string) => data.find((d) => d.id === id) ?? null),
    updateSignal: vi.fn(async (id: string, patch: Partial<NewDemandSignal>) => {
      const i = data.findIndex((d) => d.id === id);
      if (i < 0) return null;
      if (patch.dedupeKey && data.some((d) => d.id !== id && d.dedupeKey === patch.dedupeKey)) return 'duplicate' as const;
      data[i] = { ...data[i]!, ...(patch as Partial<DemandSignalRow>) };
      return data[i]!;
    }),
    countByState: vi.fn(async () => ({ auto_accepted: 3, approved: 2, pending: 5, rejected: 1 })),
  };
  return { store, data, filters };
}

function make(rows: DemandSignalRow[] = [], lastRun: Record<string, unknown> | null = null) {
  const x = fakeStore(rows);
  const cacheKeys: string[] = [];
  const invalidate = vi.fn(async () => {});
  const svc = new DemandInsightService({
    store: x.store,
    now: () => NOW,
    getLastRun: async () => lastRun,
    cache: { getOrCompute: async (key, fn) => { cacheKeys.push(key); return { data: await fn() }; } },
    invalidateCache: invalidate,
    isExtractionRunning: () => true,
    isApiKeyConfigured: () => true,
  });
  return { ...x, svc, cacheKeys, invalidate };
}

beforeEach(() => {
  delete process.env.DISABLE_DEMAND_SIGNALS;
  delete process.env.DEMAND_SIGNAL_AUTO_ACCEPT;
});

describe('view mapping', () => {
  it('public view has exactly the contract fields; YouTube sources get an hqdefault thumbnail; non-https extra sources are dropped', () => {
    const v = toPublicView(row());
    expect(Object.keys(v).sort()).toEqual([
      'customerName', 'eventDate', 'eventDateBasis', 'evidenceGrade', 'extraSources', 'formFactor', 'formFactorBasis', 'id', 'industry', 'region', 'reviewState', 'robotId', 'robotName',
      'signalType', 'sourceCount', 'sourceIsVideo', 'sourcePublishedAt', 'sourceTitle', 'sourceUrl', 'summaryKo', 'task', 'thumbnailUrl', 'units', 'unitsKind', 'vendorCompanyId', 'vendorName',
    ]);
    expect(v).toMatchObject({
      sourceIsVideo: true, thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', extraSources: [{ url: 'https://news.example.com/b', title: 'Other' }], sourceCount: 2,
      sourcePublishedAt: '2026-03-16T01:00:00.000Z', eventDate: '2026-03-15', reviewState: 'auto_accepted',
    });
    // 검토자·중복 키는 어떤 형식에도 없다
    for (const view of [v, toAdminView(row())]) expect(JSON.stringify(view)).not.toMatch(/someone@example\.com|dedupeKey|reviewedBy/);
  });
  it('admin view adds the full review state, the reasons and the origin', () => {
    const v = toAdminView(row({ reviewState: 'pending', reviewReasons: ['weak_source', 'input_flagged'], origin: 'application_case' }));
    expect(v).toMatchObject({ reviewState: 'pending', reviewReasons: ['weak_source', 'input_flagged'], origin: 'application_case' });
  });
  it('thumbnails only for YouTube hosts', () => {
    expect(demandThumbnailUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(demandThumbnailUrl('https://news.example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(demandThumbnailUrl('https://www.youtube.com/channel/abc')).toBeNull();
    expect(toPublicView(row({ sourceUrl: 'https://news.example.com/a' }))).toMatchObject({ sourceIsVideo: false, thumbnailUrl: null });
  });
  it('unknown stored values fall back to safe ids', () => {
    expect(toAdminView(row({ signalType: 'x', formFactor: 'y', industry: 'z', task: 'w', region: 'v', unitsKind: 'u', evidenceGrade: 'Z', eventDateBasis: 'q' }))).toMatchObject({
      signalType: 'announcement', formFactor: 'other', industry: 'other', task: 'other', region: 'unknown', unitsKind: null, evidenceGrade: 'C', eventDateBasis: 'published',
    });
  });
});

describe('overview', () => {
  it('uses the cache key demand-overview:<months> (10 minute TTL) and only public cases', async () => {
    const x = make([row(), row({ id: 'p', reviewState: 'pending', dedupeKey: 'k2' }), row({ id: 'r', reviewState: 'rejected', dedupeKey: 'k3' }), row({ id: 'a', reviewState: 'approved', dedupeKey: 'k4' })], { ranAt: '2026-12-02T20:50:00.000Z', scanned: 9, extracted: 2, autoAccepted: 1, pending: 1 });
    const o = await x.svc.getOverview(12);
    expect(x.cacheKeys).toEqual(['demand-overview:12']);
    expect(o.totals.signals).toBe(2);
    expect(o).toMatchObject({ months: 12, empty: false, generatedAt: NOW.toISOString(), currentQuarter: '2026-Q4', lastRun: { ranAt: '2026-12-02T20:50:00.000Z', scanned: 9, extracted: 2, autoAccepted: 1, pending: 1 } });
    for (const m of [6, 12, 24] as const) {
      expect(demandOverviewCacheKey(m)).toBe(`${DEMAND_OVERVIEW_CACHE_PREFIX}${m}`);
      expect(VIEW_CACHE_CONFIGS[demandOverviewCacheKey(m)]).toEqual({ ttlMs: 600_000, staleBadge: true, fallbackType: 'cache' });
    }
  });
  it('no public case at all -> empty with zero totals and no last run', async () => {
    const o = await make([row({ reviewState: 'pending' })]).svc.getOverview(6);
    expect(o).toMatchObject({ empty: true, months: 6, lastRun: null, findings: [], industryMatrix: [] });
    expect(o.formFactors).toHaveLength(8);
  });
});

describe('signal list', () => {
  it('asks the store for public states only and a start date from the period', async () => {
    const x = make([row(), row({ id: 'p', reviewState: 'pending', dedupeKey: 'k2' })]);
    const res = await x.svc.listSignals({ months: 12, page: 2, limit: 10, formFactor: 'biped_humanoid', q: 'GXO' });
    expect(x.filters[0]).toMatchObject({ states: ['auto_accepted', 'approved'], sinceYmd: '2025-12-03', formFactor: 'biped_humanoid', q: 'GXO', page: 2, limit: 10 });
    expect(res).toMatchObject({ total: 1, page: 2, limit: 10 });
    expect(res.items.map((i) => i.id)).toEqual([ID]);
    expect(res.items[0]).not.toHaveProperty('reviewReasons');
    expect(res.items[0]).not.toHaveProperty('origin');
  });
  it('months=all and id lookups have no start date (evidence can be older than the period)', async () => {
    const x = make([row()]);
    await x.svc.listSignals({ months: 'all', page: 1, limit: 30 });
    await x.svc.listSignals({ months: 6, ids: [ID], page: 1, limit: 30 });
    await x.svc.listSignals({ months: 6, page: 1, limit: 30 });
    expect(x.filters.map((f) => f.sinceYmd)).toEqual([undefined, undefined, '2026-06-03']);
    expect(x.filters[1]!.states).toEqual(['auto_accepted', 'approved']);
  });
});

describe('admin status and list', () => {
  it('status reports the switches, the last run, the backlog and the counts', async () => {
    const lastRun = { ranAt: '2026-12-02T20:50:00.000Z', scanned: 9, extracted: 2, autoAccepted: 1, pending: 1, merged: 0, dropped: 0, appCasesSynced: 0, backlog: 7 };
    expect(await make([], lastRun).svc.getAdminStatus()).toEqual({
      enabled: true, apiKeyConfigured: true, autoAccept: true, lastRun, backlog: 7, counts: { auto_accepted: 3, approved: 2, pending: 5, rejected: 1 }, running: true,
    });
    process.env.DISABLE_DEMAND_SIGNALS = 'true';
    process.env.DEMAND_SIGNAL_AUTO_ACCEPT = 'false';
    expect(await make().svc.getAdminStatus()).toMatchObject({ enabled: false, autoAccept: false, lastRun: null });
  });
  it('the admin list can see every state', async () => {
    const x = make([row(), row({ id: 'p', reviewState: 'pending', dedupeKey: 'k2', reviewReasons: ['weak_source'] }), row({ id: 'r', reviewState: 'rejected', dedupeKey: 'k3' })]);
    expect((await x.svc.listAdmin({ state: 'pending', page: 1, limit: 30 })).items).toMatchObject([{ id: 'p', reviewState: 'pending', reviewReasons: ['weak_source'], origin: 'ai' }]);
    expect((await x.svc.listAdmin({ state: 'all', page: 1, limit: 30 })).total).toBe(3);
    expect(x.filters[1]!.states).toEqual(['auto_accepted', 'pending', 'approved', 'rejected']);
  });
});

describe('manual registration', () => {
  const input = { signalType: 'pilot', formFactor: 'cobot_arm', sourceUrl: 'https://news.example.com/m', sourceTitle: 'Manual', eventDate: '2026-11-20', robotName: 'digit', customerName: 'BMW', industry: 'automotive' } as const;

  it('is stored approved with origin manual, the admin form factor (basis manual), catalog ids, a rule-built sentence and the reviewer', async () => {
    const x = make();
    const r = await x.svc.createManual(input, 'admin@example.com');
    expect(r.ok).toBe(true);
    const saved = x.data[0]!;
    expect(saved).toMatchObject({
      origin: 'manual', reviewState: 'approved', reviewedBy: 'admin@example.com', formFactor: 'cobot_arm', formFactorBasis: 'manual', robotId: 'r-digit', robotName: 'Digit',
      vendorCompanyId: 'c-agility', vendorName: 'Agility Robotics', customerName: 'BMW', industry: 'automotive', task: 'other', region: 'unknown', eventDateBasis: 'stated', evidenceGrade: 'C',
      dedupeKey: 'agilityrobotics|bmw|pilot|automotive|2026-11', extraSources: [], reviewReasons: [],
    });
    expect(saved.summaryKo).toBe('Agility Robotics의 Digit이 BMW와 자동차 분야 실증을 진행했습니다.');
    expect(wordingProblems(saved.summaryKo)).toEqual([]);
    expect(x.invalidate).toHaveBeenCalledTimes(1);
  });
  it('an abbreviated company name typed by the admin is stored as typed and not linked (no text to confirm it); the full name links', async () => {
    const x = make();
    await x.svc.createManual({ ...input, robotName: null, vendorName: 'Agility' }, 'a');
    expect(x.data[0]).toMatchObject({ vendorName: 'Agility', vendorCompanyId: null, reviewState: 'approved' });
    await x.svc.createManual({ ...input, robotName: null, vendorName: 'agility robotics', customerName: 'Audi' }, 'a');
    expect(x.data[1]).toMatchObject({ vendorName: 'Agility Robotics', vendorCompanyId: 'c-agility' });
  });

  it('duplicate key -> duplicate, nothing invalidated', async () => {
    const x = make();
    await x.svc.createManual(input, 'a');
    x.invalidate.mockClear();
    expect(await x.svc.createManual({ ...input, sourceUrl: 'https://news.example.com/other' }, 'a')).toEqual({ ok: false, error: 'duplicate' });
    expect(x.data).toHaveLength(1);
    expect(x.invalidate).not.toHaveBeenCalled();
  });
  it('validates the names, the date range (2015-01-01 .. today + 7 days) and units with a kind', async () => {
    const x = make();
    expect(await x.svc.createManual({ ...input, robotName: null, vendorName: null }, 'a')).toEqual({ ok: false, error: 'name_required' });
    expect(await x.svc.createManual({ ...input, eventDate: '2026-02-30' }, 'a')).toEqual({ ok: false, error: 'invalid_event_date' });
    expect(await x.svc.createManual({ ...input, eventDate: '2014-12-31' }, 'a')).toEqual({ ok: false, error: 'invalid_event_date' });
    expect(await x.svc.createManual({ ...input, eventDate: '2026-12-11' }, 'a')).toEqual({ ok: false, error: 'invalid_event_date' }); // +8일
    expect(await x.svc.createManual({ ...input, units: 10 }, 'a')).toEqual({ ok: false, error: 'units_kind_required' });
    expect(x.data).toHaveLength(0);
    expect((await x.svc.createManual({ ...input, eventDate: '2026-12-10', units: 10, unitsKind: 'deployed' }, 'a')).ok).toBe(true); // +7일
    expect((await x.svc.createManual({ ...input, eventDate: '2015-01-01', customerName: 'Audi' }, 'a')).ok).toBe(true);
  });
});

describe('patch', () => {
  it('rebuilds the sentence and the key, and marks a changed form factor as manual', async () => {
    const x = make([row()]);
    const r = await x.svc.patch(ID, { customerName: 'DHL', formFactor: 'wheeled_humanoid', units: null });
    expect(r).toMatchObject({ ok: true, item: { customerName: 'DHL', formFactor: 'wheeled_humanoid', formFactorBasis: 'manual', units: null, unitsKind: null } });
    expect(x.data[0]!.summaryKo).toBe('Agility Robotics의 Digit이 DHL의 물류 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다.');
    expect(x.data[0]!.dedupeKey).toBe('agilityrobotics|dhl|deployment|logistics|2026-03');
    expect(x.invalidate).toHaveBeenCalledTimes(1);
  });
  it('keeps the appcase key for rows that came from application cases', async () => {
    const x = make([row({ origin: 'application_case', dedupeKey: 'appcase:1' })]);
    await x.svc.patch(ID, { industry: 'automotive' });
    expect(x.data[0]!.dedupeKey).toBe('appcase:1');
    expect(x.data[0]!.industry).toBe('automotive');
  });
  it('not found, duplicate, and validation errors', async () => {
    const x = make([row(), row({ id: 'other', customerName: 'DHL', dedupeKey: 'agilityrobotics|dhl|deployment|logistics|2026-03' })]);
    expect(await x.svc.patch('missing', { industry: 'retail' })).toEqual({ ok: false, error: 'not_found' });
    expect(await x.svc.patch(ID, { customerName: 'DHL' })).toEqual({ ok: false, error: 'duplicate' });
    expect(await x.svc.patch(ID, { vendorName: null, robotName: null })).toEqual({ ok: false, error: 'name_required' });
    expect(await x.svc.patch(ID, { eventDate: '2031-01-01' })).toEqual({ ok: false, error: 'invalid_event_date' });
    expect(await x.svc.patch(ID, { unitsKind: null })).toEqual({ ok: false, error: 'units_kind_required' });
    expect(x.invalidate).not.toHaveBeenCalled();
  });
});

describe('approve / reject', () => {
  it('any state can be rejected and a rejected case can be approved again; the reviewer and time are recorded', async () => {
    for (const from of ['pending', 'auto_accepted', 'approved'] as const) {
      const x = make([row({ reviewState: from })]);
      expect(await x.svc.review(ID, 'rejected', 'admin@example.com')).toMatchObject({ ok: true, item: { reviewState: 'rejected' } });
      expect(x.data[0]).toMatchObject({ reviewState: 'rejected', reviewedBy: 'admin@example.com', reviewedAt: NOW });
      expect(await x.svc.review(ID, 'approved', 'admin@example.com')).toMatchObject({ ok: true, item: { reviewState: 'approved' } });
      expect(x.invalidate).toHaveBeenCalledTimes(2);
    }
  });
  it('a missing case is not_found', async () => {
    const x = make();
    expect(await x.svc.review('missing', 'approved', null)).toEqual({ ok: false, error: 'not_found' });
    expect(x.invalidate).not.toHaveBeenCalled();
  });
});
