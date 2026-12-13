/**
 * 공개 사양 범위 관리자 점검 라우트 (/api/admin/spec-ranges) — adminOnly.
 *
 *   GET /status  지표 × 묶음별 표본 수, 최소 표본, 규칙 단계별 제외 건수, 손가락 수보다 자유도가 작은 핸드 행 수
 *
 * 캐시를 거치지 않고 DB 를 읽어 새로 계산한다 (읽기 전용).
 */

import type { FastifyInstance } from 'fastify';
import { authMiddleware, requireRole } from './auth.js';
import { loadRequirementRules } from '../services/demand-requirement-rules.js';
import { specRangeStore, toAdminStatus } from '../services/spec-range.store.js';

const adminOnly = [authMiddleware, requireRole('admin')];

export async function specRangeAdminRoutes(fastify: FastifyInstance) {
  fastify.get('/status', { preHandler: adminOnly }, async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const build = await specRangeStore.compute();
    return toAdminStatus(build, loadRequirementRules().cohort.minSamples);
  });
}
