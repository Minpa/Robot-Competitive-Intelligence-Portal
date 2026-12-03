/**
 * 폼팩터별 수요 화면의 순수 뷰모델 — 정렬, 설명 문장, 조회 쿼리 조립, 그래프·표 데이터 변환.
 *
 * 화면 문구 규칙:
 *  - 합니다체 보고서 어투만 쓴다. 묻는 문장과 시키는 문장은 쓰지 않는다.
 *  - 모든 숫자에는 "무엇을 어떻게 센 것인지"를 풀어 쓴 문장이 붙는다.
 *  - 사용자에게 보이는 단어는 "수요 사례"(줄여서 "사례")와 "단계"다. 쓰지 않는 낱말은 DEMAND_BANNED_WORDS 에 모아 두고 테스트로 막는다.
 * 라벨·정의·기준값은 demand-taxonomy.ts 에서만 가져오고, 이 파일은 그 값을 문장에 넣어 조립한다.
 */

import { CATEGORY_PALETTE, CHART_HUE } from '@/app/events/wrc2026/components/chartColors';
import { formatKst } from '@/lib/argos-i-export-view';
import {
  DEMAND_RULES,
  DIRECTION_LABEL_KO,
  EVIDENCE_GRADE_LABEL_KO,
  FORM_FACTORS,
  FORM_FACTOR_IDS,
  INDUSTRIES,
  INDUSTRY_IDS,
  MATURITY_LABEL_KO,
  REGION_IDS,
  REGION_LABEL_KO,
  SIGNAL_TYPES,
  SIGNAL_TYPE_IDS,
  TASKS,
  TASK_IDS,
  UNITS_KIND_LABEL_KO,
  type DirectionId,
  type EvidenceGradeId,
  type FormFactorId,
  type IndustryId,
  type RegionId,
  type SignalTypeId,
  type TaskId,
  type UnitsKindId,
} from '@/types/demand-taxonomy';
import type {
  DemandAdminLastRun,
  DemandAdminStatus,
  DemandFinding,
  DemandFindingKind,
  DemandFormFactorSummary,
  DemandLastRunSummary,
  DemandMonths,
  DemandOverview,
  DemandReviewState,
  DemandSignalQuery,
  DemandSignalView,
  DemandTypeCounts,
} from '@/types/demand';

// ── 쓰지 않는 낱말 (테스트가 뷰모델 문자열과 화면 소스 전체를 검사한다) ──

// 낱말 자체가 이 파일에 글자로 남지 않도록 유니코드 이스케이프로 적는다(소스 검사가 이 파일도 본다)
export const DEMAND_BANNED_WORDS = ['\uC2E0\uD638', '\uAD00\uCE21', '\uD310\uC815', '\uACA9\uCC28', '\uC2DC\uADF8\uB110'] as const;

// ── 기본 포맷 ─────────────────────────────────────────────────────

export const DEMAND_MONTH_OPTIONS: readonly DemandMonths[] = [6, 12, 24];
export const DEMAND_DEFAULT_MONTHS: DemandMonths = 12;
export const DEMAND_PAGE_SIZE = 12;
export const DEMAND_MAX_IDS = 20;

export function formatCount(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '-';
  return n.toLocaleString('ko-KR');
}

/** 0..1 → '42%' (정수 반올림) */
export function formatShare(share: number | null | undefined): string {
  if (share === null || share === undefined || !Number.isFinite(share)) return '-';
  return `${Math.round(share * 100)}%`;
}

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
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

// ── 단계(자료의 종류) ─────────────────────────────────────────────

/**
 * 단계별 색 — 단계에 고정 배정한다(순위가 아니라 단계에 붙는 색이라 폼팩터를 바꿔도 색이 그대로다).
 *  - 앞의 다섯 단계는 chartColors 범주 팔레트의 분홍·노랑·초록·청록·파랑을 쌓는 순서(SIGNAL_TYPE_IDS)대로 쓴다.
 *    dataviz 검증 스크립트 기준으로 이웃 쌍 최소 ΔE 가 색각 이상 조건 15.2, 일반 시각 15.6 이다.
 *    팔레트의 주황은 뺐다. 0건인 단계가 빠지면 이웃이 아닌 색끼리 맞닿는데, 주황은 초록·노랑·분홍과 구별이 약하기 때문이다.
 *  - 중단·축소는 색상 없는 짙은 회색(tailwind ink-600 과 같은 값)이다. 다섯 색 모두와 ΔE 12 이상 떨어진다.
 *  - 남는 약한 쌍은 분홍(도입 계획)과 청록(수주) 하나이고, 실증과 현장 배치가 모두 0건일 때만 맞닿는다.
 *    그 경우에도 조각 사이 2px 틈, 단계 이름과 건수를 적은 범례, 같은 숫자의 표가 색 대신 값을 알려 준다.
 *  - 노랑·분홍·청록은 흰 바탕 대비가 3:1 미만이라 그래프 아래에 같은 숫자의 표를 함께 둔다.
 */
export const STAGE_DISCONTINUED_COLOR = '#5C636E';

export const STAGE_COLOR: Record<SignalTypeId, string> = {
  announcement: CATEGORY_PALETTE[4] as string,
  pilot: CATEGORY_PALETTE[3] as string,
  deployment: CATEGORY_PALETTE[5] as string,
  order: CATEGORY_PALETTE[2] as string,
  production_rampup: CATEGORY_PALETTE[0] as string,
  discontinued: STAGE_DISCONTINUED_COLOR,
};

/** 표 칸의 바탕색에 쓰는 단일 색상 (건수가 많을수록 짙게) */
export const MATRIX_HUE = CHART_HUE;

export interface StageSegment {
  id: SignalTypeId;
  label: string;
  count: number;
  /** 0..1, 합계가 0이면 0 */
  share: number;
  color: string;
}

/** 단계 구성 막대의 조각 — 항상 SIGNAL_TYPE_IDS 순서, 0건인 단계도 포함한다(범례에 0건으로 표기) */
export function stageSegments(byType: Partial<DemandTypeCounts> | null | undefined): StageSegment[] {
  const counts = SIGNAL_TYPE_IDS.map((id) => Math.max(0, Number(byType?.[id] ?? 0) || 0));
  const total = counts.reduce((a, b) => a + b, 0);
  return SIGNAL_TYPE_IDS.map((id, i) => ({
    id,
    label: SIGNAL_TYPES[id].labelKo,
    count: counts[i]!,
    share: total > 0 ? counts[i]! / total : 0,
    color: STAGE_COLOR[id],
  }));
}

/** 단계 구성 막대의 대체 텍스트 — '실증·시범 운영 4건, 현장 배치·상용 운영 5건' */
export function stageSummaryText(byType: Partial<DemandTypeCounts> | null | undefined): string {
  const parts = stageSegments(byType)
    .filter((s) => s.count > 0)
    .map((s) => `${s.label} ${formatCount(s.count)}건`);
  return parts.length > 0 ? parts.join(', ') : '사례 없음';
}

// ── 화면 문구 ─────────────────────────────────────────────────────

export const DEMAND_TEXT = {
  pageTitle: '폼팩터별 수요',
  pageTitleEn: 'DEMAND BY FORM FACTOR',
  intro: [
    '이 화면은 공개된 기사와 영상에서 로봇이 실제로 도입되는 사례를 모아, 로봇 형태별로 어느 산업의 어떤 작업에 쓰이기 시작했는지 보여 줍니다.',
    '한 건의 사례는 공개 자료 한 건 이상에 근거하며, 각 사례에서 원문으로 이동할 수 있습니다.',
    '폼팩터는 로봇의 형태를 뜻하며, 이 화면에서는 여덟 가지로 나누어 집계합니다.',
  ],
  periodLabel: '집계 기간',
  periodHelp:
    '기간을 바꾸면 사례 건수, 단계 구성, 성숙도, 그래프, 표, 목록이 그 기간의 사례만으로 다시 계산됩니다. 방향과 눈에 띄는 흐름은 기간과 별개로 최근 분기를 기준으로 합니다.',
  totalsTitle: '기간 요약',
  totalsIntro: '집계 기간 전체를 다섯 가지 숫자로 줄인 것입니다. 숫자마다 무엇을 센 것인지 아래에 적었습니다.',
  methodTitle: '집계 방법 안내',
  methodIntro: '이 화면의 숫자와 라벨이 어떤 기준으로 만들어지는지 적었습니다. 아래 구역의 설명 문장은 모두 이 기준을 따릅니다.',
  methodOpen: '펼치기',
  methodClose: '접기',
  findingsTitle: '눈에 띄는 흐름',
  findingsIntro:
    '최근 분기와 최근 며칠 동안의 사례에서 정해 둔 기준을 넘은 변화를 문장으로 옮긴 것입니다. 위에서 고른 집계 기간과는 별개로 계산합니다. 각 문장 아래의 설명은 무엇을 어떻게 세어 나온 결과인지를 적은 것이며, 근거가 된 사례를 바로 볼 수 있습니다.',
  findingsEmpty: '기준을 넘는 흐름이 아직 없습니다. 사례가 더 쌓이면 여기에 나타납니다.',
  cardsTitle: '폼팩터별 현황',
  cardsIntro:
    '로봇 형태 여덟 가지를 사례가 많은 순서로 놓았습니다. 카드 하나는 한 폼팩터의 사례 건수, 단계 구성, 성숙도, 방향, 주로 쓰이는 산업과 작업을 보여 줍니다. 카드를 누르면 아래의 그래프와 표, 사례 목록이 그 폼팩터의 사례만 보여 줍니다.',
  cardEmpty: '아직 수집된 사례가 없습니다.',
  cardStageLabel: '단계 구성',
  cardStageHelp: '사례를 단계별로 나눈 건수입니다. 막대의 길이는 전체 사례에서 그 단계가 차지하는 비중입니다.',
  cardMaturityLabel: '성숙도',
  cardDirectionLabel: '방향',
  cardCompaniesHelp: '자료에 이름이 공개된 회사만 중복 없이 센 수입니다.',
  cardRankHelp: '이름 옆의 건수는 이 폼팩터의 사례 가운데 그 산업, 작업, 회사에 해당하는 사례의 수이며, 많은 순서로 다섯 개까지 적었습니다.',
  cardSelectHint: '누르면 아래 구역이 이 폼팩터의 사례만 보여 줍니다.',
  cardSelectedHint: '선택된 폼팩터입니다. 다시 누르면 전체 보기로 돌아갑니다.',
  chartTitle: '분기별 추이',
  chartIntro: '사례가 분기마다 몇 건 확인되었는지를 단계별로 쌓아 보여 줍니다. 위에서 폼팩터를 선택하면 그 폼팩터의 사례만 그립니다.',
  chartFootnote: '막대 하나는 한 분기 동안 확인된 사례 건수입니다. 이번 분기는 아직 끝나지 않아 낮게 보일 수 있습니다.',
  chartCurrentLegend: '진행 중인 분기 (옅은 색, 축에 "진행 중" 표기)',
  chartCurrentTick: '진행 중',
  chartYAxis: '사례 건수',
  chartXAxis: '분기 (사례가 일어난 날짜 기준)',
  chartTableSummary: '같은 숫자를 표로 보기',
  chartTableHelp: '그래프와 같은 숫자입니다. 한 칸은 그 분기에 그 단계로 확인된 사례 건수입니다.',
  chartEmpty: '이 기간에는 그래프로 그릴 사례가 없습니다.',
  matrixTitle: '폼팩터 × 산업',
  matrixIntro: '어떤 형태의 로봇이 어느 산업에서 쓰이기 시작했는지를 한 표로 보여 줍니다. 산업은 사례가 많은 순서로 왼쪽부터 놓았습니다.',
  matrixHowTo:
    '칸의 큰 숫자는 그 폼팩터와 산업의 조합에서 확인된 사례 건수이고, 아래 작은 글씨는 그중 실증 단계와 현장 사용 단계(현장 배치와 구매 계약)의 건수입니다. 계획 발표, 양산, 중단 사례는 큰 숫자에만 들어 있어 두 숫자의 합이 큰 숫자보다 작을 수 있습니다. 칸의 색이 짙을수록 사례가 많고, 빈칸은 사례가 없다는 뜻입니다. 칸을 누르면 아래 목록이 그 조합의 사례만 보여 줍니다.',
  matrixEmpty: '이 기간에는 표로 보여 줄 사례가 없습니다.',
  matrixScrollHint: '표가 화면보다 넓으면 표 안에서 좌우로 밀어 볼 수 있습니다.',
  listTitle: '사례 목록',
  listIntro:
    '위 숫자의 바탕이 된 사례를 최근 날짜 순으로 한 건씩 보여 줍니다. 각 사례의 문장은 자료에서 확인된 이름과 숫자를 정해진 틀에 넣어 만든 것이며, 원문 링크로 근거 자료를 바로 확인할 수 있습니다.',
  listEmpty: '조건에 맞는 사례가 없습니다. 조건을 줄이거나 집계 기간을 넓히면 더 많은 사례가 보입니다.',
  listLoading: '사례를 불러오는 중입니다.',
  listError: '사례 목록을 불러오지 못했습니다.',
  listClear: '조건 지우기',
  listSearchLabel: '이름 검색',
  listSearchPlaceholder: '로봇·공급사·고객사 이름',
  listSearchHelp: '로봇, 공급사, 고객사 이름의 일부만 적어도 찾습니다.',
  listPublishedBasis: '게시일 기준',
  listPublishedBasisHelp: '자료 본문에 날짜가 없어 자료가 게시된 날짜를 썼습니다.',
  listSourceLabel: '원문',
  listVideoLabel: '영상',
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
  limitsNote: '수집되는 자료가 휴머노이드 중심이어서 다른 폼팩터는 실제보다 적게 잡힙니다. 건수는 공개 자료에 드러난 사례의 수이며 시장 규모를 뜻하지 않습니다.',
} as const;

export const DISCLOSED_UNITS_LIMIT = '배치되었거나 계약된 대수를 밝힌 자료만 더했고, 밝히지 않은 사례가 더 많아 실제보다 작습니다.';

/** 집계 기간 문장 */
export function periodSentence(o: Pick<DemandOverview, 'periodStart' | 'periodEnd'>): string {
  return `집계 기간은 ${o.periodStart}부터 ${o.periodEnd}까지이며, 사례가 일어난 날짜를 기준으로 셉니다.`;
}

/** 머리말의 마지막 수집 문장 */
export function lastRunSentence(run: DemandLastRunSummary | null | undefined): string {
  if (!run) return '아직 수집이 실행된 기록이 없습니다.';
  return `마지막 수집은 ${formatKst(run.ranAt)}(한국 시간)에 실행되었습니다. 이때 자료 ${formatCount(run.scanned)}건을 살펴 사례 ${formatCount(run.extracted)}건을 찾았고, 그중 ${formatCount(run.autoAccepted)}건이 바로 반영되었으며 ${formatCount(run.pending)}건은 관리자 검토를 기다리고 있습니다.`;
}

export interface DemandStat {
  key: string;
  label: string;
  value: string;
  unit: string;
  help: string;
}

/** 기간 요약의 다섯 숫자 — 숫자마다 무엇을 센 것인지 문장이 붙는다 */
export function totalsStats(o: Pick<DemandOverview, 'totals'>): DemandStat[] {
  const t = o.totals;
  return [
    { key: 'cases', label: '수요 사례', value: formatCount(t.signals), unit: '건', help: '집계 기간에 확인된 사례의 수입니다. 같은 일을 다룬 자료가 여러 건이어도 한 건으로 셉니다.' },
    { key: 'sources', label: '근거 자료', value: formatCount(t.sources), unit: '건', help: '사례의 근거로 연결된 기사와 영상의 수입니다. 한 사례에 자료가 여러 건 붙을 수 있습니다.' },
    { key: 'customers', label: '서로 다른 고객사', value: formatCount(t.customers), unit: '곳', help: '로봇을 들인 회사 가운데 이름이 공개된 곳을 중복 없이 센 수입니다.' },
    { key: 'vendors', label: '서로 다른 공급사', value: formatCount(t.vendors), unit: '곳', help: '로봇을 만들거나 공급한 회사를 중복 없이 센 수입니다.' },
    { key: 'units', label: '공개 대수 합계', value: formatCount(t.disclosedUnits), unit: '대', help: DISCLOSED_UNITS_LIMIT },
  ];
}

export interface MethodBlock {
  key: string;
  title: string;
  sentences: string[];
  /** 정의 목록(단계 여섯 가지 등) */
  definitions?: { term: string; text: string; color?: string }[];
}

/** 집계 방법 안내 — 기준값은 DEMAND_RULES 를 문장에 넣어 만든다(계산과 설명이 같은 값을 쓴다) */
export function methodBlocks(): MethodBlock[] {
  const r = DEMAND_RULES;
  const baseLabels = SIGNAL_TYPE_IDS.filter((id) => SIGNAL_TYPES[id].countsInMaturity).map((id) => SIGNAL_TYPES[id].labelKo);
  const fieldLabels = SIGNAL_TYPE_IDS.filter((id) => SIGNAL_TYPES[id].countsAsField).map((id) => SIGNAL_TYPES[id].labelKo);
  const early = percent(r.maturityEarlyBelow);
  const commercial = percent(r.maturityCommercialFrom);
  const change = percent(r.directionChangeRatio);
  return [
    {
      key: 'counting',
      title: '사례를 세는 방법',
      sentences: [
        '수요 사례 한 건은 "어떤 형태의 로봇이, 어느 산업의, 어떤 작업에, 어느 단계까지 쓰였는가"를 공개 자료에 근거해 기록한 것입니다.',
        '매일 수집되는 기사와 영상에서 도입 계획, 실증, 현장 배치, 수주, 양산, 중단을 다룬 자료를 골라 한 건씩 기록합니다. 투자 유치, 논문, 주가, 단순 제품 소개, 전시 시연은 사례로 세지 않습니다.',
        '같은 공급사와 같은 고객사, 같은 단계, 같은 산업의 일을 같은 달에 다룬 자료가 여러 건이면 한 건으로 합치고, 나머지 자료는 그 사례의 다른 자료로 붙입니다.',
        '로봇 이름, 회사 이름, 대수는 원문에 실제로 적혀 있는 값만 남깁니다. 사례의 날짜는 본문에 적힌 날짜를 쓰고, 본문에 날짜가 없으면 자료가 게시된 날짜를 쓰며 이때는 "게시일 기준"이라고 표시합니다.',
      ],
    },
    {
      key: 'stages',
      title: '단계 여섯 가지',
      sentences: ['사례마다 수요가 어느 단계까지 왔는지를 아래 여섯 가지 가운데 하나로 나눕니다. 그래프와 막대에서 단계마다 같은 색을 씁니다.'],
      definitions: SIGNAL_TYPE_IDS.map((id) => ({ term: SIGNAL_TYPES[id].labelKo, text: SIGNAL_TYPES[id].definitionKo, color: STAGE_COLOR[id] })),
    },
    {
      key: 'units',
      title: '공개 대수의 한계',
      sentences: [
        `공개 대수는 자료에 숫자가 적힌 사례만 더한 값입니다. ${UNITS_KIND_LABEL_KO.deployed}와 ${UNITS_KIND_LABEL_KO.ordered}만 더하고, ${UNITS_KIND_LABEL_KO.planned}와 ${UNITS_KIND_LABEL_KO.capacity_per_year}은 더하지 않습니다.`,
        '대수를 밝히지 않은 사례가 더 많아 실제 규모보다 작습니다.',
      ],
    },
    {
      key: 'maturity',
      title: '성숙도를 정하는 기준',
      sentences: [
        `성숙도는 실증에서 현장 사용으로 얼마나 넘어갔는지를 나타냅니다. ${baseLabels.join(', ')} 사례를 합친 건수 가운데 ${fieldLabels.join('과 ')}이 차지하는 비중으로 정합니다.`,
        `합친 건수가 ${r.maturityMinBase}건보다 적으면 "${MATURITY_LABEL_KO.insufficient}"로 둡니다. 비중이 ${early} 미만이면 "${MATURITY_LABEL_KO.early}", ${early} 이상 ${commercial} 미만이면 "${MATURITY_LABEL_KO.transition}", ${commercial} 이상이면 "${MATURITY_LABEL_KO.commercial}"로 봅니다.`,
      ],
    },
    {
      key: 'direction',
      title: '방향을 정하는 기준',
      sentences: [
        '방향은 사례가 늘고 있는지 줄고 있는지를 나타냅니다. 최근 2개 분기의 사례 건수를 그 앞 2개 분기의 사례 건수와 비교합니다.',
        `두 구간을 합친 건수가 ${r.directionMinBase}건보다 적으면 "${DIRECTION_LABEL_KO.insufficient}"로 둡니다. 최근 2개 분기가 앞 2개 분기보다 ${change} 이상 많으면 "${DIRECTION_LABEL_KO.rising}", ${change} 이상 적으면 "${DIRECTION_LABEL_KO.falling}", 그 사이면 "${DIRECTION_LABEL_KO.steady}"으로 봅니다.`,
        '진행 중인 분기도 최근 2개 분기에 들어가므로 분기 초에는 실제보다 낮게 나올 수 있습니다.',
        '방향은 위에서 고른 집계 기간과 별개로 계산합니다. 6개월을 골라도 최근 2개 분기와 그 앞 2개 분기를 비교합니다.',
      ],
    },
    {
      key: 'findings',
      title: '눈에 띄는 흐름을 고르는 기준',
      sentences: [
        `한 폼팩터와 산업의 조합에서 최근 2개 분기 사례가 ${r.findingGrowthMinRecent}건 이상이고 그 앞 2개 분기보다 ${percent(r.findingGrowthRatio)} 이상 많으면 늘어나는 흐름으로 적습니다.`,
        '같은 공급사와 같은 고객사 사이에서 실증이 먼저 있고 그 뒤에 현장 배치나 구매 계약이 이어지면 실증이 현장 사용으로 이어진 흐름으로 적습니다.',
        `어떤 폼팩터와 산업의 조합에서 첫 사례가 최근 ${r.findingNewCellDays}일 안에 나왔고 사례가 ${r.findingNewCellMin}건 이상이면 새로 나타난 조합으로 적습니다.`,
        `최근 ${r.findingScaleDays}일 안의 현장 배치나 구매 계약 가운데 공개 대수가 ${formatCount(r.findingScaleUnits)}대 이상이면 대규모 사례로 적습니다.`,
        `한 폼팩터의 사례가 ${r.findingConcentrationMinSignals}건 이상이고 그 가운데 한 산업이 ${percent(r.findingConcentrationShare)} 이상이면 한 산업에 몰린 흐름으로 적습니다.`,
        '최근 180일 안에 중단·축소 사례가 있으면 따로 적습니다.',
        '눈에 띄는 흐름도 위에서 고른 집계 기간과 별개로, 위에 적은 최근 분기와 최근 며칠 동안의 사례를 기준으로 고릅니다.',
      ],
    },
    {
      key: 'limits',
      title: '읽을 때 염두에 둘 점',
      sentences: [DEMAND_TEXT.limitsNote],
    },
  ];
}

// ── 눈에 띄는 흐름 ────────────────────────────────────────────────

export const FINDING_KIND_LABEL: Record<DemandFindingKind, string> = {
  growth: '증가',
  conversion: '실증에서 현장으로',
  new_cell: '새로 나타난 조합',
  scale: '대규모',
  concentration: '한 산업 집중',
  slowdown: '중단·축소',
};

export function findingKindLabel(kind: string): string {
  return FINDING_KIND_LABEL[kind as DemandFindingKind] ?? '그 밖의 흐름';
}

/** 흐름의 근거 사례 id — 중복 제거 후 조회 한도(20개)까지 */
export function findingEvidenceIds(f: Pick<DemandFinding, 'evidenceSignalIds'>): string[] {
  return Array.from(new Set((f.evidenceSignalIds ?? []).filter((id) => typeof id === 'string' && id.length > 0))).slice(0, DEMAND_MAX_IDS);
}

export function findingEvidenceButton(f: Pick<DemandFinding, 'evidenceSignalIds'>): string {
  return `근거 사례 ${formatCount(findingEvidenceIds(f).length)}건 보기`;
}

/** 흐름의 조합 꼬리표 — '바퀴형 휴머노이드 · 물류' */
export function findingScopeLabel(f: Pick<DemandFinding, 'formFactor' | 'industry'>): string {
  const ff = FORM_FACTORS[f.formFactor]?.labelKo ?? '';
  const ind = f.industry ? INDUSTRIES[f.industry]?.labelKo ?? '' : '';
  return [ff, ind].filter(Boolean).join(' · ');
}

// ── 폼팩터 카드 ───────────────────────────────────────────────────

/** 사례 많은 순, 0건은 뒤로. 건수가 같으면 분류 체계의 순서를 따른다 */
export function sortFormFactorCards<T extends Pick<DemandFormFactorSummary, 'id' | 'signals'>>(list: readonly T[]): T[] {
  const order = (id: FormFactorId) => {
    const i = FORM_FACTOR_IDS.indexOf(id);
    return i === -1 ? FORM_FACTOR_IDS.length : i;
  };
  return [...list].sort((a, b) => b.signals - a.signals || order(a.id) - order(b.id));
}

/** 카드의 건수 줄 앞부분 — 숫자를 크게 따로 그릴 때 쓴다 */
export function caseCountLead(months: DemandMonths): string {
  return `${monthsLabel(months)} 동안 확인된 사례`;
}

export function caseCountSentence(months: DemandMonths, count: number): string {
  return `${caseCountLead(months)} ${formatCount(count)}건`;
}

export function disclosedUnitsSentence(units: number): string {
  return `공개 대수 합계 ${formatCount(units)}대. ${DISCLOSED_UNITS_LIMIT}`;
}

export function companiesSentence(customers: number, vendors: number): string {
  return `서로 다른 고객사 ${formatCount(customers)}곳 · 서로 다른 공급사 ${formatCount(vendors)}곳`;
}

export interface RankedItem {
  key: string;
  label: string;
  count: number;
}

export interface RankedGroup {
  key: 'industries' | 'tasks' | 'vendors' | 'customers';
  label: string;
  help: string;
  items: RankedItem[];
}

/** 카드의 상위 목록 — 0건 항목은 빼고, 항목이 없는 묶음은 내지 않는다 */
export function rankedGroups(ff: Pick<DemandFormFactorSummary, 'topIndustries' | 'topTasks' | 'topVendors' | 'topCustomers'>): RankedGroup[] {
  const groups: RankedGroup[] = [
    {
      key: 'industries',
      label: '사례가 많은 산업',
      help: '이 폼팩터의 사례를 산업별로 센 건수입니다.',
      items: (ff.topIndustries ?? []).filter((x) => x.signals > 0).map((x) => ({ key: x.id, label: INDUSTRIES[x.id]?.labelKo ?? x.id, count: x.signals })),
    },
    {
      key: 'tasks',
      label: '사례가 많은 작업',
      help: '이 폼팩터의 사례를 작업별로 센 건수입니다.',
      items: (ff.topTasks ?? []).filter((x) => x.signals > 0).map((x) => ({ key: x.id, label: TASKS[x.id]?.labelKo ?? x.id, count: x.signals })),
    },
    {
      key: 'vendors',
      label: '사례가 많은 공급사',
      help: '이 폼팩터의 사례를 로봇을 만든 회사별로 센 건수입니다.',
      items: (ff.topVendors ?? []).filter((x) => x.signals > 0).map((x) => ({ key: x.name, label: x.name, count: x.signals })),
    },
    {
      key: 'customers',
      label: '사례가 많은 고객사',
      help: '이 폼팩터의 사례를 로봇을 들인 회사별로 센 건수입니다.',
      items: (ff.topCustomers ?? []).filter((x) => x.signals > 0).map((x) => ({ key: x.name, label: x.name, count: x.signals })),
    },
  ];
  return groups.filter((g) => g.items.length > 0);
}

/** 방향 라벨 앞의 기호 — 색이 아니라 모양과 글자로 구분한다. 판단을 미룬 경우에는 기호를 붙이지 않는다 */
export const DIRECTION_GLYPH: Record<DirectionId, string> = {
  rising: '▲',
  falling: '▼',
  steady: '―',
  insufficient: '',
};

/** 선택 상태 문장 */
export function selectionSentence(formFactor: FormFactorId | null): string {
  if (!formFactor) return '폼팩터를 선택하지 않아 아래 구역은 전체 폼팩터의 사례를 보여 줍니다.';
  return `선택한 폼팩터는 ${FORM_FACTORS[formFactor].labelKo}입니다. 아래의 그래프와 표, 사례 목록이 이 폼팩터의 사례만 보여 줍니다.`;
}

// ── 분기별 추이 그래프 ────────────────────────────────────────────

export type QuarterChartRow = { quarter: string; label: string; fullLabel: string; isCurrent: boolean; total: number } & DemandTypeCounts;

function emptyTypeCounts(): DemandTypeCounts {
  return Object.fromEntries(SIGNAL_TYPE_IDS.map((id) => [id, 0])) as DemandTypeCounts;
}

/**
 * 분기별 단계 건수 — formFactor 가 null 이면 모든 폼팩터를 더한다.
 * overview.quarters 의 모든 분기를 빈 분기까지 포함해 오래된 것부터 낸다.
 */
export function buildQuarterChartRows(o: Pick<DemandOverview, 'quarters' | 'currentQuarter' | 'formFactors'>, formFactor: FormFactorId | null): QuarterChartRow[] {
  const byQuarter = new Map<string, DemandTypeCounts>();
  for (const q of o.quarters) byQuarter.set(q, emptyTypeCounts());
  for (const ff of o.formFactors) {
    if (formFactor && ff.id !== formFactor) continue;
    for (const s of ff.series ?? []) {
      const acc = byQuarter.get(s.quarter);
      if (!acc) continue;
      for (const id of SIGNAL_TYPE_IDS) acc[id] += Math.max(0, Number(s.byType?.[id] ?? 0) || 0);
    }
  }
  return o.quarters.map((q) => {
    const counts = byQuarter.get(q)!;
    const total = SIGNAL_TYPE_IDS.reduce((a, id) => a + counts[id], 0);
    return { quarter: q, label: quarterShortLabel(q), fullLabel: quarterFullLabel(q), isCurrent: q === o.currentQuarter, total, ...counts };
  });
}

/** 그래프 제목 옆의 범위 문장 */
export function chartScopeSentence(formFactor: FormFactorId | null, months: DemandMonths, rows: readonly QuarterChartRow[]): string {
  const total = rows.reduce((a, r) => a + r.total, 0);
  const scope = formFactor ? FORM_FACTORS[formFactor].labelKo : '전체 폼팩터';
  return `${scope}의 ${monthsLabel(months)} 사례 ${formatCount(total)}건을 분기별로 나눈 그래프입니다.`;
}

// ── 폼팩터 × 산업 표 ──────────────────────────────────────────────

export interface MatrixCellView {
  formFactor: FormFactorId;
  industry: IndustryId;
  count: number;
  pilot: number;
  field: number;
  latestDate: string;
  /** 0..1, 표 안에서 가장 큰 건수 대비 */
  intensity: number;
  /** 칸의 풀이 문장 (title·aria-label) */
  explain: string;
}

export interface MatrixView {
  /** 사례가 있는 산업 — 건수 많은 순, 기타는 맨 뒤 */
  industries: { id: IndustryId; label: string; total: number }[];
  rows: { formFactor: FormFactorId; label: string; total: number; cells: (MatrixCellView | null)[] }[];
  /** 표에 넣지 않은(사례가 없는) 폼팩터 이름 */
  omitted: string[];
}

/**
 * 표 데이터 — formFactor 가 주어지면 그 폼팩터 행만 남긴다(열도 그 행에 사례가 있는 산업만).
 * 행은 사례 많은 순(같으면 분류 체계 순), 사례가 없는 폼팩터는 omitted 로 돌린다.
 */
export function buildMatrixView(o: Pick<DemandOverview, 'industryMatrix'>, formFactor: FormFactorId | null): MatrixView {
  const cells = (o.industryMatrix ?? []).filter((c) => c.signals > 0 && (!formFactor || c.formFactor === formFactor));
  const industryTotals = new Map<IndustryId, number>();
  const rowTotals = new Map<FormFactorId, number>();
  let max = 0;
  for (const c of cells) {
    industryTotals.set(c.industry, (industryTotals.get(c.industry) ?? 0) + c.signals);
    rowTotals.set(c.formFactor, (rowTotals.get(c.formFactor) ?? 0) + c.signals);
    if (c.signals > max) max = c.signals;
  }
  const industryOrder = (id: IndustryId) => INDUSTRY_IDS.indexOf(id);
  const industries = Array.from(industryTotals.entries())
    .sort((a, b) => Number(a[0] === 'other') - Number(b[0] === 'other') || b[1] - a[1] || industryOrder(a[0]) - industryOrder(b[0]))
    .map(([id, total]) => ({ id, label: INDUSTRIES[id]?.labelKo ?? id, total }));
  const rowIds = sortFormFactorCards(FORM_FACTOR_IDS.map((id) => ({ id, signals: rowTotals.get(id) ?? 0 }))).filter((r) => r.signals > 0);
  const rows = rowIds.map((r) => ({
    formFactor: r.id,
    label: FORM_FACTORS[r.id].labelKo,
    total: r.signals,
    cells: industries.map((ind) => {
      const c = cells.find((x) => x.formFactor === r.id && x.industry === ind.id);
      if (!c) return null;
      return {
        formFactor: c.formFactor,
        industry: c.industry,
        count: c.signals,
        pilot: c.pilot,
        field: c.field,
        latestDate: c.latestDate,
        intensity: max > 0 ? c.signals / max : 0,
        explain: `${FORM_FACTORS[r.id].labelKo}, ${ind.label}: 사례 ${formatCount(c.signals)}건 (실증 ${formatCount(c.pilot)}건, 현장 사용 ${formatCount(c.field)}건). 가장 최근 사례는 ${c.latestDate}입니다.`,
      };
    }),
  }));
  const omitted = formFactor ? [] : FORM_FACTOR_IDS.filter((id) => !rowTotals.has(id)).map((id) => FORM_FACTORS[id].labelKo);
  return { industries, rows, omitted };
}

export function matrixOmittedSentence(omitted: readonly string[]): string {
  if (omitted.length === 0) return '';
  return `사례가 없는 폼팩터 ${omitted.length}종(${omitted.join(', ')})은 표에 넣지 않았습니다.`;
}

// ── 사례 목록 ─────────────────────────────────────────────────────

export interface DemandListFilters {
  formFactor: FormFactorId | null;
  industry: IndustryId | null;
  task: TaskId | null;
  signalType: SignalTypeId | null;
  region: RegionId | null;
  q: string;
}

export const EMPTY_LIST_FILTERS: DemandListFilters = { formFactor: null, industry: null, task: null, signalType: null, region: null, q: '' };

export function hasActiveFilters(f: DemandListFilters): boolean {
  return Boolean(f.formFactor || f.industry || f.task || f.signalType || f.region || f.q.trim());
}

/**
 * 목록 조회 쿼리 조립 — 값이 없는 항목은 넣지 않는다.
 * ids 가 있으면(흐름의 근거 보기) 다른 조건을 모두 빼고 기간을 전체로 넓혀 근거 사례가 빠지지 않게 한다.
 */
export function buildSignalQueryParams(query: DemandSignalQuery): Record<string, string> {
  const out: Record<string, string> = {};
  const ids = Array.from(new Set((query.ids ?? []).map((s) => s.trim()).filter(Boolean))).slice(0, DEMAND_MAX_IDS);
  if (ids.length > 0) {
    out.ids = ids.join(',');
    out.months = 'all';
  } else {
    if (query.formFactor) out.formFactor = query.formFactor;
    if (query.industry) out.industry = query.industry;
    if (query.task) out.task = query.task;
    if (query.signalType) out.signalType = query.signalType;
    if (query.region) out.region = query.region;
    const q = (query.q ?? '').trim().slice(0, 100);
    if (q) out.q = q;
    out.months = String(query.months ?? DEMAND_DEFAULT_MONTHS);
  }
  const page = Math.max(1, Math.floor(query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Math.floor(query.limit ?? DEMAND_PAGE_SIZE) || DEMAND_PAGE_SIZE));
  out.page = String(page);
  out.limit = String(limit);
  return out;
}

export function buildSignalQueryString(query: DemandSignalQuery): string {
  return new URLSearchParams(buildSignalQueryParams(query)).toString();
}

export function totalPages(total: number, limit: number): number {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(limit) || limit <= 0) return 1;
  return Math.ceil(total / limit);
}

/** 목록 위의 건수 문장 */
export function listRangeSentence(total: number, page: number, limit: number, shown: number): string {
  if (total <= 0 || shown <= 0) return '조건에 맞는 사례 0건';
  const from = (page - 1) * limit + 1;
  const to = from + shown - 1;
  return `조건에 맞는 사례 ${formatCount(total)}건 가운데 ${formatCount(from)}번째부터 ${formatCount(to)}번째까지 보고 있습니다.`;
}

export function pageSentence(page: number, pages: number): string {
  return `전체 ${formatCount(pages)}쪽 가운데 ${formatCount(page)}쪽`;
}

/** 근거 보기 상태 문장 */
export function evidenceModeSentence(headline: string, count: number): string {
  return `"${headline}"의 근거가 된 사례 ${formatCount(count)}건만 보고 있습니다.`;
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

export const FORM_FACTOR_OPTIONS: SelectOption<FormFactorId>[] = FORM_FACTOR_IDS.map((id) => ({ value: id, label: FORM_FACTORS[id].labelKo }));
export const INDUSTRY_OPTIONS: SelectOption<IndustryId>[] = INDUSTRY_IDS.map((id) => ({ value: id, label: INDUSTRIES[id].labelKo }));
export const TASK_OPTIONS: SelectOption<TaskId>[] = TASK_IDS.map((id) => ({ value: id, label: TASKS[id].labelKo }));
export const STAGE_OPTIONS: SelectOption<SignalTypeId>[] = SIGNAL_TYPE_IDS.map((id) => ({ value: id, label: SIGNAL_TYPES[id].labelKo }));
export const REGION_OPTIONS: SelectOption<RegionId>[] = REGION_IDS.map((id) => ({ value: id, label: REGION_LABEL_KO[id] }));

/** 사례 날짜 표기 — 게시일을 쓴 사례는 그 사실을 함께 적는다 */
export function eventDateText(s: Pick<DemandSignalView, 'eventDate' | 'eventDateBasis'>): string {
  return s.eventDateBasis === 'published' ? `${s.eventDate} (${DEMAND_TEXT.listPublishedBasis})` : s.eventDate;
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

export interface CaseChip {
  key: string;
  /** 칩이 무엇인지 알려 주는 머리말 (예: '산업') */
  kind: string;
  label: string;
}

/** 사례 카드의 분류 칩 — 폼팩터는 항상, 산업·작업·지역은 값이 가려진 경우에만 */
export function caseChips(s: Pick<DemandSignalView, 'formFactor' | 'industry' | 'task' | 'region'>): CaseChip[] {
  const chips: CaseChip[] = [{ key: 'formFactor', kind: '폼팩터', label: FORM_FACTORS[s.formFactor]?.labelKo ?? FORM_FACTORS.other.labelKo }];
  if (s.industry && s.industry !== 'other' && INDUSTRIES[s.industry]) chips.push({ key: 'industry', kind: '산업', label: INDUSTRIES[s.industry].labelKo });
  if (s.task && s.task !== 'other' && TASKS[s.task]) chips.push({ key: 'task', kind: '작업', label: TASKS[s.task].labelKo });
  if (s.region && s.region !== 'unknown' && REGION_LABEL_KO[s.region]) chips.push({ key: 'region', kind: '지역', label: REGION_LABEL_KO[s.region] });
  return chips;
}

/** 사례 카드의 이름 줄 — 공개된 이름만 */
export function caseParties(s: Pick<DemandSignalView, 'robotName' | 'vendorName' | 'customerName'>): { kind: string; name: string }[] {
  const out: { kind: string; name: string }[] = [];
  if (s.vendorName) out.push({ kind: '공급사', name: s.vendorName });
  if (s.robotName) out.push({ kind: '로봇', name: s.robotName });
  if (s.customerName) out.push({ kind: '고객사', name: s.customerName });
  return out;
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
