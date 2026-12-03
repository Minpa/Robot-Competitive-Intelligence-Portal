/**
 * 정적 검사 (소스 파일을 읽어 규칙을 본다)
 *  - 새 파일에 모델 식별자 문자열·비밀값이 없다. 기본 모델은 공용 상수를 함께 쓴다 (동작 불변 리팩터).
 *  - 순수 모듈은 DB·SDK·시계·난수를 쓰지 않는다.
 *  - 출처 없는 정적 자료(CASE_INFO)나 프론트 코드를 가져오지 않고, LG 내부 테이블을 읽지 않는다.
 *  - 기사 원문(content)을 읽지 않는다. 새 수집(HTTP 호출)을 하지 않는다.
 *  - LLM 호출 파일은 공통 가드를 쓰고 예외 목록에 없다.
 *  - 라우트·스케줄러·문서 배선.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_EXTRACTION_MODEL } from '../../services/llm-default-models.js';
import { HAIKU_4_5_MODEL } from '../../services/anthropic-models.js';
import {
  DEFAULT_DEMAND_SIGNALS_CRON,
  DEMAND_BATCH_SIZE,
  DEMAND_LAST_RUN_KEY,
  DEMAND_OVERVIEW_CACHE_PREFIX,
  DEMAND_SIGNALS_TASK_LABEL,
  DEMAND_SIGNALS_TASK_NAME,
  isDemandSignalsDisabled,
  resolveDemandCron,
  resolveDemandLookbackDays,
  resolveDemandMaxPerRun,
} from '../../services/demand-signals-config.js';
import { DEMAND_BANNED_WORDS } from '../../services/demand-shared.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '../..');
const DOCS = path.resolve(here, '../../../../../docs');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf-8');
/** 주석 제거 */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const PURE = [
  'services/demand-shared.ts',
  'services/demand-form-factor.ts',
  'services/demand-signal-rules.ts',
  'services/demand-signal-grounding.ts',
  'services/demand-signal-dedupe.ts',
  'services/demand-signal-summary.ts',
  'services/demand-aggregate.ts',
  'services/demand-findings.ts',
  'services/demand-overview.ts',
  'services/demand-app-case-map.ts',
  'services/demand-signal-catchup.ts',
  'services/argos-i-export-areas-demand.ts',
];
const WITH_ENV = ['services/demand-signal-review.ts', 'services/demand-signals-config.ts'];
const IMPURE = [
  'services/demand-signal-store.ts',
  'services/demand-signal-extraction.service.ts',
  'services/demand-insight.service.ts',
  'services/demand-overview-cache.ts',
  'services/demand-signal-boot.ts',
  'routes/demand.ts',
  'db/demand-signals.ddl.ts',
];
const NEW_FILES = [...PURE, ...WITH_ENV, ...IMPURE, 'services/llm-default-models.ts', 'types/demand-signals.ts', 'types/demand-taxonomy.ts'];
const MODEL_ID_RE = /claude-[a-z0-9.-]+|gemini-[0-9a-z.-]+|gpt-[0-9a-z.-]+|\bopus[- ]?\d|\bhaiku[- ]?\d|\bsonnet[- ]?\d/i;

describe('no model identifiers or secrets in the new files', () => {
  it.each([...NEW_FILES, '../drizzle/0033_add_robot_demand_signals.sql'])('%s', (f) => {
    const src = read(f);
    expect(src).not.toMatch(MODEL_ID_RE);
    expect(src).not.toMatch(/sk-[A-Za-z0-9]{10,}|api[_-]?key\s*[:=]\s*['"][^'"]+['"]|Bearer\s+[A-Za-z0-9_-]{20,}/i);
  });

  it('docs/demand-signals.md has no model identifiers or secrets and lists the six environment variables', () => {
    const doc = fs.readFileSync(path.join(DOCS, 'demand-signals.md'), 'utf-8');
    expect(doc).not.toMatch(MODEL_ID_RE);
    expect(doc).not.toMatch(/\b[A-Fa-f0-9]{40,}\b|Bearer\s+[A-Za-z0-9_-]{20,}/);
    for (const name of ['DEMAND_SIGNAL_MODEL', 'DEMAND_SIGNAL_AUTO_ACCEPT', 'DEMAND_SIGNALS_MAX_PER_RUN', 'DEMAND_SIGNALS_LOOKBACK_DAYS', 'CRON_DEMAND_SIGNALS', 'DISABLE_DEMAND_SIGNALS', 'DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS', 'DEMAND_SIGNALS_BOOT_DELAY_MS']) {
      expect(doc, name).toMatch(new RegExp(`^\\| \`${name}\` \\|`, 'm'));
    }
    for (const heading of ['## 1. 목적', '## 2. 분류 체계', '## 4. 추출 파이프라인', '## 5. 집계', '## 6. API', '## 8. 환경변수', '## 9. 한계']) expect(doc).toContain(heading);
    for (const code of ['auto_accept_off', 'unmatched_vendor', 'abbreviated_vendor', 'ungrounded_robot', 'ungrounded_units', 'type_not_corroborated', 'weak_source', 'input_flagged']) expect(doc, code).toContain(`\`${code}\``);
    expect(doc).toContain('수집 자료가 휴머노이드 중심이다');
    expect(doc).toContain('대수는 공개분만이다');
  });

  it('the default extraction model is a shared constant: spec enrichment and demand extraction import it instead of repeating the string', () => {
    expect(DEFAULT_EXTRACTION_MODEL).toBe(HAIKU_4_5_MODEL);
    const shared = code(read('services/llm-default-models.ts'));
    expect(shared).not.toMatch(/=\s*['"`]/); // 문자열 리터럴 대입 없음
    expect(shared).toContain("from './anthropic-models.js'");
    for (const f of ['services/spec-enrichment.service.ts', 'services/demand-signal-extraction.service.ts']) {
      const src = code(read(f));
      expect(src, f).toContain("import { DEFAULT_EXTRACTION_MODEL } from './llm-default-models.js'");
      expect(src, f).not.toMatch(MODEL_ID_RE);
    }
    expect(code(read('services/spec-enrichment.service.ts'))).toContain('const MODEL = process.env.SPEC_ENRICH_MODEL || DEFAULT_EXTRACTION_MODEL;');
    expect(code(read('services/demand-signal-extraction.service.ts'))).toContain('const MODEL = process.env.DEMAND_SIGNAL_MODEL || DEFAULT_EXTRACTION_MODEL;');
  });
});

describe('pure modules stay pure', () => {
  it.each(PURE)('%s has no DB / SDK / network import and reads neither the clock nor random numbers nor the environment', (f) => {
    const src = code(read(f));
    const runtimeImports = [...src.matchAll(/^import\s+(?!type\b)[^;]*from\s+'([^']+)'/gm)].map((m) => m[1]!);
    for (const i of runtimeImports) {
      expect(i, `${f} imports ${i}`).not.toMatch(/\/db\/|drizzle|@anthropic-ai|openai|@google|\.service\.js$|demand-signal-store|view-cache|node:fs|node:http/);
    }
    expect(src).not.toMatch(/Date\.now\(|new Date\(\s*\)|Math\.random\(|process\.env|fetch\(|axios/);
  });

  it.each(WITH_ENV)('%s only reads the environment through a parameter with a default (no DB, no SDK, no clock)', (f) => {
    const src = code(read(f));
    expect(src).not.toMatch(/from '\.\.\/db|drizzle|@anthropic-ai|Date\.now\(|new Date\(\s*\)|Math\.random\(|fetch\(/);
    for (const m of src.matchAll(/process\.env/g)) {
      const line = src.slice(src.lastIndexOf('\n', m.index!) + 1, src.indexOf('\n', m.index!));
      expect(line, line).toMatch(/env: [A-Za-z<>, |]+ = process\.env\)/);
    }
  });
});

describe('constraints', () => {
  it.each(NEW_FILES)('%s does not import the static entry-matrix cases, frontend code, or LG-internal tables', (f) => {
    const src = code(read(f));
    expect(src).not.toMatch(/CASE_INFO|entry-matrix/);
    expect(src).not.toMatch(/from\s+'[^']*frontend/);
    expect(src).not.toMatch(/humanoid_models|humanoidModels|cell_ee_requirements|coverage_field_events|war-room|warRoom|cloid/i);
  });

  it('the store never reads article bodies and no demand file makes outbound HTTP calls (no new crawling)', () => {
    const store = code(read('services/demand-signal-store.ts'));
    expect(store).not.toMatch(/articles\.content\b/);
    expect(store).not.toMatch(/\bcontent\b/);
    for (const f of [...IMPURE, ...WITH_ENV, ...PURE]) expect(code(read(f)), f).not.toMatch(/\bfetch\(|axios|node:https?|rss-parser|puppeteer|playwright/);
  });

  it('only the extraction service calls an LLM, it uses the common guard, and it is not on the guard exception list', () => {
    const callers = [...IMPURE, ...WITH_ENV, ...PURE].filter((f) => /\bmessages\.create\s*\(|generateContent\s*\(|chat\.completions\.create\s*\(/.test(code(read(f))));
    expect(callers).toEqual(['services/demand-signal-extraction.service.ts']);
    const src = code(read('services/demand-signal-extraction.service.ts'));
    for (const fn of ['composeSystemPrompt(', 'sanitizeExternalText(', 'buildUserMessage(', 'fitItemsToBudget(', "parseJsonStrict(", 'sanitizeObject(', 'recordInputGuard(', 'createRejectCollector(', 'recordOutputReject(', 'aiUsageService']) {
      expect(src, fn).toContain(fn);
    }
    expect(src).toContain("from './llm-input-guard.js'");
    expect(src).toContain("from './llm-output-guard.js'");
    expect(src).not.toMatch(/\$\{[^}]*process\.env/);
    const guardTest = fs.readFileSync(path.join(here, 'llm-guard-static.unit.test.ts'), 'utf-8');
    expect(guardTest).not.toContain('demand-signal');
  });

  it('user-facing strings in the demand sources contain no banned wording', () => {
    for (const f of ['services/demand-signal-summary.ts', 'services/demand-findings.ts', 'services/demand-aggregate.ts', 'services/argos-i-export-areas-demand.ts']) {
      const strings = [...code(read(f)).matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)].map((m) => m[2]!).filter((s) => /[가-힣]/.test(s));
      expect(strings.length, f).toBeGreaterThan(0);
      for (const s of strings) for (const w of DEMAND_BANNED_WORDS) expect(s, `${f}: ${s}`).not.toContain(w);
    }
  });
});

describe('wiring', () => {
  it('routes/index.ts registers the read and admin plugins', () => {
    const src = read('routes/index.ts');
    expect(src).toContain("fastify.register(demandRoutes, { prefix: '/api/demand' })");
    expect(src).toContain("fastify.register(demandSignalsAdminRoutes, { prefix: '/api/admin/demand-signals' })");
  });

  it('every admin route has the adminOnly preHandler and every read route requires a login', () => {
    const src = code(read('routes/demand.ts'));
    expect(src).toContain("const adminOnly = [authMiddleware, requireRole('admin')];");
    const admin = src.slice(src.indexOf('export async function demandSignalsAdminRoutes'));
    const adminRoutes = [...admin.matchAll(/fastify\.(get|post|patch|put|delete)(?:<[^>]*>+)?\(([^)]*?)\{ preHandler: (\w+) \}/g)];
    expect(adminRoutes.length).toBe(6); // status, list, run, create, patch, approve/reject (루프 1개)
    for (const m of adminRoutes) expect(m[3]).toBe('adminOnly');
    expect((admin.match(/fastify\.(get|post|patch|put|delete)/g) ?? []).length).toBe(6);
    const read_ = src.slice(src.indexOf('export async function demandRoutes'), src.indexOf('export async function demandSignalsAdminRoutes'));
    expect((read_.match(/\{ preHandler: authMiddleware \}/g) ?? []).length).toBe(3); // overview, report, signals
    expect((read_.match(/fastify\.(get|post|patch|put|delete)/g) ?? []).length).toBe(3);
  });

  it('scheduler registers the demand-signals task (11 tasks) with the kill switch handled by the task entry point', () => {
    const src = read('services/scheduler.service.ts');
    expect(src).toContain('this.registerTask(DEMAND_SIGNALS_TASK_NAME, DEMAND_SIGNALS_TASK_LABEL, SCHEDULE_DEMAND_SIGNALS');
    expect(src).toContain('case DEMAND_SIGNALS_TASK_NAME: await runDemandSignalsTask(); break;');
    expect(src).toContain('Initialized with 11 tasks');
    expect(code(read('services/demand-signal-extraction.service.ts'))).toMatch(/export async function runDemandSignalsTask\(\)[^\n]*\{\n\s*if \(isDemandSignalsDisabled\(\)\)/);
  });

  it('config: task name, label, cron default and overrides, kill switch, limits', () => {
    expect(DEMAND_SIGNALS_TASK_NAME).toBe('demand-signals');
    expect(DEMAND_SIGNALS_TASK_LABEL).toBe('수요 사례 추출');
    expect(DEFAULT_DEMAND_SIGNALS_CRON).toBe('50 5 * * *');
    expect(DEMAND_LAST_RUN_KEY).toBe('demand-signals:last');
    expect(DEMAND_OVERVIEW_CACHE_PREFIX).toBe('demand-overview:');
    expect(DEMAND_BATCH_SIZE).toBe(12);
    expect(resolveDemandCron({})).toBe('50 5 * * *');
    expect(resolveDemandCron({ CRON_DEMAND_SIGNALS: ' 0 6 * * * ' })).toBe('0 6 * * *');
    expect(resolveDemandCron({ CRON_DEMAND_SIGNALS: '  ' })).toBe('50 5 * * *');
    expect(isDemandSignalsDisabled({})).toBe(false);
    expect(isDemandSignalsDisabled({ DISABLE_DEMAND_SIGNALS: 'true' })).toBe(true);
    expect(isDemandSignalsDisabled({ DISABLE_DEMAND_SIGNALS: ' TRUE ' })).toBe(true);
    expect(isDemandSignalsDisabled({ DISABLE_DEMAND_SIGNALS: '1' })).toBe(false);
    expect(resolveDemandMaxPerRun({})).toBe(300);
    expect(resolveDemandMaxPerRun({ DEMAND_SIGNALS_MAX_PER_RUN: '50' })).toBe(50);
    expect(resolveDemandMaxPerRun({ DEMAND_SIGNALS_MAX_PER_RUN: '0' })).toBe(1);
    expect(resolveDemandMaxPerRun({ DEMAND_SIGNALS_MAX_PER_RUN: '99999' })).toBe(1000);
    expect(resolveDemandMaxPerRun({ DEMAND_SIGNALS_MAX_PER_RUN: 'abc' })).toBe(300);
    expect(resolveDemandLookbackDays({})).toBe(365);
    expect(resolveDemandLookbackDays({ DEMAND_SIGNALS_LOOKBACK_DAYS: '30' })).toBe(30);
    expect(resolveDemandLookbackDays({ DEMAND_SIGNALS_LOOKBACK_DAYS: '-3' })).toBe(1);
  });

  it('the pending-article query filters by source, the processed mark, the look-back window and the pre-filter on four text fields', () => {
    const store = code(read('services/demand-signal-store.ts'));
    expect(store).toContain("NOT IN ('arxiv','github','sec_edgar','patent')");
    expect(store).toContain("->>'demandChecked') IS NULL");
    expect(store).toContain('COALESCE(${articles.publishedAt}, ${articles.collectedAt}) >= NOW() - make_interval(days => ${lookbackDays}::int)');
    for (const field of ['${articles.title} ~* ${re}', "COALESCE(${articles.summary}, '') ~* ${re}", "->>'description', '') ~* ${re}", "#>>'{geminiAnalysis,summaryKo}', '') ~* ${re}"]) expect(store, field).toContain(field);
    expect(store).toContain("jsonb_build_object('demandChecked', ${iso}::text)");
  });
});
