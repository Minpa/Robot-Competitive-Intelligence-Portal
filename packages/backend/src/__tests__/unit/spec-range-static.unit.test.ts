/**
 * 정적 검사 — 공개 사양 범위 새 파일
 *  - 모델 식별자와 비밀값이 없다. 순수 모듈은 DB·시계·난수·환경변수·네트워크를 쓰지 않는다.
 *  - 읽기 전용(쓰기 질의 없음), 새 크롤링 없음, LG 관련 자료를 읽지 않는다.
 *  - 요구 수준 규칙 v1 파일을 쓰지 않는다(읽기만). 관리자 라우트는 adminOnly, 캐시는 view-cache.service.ts.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '../..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf-8');
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const PURE = ['services/spec-range.ts', 'services/spec-range-rules.ts'];
const IMPURE = ['services/spec-range.store.ts', 'routes/spec-range-admin.ts'];
const TYPES = ['types/spec-range.ts'];
const DATA = ['db/seed-data/spec-range/spec-range-rules.v3.json'];
const ALL = [...PURE, ...IMPURE, ...TYPES, ...DATA];
const MODEL_ID_RE = /claude-[a-z0-9.-]+|gemini-[0-9a-z.-]+|gpt-[0-9a-z.-]+|\bopus[- ]?\d|\bhaiku[- ]?\d|\bsonnet[- ]?\d/i;

describe('no model identifiers or secrets in the new files', () => {
  it.each(ALL)('%s', (f) => {
    const src = read(f);
    expect(src).not.toMatch(MODEL_ID_RE);
    expect(src).not.toMatch(/sk-[A-Za-z0-9]{10,}|api[_-]?key\s*[:=]\s*['"][^'"]+['"]|Bearer\s+[A-Za-z0-9_-]{20,}/i);
  });
});

describe('purity and read-only access', () => {
  it.each(['services/spec-range.ts'])('%s has no DB, SDK or network import and reads neither the clock nor random numbers nor the environment', (f) => {
    const src = code(read(f));
    const runtimeImports = [...src.matchAll(/^import\s+(?!type\b)[^;]*from\s+'([^']+)'/gm)].map((m) => m[1]!);
    for (const i of runtimeImports) expect(i, `${f} imports ${i}`).not.toMatch(/\/db\/|drizzle|@anthropic-ai|openai|@google|\.service\.js$|\.store\.js$|view-cache|node:fs|node:http/);
    expect(src).not.toMatch(/Date\.now\(|new Date\(\s*\)|Math\.random\(|process\.env|fetch\(|axios/);
  });
  it('the store only reads: no insert, update or delete', () => {
    const src = code(read('services/spec-range.store.ts'));
    expect(src).not.toMatch(/\.(insert|update|delete)\(|\bsql`|db\.execute/);
    expect(src).toContain("from './view-cache.service.js'");
  });
  it('no new file makes outbound HTTP calls, evaluates code, or reads LG-specific material', () => {
    for (const f of [...PURE, ...IMPURE]) {
      const src = code(read(f));
      expect(src, f).not.toMatch(/\bfetch\(|axios|node:https?|rss-parser|puppeteer|playwright/);
      expect(src, f).not.toMatch(/\beval\s*\(|new\s+Function\s*\(/);
      expect(src, f).not.toMatch(/humanoid_models|humanoidModels|cell_ee_requirements|coverage_field_events|war-room|warRoom|\bcloid\b/i);
    }
  });
});

describe('wiring', () => {
  it('the admin route is adminOnly and registered under /api/admin/spec-ranges', () => {
    const route = code(read('routes/spec-range-admin.ts'));
    expect(route).toContain("const adminOnly = [authMiddleware, requireRole('admin')]");
    expect(route.match(/fastify\.(get|post|patch|put|delete)\(/g)).toHaveLength(1);
    expect(route).toMatch(/fastify\.get\('\/status', \{ preHandler: adminOnly \}/);
    expect(code(read('routes/index.ts'))).toContain("fastify.register(specRangeAdminRoutes, { prefix: '/api/admin/spec-ranges' })");
  });
  it('the public route is registered before /:id in the components routes and uses the store cache', () => {
    const src = code(read('routes/components.ts'));
    expect(src.indexOf("'/analytics/spec-ranges'")).toBeGreaterThan(-1);
    expect(src.indexOf("'/analytics/spec-ranges'")).toBeLessThan(src.indexOf("'/:id'"));
    expect(src).toContain('specRangeStore.getResponse()');
  });
  it('the requirement rules are read only: nothing here writes or imports a writer for them', () => {
    for (const f of [...PURE, ...IMPURE]) expect(code(read(f)), f).not.toMatch(/writeFileSync|writeFile\(|requirement-rules\.v1/);
  });
});
