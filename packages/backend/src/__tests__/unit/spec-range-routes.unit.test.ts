/**
 * /api/admin/spec-ranges/status — 무인증 401, 비관리자 403, 관리자 200 (저장소는 목)
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import { loadSpecRangeRules } from '../../services/spec-range-rules.js';
import { buildSpecRanges } from '../../services/spec-range.js';

const h = vi.hoisted(() => ({ compute: vi.fn() }));
vi.mock('../../services/spec-range.store.js', async () => {
  const actual = await vi.importActual<typeof import('../../services/spec-range.store.js')>('../../services/spec-range.store.js').catch(() => null);
  return { specRangeStore: { compute: h.compute, getResponse: vi.fn() }, toAdminStatus: actual?.toAdminStatus };
});
vi.mock('../../services/auth.service.js', () => ({
  authService: {
    verifyToken: (t: string) =>
      t === 'admin' ? { userId: 'u1', email: 'admin@example.com', role: 'admin', permissions: [] }
        : t === 'viewer' ? { userId: 'u2', email: 'viewer@example.com', role: 'viewer', permissions: [] }
        : null,
    hasRole: (role: string, roles: string[]) => roles.includes(role),
    hasPermission: () => true,
    logAction: async () => {},
  },
}));

import { specRangeAdminRoutes } from '../../routes/spec-range-admin.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = Fastify();
  await app.register(specRangeAdminRoutes, { prefix: '/api/admin/spec-ranges' });
  await app.ready();
});
afterAll(async () => app.close());
beforeEach(() => {
  h.compute.mockReset().mockResolvedValue(buildSpecRanges([], [], loadSpecRangeRules(), loadRequirementRules(), new Date('2026-01-01T00:00:00Z')));
});

const get = (t?: string) => app.inject({ method: 'GET', url: '/api/admin/spec-ranges/status', headers: t ? { authorization: `Bearer ${t}` } : {} });

describe('GET /api/admin/spec-ranges/status', () => {
  it('401 without or with a bad token, 403 for a viewer, and the store is not reached', async () => {
    expect((await get()).statusCode).toBe(401);
    expect((await get('garbage')).statusCode).toBe(401);
    expect((await get('viewer')).statusCode).toBe(403);
    expect(h.compute).not.toHaveBeenCalled();
  });
  it('200 for an admin with sample counts per metric and group, the minimum sample and the exclusion counts', async () => {
    const res = await get('admin');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json();
    expect(body.minSamples).toBe(3);
    expect(body.rulesVersion).toBe('v3');
    expect(body.excluded).toMatchObject({ lg: 0, gearOnly: 0, motorOnly: 0, lowConfidence: 0, predicted: 0 });
    expect(body.handExcluded).toMatchObject({ lg: 0, noSource: 0, valueMismatch: 0 });
    expect(body.handValueMismatches).toEqual([]);
    expect(body.handDofBelowFingers).toBe(0);
    expect(body.samples.filter((s: { metric: string }) => s.metric === 'weight')).toHaveLength(4);
    expect(body.mergedPairs).toEqual([]);
    expect(body.mergedValueConflicts).toEqual([]);
    expect(body.samples.every((s: { status: string; n: number }) => s.status === 'insufficient' && s.n === 0)).toBe(true);
  });
});
