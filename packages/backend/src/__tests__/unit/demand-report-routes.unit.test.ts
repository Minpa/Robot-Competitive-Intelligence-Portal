/**
 * /api/demand/report, /api/demand/signals 의 새 쿼리, /api/admin/demand-analysis — 무인증 401, 비관리자 403, 검증 400, 상태 코드 404/409/422
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';

const h = vi.hoisted(() => ({
  getReport: vi.fn(), getOverview: vi.fn(), listSignals: vi.fn(),
  status: vi.fn(), listDrafts: vi.fn(), getDetail: vi.fn(), saveEdits: vi.fn(), publish: vi.fn(), unpublish: vi.fn(), startGenerate: vi.fn(),
}));

vi.mock('../../services/demand-insight.service.js', () => ({ demandInsightService: { getReport: h.getReport, getOverview: h.getOverview, listSignals: h.listSignals } }));
vi.mock('../../services/demand-signal-extraction.service.js', () => ({ startDemandSignalsRun: vi.fn() }));
vi.mock('../../services/demand-analysis.service.js', () => ({
  demandAnalysisService: { getStatus: h.status, listDrafts: h.listDrafts, getDetail: h.getDetail, saveEdits: h.saveEdits, publish: h.publish, unpublish: h.unpublish, startGenerate: h.startGenerate },
}));
vi.mock('../../services/auth.service.js', () => ({
  authService: {
    verifyToken: (t: string) => (t === 'admin' ? { userId: 'u1', email: 'admin@example.com', role: 'admin', permissions: [] } : t === 'viewer' ? { userId: 'u2', email: 'viewer@example.com', role: 'viewer', permissions: [] } : null),
    hasRole: (role: string, roles: string[]) => roles.includes(role),
    hasPermission: () => true,
    logAction: async () => {},
  },
}));

import { demandRoutes, parseSignalsQuery } from '../../routes/demand.js';
import { demandAnalysisAdminRoutes } from '../../routes/demand-analysis-admin.js';

const ID = '00000000-0000-4000-8000-000000000001';
const A = '/api/admin/demand-analysis';

let app: FastifyInstance;
beforeAll(async () => {
  app = Fastify();
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch (err) {
      done(err as Error, undefined);
    }
  });
  await app.register(demandRoutes, { prefix: '/api/demand' });
  await app.register(demandAnalysisAdminRoutes, { prefix: A });
  await app.ready();
});
afterAll(async () => app.close());

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset();
  h.getReport.mockResolvedValue({ schemaVersion: 1, months: 12, empty: true });
  h.listSignals.mockResolvedValue({ items: [], total: 0, page: 1, limit: 30 });
  h.status.mockResolvedValue({ enabled: true });
  h.listDrafts.mockResolvedValue([]);
  h.getDetail.mockResolvedValue({ id: ID });
  h.saveEdits.mockResolvedValue({ ok: true, rev: 1, editedAt: '2026-12-03T00:00:00.000Z', warnings: {} });
  h.publish.mockResolvedValue({ ok: true, publishState: 'published', publishedAt: '2026-12-03T00:00:00.000Z' });
  h.unpublish.mockResolvedValue({ ok: true, publishState: 'draft' });
  h.startGenerate.mockResolvedValue({ started: true });
});

const auth = (t?: string) => (t ? { authorization: `Bearer ${t}` } : {});
const get = (url: string, t?: string) => app.inject({ method: 'GET', url, headers: auth(t) });
const send = (method: 'POST' | 'PATCH', url: string, body: unknown, t?: string) =>
  app.inject({ method, url, headers: { ...auth(t), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, payload: body === undefined ? undefined : JSON.stringify(body) });

describe('GET /api/demand/report', () => {
  it('401 without a token, 200 for any logged-in role, default 12 months', async () => {
    expect((await get('/api/demand/report')).statusCode).toBe(401);
    expect((await get('/api/demand/report', 'garbage')).statusCode).toBe(401);
    expect(h.getReport).not.toHaveBeenCalled();
    expect((await get('/api/demand/report', 'viewer')).statusCode).toBe(200);
    expect(h.getReport).toHaveBeenLastCalledWith(12);
    for (const m of [6, 12, 24]) {
      await get(`/api/demand/report?months=${m}`, 'admin');
      expect(h.getReport).toHaveBeenLastCalledWith(m);
    }
  });
  it.each(['3', '13', '0', 'all', 'abc', '12.5'])('months=%s -> 400 invalid_months', async (m) => {
    const res = await get(`/api/demand/report?months=${m}`, 'viewer');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_months' });
    expect(h.getReport).not.toHaveBeenCalled();
  });
  it('an unexpected error is a generic 500', async () => {
    h.getReport.mockRejectedValue(new Error('postgres://u:pw@h/db exploded'));
    const res = await get('/api/demand/report', 'viewer');
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'internal_error' });
    expect(res.body).not.toContain('postgres');
  });
});

describe('GET /api/demand/signals: new conditions', () => {
  it('passes multi values, quarter, vendor, isNew and unitsDisclosed through as a filter with the memory flag', async () => {
    await get(`/api/demand/signals?formFactor=amr,quadruped&quarter=2026-Q3,2026-Q4&vendor=${encodeURIComponent(' Figure  AI ')}&isNew=true&unitsDisclosed=true&months=24&limit=6`, 'viewer');
    const q = h.listSignals.mock.calls[0]![0];
    expect(q).toMatchObject({ months: 24, limit: 6, memory: true, formFactor: undefined, filter: { formFactor: ['amr', 'quadruped'], quarter: ['2026-Q3', '2026-Q4'], vendor: 'Figure AI', isNew: true, unitsDisclosed: true } });
  });
  it('existing single-value conditions keep the old shape without the memory fields', async () => {
    await get('/api/demand/signals?formFactor=amr&signalType=pilot', 'viewer');
    const q = h.listSignals.mock.calls[0]![0];
    expect(q).toMatchObject({ formFactor: 'amr', signalType: 'pilot', months: 12 });
    expect(q).not.toHaveProperty('memory');
    expect(q).not.toHaveProperty('filter');
  });
  it.each([
    'isNew=false', 'isNew=1', 'unitsDisclosed=yes', 'quarter=2026-Q5', 'quarter=26-Q1', 'formFactor=amr,drone', 'industry=logistics,space', 'signalType=pilot,launch',
    `formFactor=${['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].join(',')}`, 'vendor=a&vendor=b', 'quarter=2025-Q1,2025-Q2,2025-Q3,2025-Q4,2026-Q1,2026-Q2,2026-Q3,2026-Q4,2027-Q1',
  ])('%s -> 400 invalid_query', async (qs) => {
    const res = await get(`/api/demand/signals?${qs}`, 'viewer');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_query' });
    expect(h.listSignals).not.toHaveBeenCalled();
  });
  it('vendor is cleaned and capped at 100 characters; an empty vendor is no condition', () => {
    expect(Array.from(parseSignalsQuery({ vendor: '가'.repeat(300) })!.filter!.vendor!)).toHaveLength(100);
    expect(parseSignalsQuery({ vendor: '   ' })!.filter).toBeUndefined();
    expect(parseSignalsQuery({ vendor: 'x\u0000y' })!.filter!.vendor).toBe('xy');
  });
  it('ids still lift the period in the parsed query and combine with the new conditions', () => {
    const q = parseSignalsQuery({ ids: ID, isNew: 'true', months: 'all' })!;
    expect(q.ids).toEqual([ID]);
    expect(q.filter).toMatchObject({ isNew: true, ids: [ID] });
    expect(q.months).toBe('all');
  });
});

describe('admin analysis routes', () => {
  const endpoints: Array<['GET' | 'POST' | 'PATCH', string, unknown]> = [
    ['GET', `${A}/status`, undefined],
    ['GET', `${A}/drafts`, undefined],
    ['GET', `${A}/rules`, undefined],
    ['GET', `${A}/${ID}`, undefined],
    ['PATCH', `${A}/${ID}/edits`, { rev: 0, edits: { 'interp.quarter': '문장입니다.' } }],
    ['POST', `${A}/${ID}/publish`, { rev: 0 }],
    ['POST', `${A}/${ID}/unpublish`, undefined],
    ['POST', `${A}/generate`, {}],
  ];
  it.each(endpoints)('%s %s: 401 unauthenticated, 403 for a viewer, the service is not reached, then 2xx for an admin', async (method, url, body) => {
    const call = (t?: string) => (method === 'GET' ? get(url, t) : send(method, url, body, t));
    expect((await call()).statusCode).toBe(401);
    expect((await call('garbage')).statusCode).toBe(401);
    expect((await call('viewer')).statusCode).toBe(403);
    for (const f of [h.status, h.listDrafts, h.getDetail, h.saveEdits, h.publish, h.unpublish, h.startGenerate]) expect(f).not.toHaveBeenCalled();
    expect((await call('admin')).statusCode).toBeLessThan(300);
  });
  it('/rules is a read-only summary of the five sheets', async () => {
    const res = await get(`${A}/rules`, 'admin');
    const j = res.json();
    expect(j).toMatchObject({ version: 'v1', label: '환산 규칙 v1 · 연구소 검토 전 추정값' });
    expect(j.sheets).toHaveLength(5);
    expect(j.sheets[0]).toEqual({ id: 'tote_transport', useLabel: '물류 토트 이송', joint: '어깨 관절', conditionCount: 14 });
  });
  it('drafts: months validated, default 12', async () => {
    await get(`${A}/drafts`, 'admin');
    expect(h.listDrafts).toHaveBeenLastCalledWith(12);
    expect((await get(`${A}/drafts?months=7`, 'admin')).statusCode).toBe(400);
  });
  it('GET /:id: 400 for a bad id and 404 when missing', async () => {
    expect((await get(`${A}/not-a-uuid`, 'admin')).statusCode).toBe(400);
    h.getDetail.mockResolvedValue(null);
    expect((await get(`${A}/${ID}`, 'admin')).statusCode).toBe(404);
  });
  it('PATCH edits: 400 for a bad body or path, 404, 409 rev_conflict, 400 invalid_edit with code and path, and the input is cleaned', async () => {
    expect((await send('PATCH', `${A}/${ID}/edits`, { edits: { 'interp.quarter': 'x' } }, 'admin')).statusCode).toBe(400);
    expect((await send('PATCH', `${A}/${ID}/edits`, { rev: 0, edits: {} }, 'admin')).statusCode).toBe(400);
    expect((await send('PATCH', `${A}/${ID}/edits`, { rev: 0, edits: { 'interp.quarter': 5 } }, 'admin')).statusCode).toBe(400);
    expect((await send('PATCH', `${A}/${ID}/edits`, { rev: 0, edits: { 'x.y': 'a' }, extra: 1 }, 'admin')).statusCode).toBe(400);
    const badPath = await send('PATCH', `${A}/${ID}/edits`, { rev: 0, edits: { 'tech.0.url': 'a' } }, 'admin');
    expect(badPath.statusCode).toBe(400);
    expect(badPath.json()).toEqual({ error: 'invalid_edit', code: 'unknown_path', path: 'tech.0.url' });
    expect(h.saveEdits).not.toHaveBeenCalled();
    h.saveEdits.mockResolvedValue({ ok: false, error: 'not_found' });
    expect((await send('PATCH', `${A}/${ID}/edits`, { rev: 0, edits: { 'interp.quarter': 'a' } }, 'admin')).statusCode).toBe(404);
    h.saveEdits.mockResolvedValue({ ok: false, error: 'rev_conflict' });
    const c = await send('PATCH', `${A}/${ID}/edits`, { rev: 0, edits: { 'interp.quarter': 'a' } }, 'admin');
    expect(c.statusCode).toBe(409);
    expect(c.json()).toEqual({ error: 'rev_conflict' });
    h.saveEdits.mockResolvedValue({ ok: false, error: 'invalid_edit', code: 'forbidden_char', path: 'interp.quarter' });
    const bad = await send('PATCH', `${A}/${ID}/edits`, { rev: 0, edits: { 'interp.quarter': 'a' } }, 'admin');
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toEqual({ error: 'invalid_edit', code: 'forbidden_char', path: 'interp.quarter' });
    h.saveEdits.mockResolvedValue({ ok: true, rev: 4, editedAt: 'x', warnings: { 'interp.quarter': ['number'] } });
    h.saveEdits.mockClear();
    const ok = await send('PATCH', `${A}/${ID}/edits`, { rev: 3, edits: { 'interp.quarter': '  가\u0000나\n다  ', 'tech.0.text': null, 'tech.0.why': '   ' } }, 'admin');
    expect(ok.json()).toEqual({ rev: 4, editedAt: 'x', warnings: { 'interp.quarter': ['number'] } });
    expect(h.saveEdits).toHaveBeenCalledWith({ id: ID, rev: 3, edits: { 'interp.quarter': '가나 다', 'tech.0.text': null, 'tech.0.why': '' }, by: 'admin@example.com' });
  });
  it('publish: 422 with the violations, 409 conflicts, 404, 200', async () => {
    h.publish.mockResolvedValue({ ok: false, error: 'guard_failed', violations: [{ path: 'interp.quarter', code: 'number' }] });
    const g = await send('POST', `${A}/${ID}/publish`, { rev: 0 }, 'admin');
    expect(g.statusCode).toBe(422);
    expect(g.json()).toEqual({ error: 'guard_failed', violations: [{ path: 'interp.quarter', code: 'number' }] });
    h.publish.mockResolvedValue({ ok: false, error: 'rev_conflict' });
    expect((await send('POST', `${A}/${ID}/publish`, { rev: 0 }, 'admin')).statusCode).toBe(409);
    h.publish.mockResolvedValue({ ok: false, error: 'not_draft' });
    expect((await send('POST', `${A}/${ID}/publish`, { rev: 0 }, 'admin')).json()).toEqual({ error: 'not_draft' });
    h.publish.mockResolvedValue({ ok: false, error: 'not_found' });
    expect((await send('POST', `${A}/${ID}/publish`, { rev: 0 }, 'admin')).statusCode).toBe(404);
    expect((await send('POST', `${A}/${ID}/publish`, {}, 'admin')).statusCode).toBe(400);
    expect((await send('POST', `${A}/bad/publish`, { rev: 0 }, 'admin')).statusCode).toBe(400);
    h.publish.mockResolvedValue({ ok: true, publishState: 'published', publishedAt: 'x' });
    expect((await send('POST', `${A}/${ID}/publish`, { rev: 0 }, 'admin')).json()).toEqual({ publishState: 'published', publishedAt: 'x' });
  });
  it('unpublish: 200, 404, 409', async () => {
    expect((await send('POST', `${A}/${ID}/unpublish`, undefined, 'admin')).json()).toEqual({ publishState: 'draft' });
    h.unpublish.mockResolvedValue({ ok: false, error: 'not_found' });
    expect((await send('POST', `${A}/${ID}/unpublish`, undefined, 'admin')).statusCode).toBe(404);
    h.unpublish.mockResolvedValue({ ok: false, error: 'not_published' });
    expect((await send('POST', `${A}/${ID}/unpublish`, undefined, 'admin')).statusCode).toBe(409);
  });
  it('generate: 202 started, 200 skipped, 409 already running, 400 for a bad body', async () => {
    const started = await send('POST', `${A}/generate`, { force: true }, 'admin');
    expect(started.statusCode).toBe(202);
    expect(started.json()).toEqual({ started: true });
    expect(h.startGenerate).toHaveBeenLastCalledWith({ force: true });
    h.startGenerate.mockResolvedValue({ started: false, skipped: 'unchanged' });
    const skipped = await send('POST', `${A}/generate`, {}, 'admin');
    expect(skipped.statusCode).toBe(200);
    expect(skipped.json()).toEqual({ started: false, skipped: 'unchanged' });
    h.startGenerate.mockResolvedValue({ error: 'already_running' });
    const busy = await send('POST', `${A}/generate`, {}, 'admin');
    expect(busy.statusCode).toBe(409);
    expect(busy.json()).toEqual({ error: 'already_running' });
    expect((await send('POST', `${A}/generate`, { force: 'yes' }, 'admin')).statusCode).toBe(400);
    expect((await send('POST', `${A}/generate`, { other: 1 }, 'admin')).statusCode).toBe(400);
  });
});
