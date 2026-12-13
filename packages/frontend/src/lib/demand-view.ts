/**
 * 폼팩터별 수요 화면의 순수 뷰모델 — 화면 문구, 조회 쿼리 조립, 사례 줄 변환, 관리자 카드 문구.
 *
 * 화면 문구 규칙:
 *  - 합니다체 보고서 어투만 쓴다. 묻는 문장과 시키는 문장은 쓰지 않는다.
 *  - 모든 숫자에는 "무엇을 어떻게 센 것인지"를 풀어 쓴 설명(i 단추)이 붙는다.
 *  - 사용자에게 보이는 단어는 "수요 사례"(줄여서 "사례")와 "단계"다. 쓰지 않는 낱말은 DEMAND_BANNED_WORDS 에 모아 두고 테스트로 막는다.
 * 라벨·정의·기준값은 demand-taxonomy.ts 에서만 가져오고, 리포트의 문장은 서버가 준 것을 그대로 쓴다.
 */

import { CATEGORY_PALETTE, CHART_HUE } from '@/app/events/wrc2026/components/chartColors';
import { formatKst } from '@/lib/argos-i-export-view';
import {
  EVIDENCE_GRADE_LABEL_KO,
  FORM_FACTORS,
  FORM_FACTOR_IDS,
  INDUSTRIES,
  INDUSTRY_IDS,
  REGION_IDS,
  SIGNAL_TYPES,
  SIGNAL_TYPE_IDS,
  TASK_IDS,
  UNITS_KIND_LABEL_KO,
  type EvidenceGradeId,
  type UnitsKindId,
} from '@/types/demand-taxonomy';
import type { DemandFilter } from '@/types/demand-report';
import type { DemandAdminLastRun, DemandAdminStatus, DemandMonths, DemandReviewState, DemandSignalQuery, DemandSignalView } from '@/types/demand';

// ── 쓰지 않는 낱말 (테스트가 뷰모델 문자열과 화면 소스 전체를 검사한다) ──

// 낱말 자체가 이 파일에 글자로 남지 않도록 유니코드 이스케이프로 적는다(소스 검사가 이 파일도 본다)
export const DEMAND_BANNED_WORDS = ['\uC2E0\uD638', '\uAD00\uCE21', '\uD310\uC815', '\uACA9\uCC28', '\uC2DC\uADF8\uB110', '\uCD94\uACA9'] as const;

// ── 기본 포맷 ─────────────────────────────────────────────────────

export const DEMAND_MONTH_OPTIONS: readonly DemandMonths[] = [6, 12, 24];
export const DEMAND_DEFAULT_MONTHS: DemandMonths = 12;
/** 목록 첫 쪽 건수와, 더 보기를 한 번 누를 때 이어 붙이는 건수 */
export const DEMAND_LIST_FIRST = 6;
export const DEMAND_LIST_STEP = 12;
export const DEMAND_MAX_IDS = 20;
const MAX_FILTER_VALUES = 8;

export function formatCount(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '-';
  return n.toLocaleString('ko-KR');
}

/** '2026-Q3' → '26년 3분기' (그래프 축) */
export function quarterShortLabel(quarter: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(quarter);
  return m ? `${m[1]!.slice(2)}년 ${m[2]}분기` : quarter;
}

/** '2026-Q3' → '2026년 3분기' (툴팁·표) */
export function quarterFullLabel(quarter: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(quarter);
  return m ? `${m[1]}년 ${m[2]}분기` : quarter;
}

export function monthsLabel(months: DemandMonths): string {
  return `최근 ${months}개월`;
}

// ── 그림 색 ───────────────────────────────────────────────────────

function mixWithWhite(hex: string, keep: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * keep + 255 * (1 - keep));
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/**
 * 실증(옅은 파랑)과 현장 사용(진한 파랑) — 옅음에서 진함으로 단계가 올라가는 순서로 읽히도록 같은 파랑 계열에서 두 단계를 고른다.
 * 현장 사용은 chartColors 의 단일 hue(CHART_HUE), 실증은 범주 팔레트의 첫 파랑을 절반만 남긴 옅은 색이다.
 */
export const REPORT_COLOR = {
  pilot: mixWithWhite(CATEGORY_PALETTE[0] as string, 0.5),
  field: CHART_HUE,
  /** 막대 하나로 사례 수를 그릴 때 */
  count: CATEGORY_PALETTE[0] as string,
} as const;

/** 표 칸 바탕(산업별 구역)에 쓰는 단일 색상 */
export const MATRIX_HUE = CHART_HUE;

// ── 화면 문구 ─────────────────────────────────────────────────────

export const DEMAND_TEXT = {
  pageTitle: '폼팩터별 수요',
  periodLabel: '집계 기간',
  periodRecalc: '다시 계산하는 중입니다.',
  tocLabel: '이 리포트의 구역',
  infoLabel: '이 숫자를 센 방법',
  infoSectionLabel: '이 구역의 설명',
  summaryHint: '밑줄이 있는 숫자와 "근거 보기"를 누르면 아래 목록에서 해당하는 사례만 볼 수 있습니다.',
  summaryEmpty: '요약할 만한 흐름이 아직 없습니다. 사례가 더 쌓이면 여기에 나타납니다.',
  summaryRankLabel: '중요도 순서',
  weightBasis: '근거 보기',
  weightDotsLabel: '근거의 무게',
  specMore: '사양 자세히 보기 ↓',
  stanceLead: '▲ 선점 가능',
  estimateChip: '추정',
  pendingFact: '규칙으로 확인된 사실',
  mediaMore: '더 보기',
  mediaLess: '접기',
  mediaOpenNote: '새 탭에서 열림',
  interpretation: '해석',
  tableSummary: '같은 숫자를 표로 보기',
  chartCurrentTick: '진행 중',
  chartAxisLabel: '사례 건수',
  heatScrollHint: '표가 화면보다 넓으면 표 안에서 좌우로 밀어 볼 수 있습니다.',
  formColumnNew: '신규',
  specKeyLabel: '핵심 검토 항목',
  specConditions: '작업 조건',
  specCalc: '환산 근거',
  specItems: '항목별 요구 수준',
  specRelated: '관련 사례',
  specKeyBadge: '핵심',
  specColItem: '항목',
  specColRequirement: '요구 수준',
  specColRange: '경쟁 제품의 공개 범위',
  specColVerdict: '비교',
  specLegendRange: '경쟁 제품의 공개 범위',
  specLegendRequirement: '요구 수준 (추정)',
  specCompetitor: '경쟁 제품',
  specNoSource: '출처 표기만 있고 주소는 확인되지 않았습니다.',
  specUseGroup: '활용 사례 선택',
  counterInfo: '기간 안에 운영을 중단하거나 축소한 것으로 확인된 사례의 수입니다. 위의 증가 흐름과 함께 읽을 수 있도록 따로 실었습니다.',
  listTitle: '사례 목록',
  listLoading: '사례를 불러오는 중입니다.',
  listError: '사례 목록을 불러오지 못했습니다.',
  listEmpty: '조건에 맞는 사례가 없습니다. 집계 기간을 넓히면 더 많은 사례가 보입니다.',
  listReset: '전체 보기',
  listBack: '↑ 보던 곳으로',
  listSourceOpen: '원문 보기',
  listNew: '신규',
  listPublishedBasis: '게시일 기준',
  listPublishedBasisHelp: '자료 본문에 날짜가 없어 자료가 게시된 날짜를 썼습니다.',
  listVideo: '영상',
  methodLastRun: '마지막 수집',
  methodStages: '단계 여섯 가지',
  emptyTitle: '아직 수집된 수요 사례가 없습니다.',
  emptyBody: '매일 새벽 수집된 자료에서 자동으로 추출되며, 관리자 화면에서 바로 실행할 수도 있습니다.',
  emptyStepsTitle: '사례가 만들어지는 과정',
  emptySteps: [
    '매일 새벽 새로 수집된 기사와 영상 가운데 도입 계획, 실증, 현장 배치, 수주, 양산, 중단을 다룬 자료를 고릅니다.',
    '고른 자료에서 로봇 형태, 공급사, 고객사, 산업, 작업, 단계, 대수를 뽑고, 원문에 실제로 적힌 값만 남깁니다.',
    '근거가 분명한 사례는 바로 이 화면에 반영되고, 확인이 더 필요한 사례는 관리자 검토를 거친 뒤 반영됩니다.',
  ],
  emptyPreviewTitle: '사례가 쌓이면 보이는 것',
  emptyPreview:
    '아래 여덟 가지 로봇 형태별로 사례 건수, 단계 구성, 주로 쓰이는 산업과 작업이 정리되고, 분기별 추이 그래프와 폼팩터 × 산업 표, 원문 링크가 달린 사례 목록이 함께 나타납니다.',
  emptyLinksTitle: '그 전에 볼 수 있는 화면',
  emptyLinks: [
    { href: '/application-cases', label: '도입/적용 사례', help: '관리자가 직접 정리한 적용 사례입니다.' },
    { href: '/tech/production', label: '양산 적용 기사 트렌드', help: '양산과 현장 적용을 다룬 기사 흐름입니다.' },
    { href: '/admin', label: '관리자 화면', help: '관리자 권한이 있으면 수요 사례 추출을 바로 실행할 수 있습니다.' },
  ],
  loading: '수요 사례 집계를 불러오는 중입니다.',
  error: '수요 사례 집계를 불러오지 못했습니다. 잠시 뒤 다시 불러올 필요가 있을 것 같습니다.',
  retry: '다시 불러오기',
  periodEmpty: '선택한 기간에는 확인된 사례가 없습니다. 집계 기간을 넓히면 이전 사례가 보입니다.',
} as const;

export const DISCLOSED_UNITS_LIMIT = '배치되었거나 계약된 대수를 밝힌 자료만 더했고, 밝히지 않은 사례가 더 많아 실제보다 작습니다.';

/** 목록 위 건수 줄 */
export function listAllSentence(total: number): string {
  return `전체 사례 ${formatCount(total)}건을 최근 순으로 보여 줍니다.`;
}

/**
 * 조건을 건 목록 위 문장. 이름이 이미 `…사례`로 끝나면 그대로 이어 붙이고(`최근 30일 동안 새로 확인된 사례 17건`),
 * 그렇지 않으면 `…에 해당하는 사례`로 풀어 쓴다(`이족 휴머노이드에 해당하는 사례 47건`). 사례가 두 번 겹치지 않게 한다.
 */
export function listFilterSentence(label: string, total: number): string {
  const name = label.trim();
  return /사례$/.test(name) ? `${name} ${formatCount(total)}건` : `${name}에 해당하는 사례 ${formatCount(total)}건`;
}

export function moreLabel(remaining: number): string {
  return `더 보기 +${formatCount(remaining)}`;
}

/** 더 보기를 누르면 붙는 건수 — 남은 수가 한 번에 붙이는 건수보다 적으면 남은 수 */
export function listMoreCount(total: number, loaded: number): number {
  return Math.max(0, total - loaded);
}

export function allCasesLabel(count: number): string {
  return `관련 사례 ${formatCount(count)}건을 모두 목록에서 보기 ↓`;
}

export function jumpAriaLabel(label: string, count: number): string {
  return `${label} ${formatCount(count)}건 목록으로 이동`;
}

// ── 조회 쿼리 ─────────────────────────────────────────────────────

function uniqLimited<T extends string>(values: readonly T[] | undefined, known: readonly string[] | null): T[] {
  const set = new Set<T>();
  for (const v of values ?? []) if (typeof v === 'string' && (!known || known.includes(v))) set.add(v);
  return Array.from(set).slice(0, MAX_FILTER_VALUES);
}

/** 분류 체계 순서로 정렬해 쉼표로 묶는다 — 같은 조건은 항상 같은 문자열이 되어 쿼리 키가 안정된다 */
function inTaxonomyOrder<T extends string>(values: T[], order: readonly string[]): T[] {
  return [...values].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

/**
 * DemandFilter → /api/demand/signals 쿼리. 서버가 숫자와 함께 준 필터의 키를 1:1로 옮기고, 새로 조합하지 않는다.
 * 값이 없는 키는 넣지 않는다.
 */
export function filterToParams(filter: DemandFilter | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!filter) return out;
  const enumKey = (key: 'formFactor' | 'industry' | 'task' | 'signalType' | 'region', order: readonly string[]) => {
    const v = inTaxonomyOrder(uniqLimited(filter[key] as string[] | undefined, order), order);
    if (v.length > 0) out[key] = v.join(',');
  };
  enumKey('formFactor', FORM_FACTOR_IDS);
  enumKey('industry', INDUSTRY_IDS);
  enumKey('task', TASK_IDS);
  enumKey('signalType', SIGNAL_TYPE_IDS);
  enumKey('region', REGION_IDS);
  const quarters = uniqLimited(filter.quarter, null)
    .filter((q) => /^\d{4}-Q[1-4]$/.test(q))
    .sort();
  if (quarters.length > 0) out.quarter = quarters.join(',');
  // fullQuarters 는 분기가 있을 때만 뜻이 있다 — 집계 기간(months)은 사용자가 고른 값 그대로 둔다
  if (filter.fullQuarters === true && quarters.length > 0) out.fullQuarters = 'true';
  const vendor = (filter.vendor ?? '').trim().slice(0, 100);
  if (vendor) out.vendor = vendor;
  if (filter.isNew === true) out.isNew = 'true';
  if (filter.unitsDisclosed === true) out.unitsDisclosed = 'true';
  const ids = Array.from(new Set((filter.ids ?? []).map((s) => s.trim()).filter(Boolean))).slice(0, DEMAND_MAX_IDS);
  if (ids.length > 0) out.ids = ids.join(',');
  return out;
}

/** 목록 조회 쿼리 조립 — ids 가 있으면 기간을 전체로 넓혀 근거 사례가 빠지지 않게 한다 */
export function buildSignalQueryParams(query: DemandSignalQuery): Record<string, string> {
  const out = filterToParams(query.filter);
  out.months = out.ids ? 'all' : String(query.months ?? DEMAND_DEFAULT_MONTHS);
  const page = Math.max(1, Math.floor(query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Math.floor(query.limit ?? DEMAND_LIST_STEP) || DEMAND_LIST_STEP));
  out.page = String(page);
  out.limit = String(limit);
  return out;
}

export function buildSignalQueryString(query: DemandSignalQuery): string {
  return new URLSearchParams(buildSignalQueryParams(query)).toString();
}

// ── 사례 줄(대표 자료·반대되는 움직임·목록이 같은 모양) ─────────────

export interface CaseRowView {
  id: string;
  title: string;
  isVideo: boolean;
  thumbnailUrl: string | null;
  sourceUrl: string;
  isNew: boolean;
  chips: string[];
  /** '2026-09-14' 또는 '2026-09-14 (게시일 기준)' */
  dateText: string;
  /** '공식 발표 · youtube.com' */
  sourceLabel: string;
  extras: { url: string; title: string }[];
}

/** 사례 날짜 표기 — 게시일을 쓴 사례는 그 사실을 함께 적는다 */
export function eventDateText(s: Pick<DemandSignalView, 'eventDate' | 'eventDateBasis'>): string {
  return s.eventDateBasis === 'published' ? `${s.eventDate} (${DEMAND_TEXT.listPublishedBasis})` : s.eventDate;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

const GRADE_SHORT: Record<EvidenceGradeId, string> = { A: '공식 발표', B: '언론 보도', C: '그 밖의 공개 자료' };

/** 출처 라벨 — '공식 발표 · youtube.com'. 서버가 카드에 주는 문구와 같은 모양으로 목록 줄에서도 만든다 */
export function sourceLabelOf(grade: EvidenceGradeId, url: string): string {
  const host = hostOf(url);
  const base = GRADE_SHORT[grade] ?? GRADE_SHORT.C;
  return host ? `${base} · ${host}` : base;
}

/** 사례 카드의 분류 칩 — 단계, 폼팩터, 산업(기타 제외) */
export function caseChipLabels(s: Pick<DemandSignalView, 'signalType' | 'formFactor' | 'industry'>): string[] {
  const out = [SIGNAL_TYPES[s.signalType]?.labelKo ?? '', FORM_FACTORS[s.formFactor]?.labelKo ?? FORM_FACTORS.other.labelKo];
  if (s.industry && s.industry !== 'other' && INDUSTRIES[s.industry]) out.push(INDUSTRIES[s.industry].labelKo);
  return out.filter(Boolean);
}

export function rowFromSignal(s: DemandSignalView): CaseRowView {
  return {
    id: s.id,
    title: s.summaryKo,
    isVideo: s.sourceIsVideo,
    thumbnailUrl: s.sourceIsVideo ? s.thumbnailUrl : null,
    sourceUrl: s.sourceUrl,
    isNew: s.isNew === true,
    chips: caseChipLabels(s),
    dateText: eventDateText(s),
    sourceLabel: sourceLabelOf(s.evidenceGrade, s.sourceUrl),
    extras: (s.extraSources ?? []).map((e) => ({ url: e.url, title: e.title })),
  };
}

export function rowFromCard(c: {
  id: string;
  title: string;
  isVideo: boolean;
  thumbnailUrl: string | null;
  sourceUrl: string;
  isNew: boolean;
  chips: string[];
  date: string;
  dateIsPublished: boolean;
  sourceLabel: string;
}): CaseRowView {
  return {
    id: c.id,
    title: c.title,
    isVideo: c.isVideo,
    thumbnailUrl: c.thumbnailUrl,
    sourceUrl: c.sourceUrl,
    isNew: c.isNew,
    chips: c.chips,
    dateText: c.dateIsPublished ? `${c.date} (${DEMAND_TEXT.listPublishedBasis})` : c.date,
    sourceLabel: c.sourceLabel,
    extras: [],
  };
}

/** 공개 대수 표기 — '계약 대수 500대'. 대수가 없으면 '' */
export function unitsText(units: number | null | undefined, kind: UnitsKindId | null | undefined): string {
  if (units === null || units === undefined || !Number.isFinite(units) || units <= 0) return '';
  const label = kind ? UNITS_KIND_LABEL_KO[kind] : '';
  return `${label || '공개 대수'} ${formatCount(units)}대`;
}

export function evidenceGradeText(grade: EvidenceGradeId): string {
  return `근거: ${EVIDENCE_GRADE_LABEL_KO[grade] ?? EVIDENCE_GRADE_LABEL_KO.C}`;
}

export function extraSourcesLabel(count: number): string {
  return `같은 일을 다룬 다른 자료 ${formatCount(count)}건`;
}

/** https 주소만 통과시킨다(자격증명이 든 주소와 지나치게 긴 주소는 거부). 불합격은 '' */
export function safeExternalHref(url: string | null | undefined): string {
  if (!url || typeof url !== 'string' || url.length > 2000) return '';
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return '';
  }
  if (u.protocol !== 'https:' || u.username || u.password) return '';
  return u.toString();
}

/** 유튜브 썸네일 호스트(i.ytimg.com)의 https 주소만 통과. 불합격은 '' */
export function safeThumbnailSrc(url: string | null | undefined): string {
  const href = safeExternalHref(url);
  if (!href) return '';
  const u = new URL(href);
  return u.hostname.toLowerCase() === 'i.ytimg.com' && !u.port ? href : '';
}

// ── 관리자 카드 ───────────────────────────────────────────────────

export const REVIEW_STATE_LABEL: Record<DemandReviewState, string> = {
  auto_accepted: '자동 반영',
  approved: '승인',
  pending: '검토 대기',
  rejected: '반려',
};

/** 검토 대기로 간 이유 코드 → 풀어 쓴 문장 */
export const REVIEW_REASON_TEXT: Record<string, string> = {
  unmatched_vendor: '로봇과 공급사 이름이 등록된 로봇·회사 목록에서 확인되지 않았습니다.',
  abbreviated_vendor: '공급사 이름이 줄인 형태로만 등록된 회사와 맞아, 같은 회사인지 확인이 필요합니다.',
  ungrounded_robot: '로봇 이름이 원문에서 확인되지 않아 비워 두었습니다.',
  ungrounded_vendor: '공급사 이름이 원문에서 확인되지 않아 비워 두었습니다.',
  ungrounded_customer: '고객사 이름이 원문에서 확인되지 않아 비워 두었습니다.',
  ungrounded_units: '대수가 원문에서 확인되지 않아 비워 두었습니다.',
  type_not_corroborated: '분류된 단계를 뒷받침하는 표현이 원문에서 확인되지 않았습니다.',
  weak_source: '출처가 당사자 공식 발표나 언론 보도가 아닙니다.',
  input_flagged: '원문에 지시문으로 보이는 문구가 있어 자동으로 반영하지 않았습니다.',
  auto_accept_off: '자동 반영이 꺼져 있어 모든 사례가 검토를 거칩니다.',
};

export function reviewReasonText(code: string): string {
  return REVIEW_REASON_TEXT[code] ?? `그 밖의 사유입니다 (코드 ${code}).`;
}

export function reviewReasonTexts(codes: readonly string[] | null | undefined): string[] {
  const list = (codes ?? []).filter((c) => typeof c === 'string' && c.length > 0);
  if (list.length === 0) return ['대기 사유가 기록되지 않았습니다.'];
  return Array.from(new Set(list)).map(reviewReasonText);
}

export const ORIGIN_LABEL: Record<string, string> = {
  ai: '자동 추출',
  manual: '관리자 등록',
  application_case: '기존 적용 사례에서 옮김',
};

export const ADMIN_TEXT = {
  title: '수요 사례',
  titleEn: 'Demand Cases',
  intro:
    '수집된 기사와 영상에서 로봇 도입 사례를 뽑아 폼팩터별 수요 화면에 반영하는 작업의 상태입니다. 근거가 분명한 사례는 바로 반영되고, 나머지는 아래 검토 대기 목록에서 승인하거나 반려합니다.',
  run: '지금 실행',
  running: '실행 중',
  runStarted: '추출을 시작했습니다. 끝나면 마지막 실행 요약이 새 시각으로 바뀝니다.',
  runAlready: '이미 실행 중입니다. 끝나면 마지막 실행 요약이 새 시각으로 바뀝니다.',
  runDone: '추출이 끝났습니다. 아래 요약과 목록이 새 결과로 바뀌었습니다.',
  runFailed: '추출을 시작하지 못했습니다',
  runDisabledNote: '수요 사례 추출이 꺼져 있어 매일 새벽 실행과 "지금 실행" 모두 자료를 처리하지 않습니다. 서버 설정에서 다시 켜야 합니다.',
  runDisabledButton: '그래서 "지금 실행" 버튼을 막아 두었습니다.',
  runTimeout: '실행이 오래 걸리고 있습니다. 상태 확인을 멈추었으며, 새로고침으로 결과를 다시 볼 수 있습니다.',
  refresh: '새로고침',
  pendingTitle: '검토 대기',
  pendingIntro: '자동 반영 조건을 채우지 못한 사례입니다. 승인하면 폼팩터별 수요 화면과 집계에 들어가고, 반려하면 들어가지 않으며 같은 사례가 다시 나와도 되살리지 않습니다.',
  pendingEmpty: '검토를 기다리는 사례가 없습니다.',
  acceptedTitle: '최근 자동 반영',
  acceptedIntro: '검토 없이 바로 반영된 사례를 최근 날짜 순으로 보여 줍니다. 잘못 반영된 사례는 여기서 반려하면 화면과 집계에서 빠집니다.',
  acceptedEmpty: '자동으로 반영된 사례가 아직 없습니다.',
  approve: '승인',
  reject: '반려',
  approveConfirm: '이 사례를 승인합니다. 승인하면 폼팩터별 수요 화면과 집계에 들어갑니다.',
  rejectConfirm: '이 사례를 반려합니다. 반려하면 폼팩터별 수요 화면과 집계에서 빠집니다.',
  loadError: '상태를 불러오지 못했습니다',
  actionError: '처리하지 못했습니다',
  loading: '불러오는 중입니다.',
  reasonsLabel: '대기 사유',
  footnote: '이 카드는 사례의 요약과 출처 링크만 보여 주며, 자료 원문과 비밀값은 보여 주지 않습니다.',
} as const;

export type AdminTone = 'ok' | 'warn' | 'none';

export interface AdminStatusItem {
  key: string;
  label: string;
  value: string;
  tone: AdminTone;
  help: string;
}

/** 관리자 카드의 상태 항목 — 값마다 뜻을 풀어 쓴 문장이 붙는다 */
export function adminStatusItems(s: DemandAdminStatus): AdminStatusItem[] {
  const c = s.counts ?? ({} as Partial<Record<DemandReviewState, number>>);
  const n = (v: number | undefined) => formatCount(v ?? 0);
  return [
    {
      key: 'enabled',
      label: '수요 사례 추출',
      value: s.enabled ? '켜짐' : '꺼짐',
      tone: s.enabled ? 'ok' : 'warn',
      help: s.enabled ? '매일 새벽 정해진 시각에 추출이 실행되며, "지금 실행"으로 바로 실행할 수도 있습니다.' : ADMIN_TEXT.runDisabledNote,
    },
    {
      key: 'apiKey',
      label: '추출용 API 키',
      value: s.apiKeyConfigured ? '설정됨' : '설정되지 않음',
      tone: s.apiKeyConfigured ? 'ok' : 'warn',
      help: s.apiKeyConfigured ? '자료에서 사례를 뽑을 수 있는 상태입니다.' : '키가 없으면 실행해도 자료를 처리하지 않고 끝납니다.',
    },
    {
      key: 'autoAccept',
      label: '자동 반영',
      value: s.autoAccept ? '켜짐' : '꺼짐',
      tone: s.autoAccept ? 'ok' : 'none',
      help: s.autoAccept ? '근거가 분명한 사례는 검토 없이 바로 화면에 반영됩니다.' : '모든 사례가 검토 대기로 들어가며, 승인한 사례만 화면에 반영됩니다.',
    },
    {
      key: 'backlog',
      label: '처리 대기 자료',
      value: `${n(s.backlog)}건`,
      tone: 'none',
      help: '도입·계약·실증 관련 표현이 있어 추출 대상으로 골랐지만 아직 처리하지 않은 자료의 수입니다. 한 번 실행할 때 정해진 건수까지만 처리합니다.',
    },
    {
      key: 'pending',
      label: '검토 대기 사례',
      value: `${n(c.pending)}건`,
      tone: (c.pending ?? 0) > 0 ? 'warn' : 'none',
      help: '자동 반영 조건을 채우지 못해 승인이나 반려를 기다리는 사례의 수입니다.',
    },
    {
      key: 'published',
      label: '화면에 반영된 사례',
      value: `${n((c.auto_accepted ?? 0) + (c.approved ?? 0))}건`,
      tone: 'none',
      help: `자동으로 반영된 ${n(c.auto_accepted)}건과 관리자가 승인한 ${n(c.approved)}건을 더한 수입니다. 반려된 사례는 ${n(c.rejected)}건이며 여기에 들지 않습니다.`,
    },
  ];
}

const SKIPPED_TEXT: Record<string, string> = {
  no_api_key: '추출용 API 키가 없어 자료를 처리하지 않고 끝났습니다.',
  disabled: '추출이 꺼져 있어 자료를 처리하지 않고 기록만 남겼습니다.',
  already_running: '다른 실행이 진행 중이어서 건너뛰었습니다.',
};

/** 버린 건수에 들어가는 사유 — 서버가 여러 사유를 한 숫자로 합쳐 준다 */
export const DROPPED_REASONS_NOTE = '로봇과 공급사를 확인하지 못했거나, 출처 주소가 올바르지 않거나, 이미 반려된 일이 다시 나온 경우 등입니다.';

/** 관리자 카드의 마지막 실행 요약 — 문장 여러 개 */
export function adminLastRunSentences(run: DemandAdminLastRun | null | undefined): string[] {
  if (!run) return ['아직 실행된 기록이 없습니다.'];
  const out = [`마지막 실행은 ${formatKst(run.ranAt)}(한국 시간)입니다.`];
  if (run.skipped) {
    out.push(SKIPPED_TEXT[run.skipped] ?? `자료를 처리하지 않고 끝났습니다 (사유 코드 ${run.skipped}).`);
    return out;
  }
  out.push(
    `자료 ${formatCount(run.scanned)}건을 살펴 사례 ${formatCount(run.extracted)}건을 찾았고, 그중 ${formatCount(run.autoAccepted)}건은 바로 반영되었으며 ${formatCount(run.pending)}건은 검토 대기로 들어갔습니다.`
  );
  const extra: string[] = [];
  if (typeof run.merged === 'number') extra.push(`이미 있는 사례에 자료로 합친 것이 ${formatCount(run.merged)}건`);
  if (typeof run.appCasesSynced === 'number') extra.push(`기존 적용 사례에서 옮긴 것이 ${formatCount(run.appCasesSynced)}건`);
  if (extra.length > 0) out.push(`${extra.join(', ')}입니다.`);
  // 버린 건수는 여러 사유를 합친 값이므로 한 가지 사유로 단정하지 않는다
  if (typeof run.dropped === 'number') out.push(`사례로 쓰지 않고 버린 것이 ${formatCount(run.dropped)}건입니다. ${DROPPED_REASONS_NOTE}`);
  if (typeof run.backlog === 'number') out.push(`실행이 끝난 시점에 처리하지 못하고 남은 자료는 ${formatCount(run.backlog)}건이었습니다.`);
  return out;
}

/** 관리자 목록의 한 줄 꼬리표 — '2026-09-14 · 이족 휴머노이드 · 실증·시범 운영 · 언론 보도' */
export function adminCaseMeta(s: Pick<DemandSignalView, 'eventDate' | 'eventDateBasis' | 'formFactor' | 'signalType' | 'evidenceGrade'>): string {
  return [
    eventDateText(s),
    FORM_FACTORS[s.formFactor]?.labelKo ?? FORM_FACTORS.other.labelKo,
    SIGNAL_TYPES[s.signalType]?.labelKo ?? '',
    EVIDENCE_GRADE_LABEL_KO[s.evidenceGrade] ?? '',
  ]
    .filter(Boolean)
    .join(' · ');
}


// ── 관리자 "수요 분석 문장" 카드 ──────────────────────────────────

export const ANALYSIS_TEXT = {
  title: '수요 분석 문장',
  titleEn: 'Demand Analysis',
  intro:
    '폼팩터별 수요 화면의 기술 제안과 구역 해석 문장을 검토하고 발행하는 곳입니다. 문장은 AI가 규칙으로 계산한 사실만 바탕으로 쓰며, 발행한 문장만 화면에 나타납니다.',
  refresh: '새로고침',
  generate: '지금 생성',
  generating: '생성 중',
  generateStarted: '문장 생성을 시작했습니다. 끝나면 마지막 생성 시각이 새 시각으로 바뀝니다.',
  generateDone: '문장 생성이 끝났습니다. 아래 상태와 초안이 새 결과로 바뀌었습니다.',
  generateTimeout: '생성이 오래 걸리고 있습니다. 상태 확인을 멈추었으며, 새로고침으로 결과를 다시 볼 수 있습니다.',
  generateFailed: '생성을 시작하지 못했습니다',
  loadError: '상태를 불러오지 못했습니다',
  actionError: '처리하지 못했습니다',
  loading: '불러오는 중입니다.',
  statusTitle: '상태',
  coverageTitle: '공개 사양 보유 현황',
  coverageIntro: '요구 수준 비교에 쓰이는 공개 사양의 보유 건수입니다. 보유 건수가 적은 항목은 화면에서 공개 자료 부족으로 표시됩니다.',
  coverageItem: '항목',
  coverageCount: '보유 건수',
  coverageBase: '전체',
  draftTitle: '초안 검토',
  draftEmpty: '검토할 초안이 없습니다. 지금 생성을 실행하면 새 초안이 만들어집니다.',
  draftIntro: '항목마다 AI 원문과 현재 문장을 비교하고, 필요하면 고쳐 쓰거나 숨긴 뒤 발행합니다.',
  aiText: 'AI 원문',
  currentText: '현재 문장',
  edited: '편집함',
  hidden: '숨김',
  hiddenNote: '이 항목은 숨겨져 화면에 나타나지 않습니다.',
  edit: '텍스트 편집',
  save: '저장',
  cancel: '취소',
  revert: '원문으로 되돌리기',
  hide: '이 항목 숨기기',
  facts: '입력 사실 문장',
  conflict: '다른 곳에서 먼저 수정되어 최신 내용을 다시 불러왔습니다. 편집한 내용을 다시 확인해 저장합니다.',
  publish: '발행',
  unpublish: '발행 취소',
  publishNote: '발행하면 /demand 화면의 기술 제안과 해석에 노출되고, 같은 기간의 이전 발행본은 대체됩니다.',
  publishConfirm: '이 초안을 발행합니다. 발행하면 폼팩터별 수요 화면의 기술 제안과 해석에 노출됩니다.',
  unpublishConfirm: '발행을 취소합니다. 취소하면 폼팩터별 수요 화면의 기술 제안과 해석이 검토 후 게시 상태로 돌아갑니다.',
  publishBlocked: '문구 규칙에 걸린 항목이 남아 있어 발행할 수 없습니다. 항목을 고치거나 숨긴 뒤 다시 발행합니다.',
  published: '발행했습니다.',
  unpublished: '발행을 취소했습니다.',
  footnote: '이 카드는 AI에 준 사실 문장과 생성된 문장만 보여 주며, 비밀값과 자료 원문은 보여 주지 않습니다.',
} as const;

const ANALYSIS_SKIPPED_TEXT: Record<string, string> = {
  unchanged: '이미 최신입니다. 사실의 구조가 바뀌지 않아 새 문장을 만들지 않았습니다.',
  disabled: '문장 생성이 꺼져 있어 만들지 않았습니다.',
  no_api_key: '생성용 API 키가 없어 만들지 않았습니다.',
  has_edits: '편집 중인 초안이 있어 건너뛰었습니다.',
  daily_cap: '오늘 생성 횟수 한도에 도달해 건너뛰었습니다.',
};

/** 생성을 요청했지만 건너뛴 사유 → 문장 */
export function analysisSkippedText(code: string | null | undefined): string {
  if (!code) return '';
  return ANALYSIS_SKIPPED_TEXT[code] ?? `만들지 않고 끝났습니다 (사유 코드 ${code}).`;
}

const ANALYSIS_WARNING_TEXT: Record<string, string> = {
  number: '숫자가 들어 있습니다.',
  banned_word: '쓰지 않는 낱말이 들어 있습니다.',
  request_form: '묻거나 요청하는 문장입니다.',
  question: '묻는 문장입니다.',
  tone: '합니다체가 아닙니다.',
  length: '글자 수 한도를 넘었습니다.',
  unknown_name: '사실에 없는 이름이 들어 있습니다.',
  stance_mismatch: '표시와 말끝이 맞지 않습니다.',
  direction_conflict: '사실의 방향과 맞지 않는 표현이 있습니다.',
  duplicate: '근거 문장과 같습니다.',
  text_policy: '주소나 기호가 들어 있습니다.',
};

/** 경고 코드 → 화면 문구 */
export function analysisWarningText(code: string): string {
  return ANALYSIS_WARNING_TEXT[code] ?? `확인이 필요한 문구입니다 (코드 ${code}).`;
}

export const SPEC_COVERAGE_ROWS: { key: string; label: string; base: 'actuatorProducts' | 'robots' | null }[] = [
  { key: 'actuatorProducts', label: '액추에이터 제품', base: null },
  { key: 'withPeakTorque', label: '피크 토크 공개', base: 'actuatorProducts' },
  { key: 'withRatedTorque', label: '정격 토크 공개', base: 'actuatorProducts' },
  { key: 'withSpeed', label: '속도 공개', base: 'actuatorProducts' },
  { key: 'withWeight', label: '무게 공개', base: 'actuatorProducts' },
  { key: 'withDiameter', label: '외경 공개', base: 'actuatorProducts' },
  { key: 'withBackdrivable', label: '역구동 여부 공개', base: 'actuatorProducts' },
  { key: 'withSensors', label: '내장 센서 공개', base: 'actuatorProducts' },
  { key: 'robots', label: '로봇', base: null },
  { key: 'withRobotWeight', label: '로봇 무게 공개', base: 'robots' },
  { key: 'withPayload', label: '가반 하중 공개', base: 'robots' },
  { key: 'withRuntime', label: '가동 시간 공개', base: 'robots' },
  { key: 'excludedLg', label: '경쟁 제품에서 제외한 LG 계열', base: null },
];

/** 규칙 버전·마지막 생성·활성 초안·발행본 등 상태 항목 — 값마다 뜻을 풀어 쓴다 */
export function analysisStatusItems(s: import('@/types/demand-report').DemandAnalysisStatus): AdminStatusItem[] {
  const d = s.active.draft;
  const p = s.active.published;
  return [
    { key: 'enabled', label: '문장 생성', value: s.enabled ? '켜짐' : '꺼짐', tone: s.enabled ? 'ok' : 'warn', help: s.enabled ? '매일 정해진 시각에 문장을 만들고, "지금 생성"으로 바로 만들 수도 있습니다.' : '꺼져 있어 새 문장을 만들지 않습니다.' },
    { key: 'apiKey', label: '생성용 API 키', value: s.apiKeyConfigured ? '설정됨' : '설정되지 않음', tone: s.apiKeyConfigured ? 'ok' : 'warn', help: s.apiKeyConfigured ? '문장을 만들 수 있는 상태입니다.' : '키가 없으면 생성을 실행해도 문장을 만들지 않습니다.' },
    { key: 'review', label: '검토 후 발행', value: s.requireReview ? '켜짐' : '꺼짐', tone: s.requireReview ? 'ok' : 'warn', help: s.requireReview ? '관리자가 발행한 문장만 화면에 나타납니다.' : '규칙 검사를 통과한 문장이 바로 발행됩니다.' },
    { key: 'rules', label: '요구 수준 규칙', value: s.rulesLabel || s.rulesVersion, tone: 'none', help: '요구 수준 사양서를 계산하는 규칙의 버전입니다. 연구소 검토 전의 추정값입니다.' },
    { key: 'lastRun', label: '마지막 생성', value: s.lastRun ? formatKst(s.lastRun.ranAt) : '기록 없음', tone: 'none', help: s.lastRun ? (s.lastRun.outcome === 'ok' ? '정상으로 끝났습니다.' : analysisSkippedText(s.lastRun.outcome)) : '아직 생성을 실행한 기록이 없습니다.' },
    { key: 'draft', label: '활성 초안', value: d ? `${d.itemCount}개 항목` : '없음', tone: d ? 'warn' : 'none', help: d ? `${formatKst(d.generatedAt)}에 만들었고 편집한 항목은 ${d.editedCount}개입니다. 발행하기 전에는 화면에 나타나지 않습니다.` : '검토를 기다리는 초안이 없습니다.' },
    { key: 'published', label: '발행본', value: p?.publishedAt ? formatKst(p.publishedAt) : '없음', tone: p ? 'ok' : 'none', help: p ? `${p.itemCount}개 항목이 화면에 나타나고 있습니다.` : '발행된 문장이 없어 화면에는 규칙으로 만든 내용만 나타납니다.' },
  ];
}
