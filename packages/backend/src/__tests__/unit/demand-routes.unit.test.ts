/**
 * /api/demand (조회, 로그인 사용자) 와 /api/admin/demand-signals (adminOnly)
 * — 무인증 401, 비관리자 403, 검증 실패 400, run 202/409, 수동 등록 201/409, 입력 정리(제어문자·길이·https)
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';

const h = vi.hoisted(() => ({
  getOverview: vi.fn(), listSignals: vi.fn(), getAdminStatus: vi.fn(), listAdmin: vi.fn(), createManual: vi.fn(), patch: vi.fn(), review: vi.fn(), start: vi.fn(),
}));

vi.mock('../../services/demand-insight.service.js', () => ({
  demandInsightService: { getOverview: h.getOverview, listSignals: h.listSignals, getAdminStatus: h.getAdminStatus, listAdmin: h.listAdmin, createManual: h.createManual, patch: h.patch, review: h.review },
}));
vi.mock('../../services/demand-signal-extraction.service.js', () => ({ startDemandSignalsRun: h.start }));
vi.mock('../../services/auth.service.js', () => ({
  authService: {
    verifyToken: (t: string) =>
      t === 'admin' ? { userId: 'u1', email: 'admin@example.com', role: 'admin', permissions: [] }
        : t === 'viewer' ? { userId: 'u2', email: 'viewer@example.com', role: 'viewer', permissions: [] }
        : t === 'analyst' ? { userId: 'u3', email: 'analyst@example.com', role: 'analyst', permissions: [] }
        : null,
    hasRole: (role: string, roles: string[]) => roles.includes(role),
    hasPermission: () => true,
    logAction: async () => {},
  },
}));

import { cleanInput, demandRoutes, demandSignalsAdminRoutes, parseMonths, parseSignalsQuery } from '../../routes/demand.js';

const ID = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';
const item = { id: ID, summaryKo: '요약입니다.', reviewState: 'approved' };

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
  await app.register(demandSignalsAdminRoutes, { prefix: '/api/admin/demand-signals' });
  await app.ready();
});
afterAll(async () => app.close());

beforeEach(() => {
  h.getOverview.mockReset().mockResolvedValue({ months: 12, empty: true });
  h.listSignals.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, limit: 30 });
  h.getAdminStatus.mockReset().mockResolvedValue({ enabled: true, apiKeyConfigured: false, autoAccept: true, lastRun: null, backlog: 0, counts: { auto_accepted: 0, approved: 0, pending: 0, rejected: 0 }, running: false });
  h.listAdmin.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, limit: 30 });
  h.createManual.mockReset().mockResolvedValue({ ok: true, item });
  h.patch.mockReset().mockResolvedValue({ ok: true, item });
  h.review.mockReset().mockResolvedValue({ ok: true, item });
  h.start.mockReset().mockReturnValue({ started: true });
});

const auth = (t?: string) => (t ? { authorization: `Bearer ${t}` } : {});
const get = (url: string, t?: string) => app.inject({ method: 'GET', url, headers: auth(t) });
const send = (method: 'POST' | 'PATCH', url: string, body: unknown, t?: string) =>
  app.inject({ method, url, headers: { ...auth(t), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, payload: body === undefined ? undefined : JSON.stringify(body) });

const A = '/api/admin/demand-signals';
const manual = { signalType: 'deployment', formFactor: 'biped_humanoid', sourceUrl: 'https://news.example.com/a', sourceTitle: 'Title', eventDate: '2026-03-15', vendorName: 'Agility Robotics' };

describe('read API authentication (any logged-in user)', () => {
  it.each(['/api/demand/overview', '/api/demand/signals'])('%s: 401 without / with a bad token, 200 for viewer, analyst and admin', async (url) => {
    expect((await get(url)).statusCode).toBe(401);
    expect((await get(url, 'garbage')).statusCode).toBe(401);
    expect(h.getOverview).not.toHaveBeenCalled();
    expect(h.listSignals).not.toHaveBeenCalled();
    for (const t of ['viewer', 'analyst', 'admin']) expect((await get(url, t)).statusCode).toBe(200);
  });
});

describe('admin API authentication (adminOnly on every endpoint)', () => {
  const endpoints: Array<['GET' | 'POST' | 'PATCH', string, unknown]> = [
    ['GET', `${A}/status`, undefined],
    ['GET', `${A}`, undefined],
    ['POST', `${A}/run`, {}],
    ['POST', `${A}`, manual],
    ['PATCH', `${A}/${ID}`, { industry: 'logistics' }],
    ['POST', `${A}/${ID}/approve`, undefined],
    ['POST', `${A}/${ID}/reject`, undefined],
  ];
  it.each(endpoints)('%s %s: 401 unauthenticated, 403 for viewer and analyst, and the service is not reached', async (method, url, body) => {
    const call = (t?: string) => (method === 'GET' ? get(url, t) : send(method, url, body, t));
    expect((await call()).statusCode).toBe(401);
    expect((await call('garbage')).statusCode).toBe(401);
    expect((await call('viewer')).statusCode).toBe(403);
    expect((await call('analyst')).statusCode).toBe(403);
    for (const fn of Object.values(h)) expect(fn).not.toHaveBeenCalled();
    expect((await call('admin')).statusCode).toBeLessThan(300);
  });
});

describe('GET /api/demand/overview', () => {
  it('defaults to 12 months and accepts 6 / 12 / 24', async () => {
    await get('/api/demand/overview', 'viewer');
    expect(h.getOverview).toHaveBeenLastCalledWith(12);
    for (const m of [6, 12, 24]) {
      await get(`/api/demand/overview?months=${m}`, 'viewer');
      expect(h.getOverview).toHaveBeenLastCalledWith(m);
    }
  });
  it.each(['3', '13', '0', '-6', 'all', 'abc', '12.5', '6months', '1e1'])('months=%s -> 400 invalid_months', async (m) => {
    const res = await get(`/api/demand/overview?months=${encodeURIComponent(m)}`, 'viewer');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_months' });
    expect(h.getOverview).not.toHaveBeenCalled();
  });
  it('an unexpected error is a generic 500 without details', async () => {
    h.getOverview.mockRejectedValue(new Error('postgres://u:pw@h/db exploded'));
    const res = await get('/api/demand/overview', 'viewer');
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'internal_error' });
  });
});

describe('GET /api/demand/signals', () => {
  it('defaults: 12 months, page 1, limit 30, no filters', async () => {
    await get('/api/demand/signals', 'viewer');
    expect(h.listSignals).toHaveBeenCalledWith({ formFactor: undefined, industry: undefined, task: undefined, signalType: undefined, region: undefined, months: 12, q: undefined, ids: undefined, page: 1, limit: 30 });
  });
  it('passes valid filters through', async () => {
    await get(`/api/demand/signals?formFactor=amr&industry=logistics&task=delivery&signalType=pilot&region=korea&months=all&q=${encodeURIComponent(' GXO ')}&ids=${ID},${ID2.toUpperCase()}&page=3&limit=50`, 'viewer');
    expect(h.listSignals).toHaveBeenCalledWith({ formFactor: 'amr', industry: 'logistics', task: 'delivery', signalType: 'pilot', region: 'korea', months: 'all', q: 'GXO', ids: [ID, ID2], page: 3, limit: 50 });
  });
  it.each([
    'formFactor=drone', 'industry=space', 'task=juggling', 'signalType=launch', 'region=mars', 'months=7', 'months=ALL',
    'ids=not-a-uuid', `ids=${ID},x`, `ids=${Array.from({ length: 21 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`).join(',')}`,
  ])('%s -> 400 invalid_query', async (qs) => {
    const res = await get(`/api/demand/signals?${qs}`, 'viewer');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_query' });
    expect(h.listSignals).not.toHaveBeenCalled();
  });
  it('page and limit are clamped (1.., 1..100) and 20 ids are allowed', async () => {
    await get('/api/demand/signals?page=0&limit=1000', 'viewer');
    expect(h.listSignals).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 100 }));
    await get('/api/demand/signals?page=abc&limit=0', 'viewer');
    expect(h.listSignals).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 1 }));
    const twenty = Array.from({ length: 20 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    expect((await get(`/api/demand/signals?ids=${twenty.join(',')}`, 'viewer')).statusCode).toBe(200);
  });
  it('q is stripped of control characters and capped at 100 chars', () => {
    expect(parseSignalsQuery({ q: 'a\u0000b​c' })!.q).toBe('abc');
    expect(Array.from(parseSignalsQuery({ q: '가'.repeat(300) })!.q!)).toHaveLength(100);
    expect(parseSignalsQuery({ q: '   ' })!.q).toBeUndefined();
    expect(parseSignalsQuery({ q: ['a', 'b'] })).toBeNull();
    expect(parseMonths(undefined)).toBe(12);
    expect(parseMonths('24')).toBe(24);
    expect(parseMonths('012')).toBeNull();
  });
});

describe('GET /api/admin/demand-signals(/status)', () => {
  it('status returns the service response with no-store', async () => {
    const res = await get(`${A}/status`, 'admin');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toMatchObject({ enabled: true, apiKeyConfigured: false, autoAccept: true, lastRun: null, backlog: 0, counts: { pending: 0 } });
  });
  it('list defaults to pending; accepts each state and all; rejects anything else', async () => {
    await get(A, 'admin');
    expect(h.listAdmin).toHaveBeenLastCalledWith({ state: 'pending', page: 1, limit: 30 });
    for (const s of ['pending', 'auto_accepted', 'approved', 'rejected', 'all']) {
      await get(`${A}?state=${s}&page=2&limit=10`, 'admin');
      expect(h.listAdmin).toHaveBeenLastCalledWith({ state: s, page: 2, limit: 10 });
    }
    const bad = await get(`${A}?state=deleted`, 'admin');
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toEqual({ error: 'invalid_state' });
  });
});

describe('POST /run', () => {
  it('202 {started:true} right away; the limit is passed through', async () => {
    const res = await send('POST', `${A}/run`, { limit: 50 }, 'admin');
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ started: true });
    expect(h.start).toHaveBeenCalledWith(50);
    expect((await send('POST', `${A}/run`, undefined, 'admin')).statusCode).toBe(202);
    expect(h.start).toHaveBeenLastCalledWith(undefined);
  });
  it('409 already_running while a run is in progress', async () => {
    h.start.mockReturnValue({ started: false, reason: 'already_running' });
    const res = await send('POST', `${A}/run`, {}, 'admin');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'already_running' });
  });
  it.each([{ limit: 0 }, { limit: 1001 }, { limit: 1.5 }, { limit: '10' }, { force: true }])('%j -> 400 invalid_body', async (body) => {
    const res = await send('POST', `${A}/run`, body, 'admin');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_body' });
    expect(h.start).not.toHaveBeenCalled();
  });
  it('limit boundaries 1 and 1000 are accepted', async () => {
    expect((await send('POST', `${A}/run`, { limit: 1 }, 'admin')).statusCode).toBe(202);
    expect((await send('POST', `${A}/run`, { limit: 1000 }, 'admin')).statusCode).toBe(202);
  });
});

describe('POST / (manual registration)', () => {
  it('201 with the created item; strings are cleaned and the reviewer is the caller', async () => {
    const res = await send('POST', A, { ...manual, vendorName: '  Agility\u0000  Robotics ', robotName: '', customerName: 'G​XO', sourceTitle: ' A  title\n', units: 100, unitsKind: 'deployed', industry: 'logistics' }, 'admin');
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual(item);
    expect(h.createManual).toHaveBeenCalledWith(
      { signalType: 'deployment', formFactor: 'biped_humanoid', sourceUrl: 'https://news.example.com/a', sourceTitle: 'A title', eventDate: '2026-03-15', vendorName: 'Agility Robotics', robotName: null, customerName: 'GXO', units: 100, unitsKind: 'deployed', industry: 'logistics' },
      'admin@example.com',
    );
  });
  it.each([
    ['missing signalType', { ...manual, signalType: undefined }],
    ['unknown signalType', { ...manual, signalType: 'launch' }],
    ['unknown formFactor', { ...manual, formFactor: 'drone' }],
    ['missing sourceTitle', { ...manual, sourceTitle: undefined }],
    ['bad eventDate format', { ...manual, eventDate: '2026/03/15' }],
    ['unknown industry', { ...manual, industry: 'space' }],
    ['unknown task', { ...manual, task: 'juggling' }],
    ['unknown region', { ...manual, region: 'mars' }],
    ['units 0', { ...manual, units: 0 }],
    ['units too large', { ...manual, units: 10_000_001 }],
    ['units not an integer', { ...manual, units: 1.5 }],
    ['unknown unitsKind', { ...manual, units: 5, unitsKind: 'rented' }],
    ['unknown evidenceGrade', { ...manual, evidenceGrade: 'S' }],
    ['unknown key', { ...manual, reviewState: 'approved' }],
    ['name too long', { ...manual, vendorName: 'x'.repeat(600) }],
    ['body is an array', [manual]],
  ])('%s -> 400 invalid_body', async (_name, body) => {
    const res = await send('POST', A, body, 'admin');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_body' });
    expect(h.createManual).not.toHaveBeenCalled();
  });
  it.each(['http://news.example.com/a', 'javascript:alert(1)', 'https://user:pw@news.example.com/a', 'https://localhost/a', 'https://10.0.0.1/a', 'not a url'])('sourceUrl %s -> 400 invalid_source_url', async (sourceUrl) => {
    const res = await send('POST', A, { ...manual, sourceUrl }, 'admin');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_source_url' });
    expect(h.createManual).not.toHaveBeenCalled();
  });
  it('needs a vendor or a robot name (blank strings do not count) and a non-blank title', async () => {
    const noName = await send('POST', A, { ...manual, vendorName: '  ', robotName: '​' }, 'admin');
    expect(noName.statusCode).toBe(400);
    expect(noName.json()).toEqual({ error: 'name_required' });
    const noTitle = await send('POST', A, { ...manual, sourceTitle: ' \u0000 ' }, 'admin');
    expect(noTitle.json()).toEqual({ error: 'invalid_source_title' });
    expect((await send('POST', A, { ...manual, vendorName: undefined, robotName: 'Digit' }, 'admin')).statusCode).toBe(201);
    expect(h.createManual).toHaveBeenCalledTimes(1);
  });
  it('409 duplicate when the same event already exists; service validation errors are 400', async () => {
    h.createManual.mockResolvedValue({ ok: false, error: 'duplicate' });
    const dup = await send('POST', A, manual, 'admin');
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toEqual({ error: 'duplicate' });
    for (const error of ['invalid_event_date', 'units_kind_required', 'name_required']) {
      h.createManual.mockResolvedValue({ ok: false, error });
      const res = await send('POST', A, manual, 'admin');
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ error });
    }
  });
});

describe('PATCH /:id', () => {
  it('passes only the given fields, cleaned', async () => {
    const res = await send('PATCH', `${A}/${ID}`, { customerName: ' GXO ', units: null, industry: 'logistics' }, 'admin');
    expect(res.statusCode).toBe(200);
    expect(h.patch).toHaveBeenCalledWith(ID, { customerName: 'GXO', units: null, industry: 'logistics' });
  });
  it('400 for a bad id, an empty body, an unknown key, a bad enum, a bad range or a bad URL', async () => {
    expect((await send('PATCH', `${A}/not-a-uuid`, { industry: 'logistics' }, 'admin')).json()).toEqual({ error: 'invalid_id' });
    for (const body of [{}, { origin: 'ai' }, { industry: 'space' }, { units: -1 }, { eventDate: 'yesterday' }, { formFactor: 'drone' }]) {
      const res = await send('PATCH', `${A}/${ID}`, body, 'admin');
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
      expect(res.json()).toEqual({ error: 'invalid_body' });
    }
    expect((await send('PATCH', `${A}/${ID}`, { sourceUrl: 'http://x.example.com' }, 'admin')).json()).toEqual({ error: 'invalid_source_url' });
    expect(h.patch).not.toHaveBeenCalled();
  });
  it('404 when missing, 409 when the edit collides with another case', async () => {
    h.patch.mockResolvedValue({ ok: false, error: 'not_found' });
    expect((await send('PATCH', `${A}/${ID}`, { industry: 'logistics' }, 'admin')).statusCode).toBe(404);
    h.patch.mockResolvedValue({ ok: false, error: 'duplicate' });
    expect((await send('PATCH', `${A}/${ID}`, { industry: 'logistics' }, 'admin')).statusCode).toBe(409);
  });
});

describe('approve / reject', () => {
  it('call the service with the decision and the reviewer', async () => {
    expect((await send('POST', `${A}/${ID}/approve`, undefined, 'admin')).statusCode).toBe(200);
    expect(h.review).toHaveBeenLastCalledWith(ID, 'approved', 'admin@example.com');
    expect((await send('POST', `${A}/${ID}/reject`, {}, 'admin')).statusCode).toBe(200);
    expect(h.review).toHaveBeenLastCalledWith(ID, 'rejected', 'admin@example.com');
  });
  it('400 for a bad id, 404 when the case does not exist', async () => {
    expect((await send('POST', `${A}/123/approve`, undefined, 'admin')).json()).toEqual({ error: 'invalid_id' });
    h.review.mockResolvedValue({ ok: false, error: 'not_found' });
    const res = await send('POST', `${A}/${ID}/reject`, undefined, 'admin');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'not_found' });
  });
});

describe('cleanInput', () => {
  it('removes control and invisible characters, collapses whitespace, trims and caps the length', () => {
    expect(cleanInput('  a\u0000b \n\t c‮ ', 10)).toBe('ab c');
    expect(cleanInput('가나다라마', 3)).toBe('가나다');
    expect(cleanInput('   ', 10)).toBeNull();
    expect(cleanInput(42, 10)).toBeNull();
    expect(cleanInput(null, 10)).toBeNull();
  });
});
