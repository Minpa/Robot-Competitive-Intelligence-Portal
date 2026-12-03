/**
 * 수요 분석 문장 관리자 라우트 (/api/admin/demand-analysis) — 전부 adminOnly.
 *
 *   GET    /status            상태 (켜짐, 키, 검토 후 발행 여부, 규칙 버전, 활성 초안·발행본, 마지막 실행, 공개 사양 보유 현황)
 *   GET    /drafts?months=12  최근 10건
 *   GET    /rules             요구 수준 규칙 요약 (읽기 전용)
 *   GET    /:id               초안 상세 (항목, 이력)
 *   PATCH  /:id/edits         { rev, edits: { path: string|null } } — 낙관적 잠금
 *   POST   /:id/publish       { rev }
 *   POST   /:id/unpublish
 *   POST   /generate          { force?, discardEdits? } — 202 시작 | 200 건너뜀 | 409 이미 실행 중
 *
 * 공통 오류 형식은 `{ error: '<code>' }`. 문자열 입력은 제어문자를 지우고 길이를 제한한다.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { authMiddleware, requireRole } from './auth.js';
import { cleanInput, parseMonths } from './demand.js';
import { demandAnalysisService } from '../services/demand-analysis.service.js';
import { loadRequirementRules } from '../services/demand-requirement-rules.js';

const adminOnly = [authMiddleware, requireRole('admin')];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EDIT_TEXT_MAX = 600;
const EDIT_PATH_RE = /^(?:tech\.\d{1,2}\.(?:text|why)|interp\.(?:quarter|industry))$/;

const EditsBodySchema = z
  .object({
    rev: z.number().int().min(0).max(1_000_000),
    edits: z.record(z.string().max(40), z.union([z.string().max(EDIT_TEXT_MAX * 2), z.null()])).refine((o) => Object.keys(o).length > 0 && Object.keys(o).length <= 10, { message: 'edits_size' }),
  })
  .strict();
const RevBodySchema = z.object({ rev: z.number().int().min(0).max(1_000_000) }).strict();
const GenerateBodySchema = z.object({ force: z.boolean().optional(), discardEdits: z.boolean().optional() }).strict();

/** 이력에 남기는 검토자 식별자 (이메일 또는 사용자 id — 비밀값 아님) */
function actorOf(request: FastifyRequest): string | null {
  const id = request.user?.email || request.user?.userId || null;
  return id ? String(id).slice(0, 100) : null;
}

export async function demandAnalysisAdminRoutes(fastify: FastifyInstance) {
  fastify.get('/status', { preHandler: adminOnly }, async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return demandAnalysisService.getStatus();
  });

  fastify.get<{ Querystring: Record<string, unknown> }>('/drafts', { preHandler: adminOnly }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const months = parseMonths(request.query?.months);
    if (months === null) return reply.status(400).send({ error: 'invalid_months' });
    return { items: await demandAnalysisService.listDrafts(months) };
  });

  fastify.get('/rules', { preHandler: adminOnly }, async () => {
    const rules = loadRequirementRules();
    return { version: rules.version, label: rules.label, sheets: rules.sheets.map((s) => ({ id: s.id, useLabel: s.useLabel, joint: s.joint, conditionCount: s.conditions.length })) };
  });

  fastify.post('/generate', { preHandler: adminOnly }, async (request, reply) => {
    const parsed = GenerateBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_body' });
    try {
      const r = await demandAnalysisService.startGenerate(parsed.data);
      if ('error' in r) return reply.status(409).send({ error: r.error });
      if (r.started) return reply.status(202).send({ started: true });
      return reply.status(200).send({ started: false, skipped: r.skipped });
    } catch (err) {
      request.log.error({ msg: (err as Error)?.name ?? 'error' }, 'demand analysis generate failed');
      return reply.status(500).send({ error: 'internal_error' });
    }
  });

  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: adminOnly }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!UUID_RE.test(request.params.id)) return reply.status(400).send({ error: 'invalid_id' });
    const detail = await demandAnalysisService.getDetail(request.params.id);
    if (!detail) return reply.status(404).send({ error: 'not_found' });
    return detail;
  });

  fastify.patch<{ Params: { id: string } }>('/:id/edits', { preHandler: adminOnly }, async (request, reply) => {
    if (!UUID_RE.test(request.params.id)) return reply.status(400).send({ error: 'invalid_id' });
    const parsed = EditsBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_body' });
    const edits: Record<string, string | null> = {};
    for (const [path, value] of Object.entries(parsed.data.edits)) {
      if (!EDIT_PATH_RE.test(path)) return reply.status(400).send({ error: 'invalid_edit', code: 'unknown_path', path });
      // 빈 문자열은 그 항목을 숨기는 뜻이므로 그대로 둔다. 그 밖의 문자열은 제어문자를 지우고 길이를 제한한다
      edits[path] = value === null ? null : value.trim() === '' ? '' : (cleanInput(value, EDIT_TEXT_MAX) ?? '');
    }
    const r = await demandAnalysisService.saveEdits({ id: request.params.id, rev: parsed.data.rev, edits, by: actorOf(request) });
    if (r.ok) return { rev: r.rev, editedAt: r.editedAt, warnings: r.warnings };
    if (r.error === 'not_found') return reply.status(404).send({ error: 'not_found' });
    if (r.error === 'rev_conflict') return reply.status(409).send({ error: 'rev_conflict' });
    if (r.error === 'not_draft') return reply.status(409).send({ error: 'not_draft' });
    return reply.status(400).send({ error: 'invalid_edit', code: r.code, path: r.path });
  });

  fastify.post<{ Params: { id: string } }>('/:id/publish', { preHandler: adminOnly }, async (request, reply) => {
    if (!UUID_RE.test(request.params.id)) return reply.status(400).send({ error: 'invalid_id' });
    const parsed = RevBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_body' });
    const r = await demandAnalysisService.publish({ id: request.params.id, rev: parsed.data.rev, by: actorOf(request) });
    if (r.ok) return { publishState: r.publishState, publishedAt: r.publishedAt };
    if (r.error === 'not_found') return reply.status(404).send({ error: 'not_found' });
    if (r.error === 'guard_failed') return reply.status(422).send({ error: 'guard_failed', violations: r.violations ?? [] });
    return reply.status(409).send({ error: r.error });
  });

  fastify.post<{ Params: { id: string } }>('/:id/unpublish', { preHandler: adminOnly }, async (request, reply) => {
    if (!UUID_RE.test(request.params.id)) return reply.status(400).send({ error: 'invalid_id' });
    const r = await demandAnalysisService.unpublish({ id: request.params.id, by: actorOf(request) });
    if (r.ok) return { publishState: r.publishState };
    if (r.error === 'not_found') return reply.status(404).send({ error: 'not_found' });
    return reply.status(409).send({ error: r.error });
  });
}
