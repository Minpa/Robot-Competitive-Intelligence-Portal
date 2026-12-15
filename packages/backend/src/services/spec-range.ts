/**
 * 공개 사양 범위 막대 조립 — DB 행(원시) → 응답 (순수: DB·네트워크·시계 접근 없음, 시각은 인자로 받는다).
 *
 *  - 액추에이터: 같은 공급사(회사 일반어를 뺀 이름이 같음)의 같은 제품은 한 건으로 센다. LG 계열, 예측 로봇 전용, 신뢰 등급 D 이하,
 *    감속기 단품(요구 수준 규칙 cohort), 모터 단품(이 구역 규칙)은 집단에서 뺀다.
 *  - 지표 4종: 피크 토크(구동 방식별), 정격 토크·무게·토크 밀도(피크 토크 급별). 표시선은 중앙값.
 *  - 범위(띠)는 요구 수준 쪽과 같은 rangeOfValues: 표본 8 이상 하위 10%~상위 90%, 3~7 최소~최대, 3 미만 사유만.
 *  - 핸드(참고): 확정 자료 로봇 가운데 핸드 자유도 출처 행이 있고 신뢰 등급이 A~C 인 것만. 손 유형별 묶음.
 */

import type {
  SpecRangeEvidence,
  SpecRangeExcluded,
  SpecRangeGroup,
  SpecRangeHandExcluded,
  SpecRangeHandMismatch,
  SpecRangeMetric,
  SpecRangeMetricId,
  SpecRangeResponse,
} from '../types/spec-range.js';
import { SPEC_RANGE_SCHEMA_VERSION } from '../types/spec-range.js';
import { normName, withParticle, type JosaPair } from './demand-shared.js';
import { actuatorTypeLabel, fmtNum, isExcludedVendor, median, rangeOfValues, withUnit, type SpecProduct } from './demand-requirement.js';
import type { RequirementRules } from './demand-requirement-rules.js';
import { toSpecProduct, type RawComponentRow } from './demand-spec-facts.js';
import type { SpecRangeRules, SpecRangeTextKey } from './spec-range-rules.js';

// ── 입력 ──────────────────────────────────────────────────────────

export interface SpecRangeComponentRow extends Omit<RawComponentRow, 'robots'> {
  /** 이 부품을 쓰는 로봇 */
  robots: { id: string; name: string; dataType: string | null; companyName: string | null }[];
  /** 같은 제품으로 합친 자료끼리 값이 다른 지표의 최소·최대 (합친 뒤에만 채운다) */
  valueSpread?: Partial<Record<SpecRangeMetricId, { lo: number; hi: number }>>;
}

/** 핸드 자유도 출처 행(ci_values) — 없으면 null */
export interface SpecRangeHandSource {
  confidence: string | null;
  sourceUrl: string | null;
  /** 출처 행의 값 원문(예: '22 DOF/손'). 자유도 비교에 쓴다 */
  value?: string | null;
}

export interface SpecRangeHandRow {
  robotId: string;
  robotName: string;
  companyName: string | null;
  dataType: string | null;
  handType: string | null;
  fingerCount: number | null;
  handDof: number | null;
  gripForceN: number | null;
  source: SpecRangeHandSource | null;
}

export interface SpecRangeBuild {
  response: SpecRangeResponse;
  /** 확정·비LG 핸드 중 자유도가 손가락 수보다 작은 행 수 (자동으로 빼지 않고 관리자 점검에만 알린다) */
  handDofBelowFingers: number;
  /** 같은 제품으로 보고 하나로 합친 쌍 */
  mergedPairs: MergedPair[];
  /** 합친 쌍 가운데 값이 서로 다른 것 */
  mergeConflicts: MergeConflict[];
  /** 핸드 자유도가 출처 행 값과 달라 뺀 로봇 */
  handMismatches: SpecRangeHandMismatch[];
}

// ── 문구 도우미 ───────────────────────────────────────────────────

/** `{key}` 와 `{key@은/는}`(조사 붙임)을 채운다. 값이 없는 키는 오류 */
export function fillTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)(?:@([^}]+))?\}/g, (_m, key: string, pair: string | undefined) => {
    if (!(key in vars)) throw new Error(`spec range template: missing {${key}}`);
    const v = String(vars[key]);
    return pair ? withParticle(v, pair as JosaPair) : v;
  });
}

/** 값 크기에 맞춘 자릿수 (8.1, 53, 370, 0.192) — 천 단위 쉼표 포함 */
export function fmtSpec(n: number): string {
  const a = Math.abs(n);
  const decimals = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
  return fmtNum(n, decimals);
}

const GRADE_RANK: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
const rankOf = (g: string | null | undefined): number => (g && g in GRADE_RANK ? GRADE_RANK[g]! : 9);
const httpUrl = (u: unknown): string | null => (typeof u === 'string' && /^https?:\/\/\S+$/i.test(u.trim()) ? u.trim() : null);
const byIdThenName = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// ── 묶음 만들기 ───────────────────────────────────────────────────

interface Item {
  id: string;
  name: string;
  vendor: string | null;
  value: number;
  confidence: string | null;
  sourceUrl: string | null;
  robots: { id: string; name: string }[];
  detail: string | null;
  valueNote?: string | null;
}

interface Ctx {
  rules: SpecRangeRules;
  req: RequirementRules;
  cfg: MatchConfig;
  /** 공급사 키 → 화면에 보일 공급사 이름 */
  vendorNames: ReadonlyMap<string, string>;
}

// ── 공급사 이름 정규화 ────────────────────────────────────────────

/** 같은 제품 판정에 쓰는 일반어 목록(규칙 파일의 vendorGenericWords, nameGenericWords) */
export interface MatchConfig {
  vendorGeneric: ReadonlySet<string>;
  nameGeneric: ReadonlySet<string>;
}

export const EMPTY_MATCH_CONFIG: MatchConfig = { vendorGeneric: new Set(), nameGeneric: new Set() };

export function matchConfigOf(rules: Pick<SpecRangeRules, 'vendorGenericWords' | 'nameGenericWords'>): MatchConfig {
  return { vendorGeneric: new Set(rules.vendorGenericWords), nameGeneric: new Set(rules.nameGenericWords) };
}

function wordsOf(value: string | null | undefined): string[] {
  if (typeof value !== 'string') return [];
  let s = value;
  try {
    s = s.normalize('NFKC');
  } catch {
    /* 정규화 실패 시 원문 사용 */
  }
  return s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '');
}

/**
 * 공급사 키: 소문자·구두점 제거 후 회사 일반어(Robotics, Inc 등)를 뺀 나머지 말을 이은 것.
 * 남는 말이 없으면 원래 이름의 정규화 형태. 'Unitree' = 'Unitree Robotics', 'Boston Dynamics' != 'Boston Robotics'.
 */
export function vendorKey(vendor: string | null | undefined, cfg: MatchConfig = EMPTY_MATCH_CONFIG): string {
  const rest = wordsOf(vendor).filter((w) => !cfg.vendorGeneric.has(w));
  return rest.length > 0 ? rest.join('') : normName(vendor);
}

/**
 * 공급사 키별 화면 표기 — 회사 테이블에 있는 이름을 먼저, 그다음 더 긴 표기, 그래도 같으면 사전순.
 * 후보는 부품 행의 공급사 표기와 회사 이름 가운데 키가 같은 것.
 */
export function vendorDisplayNames(vendors: Iterable<string | null | undefined>, companyNames: Iterable<string | null | undefined>, cfg: MatchConfig): Map<string, string> {
  const companySet = new Set<string>();
  for (const c of companyNames) if (typeof c === 'string' && c.trim() !== '') companySet.add(c.trim());
  const cands = new Map<string, Set<string>>();
  const add = (v: string | null | undefined) => {
    if (typeof v !== 'string' || v.trim() === '') return;
    const k = vendorKey(v, cfg);
    if (k === '') return;
    const set = cands.get(k) ?? new Set<string>();
    set.add(v.trim());
    cands.set(k, set);
  };
  for (const v of vendors) add(v);
  const keys = new Set(cands.keys());
  for (const c of companySet) if (keys.has(vendorKey(c, cfg))) add(c);
  const out = new Map<string, string>();
  for (const [k, set] of cands) {
    const best = [...set].sort((a, b) => Number(companySet.has(b)) - Number(companySet.has(a)) || b.length - a.length || (a < b ? -1 : a > b ? 1 : 0))[0]!;
    out.set(k, best);
  }
  return out;
}

function makeGroup(ctx: Ctx, args: { id: string; label: string; items: Item[]; unit: string; metricLabel: string; subject: string }): SpecRangeGroup {
  const { rules, req } = ctx;
  const { items, unit } = args;
  const vendors = new Set(items.map((i) => vendorKey(i.vendor, ctx.cfg)).filter((v) => v !== ''));
  const evidence: SpecRangeEvidence[] = [...items]
    .sort((a, b) => b.value - a.value || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.id < b.id ? -1 : 1))
    .map((i) => ({
      componentId: i.id,
      name: i.name,
      vendor: i.vendor,
      value: Number(i.value.toFixed(4)),
      valueText: withUnit(fmtSpec(i.value), unit),
      confidence: i.confidence,
      sourceUrl: i.sourceUrl,
      robots: i.robots,
      detail: i.detail,
      valueNote: i.valueNote ?? null,
    }));
  const r = rangeOfValues(items.map((i) => i.value), req);
  const base = { id: args.id, label: args.label, n: r.n, vendorCount: vendors.size, evidence };
  if (r.lo === null || r.hi === null) {
    return {
      ...base,
      status: 'insufficient',
      lo: null,
      hi: null,
      median: null,
      rangeText: '공개 자료 부족',
      medianText: null,
      basisText: fillTemplate(rules.text.insufficient, { metric: args.metricLabel, subject: args.subject, n: r.n, min: req.cohort.minSamples }),
    };
  }
  const med = median(items.map((i) => i.value))!;
  const loText = fmtSpec(r.lo);
  const hiText = fmtSpec(r.hi);
  const same = loText === hiText;
  const trimmed = r.n >= req.cohort.trim.minSamplesForPercentile;
  const vars = { subject: args.subject, n: r.n, v: vendors.size, p10: req.cohort.trim.lowPercentile, p90: req.cohort.trim.highPercentile };
  return {
    ...base,
    status: 'ok',
    lo: Number(r.lo.toFixed(4)),
    hi: Number(r.hi.toFixed(4)),
    median: Number(med.toFixed(4)),
    rangeText: same ? withUnit(loText, unit) : withUnit(`${loText}~${hiText}`, unit),
    medianText: withUnit(fmtSpec(med), unit),
    basisText: fillTemplate(same ? rules.text.basisSame : trimmed ? rules.text.basisTrimmed : rules.text.basisFull, vars),
  };
}

function headlineOf(ctx: Ctx, args: { groupBy: 'driveType' | 'torqueClass' | 'handType'; metricLabel: string; groups: SpecRangeGroup[] }): string {
  const { rules, req } = ctx;
  const ok = args.groups.filter((g) => g.status === 'ok');
  let best: SpecRangeGroup | null = null;
  if (ok.length > 0) {
    // 표본이 가장 많은 묶음과 nearTie 종 이내로 가까운 묶음들 가운데 우선 묶음(휴머노이드 관절 급)이 있으면 그 순서대로, 없으면 표본이 가장 많은 묶음
    const maxN = Math.max(...ok.map((g) => g.n));
    const eligible = ok.filter((g) => g.n >= maxN - rules.headlinePriority.nearTie);
    for (const id of rules.headlinePriority.preferGroups) {
      const hit = eligible.find((g) => g.id === id);
      if (hit) {
        best = hit;
        break;
      }
    }
    best ??= ok.find((g) => g.n === maxN) ?? null;
  }
  if (!best) return fillTemplate(rules.text.headlineNone, { metric: args.metricLabel });
  const leadKey: SpecRangeTextKey = args.groupBy === 'driveType' ? 'leadDrive' : args.groupBy === 'torqueClass' ? 'leadClass' : 'leadHand';
  const lead = fillTemplate(rules.text[leadKey], { group: best.label, n: best.n });
  const flat = best.lo !== null && best.hi !== null && fmtSpec(best.lo) === fmtSpec(best.hi);
  if (flat) return fillTemplate(rules.text.headlineSame, { lead, metric: args.metricLabel, range: best.rangeText });
  return fillTemplate(rules.text.headlineRange, {
    lead,
    metric: args.metricLabel,
    most: best.n >= req.cohort.trim.minSamplesForPercentile ? rules.text.mostWord : '',
    range: best.rangeText,
  });
}

// ── 액추에이터 ────────────────────────────────────────────────────

interface Prepared {
  row: SpecRangeComponentRow;
  product: SpecProduct;
  sourceUrl: string | null;
  robots: { id: string; name: string }[];
}

function classOf(rules: SpecRangeRules, peak: number): string | null {
  for (const c of rules.torqueClasses) if (peak >= c.min && (c.max === null || peak < c.max)) return c.id;
  return null;
}

function metricValue(p: SpecProduct, field: 'maxTorqueNm' | 'ratedTorqueNm' | 'weightKg' | 'density'): number | null {
  const v = field === 'density' ? (p.maxTorqueNm !== null && p.weightKg !== null && p.weightKg > 0 ? p.maxTorqueNm / p.weightKg : null) : p[field];
  return v !== null && Number.isFinite(v) && v > 0 ? v : null;
}

/** 합친 자료끼리 값이 다르면(화면 표기 기준) 범위와 쓴 값을 적은 한 줄. 아니면 null */
function valueNoteOf(ctx: Ctx, x: Prepared, metricId: SpecRangeMetricId, unit: string, value: number): string | null {
  const s = x.row.valueSpread?.[metricId];
  if (!s || fmtSpec(s.lo) === fmtSpec(s.hi)) return null;
  const range = withUnit(`${fmtSpec(s.lo)}~${fmtSpec(s.hi)}`, unit);
  return fillTemplate(ctx.rules.text.valueConflictNote, { range, used: withUnit(fmtSpec(value), unit) });
}

function toItem(ctx: Ctx, x: Prepared, value: number, note: string | null = null): Item {
  return { valueNote: note, id: x.row.id, name: x.row.name, vendor: ctx.vendorNames.get(vendorKey(x.row.vendor, ctx.cfg)) ?? x.row.vendor, value, confidence: x.product.confidence, sourceUrl: x.sourceUrl, robots: x.robots, detail: null };
}

const VERSION_TOKEN_RE = /^(v\d+(\.\d+)*|kv\d+)$/;

/**
 * 이름에서 모델 코드(영문자와 숫자가 함께 든 토큰, 하이픈 포함)를 뽑는다. 괄호 안 설명, 공급사 이름 조각, 연결된 로봇 이름 조각,
 * 버전 표기(V3.0, KV80)는 코드로 치지 않는다. 코드가 없으면 빈 집합.
 */
export function modelCodes(row: Pick<SpecRangeComponentRow, 'name' | 'vendor' | 'robots'>): Set<string> {
  const skip = new Set<string>();
  for (const r of row.robots) {
    skip.add(normName(r.name));
    for (const t of r.name.split(/[\s/]+/)) skip.add(normName(t));
  }
  for (const t of (row.vendor ?? '').split(/\s+/)) skip.add(normName(t));
  skip.delete('');
  const out = new Set<string>();
  for (const raw of row.name.replace(/\([^)]*\)/g, ' ').split(/\s+/)) {
    const tok = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (!/[A-Za-z]/.test(tok) || !/\d/.test(tok)) continue;
    const code = tok.toLowerCase();
    const key = normName(tok);
    if (key.length < 3 || skip.has(key) || VERSION_TOKEN_RE.test(code)) continue;
    out.add(code);
  }
  return out;
}

const isSubset = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => [...a].every((x) => b.has(x));

/** 공급사(회사) 이름을 정규화한 키 → 그 회사 로봇 이름의 토큰(정규화) 집합 */
export type VendorRobotTokens = ReadonlyMap<string, ReadonlySet<string>>;

/** 모든 로봇 행에서 회사별 로봇 이름 토큰을 모은다 */
export function vendorRobotTokens(hands: readonly Pick<SpecRangeHandRow, 'robotName' | 'companyName'>[], cfg: MatchConfig = EMPTY_MATCH_CONFIG): VendorRobotTokens {
  const out = new Map<string, Set<string>>();
  for (const h of hands) {
    const key = vendorKey(h.companyName, cfg);
    if (!key) continue;
    const set = out.get(key) ?? new Set<string>();
    for (const t of h.robotName.replace(/\([^)]*\)/g, ' ').split(/[\s/]+/)) {
      const n = normName(t);
      if (n) set.add(n);
    }
    out.set(key, set);
  }
  return out;
}

/**
 * 이름에서 괄호 안 설명, 공급사 이름 토큰, 그 공급사 로봇 이름 토큰을 뺀 나머지(부위·형태어는 남긴다)를 정렬해 이은 키.
 * 남는 말 가운데 일반어(actuator, motor, joint 등)가 아닌 구별 말이 하나도 없으면 null.
 */
export function residualName(row: Pick<SpecRangeComponentRow, 'name' | 'vendor'>, robotTokens: VendorRobotTokens, cfg: MatchConfig = EMPTY_MATCH_CONFIG): string | null {
  const skip = new Set<string>(robotTokens.get(vendorKey(row.vendor, cfg)) ?? []);
  for (const t of (row.vendor ?? '').split(/\s+/)) skip.add(normName(t));
  for (const w of cfg.vendorGeneric) skip.add(w);
  skip.delete('');
  const rest = row.name
    .replace(/\([^)]*\)/g, ' ')
    .split(/[\s/]+/)
    .map(normName)
    .filter((t) => t !== '' && !skip.has(t))
    .sort();
  return rest.some((t) => !cfg.nameGeneric.has(t)) ? rest.join(' ') : null;
}

const unknownType = (t: string | null): boolean => t === null || t === 'unknown';

/**
 * 같은 제품인가: 같은 공급사(공급사 키가 같음, vendorKey)이고
 *  (가) 정규화한 이름이 같거나,
 *  (나) 모델 코드 집합이 같거나 한쪽이 다른 쪽의 부분집합 (코드가 없으면 해당 없음), 또는
 *  (다) 공급사·그 회사 로봇 이름·괄호 설명을 뺀 나머지 말이 같고(rotary, linear 같은 형태어는 남기며, 일반어만 남으면 해당 없음), 구동 방식이 같거나 한쪽이 미상이고,
 *      피크 토크가 같거나 한쪽이 없고, 정확히 한쪽만 로봇에 연결된 부품(다른 쪽은 카탈로그 항목)일 때.
 */
export function sameProduct(a: SpecRangeComponentRow, b: SpecRangeComponentRow, robotTokens: VendorRobotTokens = new Map(), cfg: MatchConfig = EMPTY_MATCH_CONFIG): boolean {
  if (vendorKey(a.vendor, cfg) !== vendorKey(b.vendor, cfg)) return false;
  if (normName(a.name) === normName(b.name)) return true;
  if (!normName(a.vendor)) return false;
  const ca = modelCodes(a);
  const cb = modelCodes(b);
  if (ca.size > 0 && cb.size > 0 && (isSubset(ca, cb) || isSubset(cb, ca))) return true;
  if ((a.robots.length > 0) === (b.robots.length > 0)) return false;
  const ra = residualName(a, robotTokens, cfg);
  if (ra === null || ra !== residualName(b, robotTokens, cfg)) return false;
  const pa = toSpecProduct(a as unknown as RawComponentRow);
  const pb = toSpecProduct(b as unknown as RawComponentRow);
  if (!unknownType(pa.actuatorType) && !unknownType(pb.actuatorType) && pa.actuatorType !== pb.actuatorType) return false;
  if (pa.maxTorqueNm !== null && pb.maxTorqueNm !== null && pa.maxTorqueNm !== pb.maxTorqueNm) return false;
  return true;
}

export interface MergedPair {
  vendor: string | null;
  kept: string;
  merged: string;
}
export interface MergeConflict {
  kept: string;
  merged: string;
  metric: SpecRangeMetricId;
  keptValue: number;
  mergedValue: number;
}

const CONFLICT_METRICS: [SpecRangeMetricId, 'maxTorqueNm' | 'ratedTorqueNm' | 'weightKg' | 'density'][] = [
  ['peak_torque', 'maxTorqueNm'],
  ['rated_torque', 'ratedTorqueNm'],
  ['weight', 'weightKg'],
  ['torque_density', 'density'],
];

/**
 * 같은 제품은 한 건으로 합친다 — 대표는 신뢰 등급이 높은 쪽, 같으면 출처 주소가 있는 쪽, 같으면 카탈로그(로봇에 연결되지 않은) 쪽, 그래도 같으면 id 순.
 * 적용 로봇은 합친다. 한 묶음에 들어가려면 그 묶음의 모든 항목과 같은 제품이어야 한다(A=B, B=C 라고 A=C 로 이어 붙이지 않는다).
 */
export function dedupeComponents(rows: readonly SpecRangeComponentRow[], robotTokens: VendorRobotTokens = new Map(), cfg: MatchConfig = EMPTY_MATCH_CONFIG): { rows: SpecRangeComponentRow[]; duplicate: number; merges: MergedPair[]; conflicts: MergeConflict[] } {
  const sorted = [...rows].sort(byIdThenName);
  const clusters: SpecRangeComponentRow[][] = [];
  for (const r of sorted) {
    const hit = clusters.find((c) => c.every((m) => sameProduct(m, r, robotTokens, cfg)));
    if (hit) hit.push(r);
    else clusters.push([r]);
  }
  const grade = (r: SpecRangeComponentRow) => rankOf(toSpecProduct(r as unknown as RawComponentRow).confidence);
  const hasUrl = (r: SpecRangeComponentRow) => (httpUrl((r.specifications ?? {}).sourceUrl) ? 0 : 1);
  const catalog = (r: SpecRangeComponentRow) => (r.robots.length === 0 ? 0 : 1);
  const out: SpecRangeComponentRow[] = [];
  const merges: MergedPair[] = [];
  const conflicts: MergeConflict[] = [];
  for (const c of clusters) {
    const ordered = [...c].sort((x, y) => grade(x) - grade(y) || hasUrl(x) - hasUrl(y) || catalog(x) - catalog(y) || byIdThenName(x, y));
    const rep = ordered[0]!;
    const robots = [...rep.robots];
    const repProduct = toSpecProduct(rep as unknown as RawComponentRow);
    for (const m of ordered.slice(1)) {
      for (const rb of m.robots) if (!robots.some((x) => x.id === rb.id)) robots.push(rb);
      merges.push({ vendor: rep.vendor, kept: rep.name, merged: m.name });
      const mp = toSpecProduct(m as unknown as RawComponentRow);
      for (const [id, field] of CONFLICT_METRICS) {
        const a = metricValue(repProduct, field);
        const b = metricValue(mp, field);
        if (a !== null && b !== null && Math.abs(a - b) > 1e-9) conflicts.push({ kept: rep.name, merged: m.name, metric: id, keptValue: Number(a.toFixed(4)), mergedValue: Number(b.toFixed(4)) });
      }
    }
    const valueSpread: NonNullable<SpecRangeComponentRow['valueSpread']> = {};
    if (ordered.length > 1) {
      const products = ordered.map((m) => toSpecProduct(m as unknown as RawComponentRow));
      for (const [id, field] of CONFLICT_METRICS) {
        const vals = products.map((pr) => metricValue(pr, field)).filter((v): v is number => v !== null);
        if (vals.length > 1 && Math.max(...vals) - Math.min(...vals) > 1e-9) valueSpread[id] = { lo: Math.min(...vals), hi: Math.max(...vals) };
      }
    }
    out.push({ ...rep, robots, ...(Object.keys(valueSpread).length > 0 ? { valueSpread } : {}) });
  }
  return { rows: out, duplicate: rows.length - clusters.length, merges, conflicts };
}

function buildActuator(ctx: Ctx, rawRows: readonly SpecRangeComponentRow[], robotTokens: VendorRobotTokens): { actuator: SpecRangeResponse['actuator']; merges: MergedPair[]; conflicts: MergeConflict[] } {
  const { rules, req } = ctx;
  const { rows, duplicate, merges, conflicts } = dedupeComponents(rawRows, robotTokens, ctx.cfg);
  const excluded: SpecRangeExcluded = { lg: 0, predicted: 0, lowConfidence: 0, gearOnly: 0, motorOnly: 0, duplicate, unknownType: 0, noPeakTorque: 0 };
  const kept: Prepared[] = [];
  for (const row of rows) {
    const visible = row.robots.filter((r) => r.dataType === 'confirmed' && !isExcludedVendor(r.companyName, req));
    if (isExcludedVendor(row.vendor, req) || (row.robots.length > 0 && visible.length === 0 && row.robots.some((r) => isExcludedVendor(r.companyName, req)))) {
      excluded.lg += 1;
      continue;
    }
    if (row.robots.length > 0 && visible.length === 0) {
      excluded.predicted += 1;
      continue;
    }
    const product = toSpecProduct(row as unknown as RawComponentRow);
    if (product.confidence === null || !req.cohort.allowedConfidence.includes(product.confidence)) {
      excluded.lowConfidence += 1;
      continue;
    }
    if (product.integrationLevel && req.cohort.excludeIntegration.includes(product.integrationLevel)) {
      excluded.gearOnly += 1;
      continue;
    }
    if (product.integrationLevel && rules.extraExcludeIntegration.includes(product.integrationLevel)) {
      excluded.motorOnly += 1;
      continue;
    }
    const sourceUrl = httpUrl((row.specifications ?? {}).sourceUrl);
    kept.push({ row, product, sourceUrl, robots: visible.map((r) => ({ id: r.id, name: r.name })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) });
  }
  const withPeak = kept.filter((x) => metricValue(x.product, 'maxTorqueNm') !== null);
  excluded.noPeakTorque = kept.length - withPeak.length;
  excluded.unknownType = withPeak.filter((x) => !x.product.actuatorType || x.product.actuatorType === 'unknown').length;

  const metrics: SpecRangeMetric[] = rules.metrics.map((m) => {
    let groups: SpecRangeGroup[];
    if (m.groupBy === 'driveType') {
      const byType = new Map<string, Item[]>();
      for (const x of withPeak) {
        const t = x.product.actuatorType;
        if (!t || t === 'unknown') continue;
        const v = metricValue(x.product, m.field)!;
        byType.set(t, [...(byType.get(t) ?? []), toItem(ctx, x, v, valueNoteOf(ctx, x, m.id, m.unit, v))]);
      }
      groups = [...byType.entries()]
        .sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))
        .map(([t, items]) => makeGroup(ctx, { id: t, label: actuatorTypeLabel(t), items, unit: m.unit, metricLabel: m.label, subject: '제품' }));
    } else {
      groups = rules.torqueClasses.map((c) => {
        const items: Item[] = [];
        for (const x of withPeak) {
          if (classOf(rules, x.product.maxTorqueNm!) !== c.id) continue;
          const v = metricValue(x.product, m.field);
          if (v !== null) items.push(toItem(ctx, x, v, valueNoteOf(ctx, x, m.id, m.unit, v)));
        }
        return makeGroup(ctx, { id: c.id, label: c.label, items, unit: m.unit, metricLabel: m.label, subject: '제품' });
      });
    }
    return { id: m.id, label: m.label, unit: m.unit, groupBy: m.groupBy, headline: headlineOf(ctx, { groupBy: m.groupBy, metricLabel: m.label, groups }), groups };
  });

  const t = rules.text;
  const conflictProducts = new Set(metrics.flatMap((m) => m.groups.flatMap((g) => g.evidence.filter((e) => e.valueNote !== null).map((e) => e.componentId)))).size;
  const rangeVars = { trimMin: req.cohort.trim.minSamplesForPercentile, trimMax: req.cohort.trim.minSamplesForPercentile - 1, min: req.cohort.minSamples, p10: req.cohort.trim.lowPercentile, p90: req.cohort.trim.highPercentile };
  const methodLines = [
    t.methodSource,
    t.methodExclude,
    fillTemplate(t.methodExcludeCount, { lg: excluded.lg, predicted: excluded.predicted, low: excluded.lowConfidence, gear: excluded.gearOnly, motor: excluded.motorOnly }),
    ...(excluded.duplicate > 0 ? [fillTemplate(t.methodDuplicate, { n: excluded.duplicate })] : []),
    ...(conflictProducts > 0 ? [fillTemplate(t.methodValueConflict, { n: conflictProducts })] : []),
    fillTemplate(t.methodRange, rangeVars),
    fillTemplate(t.methodClass, { classes: rules.torqueClasses.map((c) => c.label).join(', '), count: rules.torqueClasses.length, n: excluded.noPeakTorque }),
    ...(excluded.unknownType > 0 ? [fillTemplate(t.methodUnknown, { n: excluded.unknownType })] : []),
    t.methodDensity,
  ];
  return { actuator: { metrics, excluded, methodLines }, merges, conflicts };
}

// ── 핸드 ──────────────────────────────────────────────────────────

/** 출처 행 값 글자에서 자유도 숫자를 읽는다('4 DOF 그리퍼' → 4, '22' → 22). 읽을 수 없으면 null */
export function readDofFromSource(text: string | null | undefined): number | null {
  if (typeof text !== 'string') return null;
  const m = /\d+(?:\.\d+)?/.exec(text);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function buildHand(ctx: Ctx, rows: readonly SpecRangeHandRow[]): { hand: SpecRangeResponse['hand']; below: number; mismatches: SpecRangeHandMismatch[] } {
  const { rules, req } = ctx;
  const excluded: SpecRangeHandExcluded = { lg: 0, predicted: 0, noSource: 0, valueMismatch: 0, lowConfidence: 0, unknownType: 0, noDof: 0 };
  const typeIds = new Set(rules.hand.types.map((t) => t.id));
  const pool: SpecRangeHandRow[] = [];
  let below = 0;
  const mismatches: SpecRangeHandMismatch[] = [];
  const isNum = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0;
  for (const r of [...rows].sort((a, b) => (a.robotId < b.robotId ? -1 : a.robotId > b.robotId ? 1 : 0))) {
    if (isExcludedVendor(r.companyName, req)) {
      excluded.lg += 1;
      continue;
    }
    if (r.dataType !== 'confirmed') {
      excluded.predicted += 1;
      continue;
    }
    if (r.handDof !== null && r.fingerCount !== null && r.handDof < r.fingerCount) below += 1;
    if (!r.source) {
      excluded.noSource += 1;
      continue;
    }
    if (r.source.confidence === null || !req.cohort.allowedConfidence.includes(r.source.confidence)) {
      excluded.lowConfidence += 1;
      continue;
    }
    if (!r.handType || !typeIds.has(r.handType)) {
      excluded.unknownType += 1;
      continue;
    }
    // 표시할 값이 출처 행의 값과 같아야 출처가 확인된 로봇이다
    if (isNum(r.handDof)) {
      const sourceDof = readDofFromSource(r.source.value);
      if (sourceDof === null || sourceDof !== r.handDof) {
        excluded.valueMismatch += 1;
        mismatches.push({ robotId: r.robotId, robotName: r.robotName, companyName: r.companyName, sourceValueText: r.source.value ?? null, sourceDof, registeredDof: r.handDof });
        continue;
      }
    }
    pool.push(r);
  }
  const num = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0;
  const gripText = (r: SpecRangeHandRow) => (num(r.gripForceN) ? `파지력 ${withUnit(fmtSpec(r.gripForceN), rules.hand.gripForce.unit)}` : null);
  const dofRows = pool.filter((r) => num(r.handDof));
  excluded.noDof = pool.length - dofRows.length;
  const sourceOf = (r: SpecRangeHandRow) => httpUrl(r.source?.sourceUrl);
  const dofItem = (r: SpecRangeHandRow): Item => ({
    id: r.robotId,
    name: r.robotName,
    vendor: r.companyName,
    value: r.handDof!,
    confidence: r.source?.confidence ?? null,
    sourceUrl: sourceOf(r),
    robots: [],
    detail: [r.fingerCount !== null ? `${r.fingerCount}지` : null, gripText(r)].filter(Boolean).join(', ') || null,
  });
  const m = rules.hand.metric;
  const groups = rules.hand.types.map((t) =>
    makeGroup(ctx, { id: t.id, label: t.label, items: dofRows.filter((r) => r.handType === t.id).map(dofItem), unit: m.unit, metricLabel: m.label, subject: '로봇' }),
  );
  const gripItems: Item[] = pool.filter((r) => num(r.gripForceN)).map((r) => ({
    id: r.robotId,
    name: r.robotName,
    vendor: r.companyName,
    value: r.gripForceN!,
    confidence: r.source?.confidence ?? null,
    sourceUrl: sourceOf(r),
    robots: [],
    detail: [r.handDof !== null ? `자유도 ${withUnit(fmtSpec(r.handDof), m.unit)}` : null].filter(Boolean).join(', ') || null,
  }));
  const gripForce = makeGroup(ctx, { id: 'grip_force', label: rules.hand.gripForce.label, items: gripItems, unit: rules.hand.gripForce.unit, metricLabel: rules.hand.gripForce.label, subject: '로봇' });
  const metric: SpecRangeMetric = { id: 'hand_dof', label: m.label, unit: m.unit, groupBy: 'handType', headline: headlineOf(ctx, { groupBy: 'handType', metricLabel: m.label, groups }), groups };
  const t = rules.text;
  const rangeVars = { trimMin: req.cohort.trim.minSamplesForPercentile, trimMax: req.cohort.trim.minSamplesForPercentile - 1, min: req.cohort.minSamples, p10: req.cohort.trim.lowPercentile, p90: req.cohort.trim.highPercentile };
  const methodLines = [
    t.handSource,
    fillTemplate(t.handExcludeCount, { lg: excluded.lg, predicted: excluded.predicted, nosrc: excluded.noSource, mismatch: excluded.valueMismatch, low: excluded.lowConfidence, unk: excluded.unknownType, nodof: excluded.noDof }),
    fillTemplate(t.methodRange, rangeVars),
    t.handGrip,
  ];
  const coverage = [excluded.valueMismatch > 0 ? fillTemplate(t.handCoverageMismatch, { n: dofRows.length, m: excluded.noSource, x: excluded.valueMismatch }) : fillTemplate(t.handCoverage, { n: dofRows.length, m: excluded.noSource })];
  if (groups.some((g) => g.status === 'insufficient')) coverage.push(fillTemplate(t.handCoverageFew, { min: req.cohort.minSamples }));
  return { hand: { metric, gripForce, excluded, coverageText: coverage.join(' '), methodLines }, below, mismatches };
}

// ── 전체 ──────────────────────────────────────────────────────────

export function buildSpecRanges(
  components: readonly SpecRangeComponentRow[],
  hands: readonly SpecRangeHandRow[],
  rules: SpecRangeRules,
  req: RequirementRules,
  now: Date,
): SpecRangeBuild {
  const cfg = matchConfigOf(rules);
  const companyNames = [...hands.map((h) => h.companyName), ...components.flatMap((c) => c.robots.map((r) => r.companyName))];
  const vendorNames = vendorDisplayNames([...components.map((c) => c.vendor), ...hands.map((h) => h.companyName)], companyNames, cfg);
  const ctx: Ctx = { rules, req, cfg, vendorNames };
  const { actuator, merges, conflicts } = buildActuator(ctx, components, vendorRobotTokens(hands, cfg));
  const { hand, below, mismatches } = buildHand(ctx, hands);
  return {
    response: {
      schemaVersion: SPEC_RANGE_SCHEMA_VERSION,
      rulesVersion: rules.version,
      generatedAt: now.toISOString(),
      text: { readHow: rules.text.readHow, methodTitle: rules.text.methodTitle, handIntro: rules.text.handIntro, noSourceUrl: rules.text.noSourceUrl },
      actuator,
      hand,
    },
    handDofBelowFingers: below,
    mergedPairs: merges,
    mergeConflicts: conflicts,
    handMismatches: mismatches,
  };
}
