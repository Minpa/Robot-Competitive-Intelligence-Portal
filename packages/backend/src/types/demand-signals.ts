/**
 * 폼팩터별 수요 — API 응답 형식 (GET /api/demand/overview, GET /api/demand/signals, 관리자 API).
 * enum·라벨·기준값은 demand-taxonomy.ts 에서만 가져온다.
 */

import type {
  DirectionId,
  EvidenceGradeId,
  FormFactorId,
  IndustryId,
  MaturityLevelId,
  RegionId,
  SignalTypeId,
  TaskId,
  UnitsKindId,
} from './demand-taxonomy.js';

export type DemandMonths = 6 | 12 | 24;
export const DEMAND_MONTHS: readonly DemandMonths[] = [6, 12, 24];

export type DemandFindingKind = 'growth' | 'conversion' | 'new_cell' | 'scale' | 'concentration' | 'slowdown';

export interface DemandFinding {
  id: string;
  kind: DemandFindingKind;
  formFactor: FormFactorId;
  industry: IndustryId | null;
  headlineKo: string;
  explainKo: string;
  evidenceSignalIds: string[];
}

export interface DemandFormFactorSummary {
  id: FormFactorId;
  signals: number;
  byType: Record<SignalTypeId, number>;
  disclosedUnits: number;
  customers: number;
  vendors: number;
  maturity: { level: MaturityLevelId; fieldCount: number; baseCount: number; fieldShare: number | null; explainKo: string };
  direction: { label: DirectionId; recent: number; previous: number; explainKo: string };
  series: { quarter: string; total: number; byType: Record<SignalTypeId, number> }[];
  topIndustries: { id: IndustryId; signals: number }[];
  topTasks: { id: TaskId; signals: number }[];
  topVendors: { name: string; signals: number }[];
  topCustomers: { name: string; signals: number }[];
}

export interface DemandIndustryCell {
  formFactor: FormFactorId;
  industry: IndustryId;
  signals: number;
  pilot: number;
  field: number;
  latestDate: string;
}

export interface DemandLastRunBrief {
  ranAt: string;
  scanned: number;
  extracted: number;
  autoAccepted: number;
  pending: number;
}

export interface DemandOverview {
  generatedAt: string;
  months: DemandMonths;
  /** YYYY-MM-DD */
  periodStart: string;
  periodEnd: string;
  /** 공개 대상 사례가 0건 */
  empty: boolean;
  totals: {
    signals: number;
    byType: Record<SignalTypeId, number>;
    disclosedUnits: number;
    customers: number;
    vendors: number;
    /** 본 자료 + 같은 사건을 다룬 다른 자료 수 */
    sources: number;
  };
  /** 오래된 것부터 */
  quarters: string[];
  /** 진행 중인 분기 */
  currentQuarter: string;
  /** FORM_FACTOR_IDS 순서 */
  formFactors: DemandFormFactorSummary[];
  industryMatrix: DemandIndustryCell[];
  findings: DemandFinding[];
  lastRun: DemandLastRunBrief | null;
}

export type DemandReviewState = 'auto_accepted' | 'pending' | 'approved' | 'rejected';
export const DEMAND_REVIEW_STATES: readonly DemandReviewState[] = ['auto_accepted', 'pending', 'approved', 'rejected'];
/** 조회 API·집계·내보내기에 쓰는 상태 */
export const DEMAND_PUBLIC_STATES: readonly DemandReviewState[] = ['auto_accepted', 'approved'];

export type DemandOrigin = 'ai' | 'manual' | 'application_case';

export interface DemandSignalView {
  id: string;
  signalType: SignalTypeId;
  formFactor: FormFactorId;
  formFactorBasis: 'catalog' | 'ai' | 'manual';
  robotId: string | null;
  robotName: string | null;
  vendorCompanyId: string | null;
  vendorName: string | null;
  customerName: string | null;
  industry: IndustryId;
  task: TaskId;
  region: RegionId;
  units: number | null;
  unitsKind: UnitsKindId | null;
  /** YYYY-MM-DD */
  eventDate: string;
  eventDateBasis: 'stated' | 'published';
  summaryKo: string;
  evidenceGrade: EvidenceGradeId;
  sourceUrl: string;
  sourceTitle: string;
  sourcePublishedAt: string | null;
  sourceIsVideo: boolean;
  /** YouTube 면 https://i.ytimg.com/vi/<id>/hqdefault.jpg */
  thumbnailUrl: string | null;
  extraSources: { url: string; title: string }[];
  sourceCount: number;
  reviewState: 'auto_accepted' | 'approved';
}

/** GET /api/demand/signals 의 항목: 공개 형식 + 최근 30일 안에 처음 수집됐는지, 처음 수집된 시각 */
export interface DemandSignalListItem extends DemandSignalView {
  isNew: boolean;
  /** 처음 수집된 시각 (ISO) */
  firstSeenAt: string;
}

export interface DemandSignalListResponse {
  items: DemandSignalListItem[];
  total: number;
  page: number;
  limit: number;
}

/** 관리자 목록: 공개 형식 + 전체 검토 상태 + 대기 이유 + 출처 종류 */
export interface DemandSignalAdminView extends Omit<DemandSignalView, 'reviewState'> {
  reviewState: DemandReviewState;
  /**
   * 검토 대기로 간 이유 코드 (demand-signal-review.ts 의 ReviewReason):
   * auto_accept_off, unmatched_vendor, abbreviated_vendor, ungrounded_robot, ungrounded_vendor, ungrounded_customer, ungrounded_units,
   * type_not_corroborated, weak_source, input_flagged
   */
  reviewReasons: string[];
  origin: DemandOrigin;
}

export interface DemandSignalAdminListResponse {
  items: DemandSignalAdminView[];
  total: number;
  page: number;
  limit: number;
}

/** data_migrations `demand-signals:last` 에 저장하는 실행 요약 */
export interface DemandRunSummary {
  ranAt: string;
  /** LLM 에 보내 처리를 마친 자료 수 */
  scanned: number;
  /** 사례로 인정된 추출 건수 (새 행 + 기존 행에 병합) */
  extracted: number;
  autoAccepted: number;
  pending: number;
  /** 같은 사건의 기존 행에 자료만 덧붙인 건수 */
  merged: number;
  /**
   * 버린 건수 — 여러 사유를 합친 값이다: 로봇·공급사를 모두 확인하지 못함, 자료 주소가 https 가 아님, 반려된 사건의 재등장,
   * 저장 중 같은 키 충돌, 저장 실패, 지시문 패턴이 탐지된 자료가 기존 사례와 같은 사건인 경우.
   */
  dropped: number;
  /** 적용 사례에서 새로 옮긴 건수 */
  appCasesSynced: number;
  /** 정규식에 걸리고 아직 처리하지 않은 자료 수 (실행 뒤) */
  backlog: number;
  /** 추출을 건너뛴 이유 (no_api_key: AI 키 없음, disabled: 킬 스위치가 켜진 채 수동 실행) */
  skipped?: 'no_api_key' | 'disabled';
  /** 영상 주소가 없어 옮기지 못한 적용 사례 수 */
  appCasesSkippedNoUrl?: number;
  /** LLM 호출이 실패해 다음 실행으로 넘긴 배치 수 */
  failedBatches?: number;
}

export interface DemandAdminStatus {
  enabled: boolean;
  apiKeyConfigured: boolean;
  autoAccept: boolean;
  lastRun: DemandRunSummary | null;
  /** 정규식에 걸리고 아직 처리 안 된 자료 수 */
  backlog: number;
  counts: Record<DemandReviewState, number>;
  /** 지금 실행 중인지 (실행 버튼 뒤 상태 확인용) */
  running: boolean;
}
