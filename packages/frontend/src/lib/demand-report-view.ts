/**
 * 폼팩터별 수요 리포트의 순수 계산 — 막대 길이, 히트맵 단계, 분기 차트 좌표, 범위 막대 위치, 근거 점, 표시 순서.
 * 화면 문장은 서버가 만들어 주며, 이 파일은 숫자를 그림 좌표로 바꾸는 일만 한다.
 */

import { DEMAND_STANCE_LABEL_KO, FORM_FACTOR_IDS, type FormFactorId } from '@/types/demand-taxonomy';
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

export function clampChartWidth(hostWidth: number, maxWidth = 640): number {
  if (!Number.isFinite(hostWidth) || hostWidth <= 0) return Math.min(640, maxWidth);
  return Math.max(280, Math.min(maxWidth, Math.floor(hostWidth)));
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

// ── 최근 변화(슬로프 차트) ─────────────────────────────────────────

export const SLOPE_LEFT_X = 44;
const SLOPE_NAME_LINE = 16;
/** 숫자 단추의 터치 영역(24px)이 이웃과 겹치지 않도록 세로 칸을 24px 로 잡는다 */
const SLOPE_LEFT_H = 24;
/** 두 줄 라벨 모드에서 점과 라벨 글자 사이를 띄우는 폭 — 선 모양 표식과 연결선이 들어간다 */
export const SLOPE_MARKER_OFFSET = 16;
const SLOPE_GAP = 2;
const SLOPE_BOTTOM = 16;
const SLOPE_MIN_H = 220;
/** 슬로프 차트 그림 최대 폭 — 한 줄 라벨이 들어가도 선이 충분히 길고, 그보다 넓으면 눈이 오가기 멀다 */
export const SLOPE_MAX_WIDTH = 880;
/** 한 줄 라벨 모드의 최소 선 길이(왼쪽 점 ~ 오른쪽 점) */
const SLOPE_MIN_RUN = 200;
const SLOPE_ONE_LINE_H = 24;
const SLOPE_ONE_LINE_MIN_H = 260;
/** 라벨이 점에서 이만큼(px)을 넘게 떨어질 때만 연결선을 긋는다 */
export const SLOPE_CONNECTOR_MIN = 12;

export interface SlopeInputRow {
  formFactor: FormFactorId;
  label: string;
  previous: number;
  recent: number;
  direction: 'rising' | 'steady' | 'falling';
  emphasis: boolean;
  /** 변화율 글자(▲ +75% 등) — 한 줄 라벨의 폭을 재는 데 쓴다 */
  changeText: string;
}

export interface SlopeRowLayout {
  index: number;
  formFactor: FormFactorId;
  nameLines: string[];
  emphasis: boolean;
  direction: 'rising' | 'steady' | 'falling';
  /** 선 끝 점의 y (값 그대로) */
  yPrevPoint: number;
  yRecentPoint: number;
  /** 라벨 가운데 y (밀어내기 결과) */
  yPrevLabel: number;
  yRecentLabel: number;
  /** 오른쪽 라벨 블록 높이 */
  blockH: number;
  prevConnector: boolean;
  recentConnector: boolean;
}

export interface SlopeLayout {
  width: number;
  height: number;
  labelW: number;
  /** 오른쪽 라벨 글자가 점에서 더 떨어지는 폭(두 줄 모드의 표식 자리). 한 줄 모드는 0 */
  labelOffset: number;
  /** true 면 오른쪽 라벨이 '이름 N건 ▲ +x%' 한 줄, false 면 이름 / 값 두 줄 블록 */
  oneLine: boolean;
  leftX: number;
  rightX: number;
  top: number;
  plotTop: number;
  plotBottom: number;
  headerLeft: string[];
  headerRight: string[];
  leftBoxH: number;
  rows: SlopeRowLayout[];
}

/** 이름이 maxChars 를 넘으면 공백에서 두 줄로 나눈다(공백이 없으면 그대로 둔다) */
export function splitSlopeName(name: string, maxChars: number): string[] {
  if (name.length <= maxChars) return [name];
  const spaces: number[] = [];
  for (let i = 0; i < name.length; i++) if (name[i] === ' ') spaces.push(i);
  if (spaces.length === 0) return [name];
  const mid = name.length / 2;
  const at = spaces.reduce((best, i) => (Math.abs(i - mid) < Math.abs(best - mid) ? i : best), spaces[0]!);
  return [name.slice(0, at), name.slice(at + 1)];
}

/** 기간 라벨이 해를 걸치면('25년 4분기~26년 1분기') '~' 뒤에서 두 줄로 나눈다 */
export function splitSlopeHeader(label: string): string[] {
  const at = label.indexOf('~');
  if (label.length > 11 && at > 0) return [label.slice(0, at + 1), label.slice(at + 1)];
  return [label];
}

/**
 * 라벨 세로 밀어내기. 입력은 이상적 y 순으로 정렬되어 있다고 본다.
 * 위에서 아래로 훑어 간격을 벌리고, 마지막이 바닥을 넘으면 아래에서 위로 되민다.
 */
export function spreadLabels(ideal: readonly number[], heights: readonly number[], minY: number, maxY: number, gap = SLOPE_GAP): number[] {
  const n = ideal.length;
  const y = ideal.map((v) => v);
  for (let i = 0; i < n; i++) {
    const lo = i === 0 ? minY + heights[0]! / 2 : y[i - 1]! + (heights[i - 1]! + heights[i]!) / 2 + gap;
    y[i] = Math.max(y[i]!, lo);
  }
  if (n > 0 && y[n - 1]! > maxY - heights[n - 1]! / 2) {
    y[n - 1] = maxY - heights[n - 1]! / 2;
    for (let i = n - 2; i >= 0; i--) y[i] = Math.min(y[i]!, y[i + 1]! - (heights[i]! + heights[i + 1]!) / 2 - gap);
  }
  return y;
}

/** 글자 폭 어림(13px 기준) — 한글·기호는 13.5px, 숫자·영문·부호는 7.5px, 공백은 4px */
export function estimateTextWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    w += ch === ' ' ? 4 : c >= 0x1100 ? 13.5 : 7.5;
  }
  return w;
}

/** 한 줄 라벨의 글자 — 이름, 최근 건수, 변화율 */
export function slopeOneLineText(r: Pick<SlopeInputRow, 'label' | 'recent' | 'changeText'>): string {
  return `${r.label} ${r.recent}건 ${r.changeText}`;
}

/**
 * 슬로프 차트 좌표 — DOM 측정 없이 폭과 값만으로 정한다.
 * 한 줄 라벨('이름 N건 ▲ +x%')의 폭(가장 긴 라벨 + 여유)을 구해 선이 SLOPE_MIN_RUN 이상 남으면 한 줄, 아니면 두 줄 블록.
 */
export function slopeChartLayout(rows: readonly SlopeInputRow[], width: number, previousLabel: string, recentLabel: string, elapsedDays?: number): SlopeLayout {
  const W = clampChartWidth(width, SLOPE_MAX_WIDTH);
  const leftX = SLOPE_LEFT_X;
  const oneLineW = Math.ceil(rows.reduce((m, r) => Math.max(m, estimateTextWidth(slopeOneLineText(r))), 0) * 1.06) + 8;
  const oneLine = rows.length > 0 && W - oneLineW - 8 - leftX >= SLOPE_MIN_RUN;
  const labelW = oneLine ? oneLineW : W < 460 ? 140 : 206;
  const rightX = W - labelW - 8;
  const labelOffset = oneLine ? 0 : SLOPE_MARKER_OFFSET;
  const maxChars = Math.floor((labelW - labelOffset - 8) / 13);
  const headerLeft = splitSlopeHeader(previousLabel);
  const headerRight = [...splitSlopeHeader(recentLabel), typeof elapsedDays === 'number' ? `진행 중 · ${elapsedDays}일째` : '진행 중'];
  const top = 8 + SLOPE_NAME_LINE * Math.max(headerLeft.length, headerRight.length);
  const lines = rows.map((r) => (oneLine ? [r.label] : splitSlopeName(r.label, maxChars)));
  const blockH = lines.map((l) => (oneLine ? SLOPE_ONE_LINE_H : SLOPE_NAME_LINE * (l.length + 1) + 6));
  const sum = blockH.reduce((a, b) => a + b, 0);
  const n = rows.length;
  const height = Math.max(oneLine ? SLOPE_ONE_LINE_MIN_H : SLOPE_MIN_H, top + sum + SLOPE_GAP * n + 8 + SLOPE_BOTTOM);
  const plotTop = top;
  const plotBottom = height - SLOPE_BOTTOM;
  const max = rows.reduce((m, r) => Math.max(m, r.previous, r.recent), 0);
  const yOf = (v: number) => (max <= 0 ? plotBottom : plotBottom - (v / max) * (plotBottom - plotTop));
  const ffIdx = (id: FormFactorId) => FORM_FACTOR_IDS.indexOf(id);

  const place = (key: 'previous' | 'recent', heightOf: (i: number) => number): number[] => {
    const order = rows
      .map((r, i) => i)
      .sort((a, b) => {
        const ra = rows[a]!;
        const rb = rows[b]!;
        return yOf(ra[key]) - yOf(rb[key]) || rb.recent - ra.recent || ffIdx(ra.formFactor) - ffIdx(rb.formFactor);
      });
    const ys = spreadLabels(order.map((i) => yOf(rows[i]![key])), order.map(heightOf), plotTop, plotBottom);
    const out: number[] = new Array(n).fill(0);
    order.forEach((i, k) => {
      out[i] = ys[k]!;
    });
    return out;
  };
  const yPrevLabel = place('previous', () => SLOPE_LEFT_H);
  const yRecentLabel = place('recent', (i) => blockH[i]!);

  return {
    width: W,
    height,
    labelW,
    labelOffset,
    oneLine,
    leftX,
    rightX,
    top,
    plotTop,
    plotBottom,
    headerLeft,
    headerRight,
    leftBoxH: SLOPE_LEFT_H,
    rows: rows.map((r, i) => {
      const yp = yOf(r.previous);
      const yr = yOf(r.recent);
      return {
        index: i,
        formFactor: r.formFactor,
        nameLines: lines[i]!,
        emphasis: r.emphasis,
        direction: r.direction,
        yPrevPoint: yp,
        yRecentPoint: yr,
        yPrevLabel: yPrevLabel[i]!,
        yRecentLabel: yRecentLabel[i]!,
        blockH: blockH[i]!,
        prevConnector: Math.abs(yPrevLabel[i]! - yp) > SLOPE_CONNECTOR_MIN,
        recentConnector: Math.abs(yRecentLabel[i]! - yr) > SLOPE_CONNECTOR_MIN,
      };
    }),
  };
}

/** 숫자 단추의 터치 영역(세로 구간) — 왼쪽 숫자와 한 줄 라벨은 칸(24px) 그대로, 두 줄 라벨의 오른쪽 숫자는 값 줄(16px) 중심에서 위아래 12px */
export const SLOPE_TOUCH_H = 24;
export function slopeTouchBoxes(L: SlopeLayout): { prev: [number, number][]; recent: [number, number][] } {
  const half = SLOPE_TOUCH_H / 2;
  return {
    prev: L.rows.map((r) => [r.yPrevLabel - half, r.yPrevLabel + half] as [number, number]),
    recent: L.rows.map((r) => {
      const c = L.oneLine ? r.yRecentLabel : r.yRecentLabel - r.blockH / 2 + SLOPE_NAME_LINE * r.nameLines.length + SLOPE_NAME_LINE / 2;
      return [c - half, c + half] as [number, number];
    }),
  };
}
