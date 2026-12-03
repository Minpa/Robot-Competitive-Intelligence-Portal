/**
 * 폼팩터별 수요 — API 응답 타입 (백엔드 명세의 형식을 그대로 옮긴 것).
 *
 *  - GET /api/demand/overview            → DemandOverview
 *  - GET /api/demand/signals             → DemandSignalListResponse
 *  - /api/admin/demand-signals/*         → DemandAdminStatus, DemandAdminListResponse (관리자 전용)
 *
 * enum 과 라벨은 demand-taxonomy.ts 에서만 가져온다. 화면에서는 이 자료 한 건을 "수요 사례"라고 부른다.
 */

import type { DemandFilter } from './demand-report';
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
} from './demand-taxonomy';

export type DemandMonths = 6 | 12 | 24;

export type DemandTypeCounts = Record<SignalTypeId, number>;

export interface DemandLastRunSummary {
  ranAt: string;
  scanned: number;
  extracted: number;
  autoAccepted: number;
  pending: number;
}

export interface DemandFormFactorSummary {
  id: FormFactorId;
  signals: number;
  byType: DemandTypeCounts;
  disclosedUnits: number;
  customers: number;
  vendors: number;
  maturity: {
    level: MaturityLevelId;
    fieldCount: number;
    baseCount: number;
    fieldShare: number | null;
    explainKo: string;
  };
  direction: { label: DirectionId; recent: number; previous: number; explainKo: string };
  series: { quarter: string; total: number; byType: DemandTypeCounts }[];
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

export interface DemandOverview {
  generatedAt: string;
  months: DemandMonths;
  /** YYYY-MM-DD */
  periodStart: string;
  /** YYYY-MM-DD */
  periodEnd: string;
  /** 공개 대상 사례가 0건 */
  empty: boolean;
  totals: {
    signals: number;
    byType: DemandTypeCounts;
    disclosedUnits: number;
    customers: number;
    vendors: number;
    /** 본 자료 + 같은 사건을 다룬 다른 자료 수 */
    sources: number;
  };
  /** ['2026-Q1', ...] 오래된 것부터 */
  quarters: string[];
  /** 진행 중인 분기 */
  currentQuarter: string;
  /** FORM_FACTOR_IDS 순서 */
  formFactors: DemandFormFactorSummary[];
  industryMatrix: DemandIndustryCell[];
  findings: DemandFinding[];
  lastRun: DemandLastRunSummary | null;
}

export type DemandPublicReviewState = 'auto_accepted' | 'approved';
export type DemandReviewState = DemandPublicReviewState | 'pending' | 'rejected';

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
  /** 유튜브 영상이면 https://i.ytimg.com/vi/<id>/hqdefault.jpg */
  thumbnailUrl: string | null;
  extraSources: { url: string; title: string }[];
  sourceCount: number;
  reviewState: DemandPublicReviewState;
  /** 최근 30일 안에 처음 수집된 사례 (서버가 주지 않으면 없다) */
  isNew?: boolean;
  /** 처음 수집된 시각(ISO) */
  firstSeenAt?: string;
}

export interface DemandSignalListResponse {
  items: DemandSignalView[];
  total: number;
  page: number;
  limit: number;
}

/**
 * 목록 조회 쿼리 — 조건은 서버가 숫자와 함께 준 DemandFilter 를 그대로 넘긴다(화면에서 조합하지 않는다).
 * filter.ids 가 있으면 기간을 전체로 넓혀 조회한다.
 */
export interface DemandSignalQuery {
  filter?: DemandFilter | null;
  months?: DemandMonths | 'all';
  page?: number;
  limit?: number;
}

// ── 관리자 ────────────────────────────────────────────────────────

/** 실행 요약 (data_migrations 의 demand-signals:last) */
export interface DemandAdminLastRun extends DemandLastRunSummary {
  merged?: number;
  dropped?: number;
  appCasesSynced?: number;
  backlog?: number;
  skipped?: string;
}

export interface DemandAdminStatus {
  enabled: boolean;
  apiKeyConfigured: boolean;
  autoAccept: boolean;
  lastRun: DemandAdminLastRun | null;
  /** 사전 필터에 걸리고 아직 처리하지 않은 자료 수 */
  backlog: number;
  counts: Record<DemandReviewState, number>;
  /** 추출이 지금 돌고 있는지. 명세의 필수 항목이 아니어서 없을 수 있고, 없으면 마지막 실행 시각의 변화로만 끝을 안다 */
  running?: boolean;
}

export interface DemandAdminSignal extends Omit<DemandSignalView, 'reviewState'> {
  reviewState: DemandReviewState;
  reviewReasons: string[];
  origin: 'ai' | 'manual' | 'application_case';
}

export interface DemandAdminListResponse {
  items: DemandAdminSignal[];
  total: number;
  page: number;
  limit: number;
}

export type DemandAdminStateFilter = DemandReviewState | 'all';
