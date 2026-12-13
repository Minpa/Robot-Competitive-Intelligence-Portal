/**
 * 공개 사양 범위 막대 조립 — DB 행(원시) → 응답 (순수: DB·네트워크·시계 접근 없음, 시각은 인자로 받는다).
 *
 *  - 액추에이터: 공급사와 정규화한 이름이 같은 제품은 한 건으로 센다. LG 계열, 예측 로봇 전용, 신뢰 등급 D 이하,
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
  SpecRangeMetric,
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
}

/** 핸드 자유도 출처 행(ci_values) — 없으면 null */
export interface SpecRangeHandSource {
  confidence: string | null;
  sourceUrl: string | null;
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
}

interface Ctx {
  rules: SpecRangeRules;
  req: RequirementRules;
}

function makeGroup(ctx: Ctx, args: { id: string; label: string; items: Item[]; unit: string; metricLabel: string; subject: string }): SpecRangeGroup {
  const { rules, req } = ctx;
  const { items, unit } = args;
  const vendors = new Set(items.map((i) => normName(i.vendor)).filter((v) => v !== ''));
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
  let best: SpecRangeGroup | null = null;
  for (const g of args.groups) if (g.status === 'ok' && (best === null || g.n > best.n)) best = g;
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

function toItem(x: Prepared, value: number): Item {
  return { id: x.row.id, name: x.row.name, vendor: x.row.vendor, value, confidence: x.product.confidence, sourceUrl: x.sourceUrl, robots: x.robots, detail: null };
}

/** 같은 공급사·같은 정규화 이름은 한 건 — 신뢰 등급이 높은 쪽을 남기고 로봇 목록은 합친다 */
export function dedupeComponents(rows: readonly SpecRangeComponentRow[]): { rows: SpecRangeComponentRow[]; duplicate: number } {
  const sorted = [...rows].sort(byIdThenName);
  const byKey = new Map<string, SpecRangeComponentRow>();
  for (const r of sorted) {
    const key = `${normName(r.vendor)}|${normName(r.name)}`;
    const hit = byKey.get(key);
    if (!hit) {
      byKey.set(key, { ...r, robots: [...r.robots] });
      continue;
    }
    const better = rankOf(toSpecProduct(r as unknown as RawComponentRow).confidence) < rankOf(toSpecProduct(hit as unknown as RawComponentRow).confidence);
    const robots = [...hit.robots];
    for (const rb of r.robots) if (!robots.some((x) => x.id === rb.id)) robots.push(rb);
    byKey.set(key, better ? { ...r, robots } : { ...hit, robots });
  }
  return { rows: [...byKey.values()], duplicate: rows.length - byKey.size };
}

function buildActuator(ctx: Ctx, rawRows: readonly SpecRangeComponentRow[]): SpecRangeResponse['actuator'] {
  const { rules, req } = ctx;
  const { rows, duplicate } = dedupeComponents(rawRows);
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
        byType.set(t, [...(byType.get(t) ?? []), toItem(x, v)]);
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
          if (v !== null) items.push(toItem(x, v));
        }
        return makeGroup(ctx, { id: c.id, label: c.label, items, unit: m.unit, metricLabel: m.label, subject: '제품' });
      });
    }
    return { id: m.id, label: m.label, unit: m.unit, groupBy: m.groupBy, headline: headlineOf(ctx, { groupBy: m.groupBy, metricLabel: m.label, groups }), groups };
  });

  const t = rules.text;
  const rangeVars = { trimMin: req.cohort.trim.minSamplesForPercentile, trimMax: req.cohort.trim.minSamplesForPercentile - 1, min: req.cohort.minSamples, p10: req.cohort.trim.lowPercentile, p90: req.cohort.trim.highPercentile };
  const methodLines = [
    t.methodSource,
    t.methodExclude,
    fillTemplate(t.methodExcludeCount, { lg: excluded.lg, predicted: excluded.predicted, low: excluded.lowConfidence, gear: excluded.gearOnly, motor: excluded.motorOnly, dup: excluded.duplicate }),
    fillTemplate(t.methodRange, rangeVars),
    fillTemplate(t.methodClass, { classes: rules.torqueClasses.map((c) => c.label).join(', '), n: excluded.noPeakTorque }),
    ...(excluded.unknownType > 0 ? [fillTemplate(t.methodUnknown, { n: excluded.unknownType })] : []),
    t.methodDensity,
  ];
  return { metrics, excluded, methodLines };
}

// ── 핸드 ──────────────────────────────────────────────────────────

function buildHand(ctx: Ctx, rows: readonly SpecRangeHandRow[]): { hand: SpecRangeResponse['hand']; below: number } {
  const { rules, req } = ctx;
  const excluded: SpecRangeHandExcluded = { lg: 0, predicted: 0, noSource: 0, lowConfidence: 0, unknownType: 0, noDof: 0 };
  const typeIds = new Set(rules.hand.types.map((t) => t.id));
  const pool: SpecRangeHandRow[] = [];
  let below = 0;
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
    fillTemplate(t.handExcludeCount, { lg: excluded.lg, predicted: excluded.predicted, nosrc: excluded.noSource, low: excluded.lowConfidence, unk: excluded.unknownType, nodof: excluded.noDof }),
    fillTemplate(t.methodRange, rangeVars),
    t.handGrip,
  ];
  return { hand: { metric, gripForce, excluded, methodLines }, below };
}

// ── 전체 ──────────────────────────────────────────────────────────

export function buildSpecRanges(
  components: readonly SpecRangeComponentRow[],
  hands: readonly SpecRangeHandRow[],
  rules: SpecRangeRules,
  req: RequirementRules,
  now: Date,
): SpecRangeBuild {
  const ctx: Ctx = { rules, req };
  const actuator = buildActuator(ctx, components);
  const { hand, below } = buildHand(ctx, hands);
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
  };
}
