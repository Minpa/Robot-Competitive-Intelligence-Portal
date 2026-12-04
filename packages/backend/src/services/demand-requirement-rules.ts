/**
 * 요구 수준 규칙 파일 로더 — `src/db/seed-data/demand/requirement-rules.v1.json` 을 읽어 zod 로 검증한다.
 *
 * 값 변경은 v2 파일을 새로 만들어서 하고 v1 은 고치지 않는다 (골든 값 테스트가 감시한다).
 * 파일 위치는 apply-actuator-data-update.ts 와 같은 방식(`import.meta.url` 기준 `seed-data` 디렉터리)으로 찾는다.
 * 계산은 demand-requirement.ts 가 한다. 이 파일은 읽기와 검증만 한다.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { FORM_FACTOR_IDS, INDUSTRY_IDS } from '../types/demand-taxonomy.js';
import { DEMAND_BANNED_WORDS } from './demand-shared.js';
import { extractIdentifiers } from './demand-expression.js';

export const REQUIREMENT_RULES_VERSION = 'v1';
export const REQUIREMENT_RATIONALE_MAX = 120;

const sourceSchema = z.object({ label: z.string().min(1).max(200), url: z.string().url().nullable() }).strict();

const conditionSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_]*$/),
    label: z.string().min(1).max(200),
    value: z.number().finite().nullable(),
    scale: z.number().positive(),
    kind: z.enum(['public', 'assumed']),
    rationale: z.string().min(1),
    source: sourceSchema.optional(),
    db: z
      .object({ metric: z.enum(['robot_weight_kg', 'robot_payload_kg']), stat: z.literal('median'), min: z.number().optional(), max: z.number().optional() })
      .strict()
      .optional(),
    dbSource: sourceSchema.optional(),
  })
  .strict();

const stepSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_]*$/),
    expr: z.string().min(1),
    round: z.object({ mode: z.enum(['nearest', 'ceil']), step: z.number().positive() }).strict().optional(),
    decimals: z.number().int().min(0).max(4).optional(),
  })
  .strict();

const itemSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    ref: z.string().min(1),
    unit: z.string(),
    dir: z.enum(['min', 'max']),
    key: z.boolean(),
    range: z
      .object({ group: z.enum(['byWeight', 'byTorque', 'robotRuntime']), metric: z.enum(['maxTorqueNm', 'ratedTorqueNm', 'ratedSpeed', 'speedRpm', 'weightKg', 'density', 'diameterMm', 'runtime']) })
      .strict()
      .nullable(),
    leadPhrase: z.string().nullable(),
  })
  .strict();

const textItemSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    requirement: z.string().min(1),
    probe: z.enum(['none', 'typeDistribution', 'voltageComm', 'torqueSensor', 'tempSensor']),
  })
  .strict();

const sheetSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_]*$/),
    useLabel: z.string().min(1),
    who: z.string().min(1),
    joint: z.string().min(1),
    match: z.object({ formFactor: z.array(z.enum(FORM_FACTOR_IDS)).min(1), industry: z.array(z.enum(INDUSTRY_IDS)) }).strict(),
    locomotion: z.array(z.enum(['bipedal', 'wheeled'])),
    anchor: z.object({ label: z.string().min(1), ref: z.string().min(1), unit: z.string() }).strict(),
    conditions: z.array(conditionSchema).min(1),
    steps: z.array(stepSchema).min(1),
    calc: z.array(z.object({ label: z.string().min(1), text: z.string().min(1) }).strict()).min(1),
    items: z.array(itemSchema).min(1),
    textItems: z.array(textItemSchema),
  })
  .strict();

const themeSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_]*$/),
    label: z.string().min(1),
    formFactors: z.array(z.enum(FORM_FACTOR_IDS)).min(1),
    trigger: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('fieldShare') }).strict(),
      z.object({ kind: z.literal('minCases') }).strict(),
      z.object({ kind: z.literal('minFieldCases'), min: z.number().int().min(1) }).strict(),
    ]),
    probe: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('runtimeAtLeast'), hours: z.number().positive() }).strict(),
      z.object({ kind: z.literal('backdrivable') }).strict(),
      z.object({ kind: z.literal('sensor'), match: z.enum(['torque', 'temp']) }).strict(),
      z.object({ kind: z.literal('actuatorType'), value: z.string().min(1) }).strict(),
    ]),
    factTarget: z.string().min(1),
    factClause: z.string().min(1),
    /** 같은 대상을 가리키는 사양 항목 id. 있으면 그 항목의 경쟁 제품 범위 비교 결과가 이 주제의 입장을 정한다 */
    linkedItem: z.string().min(1).optional(),
    /**
     * linkedItem 의 비교 결과로 입장이 정해진 카드의 사실 줄 문장. 자리표시자: {n} 표본 수, {item} 항목 이름, {edge} 경쟁 범위의 끝(최대 또는 최소),
     * {range} 경쟁 범위, {sheet} 사양서 이름, {req} 요구 수준(단위 포함). 조사가 필요하면 `{item@은/는}` 처럼 쓴다.
     * lead: 요구가 범위보다 높음, inside: 범위 안, met: 경쟁 제품이 이미 충족
     */
    linkedFact: z.object({ lead: z.string().min(1), inside: z.string().min(1), met: z.string().min(1) }).strict().optional(),
  })
  .strict();

export const requirementRulesSchema = z
  .object({
    version: z.string().regex(/^v\d+$/),
    label: z.string().min(1),
    constants: z.record(z.number().finite()),
    cohort: z
      .object({
        excludeVendorPattern: z.string().min(1),
        allowedConfidence: z.array(z.string().min(1)).min(1),
        excludeIntegration: z.array(z.string()),
        classWindow: z.object({ low: z.number().positive(), high: z.number().positive() }).strict(),
        minSamples: z.number().int().min(1),
        trim: z.object({ minSamplesForPercentile: z.number().int().min(2), lowPercentile: z.number().min(0).max(50), highPercentile: z.number().min(50).max(100) }).strict(),
      })
      .strict(),
    dbMetrics: z.record(z.object({ source: z.string(), population: z.string(), stat: z.string() }).strict()),
    sheets: z.array(sheetSchema).min(1),
    techThemes: z.array(themeSchema).min(1),
  })
  .strict();

export type RequirementRules = z.infer<typeof requirementRulesSchema>;
export type RequirementSheetRule = RequirementRules['sheets'][number];
export type RequirementCondition = RequirementSheetRule['conditions'][number];
export type RequirementStep = RequirementSheetRule['steps'][number];
export type RequirementItemRule = RequirementSheetRule['items'][number];
export type TechThemeRule = RequirementRules['techThemes'][number];

export const LINKED_FACT_FIELDS = ['n', 'item', 'edge', 'range', 'sheet', 'req'] as const;
const LINKED_PLACEHOLDER_RE = /\{([a-z]+)(?:@([^}]+))?\}/g;
const CALC_TOKEN_RE = /\{[^{}]*\}/g;
const CALC_TOKEN_OK = /^\{[a-z][a-z0-9_]*(?:\.raw|\.rule)?\}$/;
const PLACEHOLDER_RE = /\{([a-z][a-z0-9_]*)(?:\.raw|\.rule)?\}/g;

/** 사람이 읽는 모든 문자열을 모은다 (금칙어 검사용) */
export function ruleStrings(rules: RequirementRules): string[] {
  const out: string[] = [rules.label];
  for (const s of rules.sheets) {
    out.push(s.useLabel, s.who, s.joint, s.anchor.label);
    for (const c of s.conditions) out.push(c.label, c.rationale, ...(c.source ? [c.source.label] : []), ...(c.dbSource ? [c.dbSource.label] : []));
    for (const c of s.calc) out.push(c.label, c.text);
    for (const i of s.items) out.push(i.label, i.unit, ...(i.leadPhrase ? [i.leadPhrase] : []));
    for (const t of s.textItems) out.push(t.label, t.requirement);
  }
  for (const t of rules.techThemes) out.push(t.label, t.factTarget, t.factClause, ...(t.linkedFact ? [t.linkedFact.lead, t.linkedFact.inside, t.linkedFact.met] : []));
  return out;
}

/**
 * 구조 검증 외의 의미 검증: 식 안의 식별자가 앞서 정의됨, 근거 길이, 공개 조건의 출처 라벨, 환산 문구의 자리표시자, 금칙어.
 * 문제가 없으면 빈 배열.
 */
export function validateRequirementRules(rules: RequirementRules): string[] {
  const problems: string[] = [];
  const constants = new Set(Object.keys(rules.constants));
  const seenSheets = new Set<string>();
  for (const sheet of rules.sheets) {
    const where = `sheet ${sheet.id}`;
    if (seenSheets.has(sheet.id)) problems.push(`${where}: duplicate sheet id`);
    seenSheets.add(sheet.id);
    const defined = new Set<string>(constants);
    for (const c of sheet.conditions) {
      if (defined.has(c.id)) problems.push(`${where}: duplicate identifier ${c.id}`);
      if (c.value !== null) defined.add(c.id);
      if (c.rationale.length > REQUIREMENT_RATIONALE_MAX) problems.push(`${where}: rationale too long for ${c.id}`);
      if (c.kind === 'public' && !c.source?.label) problems.push(`${where}: public condition ${c.id} needs source.label`);
      if (c.db && c.kind === 'public') problems.push(`${where}: db condition ${c.id} must default to assumed`);
      if (c.db && !c.dbSource) problems.push(`${where}: db condition ${c.id} needs dbSource`);
      if (c.source && c.source.url !== null) problems.push(`${where}: ${c.id} url must be null unless verified`);
    }
    const stepIds = new Set<string>();
    for (const s of sheet.steps) {
      if (defined.has(s.id)) problems.push(`${where}: duplicate identifier ${s.id}`);
      let ids: string[] = [];
      try {
        ids = extractIdentifiers(s.expr);
      } catch (err) {
        problems.push(`${where}: step ${s.id} expression error ${(err as Error).message}`);
      }
      for (const id of ids) if (!defined.has(id)) problems.push(`${where}: step ${s.id} uses undefined ${id}`);
      defined.add(s.id);
      stepIds.add(s.id);
      if (!s.round && s.decimals === undefined) problems.push(`${where}: step ${s.id} needs round or decimals`);
    }
    for (const need of ['peak', 'weight']) if (!stepIds.has(need)) problems.push(`${where}: step ${need} is required for the cohort`);
    if (!defined.has(sheet.anchor.ref)) problems.push(`${where}: anchor ref ${sheet.anchor.ref} undefined`);
    const stepWithRule = new Set(sheet.steps.map((x) => x.id));
    for (const c of sheet.calc) {
      if (c.text.replace(CALC_TOKEN_RE, '').match(/[{}]/)) problems.push(`${where}: calc has a stray brace`);
      for (const tok of c.text.match(CALC_TOKEN_RE) ?? []) if (!CALC_TOKEN_OK.test(tok)) problems.push(`${where}: calc has unknown placeholder ${tok}`);
      for (const m of c.text.matchAll(/\{([a-z][a-z0-9_]*)\.rule\}/g)) if (!stepWithRule.has(m[1]!)) problems.push(`${where}: calc ${m[0]} needs a step`);
      for (const m of c.text.matchAll(PLACEHOLDER_RE)) if (!defined.has(m[1]!)) problems.push(`${where}: calc placeholder ${m[1]} undefined`);
    }
    const itemIds = new Set<string>();
    for (const it of sheet.items) {
      if (itemIds.has(it.id)) problems.push(`${where}: duplicate item ${it.id}`);
      itemIds.add(it.id);
      if (!defined.has(it.ref)) problems.push(`${where}: item ${it.id} ref ${it.ref} undefined`);
    }
    if (sheet.items.filter((i) => i.key).length > 3) problems.push(`${where}: at most 3 key items`);
  }
  const numericItemIds = new Set(rules.sheets.flatMap((s) => s.items.filter((i) => i.range !== null).map((i) => i.id)));
  for (const t of rules.techThemes) {
    if (t.linkedItem && !t.linkedFact) problems.push(`theme ${t.id}: linkedItem needs linkedFact sentences`);
    if (t.linkedFact && !t.linkedItem) problems.push(`theme ${t.id}: linkedFact needs linkedItem`);
    for (const text of t.linkedFact ? [t.linkedFact.lead, t.linkedFact.inside, t.linkedFact.met] : []) {
      for (const m of text.matchAll(LINKED_PLACEHOLDER_RE)) if (!(LINKED_FACT_FIELDS as readonly string[]).includes(m[1]!)) problems.push(`theme ${t.id}: linkedFact unknown placeholder ${m[0]}`);
      if (text.replace(LINKED_PLACEHOLDER_RE, '').match(/[{}]/)) problems.push(`theme ${t.id}: linkedFact has a stray brace`);
    }
    if (t.linkedItem && !numericItemIds.has(t.linkedItem)) problems.push(`theme ${t.id}: linkedItem ${t.linkedItem} must be a sheet item with a competitor range`);
  }
  const all = ruleStrings(rules);
  for (const s of all) {
    for (const w of DEMAND_BANNED_WORDS) if (s.includes(w)) problems.push(`banned word ${w}: ${s}`);
    for (const w of ['우위 확보', '검토 필요']) if (s.includes(w)) problems.push(`banned label ${w}: ${s}`);
    if (/\?/.test(s)) problems.push(`question mark: ${s}`);
  }
  return problems;
}

export function resolveRulesDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // tsx 실행 시 src/services, 빌드 후 dist/services — seed-data 는 한 단계 위의 db 아래에 있다
  return path.join(here, '..', 'db', 'seed-data', 'demand');
}

export function parseRequirementRules(raw: unknown): RequirementRules {
  const rules = requirementRulesSchema.parse(raw);
  const problems = validateRequirementRules(rules);
  if (problems.length > 0) throw new Error(`requirement rules invalid: ${problems.slice(0, 5).join(' | ')}`);
  return rules;
}

const cache = new Map<string, RequirementRules>();

/** 규칙 파일을 읽어 검증한다. 같은 버전은 한 번만 읽는다 */
export function loadRequirementRules(version: string = REQUIREMENT_RULES_VERSION, dir: string = resolveRulesDir()): RequirementRules {
  const key = `${dir}|${version}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const file = path.join(dir, `requirement-rules.${version}.json`);
  const rules = parseRequirementRules(JSON.parse(fs.readFileSync(file, 'utf-8')));
  cache.set(key, rules);
  return rules;
}
