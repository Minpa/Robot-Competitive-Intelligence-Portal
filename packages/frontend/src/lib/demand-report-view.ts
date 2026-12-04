/**
 * 폼팩터별 수요 리포트의 순수 계산 — 막대 길이, 히트맵 단계, 분기 차트 좌표, 범위 막대 위치, 근거 점, 표시 순서.
 * 화면 문장은 서버가 만들어 주며, 이 파일은 숫자를 그림 좌표로 바꾸는 일만 한다.
 */

import { DEMAND_STANCE_LABEL_KO } from '@/types/demand-taxonomy';
import type { DemandQuarterBar, DemandNumericItem, DemandStanceId, DemandWeightLevel } from '@/types/demand-report';
import { MATRIX_HUE, formatCount } from '@/lib/demand-view';

/** 가장 긴 막대가 차지하는 폭(%) */
export const FORM_BAR_MAX_PCT = 66;
export const SCALE_BAR_MAX_PCT = 82;

/** 막대 길이(%) — 0건은 0, 1건 이상은 눈에 보이는 최소 길이를 둔다 */
export function barPercent(count: number, max: number, cap = FORM_BAR_MAX_PCT): number {
  if (!Number.isFinite(count) || count <= 0 || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(1.5, Math.min(cap, (count / max) * cap));
}

/** 실증·현장 사용 분할 막대의 두 조각 비율 — 0건인 쪽도 선이 보이게 아주 작은 값을 둔다 */
export function splitFlex(pilot: number, field: number): [number, number] {
  return [pilot > 0 ? pilot : 0.02, field > 0 ? field : 0.02];
}

export function maxCount(values: readonly number[]): number {
  return values.reduce((a, b) => (b > a ? b : a), 0);
}

/** 근거의 무게 점 3개 중 켜진 개수 */
export function weightDots(level: DemandWeightLevel): [boolean, boolean, boolean] {
  return [level >= 1, level >= 2, level >= 3];
}

/** 표시 라벨 — 서버 문구와 상관없이 분류 체계의 두 문구만 쓴다 */
export function stanceText(stance: DemandStanceId): string {
  return DEMAND_STANCE_LABEL_KO[stance];
}

// ── 산업별 히트맵 ─────────────────────────────────────────────────

/** 단계(1~5) → 바탕색 농도. 글자는 단계 4부터 흰색(대비 4.5:1 이상) */
const HEAT_ALPHA = [0.18, 0.34, 0.52, 0.78, 1] as const;

function tintOnWhite(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * alpha + 255 * (1 - alpha));
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

export function heatStyle(level: number): { background: string; color: string } {
  const l = Math.min(5, Math.max(1, Math.round(level)));
  return { background: tintOnWhite(MATRIX_HUE, HEAT_ALPHA[l - 1]!), color: l >= 4 ? '#FFFFFF' : '#1F2328' };
}

// ── 분기별 차트 ───────────────────────────────────────────────────

export const CHART_HEIGHT = 230;
const CHART_LEFT = 30;
const CHART_RIGHT = 6;
const CHART_TOP = 24;
const CHART_BOTTOM = 44;
const BAR_ROUND = 4;
/** 누적 구간 사이 틈(px) */
const STACK_GAP = 2;

export interface ChartBarLayout {
  index: number;
  quarter: string;
  label: string;
  fullLabel: string;
  isCurrent: boolean;
  cx: number;
  x0: number;
  width: number;
  /** 값 0 의 y(축 바닥) */
  y0: number;
  /** 실증 윗면 y */
  yPilot: number;
  /** 합계 윗면 y */
  yTop: number;
  pilot: number;
  field: number;
  total: number;
  opacity: number;
  /** 실증 막대의 위쪽 모서리를 둥글게 하는가(현장 사용이 없을 때) */
  pilotRounded: boolean;
  /** 현장 사용 조각의 경로(위쪽만 둥글다, 실증과 2px 틈). 없으면 '' */
  fieldPath: string;
  labelY: number;
  currentTickY: number;
  step: number;
}

export interface QuarterChartLayout {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  axisTop: number;
  ticks: { value: number; y: number }[];
  bars: ChartBarLayout[];
}

/** 축 위쪽 끝 — 가장 큰 합계를 4의 배수로 올려 눈금 다섯 개(0 포함)가 정수가 되게 한다 */
export function niceAxisTop(maxTotal: number): number {
  return Math.ceil(Math.max(0, maxTotal) / 4) * 4 || 4;
}

export function clampChartWidth(hostWidth: number): number {
  if (!Number.isFinite(hostWidth) || hostWidth <= 0) return 640;
  return Math.max(280, Math.min(640, Math.floor(hostWidth)));
}

/** 분기별 누적 막대 좌표 — 시안과 같은 규칙(실증 아래·현장 사용 위, 2px 틈, 위쪽만 둥근 모서리, 진행 중 분기는 옅게) */
export function quarterChartLayout(bars: readonly DemandQuarterBar[], width: number): QuarterChartLayout {
  const W = clampChartWidth(width);
  const H = CHART_HEIGHT;
  const totals = bars.map((b) => b.pilot.count + b.field.count);
  const axisTop = niceAxisTop(maxCount(totals));
  const y = (n: number) => CHART_TOP + (H - CHART_TOP - CHART_BOTTOM) * (1 - n / axisTop);
  const step = (W - CHART_LEFT - CHART_RIGHT) / Math.max(1, bars.length);
  const bw = Math.min(40, step * 0.42);
  const ticks = [0, 1, 2, 3, 4].map((k) => {
    const value = (axisTop / 4) * k;
    return { value, y: y(value) };
  });
  const laid = bars.map((b, i): ChartBarLayout => {
    const cx = CHART_LEFT + step * (i + 0.5);
    const x0 = cx - bw / 2;
    const pilot = b.pilot.count;
    const field = b.field.count;
    const yPilot = y(pilot);
    const yTop = y(pilot + field);
    const fieldPath =
      field > 0
        ? `M${x0},${yPilot - STACK_GAP} V${yTop + BAR_ROUND} Q${x0},${yTop} ${x0 + BAR_ROUND},${yTop} H${x0 + bw - BAR_ROUND} Q${x0 + bw},${yTop} ${x0 + bw},${yTop + BAR_ROUND} V${yPilot - STACK_GAP} Z`
        : '';
    return {
      index: i,
      quarter: b.quarter,
      label: b.label,
      fullLabel: b.fullLabel,
      isCurrent: b.isCurrent,
      cx,
      x0,
      width: bw,
      y0: y(0),
      yPilot,
      yTop,
      pilot,
      field,
      total: pilot + field,
      opacity: b.isCurrent ? 0.5 : 1,
      pilotRounded: field === 0,
      fieldPath,
      labelY: H - CHART_BOTTOM + 18,
      currentTickY: H - CHART_BOTTOM + 34,
      step,
    };
  });
  return { width: W, height: H, left: CHART_LEFT, right: CHART_RIGHT, top: CHART_TOP, bottom: CHART_BOTTOM, axisTop, ticks, bars: laid };
}

// ── 범위 막대(요구 수준 대 경쟁 제품의 공개 범위) ───────────────────

export interface RangeBarLayout {
  /** 모두 0~100(%) */
  bandLeft: number;
  bandWidth: number;
  markerLeft: number;
}

/** 요구 수준과 경쟁 범위가 모두 들어가도록 양쪽에 14% 여백을 둔 가로축 위의 위치 */
export function rangeBarLayout(requirement: number, lo: number, hi: number): RangeBarLayout {
  const a = Math.min(lo, requirement);
  const b = Math.max(hi, requirement);
  const pad = (b - a) * 0.14 || 1;
  const d0 = a - pad;
  const d1 = b + pad;
  const x = (v: number) => ((v - d0) / (d1 - d0)) * 100;
  return { bandLeft: x(lo), bandWidth: x(hi) - x(lo), markerLeft: x(requirement) };
}

/** 숫자와 단위 — 한글 단위와 %, ° 는 붙이고 그 밖의 기호 단위(Nm, kg …)는 한 칸 띄운다 (서버의 withUnit 과 같은 규칙) */
export function joinUnit(value: string, unit: string): string {
  const u = unit.trim();
  if (!u) return value;
  return /^[가-힣%°]/.test(u) ? `${value}${u}` : `${value} ${u}`;
}

export function rangeBarAriaLabel(item: Pick<DemandNumericItem, 'unit' | 'value'> & { lo: number; hi: number }): string {
  const lo = formatPlain(item.lo);
  const hi = formatPlain(item.hi);
  const range = lo === hi ? joinUnit(lo, item.unit) : joinUnit(`${lo}~${hi}`, item.unit);
  return `경쟁 제품 ${range}, 요구 수준 ${joinUnit(formatPlain(item.value), item.unit)}`;
}

function formatPlain(n: number): string {
  return String(Math.round(n * 1000) / 1000).replace('-', '−');
}

/** 요구 수준 표시 — valueText 가 단위까지 포함하면 그대로, 아니면 단위를 붙인다 */
export function requirementText(item: Pick<DemandNumericItem, 'valueText' | 'unit'>): string {
  const v = item.valueText.trim();
  const u = item.unit.trim();
  if (!u || v.endsWith(u)) return v;
  return joinUnit(v, u);
}

/** 환산 근거 한 줄 — 서버가 '=' 없이 식만 주어도 '정적 토크 = …' 모양으로 읽히게 한다 */
export function calcLineText(text: string, label: string): string {
  let t = text.trim();
  if (label && t.startsWith(label)) t = t.slice(label.length).trim();
  return /^[=≈]/.test(t) ? t : `= ${t}`;
}

/** 줄여서 쓰는 건수 문장 — '근거 보통 · 6건 가운데 공식 발표 2건' 같은 서버 문장이 없을 때의 대비용 */
export function weightFallbackSentence(label: string, total: number, official: number): string {
  return `${label} · ${formatCount(total)}건 가운데 공식 발표 ${formatCount(official)}건`;
}

// ── 목차·스크롤 ───────────────────────────────────────────────────

/** 구역 id 에서 제목 요소 id 를 만든다 */
export function titleIdOf(sectionId: string): string {
  return `${sectionId}-title`;
}

export const LIST_SECTION_ID = 'demand-list';
export const SUMMARY_SECTION_ID = 'demand-summary';
export const PROPOSALS_SECTION_ID = 'demand-proposals';
