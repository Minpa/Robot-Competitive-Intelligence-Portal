/**
 * 공개 사양 범위 막대 화면 계산 — 문구, aria-label, 근거 목록 자르기, 지표 선택 (순수 함수).
 * 숫자·단위 글자는 서버가 withUnit 으로 만들어 준 것을 그대로 쓰고, 여기서 새로 붙이는 숫자는 joinUnit 규칙을 따른다.
 */

import type { SpecRangeEvidence, SpecRangeGroup, SpecRangeGroupBy, SpecRangeMetric, SpecRangeResponse } from '@/types/spec-range';
import { joinUnit } from '@/lib/demand-report-view';

export type SpecRangeTab = 'actuator' | 'hand';

/** 묶음 목록을 그릴 때 필요한 지표 정보 (파지력처럼 지표 목록 밖의 줄도 같은 모양으로 그린다) */
export interface RowMetric {
  id: string;
  label: string;
  groupBy: SpecRangeGroupBy;
}

export const SPEC_RANGE_SECTION_ID = 'spec-range';
export const SPEC_RANGE_QUERY_KEY = ['spec-ranges'] as const;
/** 근거 목록에서 처음 보이는 개수 */
export const EVIDENCE_PAGE = 10;

export const SPEC_RANGE_TEXT = {
  kicker: '경쟁 제품의 공개 사양 범위',
  tabsLabel: '부품 구분',
  tabActuator: '액추에이터',
  tabHand: '핸드(참고)',
  metricsLabel: '지표',
  figureLabel: '묶음별 공개 범위',
  loading: '공개 사양 범위를 불러오는 중입니다.',
  error: '공개 사양 범위를 불러오지 못했습니다.',
  robotsLabel: '적용 로봇',
  sourceLink: '원문 보기',
  gripHeading: '파지력',
  evidenceLabel: '근거 제품',
  medianLabel: '중앙값',
} as const;

const GROUP_HEADING: Record<SpecRangeGroupBy, string> = {
  driveType: '구동 방식',
  torqueClass: '피크 토크 급',
  handType: '손 유형',
};
export const groupHeading = (by: SpecRangeGroupBy): string => GROUP_HEADING[by];

export const countText = (n: number): string => joinUnit(String(n), '종');
export const vendorText = (n: number): string => `공급사 ${joinUnit(String(n), '곳')}`;
export const moreText = (rest: number): string => `나머지 ${countText(rest)} 더 보기`;
export const lessText = '처음 10종만 보기';

/** 이웃한 같은 낱말은 한 번만 읽히게 한다('핸드 핸드 자유도' → '핸드 자유도') */
function dropRepeatedWords(text: string): string {
  return text.split(/\s+/).filter((w, i, all) => w !== '' && w !== all[i - 1]).join(' ');
}

/** 막대의 aria-label — 같은 정보가 오른쪽 글자로도 보인다. 예: '준직접 구동(QDD) 피크 토크 14.6~360 Nm, 중앙값 80 Nm' */
export function barAriaLabel(metric: Pick<RowMetric, 'label' | 'groupBy'>, group: Pick<SpecRangeGroup, 'label' | 'rangeText' | 'medianText'>): string {
  const subject = dropRepeatedWords(metric.groupBy === 'torqueClass' ? `피크 토크 ${group.label} 급 ${metric.label}` : `${group.label} ${metric.label}`);
  const median = group.medianText ? `, ${SPEC_RANGE_TEXT.medianLabel} ${group.medianText}` : '';
  return `${subject} ${group.rangeText}${median}`;
}

/** 근거 목록 단추의 이름 — 보이는 글자('26종')로 시작한다 */
export const evidenceButtonLabel = (group: Pick<SpecRangeGroup, 'n' | 'label'>): string => `${countText(group.n)}, ${group.label} 근거 제품 목록`;

export const evidenceDomId = (metricId: string, groupId: string): string => `spec-range-evidence-${metricId}-${groupId}`;

/** 근거 목록: 값이 큰 순서는 서버가 정했다. 펼치지 않으면 처음 10개만 */
export function visibleEvidence(list: readonly SpecRangeEvidence[], showAll: boolean): { shown: SpecRangeEvidence[]; rest: number } {
  if (showAll || list.length <= EVIDENCE_PAGE) return { shown: [...list], rest: 0 };
  return { shown: list.slice(0, EVIDENCE_PAGE), rest: list.length - EVIDENCE_PAGE };
}

/** 선택한 탭과 지표에 해당하는 지표. 없는 id 면 첫 지표 */
export function activeMetric(res: SpecRangeResponse, tab: SpecRangeTab, metricId: string): SpecRangeMetric {
  if (tab === 'hand') return res.hand.metric;
  return res.actuator.metrics.find((m) => m.id === metricId) ?? res.actuator.metrics[0]!;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNumOrNull = (v: unknown): boolean => v === null || (typeof v === 'number' && Number.isFinite(v));
const isStrOrNull = (v: unknown): boolean => v === null || typeof v === 'string';
/** 근거 항목 한 건이 타입 정의대로인가 — valueNote 는 옛 응답(필드 없음)도 받아 준다 */
const isEvidence = (e: unknown): boolean =>
  isObj(e) &&
  isStr(e.componentId) &&
  isStr(e.name) &&
  isStr(e.valueText) &&
  isStrOrNull(e.vendor) &&
  isStrOrNull(e.sourceUrl) &&
  isStrOrNull(e.detail) &&
  (e.valueNote === undefined || isStrOrNull(e.valueNote)) &&
  Array.isArray(e.robots) &&
  e.robots.every((r) => isObj(r) && isStr(r.name));
const isGroup = (g: unknown): boolean =>
  isObj(g) &&
  Array.isArray(g.evidence) &&
  g.evidence.every(isEvidence) &&
  isStr(g.id) &&
  isStr(g.label) &&
  isStr(g.rangeText) &&
  isStrOrNull(g.medianText) &&
  isStr(g.basisText) &&
  (g.status === 'ok' || g.status === 'insufficient') &&
  typeof g.n === 'number' &&
  typeof g.vendorCount === 'number' &&
  isNumOrNull(g.lo) &&
  isNumOrNull(g.hi) &&
  isNumOrNull(g.median);
const isMetric = (m: unknown): boolean => isObj(m) && isStr(m.id) && (m.groupBy === 'driveType' || m.groupBy === 'torqueClass' || m.groupBy === 'handType') && typeof m.headline === 'string' && typeof m.label === 'string' && Array.isArray(m.groups) && m.groups.every(isGroup);

/** 응답이 화면을 그릴 수 있는 모양인가 — 아니면 구역만 오류 문구로 떨어뜨린다(페이지 나머지는 유지) */
export function isUsableSpecRange(res: unknown): res is SpecRangeResponse {
  if (!isObj(res) || !isObj(res.actuator) || !isObj(res.hand) || !isObj(res.text)) return false;
  const tx = res.text;
  if (!isStr(tx.readHow) || !isStr(tx.methodTitle) || !isStr(tx.handIntro) || !isStr(tx.noSourceUrl)) return false;
  const a = res.actuator;
  const h = res.hand;
  return (
    Array.isArray(a.metrics) &&
    a.metrics.length > 0 &&
    a.metrics.every(isMetric) &&
    Array.isArray(a.methodLines) &&
    a.methodLines.every(isStr) &&
    isMetric(h.metric) &&
    isGroup(h.gripForce) &&
    Array.isArray(h.methodLines) &&
    h.methodLines.every(isStr) &&
    typeof h.coverageText === 'string'
  );
}

export function methodLinesOf(res: SpecRangeResponse, tab: SpecRangeTab): string[] {
  return tab === 'hand' ? res.hand.methodLines : res.actuator.methodLines;
}

/** 근거 항목의 둘째 줄 — 적용 로봇 또는 덧붙임(손가락 수, 파지력) */
export function evidenceSubline(e: SpecRangeEvidence): string | null {
  const parts: string[] = [];
  if (e.robots.length > 0) parts.push(`${SPEC_RANGE_TEXT.robotsLabel} ${e.robots.map((r) => r.name).join(', ')}`);
  if (e.detail) parts.push(e.detail);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** 새 창으로 여는 링크에 붙이는 속성 */
export const EXTERNAL_LINK_REL = 'noopener noreferrer';
