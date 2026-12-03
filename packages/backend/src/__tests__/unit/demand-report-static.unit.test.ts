/**
 * 정적 검사 (소스 파일을 읽어 규칙을 본다) — 수요 리포트 새 파일
 *  - 모델 식별자와 비밀값이 없다. 모델은 DEFAULT_EXTRACTION_MODEL 과 환경변수로만 정한다.
 *  - 순수 모듈은 DB, SDK, 시계, 난수, 환경변수를 쓰지 않는다. 표현식 계산에 동적 코드 실행이 없다.
 *  - LLM 호출 파일은 demand-analysis.service.ts 하나이고, 공통 가드를 쓰며 예외 목록에 없다.
 *  - LG 관련 기존 자료를 읽지 않고, 주간 브리프 파일을 고치지 않고 순수 함수만 가져온다. 새 크롤링이 없다.
 *  - 사용자에게 보이는 문구에 금칙어가 없다. 배선(라우트, 스케줄러, 환경변수, 문서).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_EXTRACTION_MODEL } from '../../services/llm-default-models.js';
import { HAIKU_4_5_MODEL } from '../../services/anthropic-models.js';
import { DEMAND_BANNED_WORDS } from '../../services/demand-shared.js';
import {
  DEFAULT_DEMAND_ANALYSIS_CRON, DEMAND_ANALYSIS_LAST_RUN_KEY, DEMAND_ANALYSIS_TASK_LABEL, DEMAND_ANALYSIS_TASK_NAME, isAnalysisReviewRequired, isDemandAnalysisDisabled,
  resolveAnalysisMaxAgeDays, resolveAnalysisMaxRunsPerDay, resolveAnalysisModel, resolveAnalysisMonths, resolveDemandAnalysisCron,
} from '../../services/demand-analysis-config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '../..');
const DOCS = path.resolve(here, '../../../../../docs');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf-8');
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const PURE = [
  'services/demand-expression.ts', 'services/demand-requirement.ts', 'services/demand-filter.ts', 'services/demand-evidence.ts', 'services/demand-report-defs.ts',
  'services/demand-report-text.ts', 'services/demand-report-build.ts', 'services/demand-stance.ts', 'services/demand-spec-facts.ts',
  'services/demand-analysis-facts.ts', 'services/demand-analysis-guard.ts', 'services/demand-analysis-edit.ts', 'services/demand-analysis-types.ts',
];
const WITH_ENV = ['services/demand-analysis-config.ts'];
const IMPURE = ['services/demand-spec-facts.store.ts', 'services/demand-analysis-store.ts', 'services/demand-analysis.service.ts', 'routes/demand-analysis-admin.ts', 'db/demand-analysis.ddl.ts', 'services/demand-requirement-rules.ts'];
const TYPES = ['types/demand-report.ts'];
const ALL = [...PURE, ...WITH_ENV, ...IMPURE, ...TYPES];
const MODEL_ID_RE = /claude-[a-z0-9.-]+|gemini-[0-9a-z.-]+|gpt-[0-9a-z.-]+|\bopus[- ]?\d|\bhaiku[- ]?\d|\bsonnet[- ]?\d/i;

describe('no model identifiers or secrets in the new files', () => {
  it.each([...ALL, '../drizzle/0034_add_robot_demand_analyses.sql', 'db/seed-data/demand/requirement-rules.v1.json'])('%s', (f) => {
    const src = read(f);
    expect(src).not.toMatch(MODEL_ID_RE);
    expect(src).not.toMatch(/sk-[A-Za-z0-9]{10,}|api[_-]?key\s*[:=]\s*['"][^'"]+['"]|Bearer\s+[A-Za-z0-9_-]{20,}/i);
  });
  it('the model comes only from the shared default and the environment', () => {
    expect(code(read('services/demand-analysis-config.ts'))).toContain("import { DEFAULT_EXTRACTION_MODEL } from './llm-default-models.js'");
    expect(code(read('services/demand-analysis-config.ts'))).toContain('env.DEMAND_ANALYSIS_MODEL?.trim() || DEFAULT_EXTRACTION_MODEL');
    expect(DEFAULT_EXTRACTION_MODEL).toBe(HAIKU_4_5_MODEL);
    expect(resolveAnalysisModel({})).toBe(DEFAULT_EXTRACTION_MODEL);
    expect(resolveAnalysisModel({ DEMAND_ANALYSIS_MODEL: ' custom ' })).toBe('custom');
    expect(code(read('services/demand-analysis.service.ts'))).toContain('resolveAnalysisModel(this.env)');
  });
});

describe('pure modules stay pure', () => {
  it.each(PURE)('%s has no DB, SDK or network import and reads neither the clock nor random numbers nor the environment', (f) => {
    const src = code(read(f));
    const runtimeImports = [...src.matchAll(/^import\s+(?!type\b)[^;]*from\s+'([^']+)'/gm)].map((m) => m[1]!);
    for (const i of runtimeImports) expect(i, `${f} imports ${i}`).not.toMatch(/\/db\/|drizzle|@anthropic-ai|openai|@google|\.service\.js$|\.store\.js$|-store\.js$|view-cache|node:fs|node:http/);
    expect(src).not.toMatch(/Date\.now\(|new Date\(\s*\)|Math\.random\(|process\.env|fetch\(|axios/);
  });
  it.each(WITH_ENV)('%s reads the environment only through a parameter with a default', (f) => {
    const src = code(read(f));
    expect(src).not.toMatch(/from '\.\.\/db|drizzle|@anthropic-ai|Date\.now\(|new Date\(\s*\)|Math\.random\(|fetch\(/);
    for (const m of src.matchAll(/process\.env/g)) {
      const line = src.slice(src.lastIndexOf('\n', m.index!) + 1, src.indexOf('\n', m.index!));
      expect(line, line).toMatch(/env: [A-Za-z<>, |]+ = process\.env\)/);
    }
  });
  it('no new file evaluates dynamic code', () => {
    for (const f of ALL) expect(code(read(f)), f).not.toMatch(/\beval\s*\(|new\s+Function\s*\(|\bFunction\s*\(\s*['"`]/);
  });
});

describe('constraints', () => {
  it.each(ALL)('%s does not read LG-internal tables, the static entry matrix or frontend code', (f) => {
    const src = code(read(f));
    expect(src).not.toMatch(/CASE_INFO|entry-matrix/);
    expect(src).not.toMatch(/from\s+'[^']*frontend/);
    expect(src).not.toMatch(/humanoid_models|humanoidModels|cell_ee_requirements|coverage_field_events|war-room|warRoom|\bcloid\b/i);
  });
  it('the new files make no outbound HTTP calls (no new crawling) and read no article body', () => {
    for (const f of ALL) {
      expect(code(read(f)), f).not.toMatch(/\bfetch\(|axios|node:https?|rss-parser|puppeteer|playwright/);
      expect(code(read(f)), f).not.toMatch(/articles\.content\b/);
    }
  });
  it('the weekly brief files are only imported from (pure functions), never changed in this work', () => {
    const guard = code(read('services/demand-analysis-guard.ts'));
    expect(guard).toContain("from './weekly-brief-text-guard.js'");
    for (const f of ALL) for (const m of code(read(f)).matchAll(/from\s+'\.\/(weekly-brief-[\w-]+)\.js'/g)) expect(['weekly-brief-text-guard', 'weekly-brief-compose'], `${f} imports ${m[1]}`).toContain(m[1]);
  });
  it('requirement rules exclude LG vendors and the competitor cohort uses that pattern', () => {
    const rules = JSON.parse(read('db/seed-data/demand/requirement-rules.v1.json'));
    expect(rules.cohort.excludeVendorPattern).toBe('^(LG|엘지)');
    expect(code(read('services/demand-requirement.ts'))).toContain('isExcludedVendor');
    expect(code(read('services/demand-spec-facts.ts'))).toContain('isExcludedVendor');
  });
  it('the demand files do not touch the extraction service, the findings or the weekly brief code', () => {
    for (const f of ALL) {
      const src = code(read(f));
      expect(src, f).not.toMatch(/from '\.\/demand-signal-extraction\.service\.js'/);
    }
    // 흐름 규칙 파일은 import 만 한다 (수정하지 않는다): 리포트는 새 템플릿으로 별도 문장을 만든다
    expect(code(read('services/demand-report-build.ts'))).toContain("from './demand-findings.js'");
  });
});

describe('LLM call site', () => {
  it('only demand-analysis.service.ts calls an LLM among the new files, uses the common guard, and is not on the exception list', () => {
    const callers = ALL.filter((f) => /\bmessages\.create\s*\(|generateContent\s*\(|chat\.completions\.create\s*\(/.test(code(read(f))));
    expect(callers).toEqual(['services/demand-analysis.service.ts']);
    const src = code(read('services/demand-analysis.service.ts'));
    for (const fn of ['composeSystemPrompt(', 'sanitizeExternalText(', 'buildUserMessage(', 'parseJsonStrict(', 'sanitizeObject(', 'recordInputGuard(', 'createRejectCollector(', 'recordOutputReject(', 'aiUsageService']) expect(src, fn).toContain(fn);
    expect(src).toContain("from './llm-input-guard.js'");
    expect(src).toContain("from './llm-output-guard.js'");
    const guardTest = fs.readFileSync(path.join(here, 'llm-guard-static.unit.test.ts'), 'utf-8');
    expect(guardTest).not.toContain('demand-analysis');
  });
  it('prompts and responses are never logged or stored', () => {
    const src = code(read('services/demand-analysis.service.ts'));
    for (const m of src.matchAll(/console\.(log|warn|error)\(([^;]*)\)/g)) {
      expect(m[2], m[0]).not.toMatch(/prompt|system|content|response\b|user\b|raw/i);
    }
  });
});

describe('user-facing strings contain no banned wording', () => {
  it.each(['services/demand-report-text.ts', 'services/demand-report-build.ts', 'services/demand-requirement.ts', 'services/demand-analysis-facts.ts', 'services/demand-analysis-edit.ts', 'services/demand-analysis.service.ts', 'db/seed-data/demand/requirement-rules.v1.json'])('%s', (f) => {
    const raw = f.endsWith('.json') ? read(f) : code(read(f));
    const strings = [...raw.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)].map((m) => m[2]!).filter((s) => /[가-힣]/.test(s));
    expect(strings.length, f).toBeGreaterThan(0);
    for (const s of strings) {
      for (const w of DEMAND_BANNED_WORDS) expect(s, `${f}: ${s}`).not.toContain(w);
      expect(s, `${f}: ${s}`).not.toContain('우위 확보');
    }
  });
});

describe('wiring', () => {
  it('routes/index.ts registers the admin analysis plugin with adminOnly on every route', () => {
    expect(read('routes/index.ts')).toContain("fastify.register(demandAnalysisAdminRoutes, { prefix: '/api/admin/demand-analysis' })");
    const src = code(read('routes/demand-analysis-admin.ts'));
    expect(src).toContain("const adminOnly = [authMiddleware, requireRole('admin')];");
    expect((src.match(/\{ preHandler: adminOnly \}/g) ?? []).length).toBe(8);
    expect((src.match(/\{ preHandler: (?!adminOnly)\w+ \}/g) ?? []).length).toBe(0);
    expect((src.match(/fastify\.(get|post|patch|put|delete)/g) ?? []).length).toBe(8);
  });
  it('the report route requires a login', () => {
    const src = code(read('routes/demand.ts'));
    const read_ = src.slice(src.indexOf('export async function demandRoutes'), src.indexOf('export async function demandSignalsAdminRoutes'));
    expect(read_).toMatch(/'\/report', \{ preHandler: authMiddleware \}/);
  });
  it('scheduler registers demand-analysis (11 tasks) and the manual trigger runs it', () => {
    const src = read('services/scheduler.service.ts');
    expect(src).toContain('this.registerTask(DEMAND_ANALYSIS_TASK_NAME, DEMAND_ANALYSIS_TASK_LABEL, SCHEDULE_DEMAND_ANALYSIS');
    expect(src).toContain('case DEMAND_ANALYSIS_TASK_NAME: await runDemandAnalysisTask(); break;');
    expect(src).toContain('Initialized with 11 tasks');
  });
  it('index.ts creates the table at startup, non-fatal', () => {
    expect(read('index.ts')).toMatch(/await ensureDemandAnalysisTables\(\)\.catch/);
  });
  it('config: names, defaults, clamping and the kill switch', () => {
    expect(DEMAND_ANALYSIS_TASK_NAME).toBe('demand-analysis');
    expect(DEMAND_ANALYSIS_TASK_LABEL).toBe('수요 분석 문장 생성');
    expect(DEFAULT_DEMAND_ANALYSIS_CRON).toBe('15 6 * * *');
    expect(DEMAND_ANALYSIS_LAST_RUN_KEY).toBe('demand-analysis:last');
    expect(resolveDemandAnalysisCron({})).toBe('15 6 * * *');
    expect(resolveDemandAnalysisCron({ CRON_DEMAND_ANALYSIS: ' 0 7 * * * ' })).toBe('0 7 * * *');
    expect(resolveDemandAnalysisCron({ CRON_DEMAND_ANALYSIS: '  ' })).toBe('15 6 * * *');
    expect(isDemandAnalysisDisabled({})).toBe(false);
    expect(isDemandAnalysisDisabled({ DISABLE_DEMAND_ANALYSIS: ' TRUE ' })).toBe(true);
    expect(isDemandAnalysisDisabled({ DISABLE_DEMAND_ANALYSIS: '1' })).toBe(false);
    expect(isAnalysisReviewRequired({})).toBe(true);
    expect(isAnalysisReviewRequired({ DEMAND_ANALYSIS_REQUIRE_REVIEW: 'false' })).toBe(false);
    expect(isAnalysisReviewRequired({ DEMAND_ANALYSIS_REQUIRE_REVIEW: 'FALSE' })).toBe(false);
    expect(isAnalysisReviewRequired({ DEMAND_ANALYSIS_REQUIRE_REVIEW: 'true' })).toBe(true);
    expect(isAnalysisReviewRequired({ DEMAND_ANALYSIS_REQUIRE_REVIEW: 'nope' })).toBe(true);
    expect(resolveAnalysisMonths({})).toBe(12);
    expect(resolveAnalysisMonths({ DEMAND_ANALYSIS_MONTHS: '24' })).toBe(24);
    expect(resolveAnalysisMonths({ DEMAND_ANALYSIS_MONTHS: '7' })).toBe(12);
    expect(resolveAnalysisMaxAgeDays({})).toBe(45);
    expect(resolveAnalysisMaxAgeDays({ DEMAND_ANALYSIS_MAX_AGE_DAYS: '9999' })).toBe(365);
    expect(resolveAnalysisMaxAgeDays({ DEMAND_ANALYSIS_MAX_AGE_DAYS: '0' })).toBe(1);
    expect(resolveAnalysisMaxRunsPerDay({})).toBe(2);
    expect(resolveAnalysisMaxRunsPerDay({ DEMAND_ANALYSIS_MAX_RUNS_PER_DAY: '50' })).toBe(10);
  });
  it('the build copies the rules folder to dist (seed-data) and the loader reads it relative to the module', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(SRC, '../package.json'), 'utf-8'));
    expect(pkg.scripts.build).toContain('cp -R src/db/seed-data/. dist/db/seed-data/');
    const loader = code(read('services/demand-requirement-rules.ts'));
    expect(loader).toContain('import.meta.url');
    expect(loader).not.toMatch(/__dirname/);
    expect(loader).toContain("'db', 'seed-data', 'demand'");
  });
  it('docs/demand-signals.md documents the report, the weights, the stance rules, the rules file, the generation flow, the variables and the limits', () => {
    const doc = fs.readFileSync(path.join(DOCS, 'demand-signals.md'), 'utf-8');
    expect(doc).not.toMatch(MODEL_ID_RE);
    for (const heading of ['## 10. 리포트 틀', '### 10.2 근거의 무게', '### 10.3 경쟁사 대응과 선점 가능', '### 10.4 요구 수준 규칙 v1', '### 10.5 분석 문장 생성과 발행', '### 10.6 리포트 환경변수', '### 10.7 리포트의 한계']) expect(doc, heading).toContain(heading);
    for (const name of ['DEMAND_ANALYSIS_MODEL', 'DEMAND_ANALYSIS_REQUIRE_REVIEW', 'DEMAND_ANALYSIS_MONTHS', 'DEMAND_ANALYSIS_MAX_AGE_DAYS', 'DEMAND_ANALYSIS_MAX_RUNS_PER_DAY', 'CRON_DEMAND_ANALYSIS', 'DISABLE_DEMAND_ANALYSIS']) expect(doc, name).toMatch(new RegExp(`^\\| \`${name}\` \\|`, 'm'));
    expect(doc).toContain('requirement-rules.v1.json');
    expect(doc).toContain('백래시');
    expect(doc).toContain('/api/demand/report');
  });
  it('docs/argos-i-interface.md records the additive analysis field in the change history without a schema bump', () => {
    const doc = fs.readFileSync(path.join(DOCS, 'argos-i-interface.md'), 'utf-8');
    expect(doc).toContain('`data.analysis`');
    const row = doc.split('\n').find((l) => l.startsWith('| 2026-12-03 |') && l.includes('data.analysis'))!;
    expect(row).toContain('올리지 않는다');
    expect(row).toContain('robot_demand_analyses');
  });
});
