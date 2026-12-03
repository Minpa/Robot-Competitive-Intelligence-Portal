/**
 * 폼팩터별 수요 라우트.
 *
 *  - demandRoutes             (/api/demand)                : 조회 3개 — 로그인(Bearer) 필요, 역할 무관
 *      GET /overview?months=6|12|24                          기간 집계 + 눈에 띄는 흐름
 *      GET /report?months=6|12|24                            리포트 전체 (머리, 숫자, 요약, 제안, 구역, 방법)
 *      GET /signals?formFactor&industry&task&signalType&region&months&q&ids&page&limit
 *                  + quarter&vendor&isNew&unitsDisclosed (분류 값은 쉼표로 여러 개)
 *  - demandSignalsAdminRoutes (/api/admin/demand-signals)  : 상태·목록·실행·수동 등록·수정·승인·반려 — adminOnly
 *
 * 조회 API 는 공개 대상(review_state 가 auto_accepted 또는 approved)만 돌려준다.
 * 공통 오류 형식은 `{ error: '<code>' }`. 문자열 입력은 제어문자를 지우고 길이를 제한하며, URL 은 https 공개 주소만 받는다.
 */

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { authMiddleware, requireRole } from './auth.js';
import {
  EVIDENCE_GRADE_IDS,
  FORM_FACTOR_IDS,
  INDUSTRY_IDS,
  REGION_IDS,
  SIGNAL_TYPE_IDS,
  TASK_IDS,
  UNITS_KIND_IDS,
} from '../types/demand-taxonomy.js';
import { DEMAND_MONTHS, DEMAND_REVIEW_STATES, type DemandMonths, type DemandReviewState } from '../types/demand-signals.js';
import { demandInsightService, type DemandManualInput, type DemandMutationResult, type DemandPatchInput, type DemandSignalsQuery } from '../services/demand-insight.service.js';
import { parseFilterQuery } from '../services/demand-filter.js';
import { startDemandSignalsRun } from '../services/demand-signal-extraction.service.js';
import { DEMAND_MAX_PER_RUN_LIMIT } from '../services/demand-signals-config.js';
import { stripInvisible } from '../services/llm-input-guard.js';
import { safeHttpsUrl } from '../services/llm-output-guard.js';

const adminOnly = [authMiddleware, requireRole('admin')];

export const DEMAND_SIGNALS_DEFAULT_LIMIT = 30;
export const DEMAND_SIGNALS_MAX_LIMIT = 100;
export const DEMAND_SIGNALS_MAX_IDS = 20;
const NAME_MAX = 255;
const TITLE_MAX = 500;
const URL_MAX = 1000;
const QUERY_MAX = 100;
const VENDOR_MAX = 100;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── 입력 정리 ─────────────────────────────────────────────────────

/** 제어문자·보이지 않는 문자 제거 → 공백 정리 → 길이 제한. 비면 null */
export function cleanInput(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const t = stripInvisible(value).replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return Array.from(t).slice(0, max).join('');
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'string' || typeof raw === 'number' ? Math.trunc(Number(raw)) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const oneOf = <T extends string>(raw: unknown, allowed: readonly T[]): T | undefined | 'invalid' => {
  if (raw === undefined || raw === '') return undefined;
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : 'invalid';
};

export function parseMonths(raw: unknown): DemandMonths | null {
  if (raw === undefined || raw === '') return 12;
  const n = Number(raw);
  return (DEMAND_MONTHS as readonly number[]).includes(n) && String(raw).trim() === String(n) ? (n as DemandMonths) : null;
}

type RawQuery = Record<string, unknown>;

/** GET /signals 쿼리 → 서비스 입력. 잘못된 값이 있으면 null */
export function parseSignalsQuery(q: RawQuery): DemandSignalsQuery | null {
  let months: DemandSignalsQuery['months'];
  if (q.months === 'all') months = 'all';
  else {
    const m = parseMonths(q.months);
    if (m === null) return null;
    months = m;
  }
  let ids: string[] | undefined;
  if (q.ids !== undefined && q.ids !== '') {
    if (typeof q.ids !== 'string') return null;
    ids = [...new Set(q.ids.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))];
    if (ids.length === 0 || ids.length > DEMAND_SIGNALS_MAX_IDS || ids.some((id) => !UUID_RE.test(id))) return null;
  }
  if (q.q !== undefined && typeof q.q !== 'string') return null;
  if (q.vendor !== undefined && typeof q.vendor !== 'string') return null;
  const vendor = cleanInput(q.vendor, VENDOR_MAX);
  // 분류 값은 쉼표로 여러 개를 줄 수 있다 (같은 키 안은 OR, 키끼리는 AND). 잘못된 값이 하나라도 있으면 거절한다
  const parsed = parseFilterQuery(q, vendor, ids);
  if (!parsed) return null;
  const f = parsed.filter;
  const single = <T extends string>(v: readonly T[] | undefined): T | undefined => (v && v.length === 1 ? v[0] : undefined);
  return {
    formFactor: single(f.formFactor),
    industry: single(f.industry),
    task: single(f.task),
    signalType: single(f.signalType),
    region: single(f.region),
    months,
    q: cleanInput(q.q, QUERY_MAX) ?? undefined,
    ids,
    // 새 조건(다중 값, 분기, 공급사, 신규, 대수 공개)이 있을 때만 메모리 경로용 필드를 싣는다
    ...(parsed.needsMemoryPath ? { filter: f, memory: true } : {}),
    page: clampInt(q.page, 1, 1, 100_000),
    limit: clampInt(q.limit, DEMAND_SIGNALS_DEFAULT_LIMIT, 1, DEMAND_SIGNALS_MAX_LIMIT),
  };
}

// ── 관리자 본문 스키마 ────────────────────────────────────────────

const nameSchema = z.string().max(NAME_MAX * 2).nullish();
const unitsSchema = z.number().int().min(1).max(10_000_000).nullish();

const optionalFields = {
  robotName: nameSchema,
  vendorName: nameSchema,
  customerName: nameSchema,
  industry: z.enum(INDUSTRY_IDS).optional(),
  task: z.enum(TASK_IDS).optional(),
  region: z.enum(REGION_IDS).optional(),
  units: unitsSchema,
  unitsKind: z.enum(UNITS_KIND_IDS).nullish(),
  evidenceGrade: z.enum(EVIDENCE_GRADE_IDS).optional(),
};

const ManualBodySchema = z
  .object({
    signalType: z.enum(SIGNAL_TYPE_IDS),
    formFactor: z.enum(FORM_FACTOR_IDS),
    sourceUrl: z.string().min(1).max(URL_MAX),
    sourceTitle: z.string().min(1).max(TITLE_MAX * 2),
    eventDate: z.string().regex(YMD_RE),
    ...optionalFields,
  })
  .strict();

const PatchBodySchema = z
  .object({
    signalType: z.enum(SIGNAL_TYPE_IDS).optional(),
    formFactor: z.enum(FORM_FACTOR_IDS).optional(),
    sourceUrl: z.string().min(1).max(URL_MAX).optional(),
    sourceTitle: z.string().min(1).max(TITLE_MAX * 2).optional(),
    eventDate: z.string().regex(YMD_RE).optional(),
    ...optionalFields,
  })
  .strict()
  .refine((o) => Object.keys(o).length > 0, { message: 'empty_patch' });

const RunBodySchema = z.object({ limit: z.number().int().min(1).max(DEMAND_MAX_PER_RUN_LIMIT).optional() }).strict();

type ParsedBody = z.infer<typeof ManualBodySchema> | z.infer<typeof PatchBodySchema>;

/** 스키마를 통과한 본문의 문자열을 정리한다. 주소·제목이 쓸 수 없는 값이면 오류 코드를 돌려준다 */
function normalizeBody(body: ParsedBody): { value: DemandPatchInput } | { error: string } {
  const out: DemandPatchInput = {};
  if (body.signalType !== undefined) out.signalType = body.signalType;
  if (body.formFactor !== undefined) out.formFactor = body.formFactor;
  if (body.industry !== undefined) out.industry = body.industry;
  if (body.task !== undefined) out.task = body.task;
  if (body.region !== undefined) out.region = body.region;
  if (body.evidenceGrade !== undefined) out.evidenceGrade = body.evidenceGrade;
  if (body.eventDate !== undefined) out.eventDate = body.eventDate;
  if (body.units !== undefined) out.units = body.units;
  if (body.unitsKind !== undefined) out.unitsKind = body.unitsKind;
  for (const key of ['robotName', 'vendorName', 'customerName'] as const) {
    if (body[key] !== undefined) out[key] = cleanInput(body[key], NAME_MAX);
  }
  if (body.sourceUrl !== undefined) {
    const url = safeHttpsUrl(stripInvisible(body.sourceUrl).trim());
    if (!url || url.length > URL_MAX) return { error: 'invalid_source_url' };
    out.sourceUrl = url;
  }
  if (body.sourceTitle !== undefined) {
    const title = cleanInput(body.sourceTitle, TITLE_MAX);
    if (!title) return { error: 'invalid_source_title' };
    out.sourceTitle = title;
  }
  return { value: out };
}

/** 이력에 남기는 검토자 식별자 (이메일 또는 사용자 id — 비밀값 아님) */
function actorOf(request: FastifyRequest): string | null {
  const id = request.user?.email || request.user?.userId || null;
  return id ? String(id).slice(0, 255) : null;
}

function sendMutation(reply: FastifyReply, result: DemandMutationResult, okStatus = 200) {
  if (result.ok) return reply.status(okStatus).send(result.item);
  if (result.error === 'not_found') return reply.status(404).send({ error: 'not_found' });
  if (result.error === 'duplicate') return reply.status(409).send({ error: 'duplicate' });
  return reply.status(400).send({ error: result.error });
}

// ── 조회 (로그인 사용자) ──────────────────────────────────────────

export async function demandRoutes(fastify: FastifyInstance) {
  fastify.get<{ Querystring: RawQuery }>('/overview', { preHandler: authMiddleware }, async (request, reply) => {
    const months = parseMonths(request.query?.months);
    if (months === null) return reply.status(400).send({ error: 'invalid_months' });
    try {
      return await demandInsightService.getOverview(months);
    } catch (err) {
      request.log.error({ msg: (err as Error)?.name ?? 'error' }, 'demand overview failed');
      return reply.status(500).send({ error: 'internal_error' });
    }
  });

  fastify.get<{ Querystring: RawQuery }>('/report', { preHandler: authMiddleware }, async (request, reply) => {
    const months = parseMonths(request.query?.months);
    if (months === null) return reply.status(400).send({ error: 'invalid_months' });
    try {
      return await demandInsightService.getReport(months);
    } catch (err) {
      request.log.error({ msg: (err as Error)?.name ?? 'error' }, 'demand report failed');
      return reply.status(500).send({ error: 'internal_error' });
    }
  });

  fastify.get<{ Querystring: RawQuery }>('/signals', { preHandler: authMiddleware }, async (request, reply) => {
    const query = parseSignalsQuery(request.query ?? {});
    if (!query) return reply.status(400).send({ error: 'invalid_query' });
    try {
      return await demandInsightService.listSignals(query);
    } catch (err) {
      request.log.error({ msg: (err as Error)?.name ?? 'error' }, 'demand signals failed');
      return reply.status(500).send({ error: 'internal_error' });
    }
  });
}

// ── 관리자 ────────────────────────────────────────────────────────

export async function demandSignalsAdminRoutes(fastify: FastifyInstance) {
  fastify.get('/status', { preHandler: adminOnly }, async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return demandInsightService.getAdminStatus();
  });

  fastify.get<{ Querystring: RawQuery }>('/', { preHandler: adminOnly }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const raw = request.query?.state;
    const state = raw === undefined || raw === '' ? 'pending' : raw === 'all' ? 'all' : oneOf(raw, DEMAND_REVIEW_STATES);
    if (state === 'invalid' || state === undefined) return reply.status(400).send({ error: 'invalid_state' });
    return demandInsightService.listAdmin({
      state: state as DemandReviewState | 'all',
      page: clampInt(request.query?.page, 1, 1, 100_000),
      limit: clampInt(request.query?.limit, DEMAND_SIGNALS_DEFAULT_LIMIT, 1, DEMAND_SIGNALS_MAX_LIMIT),
    });
  });

  // 긴 작업이므로 시작만 하고 바로 응답한다. 결과는 GET /status 의 lastRun 으로 본다
  // (킬 스위치가 켜져 있으면 자료는 처리하지 않고 lastRun 에 skipped=disabled 만 남는다)
  fastify.post('/run', { preHandler: adminOnly }, async (request, reply) => {
    const parsed = RunBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_body' });
    const result = startDemandSignalsRun(parsed.data.limit);
    if (result.started) return reply.status(202).send({ started: true });
    return reply.status(409).send({ error: result.reason });
  });

  fastify.post('/', { preHandler: adminOnly }, async (request, reply) => {
    const parsed = ManualBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_body' });
    const normalized = normalizeBody(parsed.data);
    if ('error' in normalized) return reply.status(400).send({ error: normalized.error });
    const input = normalized.value as DemandManualInput;
    if (!input.vendorName && !input.robotName) return reply.status(400).send({ error: 'name_required' });
    return sendMutation(reply, await demandInsightService.createManual(input, actorOf(request)), 201);
  });

  fastify.patch<{ Params: { id: string } }>('/:id', { preHandler: adminOnly }, async (request, reply) => {
    if (!UUID_RE.test(request.params.id)) return reply.status(400).send({ error: 'invalid_id' });
    const parsed = PatchBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_body' });
    const normalized = normalizeBody(parsed.data);
    if ('error' in normalized) return reply.status(400).send({ error: normalized.error });
    return sendMutation(reply, await demandInsightService.patch(request.params.id, normalized.value));
  });

  for (const [path, decision] of [['approve', 'approved'], ['reject', 'rejected']] as const) {
    fastify.post<{ Params: { id: string } }>(`/:id/${path}`, { preHandler: adminOnly }, async (request, reply) => {
      if (!UUID_RE.test(request.params.id)) return reply.status(400).send({ error: 'invalid_id' });
      return sendMutation(reply, await demandInsightService.review(request.params.id, decision, actorOf(request)));
    });
  }
}
