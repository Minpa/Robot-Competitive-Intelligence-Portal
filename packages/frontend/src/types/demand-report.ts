/**
 * 폼팩터별 수요 리포트 — API 계약 (백엔드·프론트 동일 파일, 계약 테스트로 동일성 강제)
 *
 * GET /api/demand/report 의 응답 형태와 관리자 분석 API 의 응답 형태를 정의한다.
 * 이 파일은 packages/backend/src/types 와 packages/frontend/src/types 에 같은 내용으로 둔다.
 */
import type {
  DirectionId,
  FormFactorId,
  IndustryId,
  RegionId,
  SignalTypeId,
  TaskId,
} from './demand-taxonomy.js';

export const DEMAND_REPORT_SCHEMA_VERSION = 3;
export type DemandMonths = 6 | 12 | 24;
export type DemandStanceId = 'respond' | 'lead'; // 경쟁사 대응 | 선점 가능
export type DemandWeightLevel = 1 | 2 | 3; // 근거 부족 | 보통 | 충분

/** 숫자 클릭이 /api/demand/signals 에 넘기는 조건. 값이 있는 키는 모두 AND, 배열 안은 OR */
export interface DemandFilter {
  formFactor?: FormFactorId[];
  industry?: IndustryId[];
  task?: TaskId[];
  signalType?: SignalTypeId[];
  region?: RegionId[];
  quarter?: string[]; // 'YYYY-Qn' (사례 날짜 기준 달력 분기)
  vendor?: string; // 공급사 표시 이름. 서버가 normName 으로 같은 회사를 묶는다
  isNew?: true; // 최근 30일 안에 처음 수집된 사례
  unitsDisclosed?: true; // 대수를 밝힌 사례(units>0 이고 unitsKind 가 deployed|ordered)
  ids?: string[]; // 최대 20. 있으면 months=all 로 조회한다
  fullQuarters?: true; // quarter 와 함께 쓰면 집계 기간의 시작 제한을 풀고 그 분기 전체를 센다(끝은 오늘까지)
}
/** 클릭 가능한 숫자 한 개. count 는 /signals 가 같은 조건으로 돌려줄 total 과 반드시 같다 */
export interface DemandJump {
  count: number;
  label: string;
  filter: DemandFilter;
}

/** 문장 안에 클릭 숫자를 끼울 때 */
export type DemandRich = ({ text: string } | { jump: DemandJump })[];

export interface DemandEvidenceWeight {
  level: DemandWeightLevel;
  levelLabel: '근거 부족' | '근거 보통' | '근거 충분';
  total: number; // 사례 건수
  official: number; // evidenceGrade === 'A'(당사자 공식 발표) 건수
  sentence: string; // '근거 보통 · 6건 가운데 공식 발표 2건'
  jump: DemandJump | null; // total === 0 이면 null
}

/** 대표 자료 카드, 반대되는 움직임 줄, 목록 줄이 같은 모양 */
export interface DemandCaseCard {
  id: string;
  title: string; // 사례의 summaryKo
  sourceLabel: string; // '공식 발표 · youtube.com' | '언론 보도 · 호스트' | '그 밖의 공개 자료 · 호스트'
  date: string; // YYYY-MM-DD
  dateIsPublished: boolean; // eventDateBasis === 'published'
  isVideo: boolean;
  thumbnailUrl: string | null; // https://i.ytimg.com/... 만
  sourceUrl: string; // https
  isNew: boolean;
  chips: string[]; // [단계 라벨, 폼팩터 라벨, 산업 라벨(other 제외)]
}

export interface DemandMedia {
  label: string; // '이 내용을 보여 주는 대표 자료 3건'
  reps: DemandCaseCard[]; // 0~3
  more: DemandCaseCard[]; // 0~6 ('더 보기 +n' 으로 펼침)
  poolTotal: number;
  allJump: DemandJump | null; // poolTotal > reps+more 일 때만. '관련 사례 N건을 모두 목록에서 보기'
}

export type DemandInterpretation =
  | { state: 'published'; text: string; notice: '확인된 사실이 아니라 추정이 포함된 설명입니다.' }
  | { state: 'pending'; notice: '해석은 검토 후 게시됩니다.' };

export interface DemandVendors {
  label: '주요 공급사';
  items: { name: string; jump: DemandJump }[]; // 최대 4
}

export interface DemandSectionBase {
  id: string; // 'demand-form' | 'demand-quarter' | 'demand-industry' | 'demand-requirement' | 'demand-scale'
  navLabel: string;
  title: string; // 결론형 제목(마침표 없음)
  info: string; // i 단추 설명
  how: string; // 읽는 법 한 줄
  vendors: DemandVendors | null;
  interpretation: DemandInterpretation | null; // 해석 자리가 있는 구역(quarter, industry)만. 없으면 null
  media: DemandMedia | null;
}

export interface DemandReport {
  schemaVersion: 3;
  generatedAt: string; // ISO
  months: DemandMonths;
  periodStart: string;
  periodEnd: string; // YYYY-MM-DD (KST)
  empty: boolean; // 공개 대상 사례가 전혀 없음 → 기존 DemandEmptyState 를 그대로 보여 준다
  periodEmpty: boolean; // 사례는 있으나 이 기간에는 0건
  head: DemandHead;
  kpis: DemandKpi[]; // 4개: cases, fieldShare, customers, units 순서
  takeaways: DemandTakeaway[]; // 0~3
  proposals: DemandProposals;
  sections: {
    form: DemandFormSection;
    recent: DemandRecentSection;
    quarter: DemandQuarterSection;
    industry: DemandIndustrySection;
    requirement: DemandRequirementSection | null; // 규칙 파일을 읽지 못했을 때만 null (구역과 목차 항목을 숨긴다)
    scale: DemandScaleSection;
  };
  counter: DemandCounter;
  method: DemandMethod;
}

export interface DemandHead {
  eyebrow: 'Production watch';
  title: string; // 한 문장 결론
  titleKind: 'growth' | 'conversion' | 'leader' | 'few' | 'none';
  meta: string[]; // ['최근 12개월','2026-12-03 갱신','근거 자료 41건']
  newCases: { windowDays: 30; label: string; jump: DemandJump } | null; // null 이면 단추를 숨긴다
  toc: { id: string; label: string }[];
}

export interface DemandKpi {
  key: 'cases' | 'fieldShare' | 'customers' | 'units';
  label: string;
  valueText: string; // '41' | '42' | '판단 보류' | '1,240'
  unit: string; // '건' | '%' | '곳' | '대' | ''
  note: string; // 숫자 아래 한 줄(조각글)
  info: string; // i 설명(문장)
  jump: DemandJump | null; // customers 는 null
}

export interface DemandTakeaway {
  rank: 1 | 2 | 3;
  kind: 'growth' | 'conversion' | 'leader' | 'scale' | 'concentration' | 'new_cell' | 'gap';
  text: string; // 굵은 문장(마침표 포함)
  basis: string; // 아래 한 줄(조각글)
  weight: DemandEvidenceWeight | null; // gap(0건)은 null
  thumb: DemandCaseCard | null; // 대표 영상(영상이 없으면 null)
}

export type DemandProposalCategory = 'industry' | 'tech' | 'spec';
export interface DemandProposalCard {
  id: string; // 'industry:wheeled_humanoid:logistics' | 'tech:backdrivable_direct:biped_humanoid' | 'spec:tote_transport'
  category: DemandProposalCategory;
  stance: DemandStanceId;
  stanceLabel: '경쟁사 대응' | '선점 가능';
  text: string | null; // 제안 문장. 기술 칸은 발행 전 null
  why: string | null; // 근거 한 줄. 기술 칸은 발행 전 null
  textSource: 'rule' | 'published' | 'none';
  topicLabel: string | null; // 기술 칸 발행 전의 카드 제목(예: '역구동이 쉬운 저감속비 구동')
  factLine: string | null; // 기술 칸 발행 전 사실 한 줄(규칙 문장)
  chips: { label: string; estimate: boolean }[]; // spec 만: ['피크 토크 125 Nm 이상', ..., 추정]
  weight: DemandEvidenceWeight;
  sheetId: string | null; // spec 만. '사양 자세히 보기' 대상
}
export interface DemandProposalColumn {
  category: DemandProposalCategory;
  title: '산업' | '기술' | '액추에이터 사양';
  cards: DemandProposalCard[]; // 0~2
  emptyText: string | null; // cards 가 비면 '근거가 충분한 제안이 아직 없습니다. 사례가 더 쌓이면 표시됩니다.'
  notice: string | null; // 기술 칸이고 발행된 분석이 없을 때 '기술 제안은 검토 후 게시됩니다.'
}
export interface DemandProposals {
  title: '검토 제안';
  info: string;
  sub: string;
  columns: [DemandProposalColumn, DemandProposalColumn, DemandProposalColumn]; // 산업, 기술, 액추에이터 사양
  analysis: { state: 'published' | 'none'; publishedAt: string | null };
}

// 구역 1: 형태별 비교
export interface DemandFormRow {
  formFactor: FormFactorId;
  label: string;
  definition: string;
  cases: DemandJump;
  newCount: number;
  pilot: DemandJump;
  field: DemandJump;
  flow: { id: DirectionId; label: string; glyph: '▲' | '▼' | '' }; // 라벨: 증가 추세 | 비슷한 수준 | 감소 추세 | 판단 보류
}
export interface DemandFormSection extends DemandSectionBase {
  columns: ['로봇 형태', '사례', '실증 · 현장 사용', '흐름'];
  legend: { cases: string; pilot: string; field: string };
  rows: DemandFormRow[]; // 사례>0 인 폼팩터(other 제외), 사례 많은 순
}
// 구역: 최근 변화 (앞 2분기 → 최근 2분기, 슬로프 차트)
export interface DemandSlopeRow {
  formFactor: FormFactorId;
  label: string;
  previous: DemandJump; // 앞 2분기 사례(필터에 fullQuarters)
  recent: DemandJump; // 최근 2분기 사례
  direction: { id: 'rising' | 'steady' | 'falling'; label: string; glyph: '▲' | '▼' | '' };
  changeText: string; // '▲ +50%' | '비슷 +10%' | '▼ −40%' | '▲ 0건에서 증가'
  emphasis: boolean; // 전체에서 최대 1개 true
}
export interface DemandSlopeHold {
  formFactor: FormFactorId;
  label: string;
  previous: DemandJump;
  recent: DemandJump;
  total: number;
  text: string; // 판단 보류 이유 문장
}
export interface DemandRecentSection extends DemandSectionBase {
  id: 'demand-recent';
  previousLabel: string; // '26년 1~2분기'
  recentLabel: string; // '26년 3~4분기'
  recentOngoing: boolean; // 현재 분기가 최근 구간에 들어 있으면 true
  recentProgress: { elapsedDays: number; totalDays: number }; // 이번 분기의 경과 일수(오늘 포함)와 전체 일수. KST 기준
  legend: { emphasis: string; falling: string; hold: string };
  rows: DemandSlopeRow[]; // 선을 그리는 형태. 최근 건수 많은 순
  holds: DemandSlopeHold[]; // 합계 1~5건. 합계 많은 순
  noCaseText: string | null; // 합계 0건 형태가 있을 때 한 문장
  emptyText: string | null; // rows·holds 가 모두 비었을 때
  tableSummary: '같은 숫자를 표로 보기';
}
// 구역 2: 분기별
export interface DemandQuarterBar {
  quarter: string;
  label: string;
  fullLabel: string;
  isCurrent: boolean; // '26년 3분기' | '2026년 3분기'
  pilot: DemandJump;
  field: DemandJump;
  total: DemandJump; // total = 실증+현장 사용(deployment+order)
}
export interface DemandQuarterSection extends DemandSectionBase {
  legend: { pilot: string; field: string; current: string };
  bars: DemandQuarterBar[]; // 기간의 모든 분기(빈 분기 포함), 오래된 것부터
  tableSummary: '같은 숫자를 표로 보기';
}
// 구역 3: 폼팩터 x 산업
export interface DemandHeatCell {
  jump: DemandJump;
  level: 1 | 2 | 3 | 4 | 5;
}
export interface DemandIndustrySection extends DemandSectionBase {
  industries: { id: IndustryId; label: string }[]; // 사례>0, 건수 많은 순, other 맨 뒤
  rows: { formFactor: FormFactorId; label: string; cells: (DemandHeatCell | null)[] }[]; // cells 길이 = industries 길이, null = 빈칸
}
// 구역 4: 요구 수준
export interface DemandCondition {
  text: string;
  kind: 'public' | 'assumed';
  kindLabel: '공개' | '가정';
  source: { label: string; url: string | null } | null; // 공개일 때만. url 은 확인된 것만, 없으면 null
  rationale: string; // 한 줄 근거
}
export interface DemandNumericItem {
  id: string;
  label: string;
  isKey: boolean;
  value: number;
  valueText: string;
  unit: string; // '125' '125 Nm'
  dir: 'min' | 'max';
  dirLabel: '이상' | '이하';
  competitor: {
    status: 'ok' | 'insufficient';
    n: number;
    lo: number | null;
    hi: number | null;
    rangeText: string;
    basisText: string;
  };
  verdict: {
    id: 'harder' | 'inside' | 'met' | 'unknown';
    label: '경쟁 제품보다 높은 수준' | '경쟁 범위 안' | '경쟁 제품이 이미 충족' | '공개 자료 부족';
    isTop: boolean;
  };
}
export interface DemandTextItem {
  id: string;
  label: string;
  requirement: string;
  competitor: string;
  competitorStatus: 'ok' | 'insufficient';
}
export interface DemandSheet {
  id: string;
  useLabel: string;
  who: string;
  joint: string;
  stance: DemandStanceId | null;
  stanceLabel: '경쟁사 대응' | '선점 가능' | null;
  cases: DemandJump; // 관련 사례 n건
  keyItems: string[]; // 핵심 검토 항목 이름(최대 3)
  conditions: DemandCondition[];
  calc: { label: string; text: string }[]; // 환산 근거 (식에 실제 값을 넣은 문자열)
  items: DemandNumericItem[];
  textItems: DemandTextItem[];
  competitorNote: string;
}
export interface DemandRequirementSection extends DemandSectionBase {
  rulesVersion: string; // 'v1'
  rulesLabel: string; // '환산 규칙 v1 · 연구소 검토 전 추정값'
  uses: {
    sheetId: string;
    useLabel: string;
    who: string;
    joint: string;
    headline: string;
    stance: DemandStanceId | null;
    stanceLabel: string | null;
    caseCount: number;
  }[];
  sheets: DemandSheet[];
  emptyText: string | null;
}
// 구역 5: 규모
export interface DemandScaleSection extends DemandSectionBase {
  rows: {
    id: string;
    label: string;
    industryLabel: string | null;
    units: number;
    unitsText: string;
    kindLabel: '계약 대수' | '배치된 대수';
    sourceUrl: string;
  }[]; // 상위 5
  hint: DemandRich; // '대수를 밝힌 사례는 [n]건이며, 나머지 m건은 대수를 밝히지 않았습니다.'
  emptyText: string | null;
}
export interface DemandCounter {
  id: 'demand-counter';
  navLabel: '반대되는 움직임';
  title: DemandRich; // 있으면 '운영을 중단하거나 축소한 사례도 [n]건 확인됩니다', 없으면 '반대되는 움직임'
  how: string | null;
  rows: DemandCaseCard[]; // 최대 6
  noneText: string | null;
}
export interface DemandMethod {
  title: '집계 방법과 한계';
  items: string[];
  stages: { label: string; definition: string }[]; // SIGNAL_TYPES 6단계 정의
  lastRunSentence: string | null;
}

// ── 관리자 분석 API (/api/admin/demand-analysis) ─────────────────

export interface DemandAnalysisSummary {
  id: string;
  months: 6 | 12 | 24;
  status: 'ok' | 'partial' | 'failed';
  publishState: 'draft' | 'published' | 'retired';
  generatedAt: string;
  publishedAt: string | null;
  editRev: number;
  editedCount: number;
  itemCount: number;
  model: string | null;
  costUsd: number;
}
export interface DemandAnalysisItem {
  path: string; // 'tech.0.text' | 'tech.0.why' | 'interp.quarter' | 'interp.industry'
  kind: 'tech_text' | 'tech_why' | 'interpretation';
  label: string; // '기술 제안 1 · 이족 휴머노이드 · 역구동이 쉬운 저감속비 구동 (문장)'
  stance: DemandStanceId | null;
  aiText: string;
  editedText: string | null;
  effectiveText: string;
  warnings: string[]; // 코드 → 화면 한국어 문구는 프론트 매핑
  facts: string[]; // AI 에 준 사실 문장(검토 참고)
  maxChars: number;
}
export interface DemandAnalysisDetail extends DemandAnalysisSummary {
  items: DemandAnalysisItem[];
  history: { at: string; by: string | null; action: 'edit' | 'publish' | 'unpublish' | 'regenerate'; paths: string[] }[];
}
export interface DemandSpecCoverage {
  actuatorProducts: number;
  withPeakTorque: number;
  withRatedTorque: number;
  withSpeed: number;
  withWeight: number;
  withDiameter: number;
  withBackdrivable: number;
  withSensors: number;
  robots: number;
  withRobotWeight: number;
  withPayload: number;
  withRuntime: number;
  excludedLg: number; // LG 계열이라 경쟁 제품에서 뺀 건수
}
export interface DemandAnalysisStatus {
  enabled: boolean;
  apiKeyConfigured: boolean;
  requireReview: boolean;
  rulesVersion: string;
  rulesLabel: string;
  active: { draft: DemandAnalysisSummary | null; published: DemandAnalysisSummary | null };
  lastRun: { ranAt: string; outcome: string; analysisId: string | null } | null;
  running: boolean;
  specCoverage: DemandSpecCoverage;
}
