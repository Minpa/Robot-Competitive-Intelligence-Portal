/**
 * 수요 리포트의 문구 템플릿과 제목 선정 — 순수.
 * 모든 문장은 합니다체 문어체이고 질문·요청형, 금칙어, `우위 확보`·`검토 필요` 라벨을 쓰지 않는다 (테스트로 강제).
 * 제목은 화면에 마침표 없이 내고, 검사할 때만 마침표를 붙인다.
 */

import { DEMAND_RULES, FORM_FACTORS, INDUSTRIES, SIGNAL_TYPES, SIGNAL_TYPE_IDS, type DirectionId, type FormFactorId, type IndustryId } from '../types/demand-taxonomy.js';
import type { DemandHead } from '../types/demand-report.js';
import { formatCount, formatPercent, withParticle } from './demand-shared.js';

export const ffLabel = (id: FormFactorId): string => FORM_FACTORS[id].labelKo;
export const indLabel = (id: IndustryId): string => INDUSTRIES[id].labelKo;
/** 형태와 산업 조합의 이름 — 목록 위 문장이 `…분야 사례 n건` 으로 자연스럽게 이어지도록 명사구로 끝낸다 */
export const cellLabel = (ff: FormFactorId, ind: IndustryId): string => `${ffLabel(ff)}의 ${indLabel(ind)} 분야 사례`;

// ── 고정 문구 ─────────────────────────────────────────────────────

export const REPORT_EYEBROW = 'Production watch' as const;

export const PROPOSALS_TITLE = '검토 제안' as const;
export const PROPOSALS_INFO = '외부에 공개된 흐름에 근거하여, 경쟁사보다 앞서거나 따라가기 위해 검토가 필요한 사항을 정리한 것입니다. 연구소 내부 여건을 반영한 판단은 포함하지 않았습니다.';
export const PROPOSALS_SUB = '검토가 필요한 사항을 산업, 기술, 액추에이터 사양으로 나누어 제안합니다. 경쟁사가 이미 갖춘 수준에 맞춰야 하는 사항과 아직 비어 있어 먼저 차지할 수 있는 사항을 구분해 표시하였습니다.';
export const PROPOSALS_EMPTY = '근거가 충분한 제안이 아직 없습니다. 사례가 더 쌓이면 표시됩니다.';
export const TECH_PENDING_NOTICE = '기술 제안은 검토 후 게시됩니다.';
export const INTERP_NOTICE = '확인된 사실이 아니라 추정이 포함된 설명입니다.' as const;
export const INTERP_PENDING = '해석은 검토 후 게시됩니다.' as const;

export const TOC: DemandHead['toc'] = [
  { id: 'demand-summary', label: '요약' },
  { id: 'demand-proposals', label: '검토 제안' },
  { id: 'demand-form', label: '형태별' },
  { id: 'demand-recent', label: '최근 변화' },
  { id: 'demand-quarter', label: '분기별' },
  { id: 'demand-industry', label: '산업별' },
  { id: 'demand-requirement', label: '요구 수준' },
  { id: 'demand-scale', label: '규모' },
  { id: 'demand-counter', label: '반대되는 움직임' },
  { id: 'demand-list', label: '사례 목록' },
];

// ── 제목 ──────────────────────────────────────────────────────────

export type TitleKind = DemandHead['titleKind'];

export const conversionSentenceBody = (ff: FormFactorId, ind: IndustryId, next: '현장 배치' | '구매 계약'): string =>
  `${withParticle(ffLabel(ff), '은/는')} ${indLabel(ind)} 분야에서 실증 이후 ${withParticle(next, '으로/로')} 이어진 것으로 확인됩니다`;

export interface HeadTitleInput {
  caseCount: number;
  /** 증가 칸 중 최근 2개 분기 건수가 가장 큰 칸 */
  growth: { formFactor: FormFactorId; industry: IndustryId } | null;
  /** 가장 최근의 실증 → 현장 흐름 */
  conversion: { formFactor: FormFactorId; industry: IndustryId; next: '현장 배치' | '구매 계약' } | null;
  /** 기타를 뺀 폼팩터 사례 수 내림차순 */
  ffRanking: { id: FormFactorId; count: number }[];
}

export function headTitle(i: HeadTitleInput): { title: string; kind: TitleKind } {
  if (i.caseCount === 0) return { title: '선택한 기간에는 확인된 사례가 없습니다', kind: 'none' };
  if (i.growth) return { title: `${ffLabel(i.growth.formFactor)}의 ${indLabel(i.growth.industry)} 분야 사례가 증가하는 것으로 나타났습니다`, kind: 'growth' };
  if (i.conversion) return { title: conversionSentenceBody(i.conversion.formFactor, i.conversion.industry, i.conversion.next), kind: 'conversion' };
  if (i.caseCount < 3) return { title: `확인된 사례가 ${i.caseCount}건에 그쳐 아직 결론을 내리기 어렵습니다`, kind: 'few' };
  const first = i.ffRanking[0];
  if (!first) return { title: `확인된 사례 ${i.caseCount}건은 로봇 형태를 가리기 어려워 아직 결론을 내리기 어렵습니다`, kind: 'few' };
  if (first.count / i.caseCount >= 0.5) return { title: `사례는 ${ffLabel(first.id)} 위주로 파악되고 있습니다`, kind: 'leader' };
  const second = i.ffRanking[1];
  if (!second) return { title: `사례는 ${ffLabel(first.id)} 위주로 파악되고 있습니다`, kind: 'leader' };
  return { title: `사례는 ${withParticle(ffLabel(first.id), '과/와')} ${ffLabel(second.id)} 위주로 파악되고 있습니다`, kind: 'leader' };
}

export function formTitle(i: { top: FormFactorId | null; topCount: number; caseCount: number; rowCount: number; rising: FormFactorId | null }): string {
  if (!i.top) return '로봇 형태가 확인된 사례가 아직 없습니다';
  if (i.rowCount === 1) return `사례는 ${ffLabel(i.top)}에 집중되어 있으며 다른 형태는 아직 확인되지 않았습니다`;
  if (i.rising) return `사례는 ${withParticle(ffLabel(i.top), '이/가')} 가장 많으며, ${withParticle(ffLabel(i.rising), '이/가')} 증가하는 추세입니다`;
  return `사례는 ${withParticle(ffLabel(i.top), '이/가')} 가장 많으며, 전체의 ${formatPercent(i.topCount, i.caseCount)}를 차지합니다`;
}

export type QuarterBasisKey = 'field_steady_up' | 'field_recent_up' | 'base_recent_up' | 'down' | 'flat';

export const QUARTER_TITLE: Record<QuarterBasisKey, string> = {
  field_steady_up: '현장 사용 단계의 사례가 분기마다 늘어나는 것으로 나타났습니다',
  field_recent_up: '최근 두 분기 동안 현장 사용 단계의 사례가 늘어난 것으로 나타났습니다',
  base_recent_up: '실증과 현장 사용 사례가 최근 두 분기에 늘어난 것으로 나타났습니다',
  down: '최근 두 분기 동안 사례가 줄어든 것으로 나타났습니다',
  flat: '분기별 사례 수에는 뚜렷한 증감이 나타나지 않습니다',
};

/**
 * 분기 제목 종류.
 * @param fieldCompleted 완료된 분기의 현장 사용 건수 (오래된 것부터)
 * @param fieldRecent/fieldPrevious 현장 사용 최근 2개 분기 / 그 앞 2개 분기
 * @param baseRecent/basePrevious 실증+현장 사용 최근 2개 분기 / 그 앞 2개 분기
 */
export function quarterBasisKey(i: { fieldCompleted: number[]; fieldRecent: number; fieldPrevious: number; baseRecent: number; basePrevious: number }): QuarterBasisKey {
  const ratio = DEMAND_RULES.directionChangeRatio;
  const min = DEMAND_RULES.directionMinBase;
  const q = i.fieldCompleted;
  if (q.length >= 3 && q.every((v, k) => k === 0 || v >= q[k - 1]!) && q[q.length - 1]! > q[0]!) return 'field_steady_up';
  const up = (r: number, p: number) => r + p >= min && r >= p * (1 + ratio) - 1e-9;
  const down = (r: number, p: number) => r + p >= min && r <= p * (1 - ratio) + 1e-9;
  if (up(i.fieldRecent, i.fieldPrevious)) return 'field_recent_up';
  if (up(i.baseRecent, i.basePrevious)) return 'base_recent_up';
  if (down(i.fieldRecent, i.fieldPrevious) || down(i.baseRecent, i.basePrevious)) return 'down';
  return 'flat';
}

export interface IndustryTitleResult {
  title: string;
  /** `top:<산업 id>|<산업 id>` */
  basisKey: string;
}

export function industryTitle(rank: { id: IndustryId; count: number }[]): IndustryTitleResult {
  const total = rank.reduce((n, r) => n + r.count, 0);
  const a = rank[0];
  if (!a || total === 0) return { title: '산업이 확인된 사례가 아직 없습니다', basisKey: 'top:' };
  const b = rank[1];
  if (!b) return { title: `사례는 ${indLabel(a.id)} 분야에 집중되어 있습니다`, basisKey: `top:${a.id}` };
  const basisKey = `top:${a.id}|${b.id}`;
  if ((a.count + b.count) / total >= 0.6 - 1e-9) return { title: `사례는 ${withParticle(indLabel(a.id), '과/와')} ${indLabel(b.id)} 위주로 파악되고 있습니다`, basisKey };
  if (a.count / total >= 0.8 - 1e-9) return { title: `사례는 ${indLabel(a.id)} 분야에 집중되어 있습니다`, basisKey };
  return { title: `사례는 ${indLabel(a.id)} 분야에 가장 많고 여러 산업에 나뉘어 있습니다`, basisKey };
}

/**
 * 규모 제목. 막대에 오른 대수의 종류가 하나뿐이면 그 종류를, 섞여 있으면 중립 표현을 쓴다.
 * @param kinds 막대에 오른 사례들의 대수 종류 (중복 허용)
 */
export function scaleTitle(top: { units: number } | null, kinds: readonly ('ordered' | 'deployed')[]): string {
  if (!top) return '대수를 밝힌 사례가 아직 확인되지 않았습니다';
  const set = new Set(kinds);
  const size = formatCount(top.units);
  if (set.size === 1) return `공개된 ${set.has('ordered') ? '계약' : '배치'} 대수 가운데 가장 큰 규모는 ${size}대로 확인됩니다`;
  return `공개된 대수 가운데 가장 큰 규모는 ${size}대이며, 배치와 계약이 섞여 있습니다`;
}

// ── 구역 문구 ─────────────────────────────────────────────────────

export const FORM_HOW = '막대가 길수록 사례가 많으며, 진한 색은 현장 사용 단계를 나타냅니다.';
export const FORM_LEGEND = { cases: '사례 수', pilot: '실증', field: '현장 사용' } as const;
export const FORM_COLUMNS = ['로봇 형태', '사례', '실증 · 현장 사용', '흐름'] as const;

export function formInfo(months: number, otherCount: number): string {
  const ratio = Math.round(DEMAND_RULES.directionChangeRatio * 100);
  let s = `사례 수는 최근 ${months}개월 기준입니다. 흐름은 최근 2개 분기와 그 앞 2개 분기를 비교하여 ${ratio}% 이상 차이가 날 때만 표시하며, 두 구간의 합이 ${DEMAND_RULES.directionMinBase}건보다 적으면 판단을 보류합니다.`;
  if (otherCount > 0) s += ` 기타·미분류 ${otherCount}건은 형태별 비교에서 제외했습니다.`;
  return s;
}

// ── 최근 변화(슬로프 차트) ────────────────────────────────────────

/** 이번 분기가 절반도 지나지 않았는지 — 이때는 최근 건수가 실제보다 작게 보일 수 있다 */
export const isEarlyInQuarter = (p: { elapsedDays: number; totalDays: number }): boolean => p.elapsedDays * 2 < p.totalDays;

/** 읽는 법 — 그림이 있으면 좌우를 설명하고, 없으면 기간과 경과 일수만 말한다 */
export function recentHow(progress: { elapsedDays: number; totalDays: number }, hasChart: boolean): string {
  const head = hasChart ? '왼쪽은 앞 2분기, 오른쪽은 최근 2분기의 사례 건수입니다.' : '앞 2분기와 최근 2분기의 사례 건수를 비교합니다.';
  const now = ` 이번 분기는 ${progress.totalDays}일 가운데 ${progress.elapsedDays}일이 지났습니다.`;
  const early = isEarlyInQuarter(progress) ? ' 이번 분기가 절반도 지나지 않아 최근 건수가 실제보다 작게 보일 수 있습니다.' : '';
  return head + now + early;
}
export const RECENT_LEGEND = { emphasis: '가장 많이 늘어난 형태', falling: '점선은 줄어든 형태', hold: '선이 없는 형태는 아래에 따로 적었습니다' } as const;
export const RECENT_TABLE_SUMMARY = '같은 숫자를 표로 보기' as const;
export const recentEmpty = (previousLabel: string, recentLabel: string): string => `앞 2분기(${previousLabel})와 최근 2분기(${recentLabel})에는 확인된 사례가 없습니다.`;

export function recentInfo(): string {
  const ratio = Math.round(DEMAND_RULES.directionChangeRatio * 100);
  const min = DEMAND_RULES.directionMinBase;
  return `집계 기간 선택과 관계없이 달력 분기 4개를 비교합니다. 앞 2분기와 최근 2분기(이번 분기 포함)에서 도입 계획부터 중단·축소까지 모든 단계의 사례를 사례 날짜 기준으로 세며, 형태별 비교의 흐름과 같은 계산입니다. 최근이 앞보다 ${ratio}% 이상 많거나 적을 때만 늘었다, 줄었다고 표시하고, 두 구간의 합이 ${min}건에 못 미치면 판단을 보류합니다. 이번 분기는 오늘까지 지난 날짜의 사례만 셉니다. 분기가 절반도 지나지 않았을 때는 최근 건수가 작게 보일 수 있어, 제목에서 줄어든 형태를 결론으로 내세우지 않고 그림과 변화율은 계산 결과 그대로 둡니다. 제목에는 늘어난 형태 중 가장 많이 늘어난 형태, 줄어든 형태 중 가장 많이 줄어든 형태, 비슷한 형태 중 최근 건수가 가장 많은 형태를 먼저 적습니다. 기타·미분류는 제외했습니다.`;
}

/** 'YYYY-Qn' 두 개 → '26년 1~2분기' | '25년 4분기~26년 1분기' */
export function quarterRangeLabel(qs: readonly [string, string]): string {
  const [a, b] = qs;
  const ya = a.slice(2, 4);
  const yb = b.slice(2, 4);
  const na = a.slice(6);
  const nb = b.slice(6);
  return ya === yb ? `${ya}년 ${na}~${nb}분기` : `${ya}년 ${na}분기~${yb}년 ${nb}분기`;
}

/** 변화율 표시 — 내림(29.9% 가 30% 로 보이지 않게). 부호는 U+2212 */
export function slopeChangeText(dir: 'rising' | 'steady' | 'falling', recent: number, previous: number): string {
  if (dir === 'rising' && previous === 0) return '▲ 0건에서 증가';
  const raw = ((recent - previous) * 100) / Math.max(previous, 1);
  const n = Math.trunc(raw + (raw >= 0 ? 1e-9 : -1e-9));
  const body = n > 0 ? `+${n}%` : n < 0 ? `\u2212${Math.abs(n)}%` : '0%';
  if (dir === 'rising') return `▲ ${body}`;
  if (dir === 'falling') return `▼ ${body}`;
  return `비슷 ${body}`;
}

export function slopeHoldText(label: string, previous: number, recent: number): string {
  return `${withParticle(label, '은/는')} 앞 2분기 ${previous}건, 최근 2분기 ${recent}건(합계 ${previous + recent}건)으로 ${DEMAND_RULES.directionMinBase}건에 못 미쳐 판단 보류입니다.`;
}

export function slopeNoCaseText(labels: readonly string[]): string | null {
  if (labels.length === 0) return null;
  return `${withParticle(labels.join(', '), '은/는')} 두 기간 모두 사례가 없습니다.`;
}

export interface RecentTitleInput {
  /** 선을 그리는 형태의 이름. 맨 앞이 제목의 대표(늘어난 형태는 증가 건수 최대, 줄어든 형태는 감소 건수 최대, 비슷한 형태는 최근 건수 최대). 정렬은 호출자 */
  rising: string[];
  steady: string[];
  falling: string[];
  holdCount: number;
  /** 이번 분기가 절반도 지나지 않았으면 true — 줄어든 형태를 제목에서 내세우지 않는다 */
  early?: boolean;
}

export function recentTitle(i: RecentTitleInput): string {
  const { rising: R, steady: S, falling: F } = i;
  const group = (list: string[]): string => (list.length > 1 ? `${list[0]} 외 ${list.length - 1}개 형태` : list[0]!);
  if (R.length === 0 && S.length === 0 && F.length === 0) {
    return i.holdCount > 0 ? '사례가 아직 적어 최근 변화를 판단하기 어렵습니다' : '앞 2분기와 최근 2분기에 확인된 사례가 없어 변화를 비교할 수 없습니다';
  }
  if (i.early && F.length > 0) {
    if (R.length === 0) return '이번 분기가 아직 초반이어서 줄어든 형태를 판단하기 이릅니다';
    if (S.length > 0) return `최근 2분기에 ${group(R)} 사례는 늘고 ${withParticle(group(S), '은/는')} 비슷합니다`;
    return `최근 2분기에 ${group(R)} 사례가 늘었습니다`;
  }
  if (R.length > 0) {
    if (F.length > 0) return `최근 2분기에 ${group(R)} 사례는 늘고 ${withParticle(group(F), '은/는')} 줄었습니다`;
    if (S.length > 0) return `최근 2분기에 ${group(R)} 사례는 늘고 ${withParticle(group(S), '은/는')} 비슷합니다`;
    return `최근 2분기에 ${group(R)} 사례가 늘었습니다`;
  }
  if (F.length > 0) return `최근 2분기에 늘어난 형태는 없고 ${group(F)} 사례는 줄었습니다`;
  return '최근 2분기에 판단할 수 있는 형태는 모두 앞 2분기와 비슷한 수준입니다';
}

export const QUARTER_HOW = '막대 하나는 한 분기의 사례 수이며, 마지막 분기는 아직 끝나지 않았습니다.';
export const QUARTER_INFO = '사례가 일어난 날짜를 기준으로 분기에 넣었습니다. 도입 협약처럼 실증과 현장 사용에 들지 않는 사례는 이 그림에서 제외하였습니다.';
export const QUARTER_LEGEND = { pilot: '실증', field: '현장 사용', current: '옅은 막대는 진행 중인 분기' } as const;
export const QUARTER_TABLE_SUMMARY = '같은 숫자를 표로 보기' as const;

export const INDUSTRY_HOW = '빈칸은 아직 확인된 사례가 없음을 뜻합니다.';
export const INDUSTRY_INFO = '칸의 숫자는 그 형태와 산업의 조합에서 확인된 사례 수이며, 색이 진할수록 많습니다.';

export const REQUIREMENT_TITLE = '활용 사례에 따라 관절 구동기에 요구되는 수준이 다르게 나타납니다';
export const REQUIREMENT_INFO = '요구 수준은 공개된 작업 조건(가반 하중, 작업 높이, 연속 가동 시간)에서 환산한 추정값입니다. 경쟁 제품의 수준은 제조사가 공개한 사양에 근거합니다.';
export const REQUIREMENT_HOW = '활용 사례를 고르면 작업 조건, 환산 근거, 항목별 요구 수준과 경쟁 제품의 공개 범위를 볼 수 있습니다. 요구 수준은 모두 추정값입니다.';
export const REQUIREMENT_EMPTY = '활용 사례별 요구 수준은 해당 사례가 확인되면 표시됩니다.';

export const SCALE_HOW = '막대는 한 사례에서 공개된 대수이며, 막대 옆에 대수의 종류(배치된 대수 또는 계약 대수)를 함께 적었습니다.';
export const SCALE_INFO = '배치됐거나 계약된 대수를 자료에서 밝힌 사례만 모았습니다. 사례 건수는 시장 규모를 뜻하지 않으며, 대수를 밝히지 않은 사례가 더 많습니다.';
export const scaleEmpty = (undisclosed: number): string => `대수를 밝히지 않은 ${undisclosed}건은 규모를 가늠할 수 없습니다.`;

export const COUNTER_HOW = '위의 흐름과 반대되는 움직임을 함께 싣습니다.';
export const counterNone = (months: number): string => `최근 ${months}개월 동안 위의 흐름과 반대되는 움직임이 확인되지 않았습니다.`;

// ── 요약 문장 ─────────────────────────────────────────────────────

export const takeawayGrowth = (ff: FormFactorId, ind: IndustryId): string => `${indLabel(ind)} 분야에서 ${ffLabel(ff)} 사례가 증가하고 있습니다.`;
export const takeawayGrowthBasis = (recent: number, previous: number): string => `최근 2개 분기 ${recent}건, 그 앞 2개 분기 ${previous}건`;
export const takeawayConversion = (ff: FormFactorId, ind: IndustryId, next: '현장 배치' | '구매 계약'): string => `${conversionSentenceBody(ff, ind, next)}.`;
export const takeawayConversionBasis = (pilotDate: string, next: '현장 배치' | '구매 계약', nextDate: string): string => `실증 ${pilotDate}, ${next} ${nextDate}`;
export const takeawayScale = (vendor: string, units: number, what: '구매 계약' | '현장 배치'): string => `${withParticle(vendor, '이/가')} ${formatCount(units)}대 규모의 ${withParticle(what, '을/를')} 공개했습니다.`;
export const takeawayScaleBasis = (kindLabel: string, units: number, date: string): string => `${kindLabel} ${formatCount(units)}대, ${date} 자료`;
export const takeawayLeader = (ff: FormFactorId, k: number, n: number): string => `${ffLabel(ff)} 사례가 가장 많으며, 전체의 ${formatPercent(k, n)}를 차지합니다.`;
export const takeawayLeaderBasis = (months: number, n: number, k: number): string => `최근 ${months}개월 사례 ${n}건 가운데 ${k}건`;
export const takeawayNewCell = (ff: FormFactorId, ind: IndustryId): string => `${withParticle(ffLabel(ff), '이/가')} ${indLabel(ind)} 분야에 처음 나타났습니다.`;
export const takeawayNewCellBasis = (firstDate: string, n: number): string => `이 조합의 첫 사례는 ${firstDate} 자료이며 지금까지 ${n}건입니다`;
export const takeawayConcentration = (ff: FormFactorId, ind: IndustryId): string => `${ffLabel(ff)} 사례는 ${indLabel(ind)} 분야에 몰려 있습니다.`;
export const takeawayConcentrationBasis = (months: number, ff: FormFactorId, n: number, k: number): string => `최근 ${months}개월 ${ffLabel(ff)} 사례 ${n}건 중 ${k}건(${formatPercent(k, n)})`;
export function takeawayGap(ids: FormFactorId[]): string {
  const shown = ids.slice(0, 3).map(ffLabel);
  const more = ids.length > 3;
  const list = shown.join(', ');
  return more ? `${list} 등은 현재까지 수집된 사례가 없습니다.` : `${withParticle(list, '은/는')} 현재까지 수집된 사례가 없습니다.`;
}
export const TAKEAWAY_GAP_BASIS = '수집 자료가 휴머노이드 중심이어서 다른 형태는 실제보다 적게 집계됩니다';
export const TAKEAWAY_EMPTY = '요약할 만한 흐름이 아직 없습니다. 사례가 더 쌓이면 여기에 나타납니다.';

// ── 산업·기술 제안 문장 ───────────────────────────────────────────

const DIR_PHRASE: Record<DirectionId, string> = { rising: '증가하고 있으며,', steady: '꾸준히 확인되며,', falling: '줄어들고 있으며,', insufficient: '확인되며,' };

export const industryRespondText = (ff: FormFactorId, ind: IndustryId): string => `${indLabel(ind)} 분야의 ${ffLabel(ff)}용 구동부 공급 기회를 우선 검토할 필요가 있습니다.`;
export const industryRespondWhy = (ff: FormFactorId, ind: IndustryId, dir: DirectionId, field: number, vendors: number): string =>
  `${indLabel(ind)} 분야의 ${ffLabel(ff)} 사례가 ${DIR_PHRASE[dir]} 현장 사용 단계는 ${field}건이며, 공급사는 ${vendors}곳입니다.`;
export const industryLeadText = (ff: FormFactorId, ind: IndustryId): string => `${indLabel(ind)} 분야의 ${withParticle(ffLabel(ff), '은/는')} 참여 회사가 적어 선점 여지가 있는 것으로 판단됩니다.`;
export const industryLeadWhy = (vendors: number, field: number, hasConversion: boolean): string =>
  `확인된 공급사가 ${vendors}곳에 그치며, 현장 사용 단계의 사례는 ${field}건입니다.${hasConversion ? ' 실증 이후 현장 사용으로 이어진 사례가 있습니다.' : ''}`;

export function techStageFact(ff: FormFactorId, field: number, pilot: number): string {
  const head = `${ffLabel(ff)}의 현장 사용 사례는 ${field}건으로,`;
  if (field > pilot) return `${head} 실증 ${pilot}건보다 많습니다.`;
  if (field === pilot) return `${head} 실증 ${pilot}건과 같은 수준입니다.`;
  return `${head} 실증 ${pilot}건보다 적습니다.`;
}
export const techProbeFact = (target: string, known: number, clause: string, hits: number): string => `공개된 ${target} ${known}종 가운데 ${clause} ${hits}종입니다.`;

// ── 방법 ──────────────────────────────────────────────────────────

export function methodItems(rulesVersion: string): string[] {
  const ratio = Math.round(DEMAND_RULES.directionChangeRatio * 100);
  return [
    '사례는 공개된 기사와 영상에서만 추출하며, 모든 사례에 원문 링크가 있습니다.',
    '같은 공급사와 같은 고객사, 같은 단계와 산업의 일을 같은 달에 다룬 자료는 한 건으로 합쳐 셉니다.',
    '수집 자료가 휴머노이드 중심이어서 다른 형태는 실제보다 적게 집계됩니다.',
    '대수는 자료에 숫자가 적힌 사례만 더한 값이며, 배치된 대수와 계약 대수만 더합니다.',
    `현장 사용 비중은 실증과 현장 사용을 합친 사례가 ${DEMAND_RULES.maturityMinBase}건 이상일 때만 판단합니다.`,
    `흐름은 최근 2개 분기와 그 앞 2개 분기를 비교하여 ${ratio}% 이상 차이가 날 때만 증가 추세 또는 감소 추세로 표시합니다.`,
    `새로 확인된 사례는 처음 수집된 시각이 최근 ${DEMAND_RULES.newCaseWindowDays}일 이내인 사례입니다.`,
    `근거의 무게는 사례가 ${DEMAND_RULES.evidenceMediumMin}건 미만이면 근거 부족, ${DEMAND_RULES.evidenceMediumMin}건 이상이면 근거 보통, ${DEMAND_RULES.evidenceStrongMin}건 이상이고 당사자 공식 발표가 ${DEMAND_RULES.evidenceStrongOfficialMin}건 이상이면 근거 충분입니다.`,
    '경쟁사 대응은 이미 여러 회사가 들어왔거나 현장 사용이 자리 잡아 맞춰야 하는 경우이고, 선점 가능은 참여 회사가 적고 현장 사용이 아직 크지 않거나 경쟁 제품의 공개 수준을 넘는 요구가 있는 경우입니다. 기술 주제와 사양 항목이 같은 대상을 가리키면(예: 연속 가동) 경쟁 제품의 공개 범위와 비교한 결과로 표시를 정하므로 두 곳의 표시가 같습니다.',
    `요구 수준은 환산 규칙 ${rulesVersion}으로 계산한 연구소 검토 전 추정값이며, 경쟁 제품의 범위는 제조사가 공개한 사양에만 근거합니다.`,
    '기술 제안과 해석 문장은 AI가 규칙으로 계산한 사실만 바탕으로 쓰고 관리자가 검토한 뒤 게시합니다.',
    '검토 제안은 외부에 공개된 흐름에만 근거하며, 연구소 내부 여건은 반영하지 않았습니다.',
  ];
}

export const methodStages = (): { label: string; definition: string }[] => SIGNAL_TYPE_IDS.map((t) => ({ label: SIGNAL_TYPES[t].labelKo, definition: SIGNAL_TYPES[t].definitionKo }));

// ── KPI 문구 ──────────────────────────────────────────────────────

export const KPI_CASES_INFO = '공개된 기사와 영상에서 확인한 도입 사례의 수입니다. 같은 일을 다룬 자료가 여러 건이어도 한 건으로 셉니다.';
export const kpiFieldShareInfo = (judgeable: boolean): string =>
  `실증과 현장 사용을 합친 사례 가운데 현장 배치와 구매 계약이 차지하는 비중입니다.${judgeable ? '' : ` 두 단계를 합친 사례가 ${DEMAND_RULES.maturityMinBase}건 이상 모여야 비중을 판단합니다.`}`;
export const KPI_CUSTOMERS_INFO = '로봇을 들인 회사 가운데 이름이 공개된 곳을 중복 없이 센 수입니다.';
export const KPI_UNITS_INFO = '배치됐거나 계약된 대수를 밝힌 자료만 더했습니다. 밝히지 않은 사례가 더 많아 실제보다 작습니다.';
