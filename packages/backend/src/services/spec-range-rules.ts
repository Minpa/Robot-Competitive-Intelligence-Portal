/**
 * 공개 사양 범위 막대 규칙 로더 — `src/db/seed-data/spec-range/spec-range-rules.v4.json` 을 읽어 zod 로 검증한다.
 *
 * 값 변경은 새 버전 파일을 만들어서 하고 이전 버전은 고치지 않는다. 캐시 키(view-cache.service.ts)의 규칙 버전도 함께 올린다.
 * 집단 규칙(신뢰 등급, 최소 표본, 하위·상위 백분위)은 요구 수준 규칙(requirement-rules.v1.json)의 cohort 를 읽기만 한다.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { DEMAND_BANNED_WORDS } from './demand-shared.js';

export const SPEC_RANGE_RULES_VERSION = 'v4';

const textKeys = [
  'readHow', 'methodTitle', 'handIntro', 'insufficient', 'basisTrimmed', 'basisFull', 'basisSame',
  'leadDrive', 'leadClass', 'leadHand', 'headlineRange', 'headlineSame', 'headlineNone', 'mostWord',
  'methodSource', 'methodExclude', 'methodExcludeCount', 'methodRange', 'methodClass', 'methodUnknown', 'methodDensity',
  'handSource', 'handExcludeCount', 'handGrip', 'noSourceUrl', 'methodDuplicate', 'methodValueConflict', 'valueConflictNote', 'handCoverage', 'handCoverageMismatch', 'handCoverageFew',
] as const;

const classSchema = z
  .object({ id: z.string().regex(/^[a-z][a-z0-9_]*$/), label: z.string().min(1), min: z.number().finite().min(0), max: z.number().finite().positive().nullable() })
  .strict();

const metricSchema = z
  .object({
    id: z.enum(['peak_torque', 'rated_torque', 'weight', 'torque_density']),
    label: z.string().min(1),
    unit: z.string().min(1),
    field: z.enum(['maxTorqueNm', 'ratedTorqueNm', 'weightKg', 'density']),
    groupBy: z.enum(['driveType', 'torqueClass']),
  })
  .strict();

const textSchema = z.object(Object.fromEntries(textKeys.map((k) => [k, z.string().min(1)])) as Record<(typeof textKeys)[number], z.ZodString>).strict();

export const specRangeRulesSchema = z
  .object({
    version: z.string().min(1),
    label: z.string().min(1),
    extraExcludeIntegration: z.array(z.string().min(1)),
    /** 공급사 이름을 비교할 때 뺄 회사 일반어(소문자). Dynamics 처럼 회사를 구별하는 말은 넣지 않는다 */
    vendorGenericWords: z.array(z.string().regex(/^[a-z0-9]+$/)),
    /** 같은 제품 판정에서 나머지 이름 가운데 구별력이 없는 일반어(소문자) */
    nameGenericWords: z.array(z.string().regex(/^[a-z0-9]+$/)),
    torqueClasses: z.array(classSchema).min(2),
    /** 제목 대상 묶음 고르기: 표본이 가장 많은 묶음과 nearTie 종 이내로 가까우면 preferGroups 순서를 우선한다 */
    headlinePriority: z.object({ preferGroups: z.array(z.string().min(1)), nearTie: z.number().int().min(0).max(10) }).strict(),
    metrics: z.array(metricSchema).min(1),
    hand: z
      .object({
        metric: z.object({ id: z.literal('hand_dof'), label: z.string().min(1), unit: z.string().min(1) }).strict(),
        gripForce: z.object({ label: z.string().min(1), unit: z.string().min(1) }).strict(),
        types: z.array(z.object({ id: z.string().min(1), label: z.string().min(1) }).strict()).min(1),
      })
      .strict(),
    text: textSchema,
  })
  .strict();

export type SpecRangeRules = z.infer<typeof specRangeRulesSchema>;
export type SpecRangeTextKey = (typeof textKeys)[number];

/** 사용자에게 보이는 규칙 문자열 전부 (금칙어 검사용) */
export function specRangeRuleStrings(rules: SpecRangeRules): string[] {
  return [
    ...Object.values(rules.text),
    ...rules.torqueClasses.map((c) => c.label),
    ...rules.metrics.flatMap((m) => [m.label, m.unit]),
    rules.hand.metric.label, rules.hand.gripForce.label, ...rules.hand.types.map((t) => t.label),
  ];
}

export function validateSpecRangeRules(rules: SpecRangeRules): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const c of rules.torqueClasses) {
    if (ids.has(c.id)) problems.push(`duplicate torque class ${c.id}`);
    ids.add(c.id);
    if (c.max !== null && c.max <= c.min) problems.push(`torque class ${c.id}: max must be greater than min`);
  }
  // 경계가 빈틈·겹침 없이 이어지고 마지막은 끝이 열려 있어야 한다
  rules.torqueClasses.forEach((c, i) => {
    const next = rules.torqueClasses[i + 1];
    if (i === 0 && c.min !== 0) problems.push('the first torque class must start at 0');
    if (next && c.max !== next.min) problems.push(`torque classes ${c.id} and ${next.id} are not contiguous`);
    if (!next && c.max !== null) problems.push('the last torque class must be open ended');
  });
  for (const g of rules.headlinePriority.preferGroups) if (!ids.has(g)) problems.push(`headlinePriority: unknown group ${g}`);
  for (const s of specRangeRuleStrings(rules)) {
    for (const w of DEMAND_BANNED_WORDS) if (s.includes(w)) problems.push(`banned word ${w}: ${s}`);
    if (/\?/.test(s)) problems.push(`question mark: ${s}`);
  }
  for (const k of textKeys) {
    const s = rules.text[k];
    const open = (s.match(/\{/g) ?? []).length;
    const close = (s.match(/\}/g) ?? []).length;
    if (open !== close) problems.push(`text ${k} has unbalanced braces`);
  }
  return problems;
}

export function resolveSpecRangeRulesDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // tsx 실행 시 src/services, 빌드 후 dist/services — seed-data 는 한 단계 위의 db 아래에 있다
  return path.join(here, '..', 'db', 'seed-data', 'spec-range');
}

export function parseSpecRangeRules(raw: unknown): SpecRangeRules {
  const rules = specRangeRulesSchema.parse(raw);
  const problems = validateSpecRangeRules(rules);
  if (problems.length > 0) throw new Error(`spec range rules invalid: ${problems.slice(0, 5).join(' | ')}`);
  return rules;
}

const cache = new Map<string, SpecRangeRules>();

/** 규칙 파일을 읽어 검증한다. 같은 버전은 한 번만 읽는다 */
export function loadSpecRangeRules(version: string = SPEC_RANGE_RULES_VERSION, dir: string = resolveSpecRangeRulesDir()): SpecRangeRules {
  const key = `${dir}|${version}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rules = parseSpecRangeRules(JSON.parse(fs.readFileSync(path.join(dir, `spec-range-rules.${version}.json`), 'utf-8')));
  cache.set(key, rules);
  return rules;
}
