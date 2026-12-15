/**
 * 공개 사양 범위 막대 — API 계약 (백엔드·프론트 동일 파일, 계약 테스트로 동일성 강제)
 *
 * GET /api/components/analytics/spec-ranges 와 관리자 점검 GET /api/admin/spec-ranges/status 의 응답 형태.
 * 이 파일은 packages/backend/src/types 와 packages/frontend/src/types 에 같은 내용으로 둔다.
 */

export const SPEC_RANGE_SCHEMA_VERSION = 1;

/** ok: 범위를 그린다, insufficient: 표본이 모자라 막대 없이 사유만 적는다 */
export type SpecRangeStatus = 'ok' | 'insufficient';
export type SpecRangeGroupBy = 'driveType' | 'torqueClass' | 'handType';
export type SpecRangeMetricId = 'peak_torque' | 'rated_torque' | 'weight' | 'torque_density' | 'hand_dof';

export interface SpecRangeEvidenceRobot {
  id: string;
  name: string;
}

/** 근거 제품 한 건 (핸드는 로봇 한 대가 한 건) */
export interface SpecRangeEvidence {
  componentId: string;
  name: string;
  vendor: string | null;
  value: number;
  /** 단위까지 붙인 값 글자 */
  valueText: string;
  confidence: string | null;
  /** http(s) 출처 주소. 없으면 null */
  sourceUrl: string | null;
  /** 이 제품을 쓰는 로봇 (LG 계열·예측 로봇은 넣지 않는다) */
  robots: SpecRangeEvidenceRobot[];
  /** 핸드의 손가락 수·파지력 같은 덧붙임. 없으면 null */
  detail: string | null;
  /** 같은 제품으로 합친 자료끼리 이 지표의 값이 다를 때 그 사실을 적은 한 줄. 다르지 않으면 null */
  valueNote: string | null;
}

export interface SpecRangeGroup {
  id: string;
  label: string;
  status: SpecRangeStatus;
  /** 표본 수(제품 수, 핸드는 로봇 수) */
  n: number;
  vendorCount: number;
  lo: number | null;
  hi: number | null;
  median: number | null;
  /** '73~450 Nm' 형식. 표본이 모자라면 '공개 자료 부족' */
  rangeText: string;
  medianText: string | null;
  basisText: string;
  /** 값이 큰 순서 */
  evidence: SpecRangeEvidence[];
}

export interface SpecRangeMetric {
  id: SpecRangeMetricId;
  label: string;
  unit: string;
  groupBy: SpecRangeGroupBy;
  /** 제목 문장(결론형 문어체) */
  headline: string;
  groups: SpecRangeGroup[];
}

/** 액추에이터 집단에서 뺀 제품 수 (뺀 순서대로 한 제품은 한 단계에서만 센다) */
export interface SpecRangeExcluded {
  lg: number;
  predicted: number;
  lowConfidence: number;
  gearOnly: number;
  motorOnly: number;
  /** 공급사와 정규화한 이름이 같아 한 건으로 합친 수 */
  duplicate: number;
  /** 집단에 남았지만 구동 방식을 알 수 없어 구동 방식별 행에서 뺀 수 */
  unknownType: number;
  /** 집단에 남았지만 피크 토크가 없어 토크 급을 정할 수 없는 수 */
  noPeakTorque: number;
}

export interface SpecRangeHandExcluded {
  lg: number;
  predicted: number;
  /** 핸드 자유도 출처 행이 없어 뺀 수 */
  noSource: number;
  /** 출처 행의 값에서 읽은 자유도가 등록된 자유도와 달라 뺀 수 */
  valueMismatch: number;
  /** 출처 행은 있으나 신뢰 등급이 D 이하여서 뺀 수 */
  lowConfidence: number;
  /** 손 유형을 알 수 없어 뺀 수 */
  unknownType: number;
  /** 자유도 값이 없어 뺀 수 */
  noDof: number;
}

export interface SpecRangeResponse {
  schemaVersion: number;
  rulesVersion: string;
  generatedAt: string;
  /** 구역 공통 문구 */
  text: {
    readHow: string;
    methodTitle: string;
    handIntro: string;
    /** 출처 주소가 없는 근거 항목에 적는 문구 */
    noSourceUrl: string;
  };
  actuator: {
    metrics: SpecRangeMetric[];
    excluded: SpecRangeExcluded;
    /** '이 숫자를 센 방법' 문장 (제외 건수 포함) */
    methodLines: string[];
  };
  hand: {
    metric: SpecRangeMetric;
    /** 파지력 (핸드 전체를 한 묶음으로) */
    gripForce: SpecRangeGroup;
    excluded: SpecRangeHandExcluded;
    /** 핸드 탭 머리글 아래에 적는 사실 문장(담은 로봇 수, 넣지 않은 로봇 수) */
    coverageText: string;
    methodLines: string[];
  };
}

/** 관리자 점검 응답 */
export interface SpecRangeAdminStatus {
  rulesVersion: string;
  minSamples: number;
  generatedAt: string;
  /** 지표 × 묶음별 표본 수 */
  samples: { metric: SpecRangeMetricId; group: string; label: string; n: number; vendorCount: number; status: SpecRangeStatus }[];
  excluded: SpecRangeExcluded;
  handExcluded: SpecRangeHandExcluded;
  /** 출처 행의 값과 등록된 자유도가 달라 뺀 로봇 */
  handValueMismatches: SpecRangeHandMismatch[];
  /** 손가락 수보다 자유도가 작은 핸드 행 수 (자동으로 빼지 않는다) */
  handDofBelowFingers: number;
  /** 같은 제품으로 보고 하나로 합친 쌍 (남긴 쪽, 합쳐진 쪽) */
  mergedPairs: SpecRangeMergedPair[];
  /** 같은 제품으로 합쳤는데 값이 서로 다른 쌍 */
  mergedValueConflicts: SpecRangeMergeConflict[];
}

export interface SpecRangeHandMismatch {
  robotId: string;
  robotName: string;
  companyName: string | null;
  /** 출처 행에 적힌 값 원문 */
  sourceValueText: string | null;
  /** 출처 행 값에서 읽은 자유도. 읽을 수 없으면 null */
  sourceDof: number | null;
  /** 등록된(hand_specs) 자유도 */
  registeredDof: number;
}

export interface SpecRangeMergedPair {
  vendor: string | null;
  kept: string;
  merged: string;
}

export interface SpecRangeMergeConflict {
  kept: string;
  merged: string;
  metric: SpecRangeMetricId;
  keptValue: number;
  mergedValue: number;
}
