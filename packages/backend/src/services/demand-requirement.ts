/**
 * 요구 수준 사양서 계산 — 순수 (DB·시계 접근 없음).
 *
 *  - 규칙 파일(demand-requirement-rules.ts)의 조건과 식으로 요구 수준을 계산한다 (식 계산은 demand-expression.ts)
 *  - 로봇 무게와 가반 하중처럼 DB 공개 사양으로 바꿀 수 있는 조건은 표본이 기준 이상일 때만 중앙값으로 바꾸고 `공개`로 표시한다
 *  - 경쟁 제품 집단: LG 계열, 신뢰 등급 D 이하, 감속기 단품을 뺀 공개 사양. "같은 급"은 두 가지 축으로 잡는다
 *      byWeight: 제품 무게가 요구 무게의 0.6~1.7배 → 피크 토크, 정격 토크 비교
 *      byTorque: 제품 피크 토크가 요구 피크 토크의 0.6~1.7배 → 그 밖의 항목 비교
 *      robotRuntime: 같은 이동 방식 로봇의 가동 시간
 *  - 같은 급 표본이 기준 미만이면 범위를 그리지 않고 `공개 자료 부족`
 */

import type { DemandCondition, DemandJump, DemandNumericItem, DemandSheet, DemandTextItem } from '../types/demand-report.js';
import { evaluateExpression } from './demand-expression.js';
import type { RequirementItemRule, RequirementRules, RequirementSheetRule } from './demand-requirement-rules.js';

// ── 공개 사양 입력 ────────────────────────────────────────────────

export interface SpecProduct {
  id: string;
  name: string;
  vendor: string | null;
  maxTorqueNm: number | null;
  ratedTorqueNm: number | null;
  /** 최대 속도 우선, 없으면 정격 속도 */
  speedRpm: number | null;
  ratedSpeedRpm: number | null;
  weightKg: number | null;
  diameterMm: number | null;
  backdrivable: boolean | null;
  builtInSensors: string[] | null;
  voltageV: number | null;
  communication: string | null;
  actuatorType: string | null;
  integrationLevel: string | null;
  confidence: string | null;
}

export interface SpecRobot {
  id: string;
  name: string;
  vendor: string | null;
  /** bipedal | wheeled | hybrid | null */
  locomotion: string | null;
  weightKg: number | null;
  payloadKg: number | null;
  runtimeH: number | null;
}

export interface SpecFacts {
  products: SpecProduct[];
  robots: SpecRobot[];
}

export const EMPTY_SPEC_FACTS: SpecFacts = { products: [], robots: [] };

// ── 숫자 도우미 ───────────────────────────────────────────────────

/** 중간 값을 보이는 기본 유효숫자 자리 (단계마다 `digits` 로 바꿀 수 있다) */
export const CALC_DIGITS = 4;


function decimalsOf(step: number): number {
  const s = String(step);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

/** 반올림 규칙 적용 (nearest: 가장 가까운 단위, ceil: 올림). 부동소수 오차는 소수 자릿수로 정리 */
export function roundTo(x: number, mode: 'nearest' | 'ceil', step: number): number {
  const q = mode === 'ceil' ? Math.ceil(x / step - 1e-9) : Math.round(x / step + 1e-9);
  return Number((q * step).toFixed(decimalsOf(step)));
}

/**
 * 숫자와 단위 붙이기: 한글 단위(시간, 대, 건 …)와 %, ° 는 붙이고, 그 밖의 기호 단위(Nm, kg, rpm, mm …)는 한 칸 띄운다.
 * 단위가 비어 있으면 숫자만.
 */
export function withUnit(valueText: string, unit: string): string {
  const u = unit.trim();
  if (!u) return valueText;
  return /^[가-힣%°]/.test(u) ? `${valueText}${u}` : `${valueText} ${u}`;
}

/** 천 단위 쉼표, 불필요한 0 제거 */
export function fmtNum(n: number, maxDecimals = 3): string {
  const fixed = Number(n.toFixed(maxDecimals));
  const [i, d] = String(fixed).split('.');
  const sign = i!.startsWith('-') ? '-' : '';
  const int = i!.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${int}${d ? `.${d}` : ''}`;
}

/** 유효숫자 digits 자리까지 (끝의 0 제거, 천 단위 쉼표). 계산식에 실제로 쓴 값을 그 정밀도로 보여 줄 때 쓴다 */
/** (보조) 유효숫자 digits 자리까지 */
export function fmtSig(n: number, digits = 4): string {
  if (!Number.isFinite(n)) return 'NaN';
  return fmtNum(Number(n.toPrecision(digits)), 10);
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** 선형 보간 백분위수 (정렬된 배열, p 는 0~100) */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0]!;
  const pos = ((sorted.length - 1) * p) / 100;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

// ── 집단 ──────────────────────────────────────────────────────────

export function isExcludedVendor(vendor: string | null | undefined, rules: RequirementRules): boolean {
  return !!vendor && new RegExp(rules.cohort.excludeVendorPattern, 'i').test(vendor.trim());
}

/** 경쟁 제품 집단: LG 계열, 추정 등급, 감속기 단품 제외 */
export function cohortProducts(products: readonly SpecProduct[], rules: RequirementRules): SpecProduct[] {
  return products.filter(
    (p) =>
      !isExcludedVendor(p.vendor, rules) &&
      p.confidence !== null &&
      rules.cohort.allowedConfidence.includes(p.confidence) &&
      !(p.integrationLevel && rules.cohort.excludeIntegration.includes(p.integrationLevel)),
  );
}

/** DB 대체에 쓰는 로봇: LG 계열 제외, 시트와 같은 이동 방식 (혼합형은 제외) */
export function cohortRobots(robots: readonly SpecRobot[], rules: RequirementRules, locomotion: readonly string[]): SpecRobot[] {
  if (locomotion.length === 0) return [];
  return robots.filter((r) => !isExcludedVendor(r.vendor, rules) && r.locomotion !== null && locomotion.includes(r.locomotion));
}

function metricValue(p: SpecProduct, metric: NonNullable<RequirementItemRule['range']>['metric']): number | null {
  switch (metric) {
    case 'maxTorqueNm':
      return p.maxTorqueNm;
    case 'ratedTorqueNm':
      return p.ratedTorqueNm;
    case 'ratedSpeed':
      return p.ratedSpeedRpm ?? p.speedRpm;
    case 'speedRpm':
      return p.speedRpm;
    case 'weightKg':
      return p.weightKg;
    case 'diameterMm':
      return p.diameterMm;
    case 'density':
      return p.maxTorqueNm !== null && p.weightKg !== null && p.weightKg > 0 ? p.maxTorqueNm / p.weightKg : null;
    default:
      return null;
  }
}

export interface ValueRange {
  n: number;
  lo: number | null;
  hi: number | null;
}

/** 표본 수와 범위. 표본이 기준 미만이면 lo, hi 는 null. 표본 8 이상이면 P10~P90, 아니면 최소~최대 */
export function rangeOfValues(values: readonly number[], rules: RequirementRules): ValueRange {
  const n = values.length;
  if (n < rules.cohort.minSamples) return { n, lo: null, hi: null };
  const sorted = [...values].sort((a, b) => a - b);
  if (n >= rules.cohort.trim.minSamplesForPercentile) {
    return { n, lo: percentile(sorted, rules.cohort.trim.lowPercentile), hi: percentile(sorted, rules.cohort.trim.highPercentile) };
  }
  return { n, lo: sorted[0]!, hi: sorted[n - 1]! };
}

export type Verdict = 'harder' | 'inside' | 'met' | 'unknown';

/** dir=min: 클수록 어려움, dir=max: 작을수록 어려움 */
export function judgeVerdict(dir: 'min' | 'max', req: number, lo: number | null, hi: number | null): Verdict {
  if (lo === null || hi === null) return 'unknown';
  const inside = req >= lo && req <= hi;
  if (dir === 'min') return req > hi ? 'harder' : inside ? 'inside' : 'met';
  return req < lo ? 'harder' : inside ? 'inside' : 'met';
}

const VERDICT_LABEL = {
  harder: '경쟁 제품보다 높은 수준',
  inside: '경쟁 범위 안',
  met: '경쟁 제품이 이미 충족',
  unknown: '공개 자료 부족',
} as const;

// ── 조건·식 계산 ──────────────────────────────────────────────────

/** 한 단계의 결과를 맞추는 규칙 (nearest: 반올림, ceil: 올림) */
export interface StepRounding {
  mode: 'nearest' | 'ceil';
  step: number;
}

export function roundingRuleText(r: StepRounding): string {
  return `${fmtNum(r.step, 4)} 단위 ${r.mode === 'ceil' ? '올림' : '반올림'}`;
}

export interface SheetValues {
  /** 식에 쓰는 원래 값 (반올림 전) */
  raw: Record<string, number>;
  /** 화면에 보이는 값 (반올림 후) */
  display: Record<string, number>;
  conditions: DemandCondition[];
  /** DB 대체에 쓰인 표본 수 (대체된 조건만) */
  dbSamples: Record<string, number>;
  /** 단계별 결과를 맞춘 규칙 (환산 근거 문구에 밝힌다) */
  rounding: Record<string, StepRounding>;
}

function dbMedian(metric: 'robot_weight_kg' | 'robot_payload_kg', robots: readonly SpecRobot[]): { n: number; value: number | null } {
  const vals = robots.map((r) => (metric === 'robot_weight_kg' ? r.weightKg : r.payloadKg)).filter((v): v is number => typeof v === 'number' && v > 0);
  return { n: vals.length, value: median(vals) };
}

export function computeSheetValues(sheet: RequirementSheetRule, rules: RequirementRules, facts: SpecFacts): SheetValues {
  const robots = cohortRobots(facts.robots, rules, sheet.locomotion);
  const raw: Record<string, number> = { ...rules.constants };
  const display: Record<string, number> = {};
  const conditions: DemandCondition[] = [];
  const dbSamples: Record<string, number> = {};
  const rounding: Record<string, StepRounding> = {};

  for (const c of sheet.conditions) {
    let value = c.value;
    let kind: 'public' | 'assumed' = c.kind;
    let rationale = c.rationale;
    let source: { label: string; url: string | null } | null = c.kind === 'public' && c.source ? { label: c.source.label, url: c.source.url } : null;
    if (c.db && value !== null) {
      const { n, value: med } = dbMedian(c.db.metric, robots);
      if (med !== null && n >= rules.cohort.minSamples) {
        let v = med;
        let clamped = false;
        if (c.db.min !== undefined && v < c.db.min) {
          v = c.db.min;
          clamped = true;
        }
        if (c.db.max !== undefined && v > c.db.max) {
          v = c.db.max;
          clamped = true;
        }
        value = Number(v.toFixed(2));
        kind = 'public';
        rationale = `공개 사양 ${n}종 중앙값${clamped ? `, 상한과 하한 적용` : ''}`;
        source = c.dbSource ? { label: c.dbSource.label, url: c.dbSource.url } : null;
        dbSamples[c.id] = n;
      }
    }
    if (value !== null) {
      raw[c.id] = value;
      display[c.id] = value;
    }
    const text = value === null ? c.label : c.label.replace('{v}', fmtNum(Number((value * c.scale).toFixed(4))));
    conditions.push({ text, kind, kindLabel: kind === 'public' ? '공개' : '가정', source: kind === 'public' ? source : null, rationale });
  }

  // 표시값 연쇄: 각 단계의 값을 사람이 읽는 자리(유효숫자 digits, 기본 CALC_DIGITS)로 맞추고, 다음 단계는 그 표시값을 입력으로 쓴다.
  // 그래서 화면에 보이는 환산 근거 줄을 위에서부터 차례로 계산한 결과가 곧 요구 수준이다.
  for (const s of sheet.steps) {
    let scope = raw;
    if (s.fromDisplay) {
      // 이 단계는 앞 단계의 화면 값으로 계산한다 (단계 id 만 표시값으로 덮어쓴다)
      scope = { ...raw };
      for (const id of Object.keys(display)) if (sheet.steps.some((p) => p.id === id)) scope[id] = display[id]!;
    }
    let value: number;
    try {
      value = evaluateExpression(s.expr, scope);
    } catch (e) {
      // 화면 값이 0 이라 나눌 수 없는 경우에만 맞추기 전 값으로 되돌린다. 그래도 안 되면 오류를 그대로 낸다
      if (!s.fromDisplay) throw e;
      value = evaluateExpression(s.expr, raw);
    }
    const v = Number(value.toPrecision(s.digits ?? CALC_DIGITS));
    raw[s.id] = v;
    display[s.id] = s.round ? roundTo(v, s.round.mode, s.round.step) : v;
    rounding[s.id] = s.round ?? { mode: 'nearest', step: 0 };
  }
  return { raw, display, conditions, dbSamples, rounding };
}

/**
 * 환산 근거 문구의 자리표시자를 값으로 바꾼다.
 *  - `{id}`: 화면 값(맞춤 규칙을 적용한 뒤)
 *  - `{id.raw}`: 맞추기 전, 이 줄에 보이는 값 (표시값 연쇄의 값이라 다음 줄의 입력과 같다)
 *  - `{id.rule}`: 결과를 맞춘 규칙 (예: `5 단위 반올림`)
 * 알 수 없는 표시자가 남으면 오류로 처리한다.
 */
export function renderCalc(template: string, values: Pick<SheetValues, 'raw' | 'display'> & Partial<Pick<SheetValues, 'rounding'>>): string {
  // 맞춤 전후 값이 같으면 `→ {id} … ({id.rule})` 부분을 줄에서 뺀다 (예: `= 10 Nm × 1.2 = 12 Nm`)
  const trimmed = template.replace(/= \{([a-z][a-z0-9_]*)\.raw\}([^{}→=]*?) → \{\1\}([^{}→=]*?) \(\{\1\.rule\}\)/g, (m, id: string, unitA: string, unitB: string) => {
    const a = values.raw[id];
    const b = values.display[id];
    return a !== undefined && b !== undefined && a === b && unitA === unitB ? `= {${id}.raw}${unitA}` : m;
  });
  const out = trimmed.replace(/\{([a-z][a-z0-9_]*)(\.raw|\.rule)?\}/g, (_m, id: string, kind: string | undefined) => {
    if (kind === '.rule') {
      const r = values.rounding?.[id];
      return r && r.step > 0 ? roundingRuleText(r) : '';
    }
    if (kind === '.raw') return fmtNum(values.raw[id] ?? NaN, 10);
    return fmtNum(values.display[id] ?? NaN, 10);
  });
  if (/[{}]/.test(out)) throw new Error(`calc template has an unresolved placeholder: ${template}`);
  return out;
}

// ── 경쟁 제품 범위 ────────────────────────────────────────────────

export interface CompetitorContext {
  rules: RequirementRules;
  sheet: RequirementSheetRule;
  /** 집단을 통과한 제품 */
  pool: SpecProduct[];
  robots: SpecRobot[];
  reqWeight: number;
  reqPeak: number;
}

export function sameClassByWeight(ctx: Pick<CompetitorContext, 'pool' | 'reqWeight' | 'rules'>): SpecProduct[] {
  const { low, high } = ctx.rules.cohort.classWindow;
  return ctx.pool.filter((p) => p.weightKg !== null && p.weightKg >= low * ctx.reqWeight - 1e-9 && p.weightKg <= high * ctx.reqWeight + 1e-9);
}

export function sameClassByTorque(ctx: Pick<CompetitorContext, 'pool' | 'reqPeak' | 'rules'>): SpecProduct[] {
  const { low, high } = ctx.rules.cohort.classWindow;
  return ctx.pool.filter((p) => p.maxTorqueNm !== null && p.maxTorqueNm >= low * ctx.reqPeak - 1e-9 && p.maxTorqueNm <= high * ctx.reqPeak + 1e-9);
}

function competitorOf(item: RequirementItemRule, ctx: CompetitorContext): DemandNumericItem['competitor'] {
  const { minSamples, classWindow } = ctx.rules.cohort;
  if (!item.range) {
    return { status: 'insufficient', n: 0, lo: null, hi: null, rangeText: '공개 자료 부족', basisText: '이 항목은 공개된 사양 자료가 없어 비교하지 못했습니다' };
  }
  let values: number[] = [];
  let basis = '';
  if (item.range.group === 'robotRuntime') {
    const robots = cohortRobots(ctx.robots, ctx.rules, ctx.sheet.locomotion);
    values = robots.map((r) => r.runtimeH).filter((v): v is number => typeof v === 'number' && v > 0);
    basis = `같은 이동 방식의 공개 로봇 ${values.length}종`;
  } else if (item.range.group === 'byWeight') {
    const cls = sameClassByWeight(ctx);
    values = cls.map((p) => metricValue(p, item.range!.metric)).filter((v): v is number => v !== null);
    basis = `무게 ${fmtNum(classWindow.low * ctx.reqWeight, 2)}~${fmtNum(classWindow.high * ctx.reqWeight, 2)} kg급 공개 제품 ${values.length}종`;
  } else {
    const cls = sameClassByTorque(ctx);
    values = cls.map((p) => metricValue(p, item.range!.metric)).filter((v): v is number => v !== null);
    basis = `피크 토크 ${fmtNum(classWindow.low * ctx.reqPeak, 1)}~${fmtNum(classWindow.high * ctx.reqPeak, 1)} Nm급 공개 제품 ${values.length}종`;
  }
  const r = rangeOfValues(values, ctx.rules);
  if (r.lo === null || r.hi === null) {
    return { status: 'insufficient', n: r.n, lo: null, hi: null, rangeText: '공개 자료 부족', basisText: `${basis}, ${minSamples}종 이상이어야 범위를 보입니다` };
  }
  const loText = fmtNum(r.lo, 2);
  const hiText = fmtNum(r.hi, 2);
  return {
    status: 'ok',
    n: r.n,
    lo: Number(r.lo.toFixed(3)),
    hi: Number(r.hi.toFixed(3)),
    // 최소와 최대가 같으면 범위가 아니라 값 하나로 적는다
    rangeText: loText === hiText ? withUnit(loText, item.unit) : withUnit(`${loText}~${hiText}`, item.unit),
    basisText: basis,
  };
}

const TYPE_LABEL_KO: Record<string, string> = {
  harmonic: '하모닉',
  qdd: '준직접 구동(QDD)',
  direct_drive: '직접 구동',
  cycloidal: '사이클로이드',
  planetary: '유성',
  bldc_gearbox: '모터와 기어박스 결합',
  linear_screw: '직선 구동(스크류)',
  tendon: '와이어 구동',
  hydraulic: '유압',
  series_elastic: '직렬 탄성',
  servo: '서보',
  unknown: '분류 미상',
};
export const actuatorTypeLabel = (t: string): string => TYPE_LABEL_KO[t] ?? t;

const COMM_PATTERNS: [string, RegExp][] = [
  ['EtherCAT', /ethercat/i],
  ['CAN', /\bcan\b|canopen|can-fd|canfd/i],
  ['RS485', /rs-?485/i],
  ['UART', /uart|rs-?232/i],
];

function textCompetitor(kind: 'none' | 'typeDistribution' | 'voltageComm' | 'torqueSensor' | 'tempSensor', ctx: CompetitorContext): { text: string; status: 'ok' | 'insufficient' } {
  const min = ctx.rules.cohort.minSamples;
  const insufficient = { text: '공개 자료 부족', status: 'insufficient' as const };
  if (kind === 'none') return insufficient;
  const cls = sameClassByTorque(ctx);
  if (kind === 'typeDistribution') {
    const known = cls.filter((p) => p.actuatorType && p.actuatorType !== 'unknown');
    if (known.length < min) return insufficient;
    const counts = new Map<string, number>();
    for (const p of known) counts.set(p.actuatorType!, (counts.get(p.actuatorType!) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3);
    return { text: `같은 급 공개 제품 ${known.length}종 가운데 ${top.map(([t, n]) => `${actuatorTypeLabel(t)} ${n}종`).join(', ')}`, status: 'ok' };
  }
  if (kind === 'voltageComm') {
    const volts = cls.map((p) => p.voltageV).filter((v): v is number => typeof v === 'number' && v > 0);
    const comms = cls.filter((p) => p.communication);
    if (volts.length + comms.length < min) return insufficient;
    const parts: string[] = [];
    if (volts.length >= 1) parts.push(`전압 ${fmtNum(Math.min(...volts), 1)}~${fmtNum(Math.max(...volts), 1)} V (${volts.length}종)`);
    const tally = COMM_PATTERNS.map(([label, re]) => [label, comms.filter((p) => re.test(p.communication!)).length] as const).filter(([, n]) => n > 0);
    if (tally.length > 0) parts.push(`통신 ${tally.map(([l, n]) => `${l} ${n}종`).join(', ')}`);
    if (parts.length === 0) return insufficient;
    return { text: parts.join(', '), status: 'ok' };
  }
  const re = kind === 'torqueSensor' ? /torque|토크/i : /temp|thermal|온도/i;
  const known = cls.filter((p) => p.builtInSensors && p.builtInSensors.length > 0);
  if (known.length < min) return insufficient;
  const hit = known.filter((p) => p.builtInSensors!.some((s) => re.test(s))).length;
  return { text: `센서를 밝힌 같은 급 공개 제품 ${known.length}종 가운데 ${kind === 'torqueSensor' ? '토크' : '온도'} 센서 포함 ${hit}종`, status: 'ok' };
}

// ── 사양서 조립 ───────────────────────────────────────────────────

export interface BuiltSheet {
  sheet: DemandSheet;
  /** 비교 가능한 핵심 항목이 하나라도 있는가 (사양 카드 자격) */
  hasComparableKey: boolean;
  /** 앞서는 핵심 항목(요구가 경쟁 제품 범위보다 어려운 것 중 가장 앞) */
  leadItem: { item: DemandNumericItem; rule: RequirementItemRule } | null;
  values: SheetValues;
  rule: RequirementSheetRule;
}

export function competitorNoteKo(rules: RequirementRules): string {
  const { low, high } = rules.cohort.classWindow;
  return `경쟁 제품의 공개 범위는 DB에 등록된 제조사 공개 사양 가운데 같은 급인 제품으로 계산합니다. 같은 급은 요구 수준의 ${low}~${high}배 범위(피크 토크 요구는 무게, 그 밖의 항목은 피크 토크 기준)이며, 표본이 ${rules.cohort.minSamples}종보다 적으면 공개 자료 부족으로 표시합니다. LG 계열 제품은 경쟁 제품에서 제외했습니다.`;
}

export function buildSheet(sheet: RequirementSheetRule, rules: RequirementRules, facts: SpecFacts, casesJump: DemandJump): BuiltSheet {
  const values = computeSheetValues(sheet, rules, facts);
  const ctx: CompetitorContext = {
    rules,
    sheet,
    pool: cohortProducts(facts.products, rules),
    robots: facts.robots,
    reqWeight: values.display.weight ?? NaN,
    reqPeak: values.display.peak ?? NaN,
  };

  const items: DemandNumericItem[] = [];
  let leadItem: BuiltSheet['leadItem'] = null;
  let hasComparableKey = false;
  for (const rule of sheet.items) {
    const value = values.display[rule.ref] ?? NaN;
    const competitor = competitorOf(rule, ctx);
    const verdictId = judgeVerdict(rule.dir, value, competitor.lo, competitor.hi);
    const item: DemandNumericItem = {
      id: rule.id,
      label: rule.label,
      isKey: rule.key,
      value,
      valueText: fmtNum(value, 3),
      unit: rule.unit,
      dir: rule.dir,
      dirLabel: rule.dir === 'min' ? '이상' : '이하',
      competitor,
      verdict: { id: verdictId, label: VERDICT_LABEL[verdictId], isTop: verdictId === 'harder' },
    };
    items.push(item);
    if (rule.key && verdictId !== 'unknown') hasComparableKey = true;
    if (rule.key && verdictId === 'harder' && !leadItem) leadItem = { item, rule };
  }

  const textItems: DemandTextItem[] = sheet.textItems.map((t) => {
    const c = textCompetitor(t.probe, ctx);
    return { id: t.id, label: t.label, requirement: t.requirement, competitor: c.text, competitorStatus: c.status };
  });

  const keyItems = items.filter((i) => i.isKey).map((i) => i.label).slice(0, 3);

  const built: DemandSheet = {
    id: sheet.id,
    useLabel: sheet.useLabel,
    who: sheet.who,
    joint: sheet.joint,
    stance: null,
    stanceLabel: null,
    cases: casesJump,
    keyItems,
    conditions: values.conditions,
    calc: sheet.calc.map((c) => ({ label: c.label, text: renderCalc(c.text, values) })),
    items,
    textItems,
    competitorNote: competitorNoteKo(rules),
  };
  return { sheet: built, hasComparableKey, leadItem, values, rule: sheet };
}

/** 앵커 문구 (예: `운반 중량 15 kg`) — 조사를 붙이지 않는 위치에 둔다 */
export function anchorText(sheet: RequirementSheetRule, values: Pick<SheetValues, 'display'>): string {
  const v = values.display[sheet.anchor.ref] ?? NaN;
  return `${sheet.anchor.label} ${withUnit(fmtNum(v, 3), sheet.anchor.unit)}`.trim();
}

/** 사용 목록의 한 줄 요약: `피크 토크 125 Nm · 무게 1.8 kg` */
export function headlineOf(items: readonly DemandNumericItem[]): string {
  const peak = items.find((i) => i.id === 'peak');
  const weight = items.find((i) => i.id === 'weight');
  return [peak, weight]
    .filter((i): i is DemandNumericItem => !!i)
    .map((i) => `${i.label} ${withUnit(i.valueText, i.unit)}`)
    .join(' · ');
}
