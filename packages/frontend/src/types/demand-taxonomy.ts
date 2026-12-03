/**
 * 폼팩터별 수요 — 공통 분류 체계 (백엔드·프론트 동일 파일, 계약 테스트로 동일성 강제)
 *
 * 수요 신호 한 건은 "어떤 형태의 로봇이(폼팩터), 어느 산업의, 어떤 작업에, 어느 단계로(신호 종류)
 * 쓰이기 시작했는가"를 공개 자료 한 건에 근거해 기록한 것이다.
 * 화면·내보내기·AI 추출이 모두 이 파일의 id 와 문구만 쓴다.
 *
 * 이 파일은 packages/backend/src/types 와 packages/frontend/src/types 에 같은 내용으로 둔다.
 */

// ── 폼팩터 ────────────────────────────────────────────────────────

export const FORM_FACTOR_IDS = [
  'biped_humanoid',
  'wheeled_humanoid',
  'mobile_manipulator',
  'quadruped',
  'cobot_arm',
  'industrial_arm',
  'amr',
  'other',
] as const;
export type FormFactorId = (typeof FORM_FACTOR_IDS)[number];

export interface FormFactorDef {
  id: FormFactorId;
  labelKo: string;
  /** 한 문장 정의 — 화면에서 이름 옆에 그대로 보여 준다 */
  definitionKo: string;
  /** 진입 매트릭스(v11)의 로봇 코드와의 대응. 없으면 null */
  matrixRobotCode: 'Hum' | 'MoMa' | 'CR' | 'IR' | 'AMR' | null;
}

export const FORM_FACTORS: Record<FormFactorId, FormFactorDef> = {
  biped_humanoid: {
    id: 'biped_humanoid',
    labelKo: '이족 휴머노이드',
    definitionKo: '두 다리로 걷고 두 팔과 손을 가진 사람 형태의 로봇입니다.',
    matrixRobotCode: 'Hum',
  },
  wheeled_humanoid: {
    id: 'wheeled_humanoid',
    labelKo: '바퀴형 휴머노이드',
    definitionKo: '사람 형태의 상체(두 팔과 손)를 바퀴 달린 하체 위에 올린 로봇입니다.',
    matrixRobotCode: 'Hum',
  },
  mobile_manipulator: {
    id: 'mobile_manipulator',
    labelKo: '모바일 매니퓰레이터',
    definitionKo: '자율주행 대차 위에 로봇 팔 하나를 올려 이동하면서 작업하는 로봇입니다.',
    matrixRobotCode: 'MoMa',
  },
  quadruped: {
    id: 'quadruped',
    labelKo: '사족 보행 로봇',
    definitionKo: '네 다리로 걷는 로봇으로, 주로 순찰과 시설 점검에 쓰입니다.',
    matrixRobotCode: null,
  },
  cobot_arm: {
    id: 'cobot_arm',
    labelKo: '협동로봇 팔',
    definitionKo: '안전 펜스 없이 사람 옆에서 일하도록 만든 고정형 로봇 팔입니다.',
    matrixRobotCode: 'CR',
  },
  industrial_arm: {
    id: 'industrial_arm',
    labelKo: '산업용 로봇 팔',
    definitionKo: '펜스 안에서 빠르고 무거운 작업을 하는 고정형 로봇 팔입니다.',
    matrixRobotCode: 'IR',
  },
  amr: {
    id: 'amr',
    labelKo: '자율이동로봇',
    definitionKo: '팔 없이 물건을 싣고 스스로 이동하는 운반 로봇입니다.',
    matrixRobotCode: 'AMR',
  },
  other: {
    id: 'other',
    labelKo: '기타·미분류',
    definitionKo: '위 형태에 들지 않거나 자료만으로 형태를 가릴 수 없는 로봇입니다.',
    matrixRobotCode: null,
  },
};

// ── 신호 종류 (수요가 어느 단계까지 왔는지) ───────────────────────

export const SIGNAL_TYPE_IDS = [
  'announcement',
  'pilot',
  'deployment',
  'order',
  'production_rampup',
  'discontinued',
] as const;
export type SignalTypeId = (typeof SIGNAL_TYPE_IDS)[number];

export interface SignalTypeDef {
  id: SignalTypeId;
  labelKo: string;
  definitionKo: string;
  /** 현장 사용 단계로 세는가 (성숙도 계산의 분자) */
  countsAsField: boolean;
  /** 성숙도 계산의 분모에 드는가 (실증 + 현장 사용) */
  countsInMaturity: boolean;
}

export const SIGNAL_TYPES: Record<SignalTypeId, SignalTypeDef> = {
  announcement: {
    id: 'announcement',
    labelKo: '도입 계획·협약',
    definitionKo: '도입 계획이나 업무 협약을 발표한 단계입니다. 아직 현장에 로봇이 들어가지 않았습니다.',
    countsAsField: false,
    countsInMaturity: false,
  },
  pilot: {
    id: 'pilot',
    labelKo: '실증·시범 운영',
    definitionKo: '고객 현장에서 기간을 정해 시험 운영하는 단계입니다.',
    countsAsField: false,
    countsInMaturity: true,
  },
  deployment: {
    id: 'deployment',
    labelKo: '현장 배치·상용 운영',
    definitionKo: '시험을 마치고 실제 업무에 투입해 운영하는 단계입니다.',
    countsAsField: true,
    countsInMaturity: true,
  },
  order: {
    id: 'order',
    labelKo: '수주·구매 계약',
    definitionKo: '대수나 금액이 걸린 구매·공급 계약을 맺은 단계입니다.',
    countsAsField: true,
    countsInMaturity: true,
  },
  production_rampup: {
    id: 'production_rampup',
    labelKo: '양산·증설',
    definitionKo: '로봇 제조사가 양산을 시작하거나 생산 능력을 늘린다고 밝힌 것으로, 공급 쪽 움직임입니다.',
    countsAsField: false,
    countsInMaturity: false,
  },
  discontinued: {
    id: 'discontinued',
    labelKo: '중단·축소',
    definitionKo: '진행하던 실증이나 운영을 멈추거나 줄인 것입니다.',
    countsAsField: false,
    countsInMaturity: false,
  },
};

// ── 산업 (진입 매트릭스 v11 의 산업 축과 맞춘다) ──────────────────

export const INDUSTRY_IDS = [
  'automotive',
  'battery',
  'logistics',
  'electronics',
  'semiconductor',
  'shipbuilding',
  'pharma',
  'food',
  'chemical',
  'apparel',
  'energy_facility',
  'construction',
  'retail',
  'healthcare',
  'hospitality',
  'home',
  'research',
  'other',
] as const;
export type IndustryId = (typeof INDUSTRY_IDS)[number];

export interface IndustryDef {
  id: IndustryId;
  labelKo: string;
  /** 진입 매트릭스 v11 의 산업 인덱스. 대응 칸이 없으면 null */
  matrixIndustryIdx: number | null;
}

export const INDUSTRIES: Record<IndustryId, IndustryDef> = {
  automotive: { id: 'automotive', labelKo: '자동차', matrixIndustryIdx: 0 },
  battery: { id: 'battery', labelKo: '배터리', matrixIndustryIdx: 2 },
  logistics: { id: 'logistics', labelKo: '물류', matrixIndustryIdx: 3 },
  electronics: { id: 'electronics', labelKo: '전자·가전', matrixIndustryIdx: 4 },
  semiconductor: { id: 'semiconductor', labelKo: '반도체', matrixIndustryIdx: 5 },
  shipbuilding: { id: 'shipbuilding', labelKo: '조선', matrixIndustryIdx: 6 },
  pharma: { id: 'pharma', labelKo: '제약', matrixIndustryIdx: 7 },
  food: { id: 'food', labelKo: '식품', matrixIndustryIdx: 8 },
  chemical: { id: 'chemical', labelKo: '화학', matrixIndustryIdx: 9 },
  apparel: { id: 'apparel', labelKo: '의류', matrixIndustryIdx: 10 },
  energy_facility: { id: 'energy_facility', labelKo: '에너지·시설', matrixIndustryIdx: null },
  construction: { id: 'construction', labelKo: '건설', matrixIndustryIdx: null },
  retail: { id: 'retail', labelKo: '유통·매장', matrixIndustryIdx: null },
  healthcare: { id: 'healthcare', labelKo: '의료·돌봄', matrixIndustryIdx: null },
  hospitality: { id: 'hospitality', labelKo: '외식·숙박', matrixIndustryIdx: null },
  home: { id: 'home', labelKo: '가정', matrixIndustryIdx: null },
  research: { id: 'research', labelKo: '연구·교육', matrixIndustryIdx: null },
  other: { id: 'other', labelKo: '기타·미상', matrixIndustryIdx: null },
};

// ── 작업 (진입 매트릭스 v11 의 작업 축과 맞추되, 기사에서 가릴 수 있는 수준으로 묶는다) ──

export const TASK_IDS = [
  'bin_picking',
  'kitting',
  'machine_tending',
  'visual_inspection',
  'fastening',
  'cable_routing',
  'tote_transport',
  'palletizing',
  'packing',
  'welding_painting',
  'facility_inspection',
  'assembly_general',
  'material_handling',
  'delivery',
  'cleaning',
  'customer_service',
  'household',
  'other',
] as const;
export type TaskId = (typeof TASK_IDS)[number];

export interface TaskDef {
  id: TaskId;
  labelKo: string;
  /** 진입 매트릭스 v11 의 작업 인덱스(여러 칸에 걸치면 모두). 대응 칸이 없으면 빈 배열 */
  matrixTaskIdx: number[];
}

export const TASKS: Record<TaskId, TaskDef> = {
  bin_picking: { id: 'bin_picking', labelKo: '빈 피킹', matrixTaskIdx: [0] },
  kitting: { id: 'kitting', labelKo: '키팅·분류', matrixTaskIdx: [1] },
  machine_tending: { id: 'machine_tending', labelKo: '머신 텐딩', matrixTaskIdx: [2] },
  visual_inspection: { id: 'visual_inspection', labelKo: '외관 검사', matrixTaskIdx: [3] },
  fastening: { id: 'fastening', labelKo: '나사·커넥터 체결', matrixTaskIdx: [4, 5] },
  cable_routing: { id: 'cable_routing', labelKo: '케이블 배선', matrixTaskIdx: [6] },
  tote_transport: { id: 'tote_transport', labelKo: '토트·상자 이송', matrixTaskIdx: [7] },
  palletizing: { id: 'palletizing', labelKo: '상자 적재', matrixTaskIdx: [8] },
  packing: { id: 'packing', labelKo: '포장·상자 마감', matrixTaskIdx: [9] },
  welding_painting: { id: 'welding_painting', labelKo: '용접·도장', matrixTaskIdx: [10] },
  facility_inspection: { id: 'facility_inspection', labelKo: '시설 점검·계측', matrixTaskIdx: [11] },
  assembly_general: { id: 'assembly_general', labelKo: '조립 일반', matrixTaskIdx: [] },
  material_handling: { id: 'material_handling', labelKo: '자재 운반 일반', matrixTaskIdx: [] },
  delivery: { id: 'delivery', labelKo: '배송·서빙', matrixTaskIdx: [] },
  cleaning: { id: 'cleaning', labelKo: '청소', matrixTaskIdx: [] },
  customer_service: { id: 'customer_service', labelKo: '안내·응대', matrixTaskIdx: [] },
  household: { id: 'household', labelKo: '가사', matrixTaskIdx: [] },
  other: { id: 'other', labelKo: '기타·미상', matrixTaskIdx: [] },
};

// ── 지역 ──────────────────────────────────────────────────────────

export const REGION_IDS = ['us', 'china', 'korea', 'japan', 'europe', 'other', 'unknown'] as const;
export type RegionId = (typeof REGION_IDS)[number];

export const REGION_LABEL_KO: Record<RegionId, string> = {
  us: '미국',
  china: '중국',
  korea: '한국',
  japan: '일본',
  europe: '유럽',
  other: '그 밖의 지역',
  unknown: '지역 미상',
};

// ── 공개 대수의 종류 ──────────────────────────────────────────────

export const UNITS_KIND_IDS = ['deployed', 'ordered', 'planned', 'capacity_per_year'] as const;
export type UnitsKindId = (typeof UNITS_KIND_IDS)[number];

export const UNITS_KIND_LABEL_KO: Record<UnitsKindId, string> = {
  deployed: '배치된 대수',
  ordered: '계약 대수',
  planned: '계획 대수',
  capacity_per_year: '연간 생산 능력',
};

// ── 근거 등급 ─────────────────────────────────────────────────────

export const EVIDENCE_GRADE_IDS = ['A', 'B', 'C'] as const;
export type EvidenceGradeId = (typeof EVIDENCE_GRADE_IDS)[number];

export const EVIDENCE_GRADE_LABEL_KO: Record<EvidenceGradeId, string> = {
  A: '당사자 공식 발표',
  B: '언론 보도',
  C: '그 밖의 공개 자료',
};

// ── 성숙도·방향 라벨 ──────────────────────────────────────────────

export const MATURITY_LEVEL_IDS = ['insufficient', 'early', 'transition', 'commercial'] as const;
export type MaturityLevelId = (typeof MATURITY_LEVEL_IDS)[number];

export const MATURITY_LABEL_KO: Record<MaturityLevelId, string> = {
  insufficient: '판단 보류',
  early: '실증 위주',
  transition: '배치로 넘어가는 중',
  commercial: '현장 사용 위주',
};

export const DIRECTION_IDS = ['insufficient', 'rising', 'steady', 'falling'] as const;
export type DirectionId = (typeof DIRECTION_IDS)[number];

export const DIRECTION_LABEL_KO: Record<DirectionId, string> = {
  insufficient: '판단 보류',
  rising: '증가 추세',
  steady: '비슷한 수준',
  falling: '감소 추세',
};

// ── 집계 기준값 (화면 설명 문장과 계산이 같은 값을 쓴다) ──────────

export const DEMAND_RULES = {
  /** 성숙도를 판단하려면 실증 + 현장 사용 신호가 이 건수 이상이어야 한다 */
  maturityMinBase: 4,
  /** 현장 사용 비중이 이 값 미만이면 "실증 위주" */
  maturityEarlyBelow: 0.3,
  /** 현장 사용 비중이 이 값 이상이면 "현장 사용 위주" */
  maturityCommercialFrom: 0.6,
  /** 방향을 판단하려면 최근 2개 분기와 그 앞 2개 분기를 합친 신호가 이 건수 이상이어야 한다 */
  directionMinBase: 6,
  /** 최근 2개 분기가 앞 2개 분기보다 이 비율 이상 많으면 "늘어나는 중", 이 비율 이상 적으면 "줄어드는 중" */
  directionChangeRatio: 0.3,
  /** 흐름 찾기: 폼팩터와 산업 조합의 증가를 말하려면 최근 2개 분기에 이 건수 이상 */
  findingGrowthMinRecent: 3,
  /** 흐름 찾기: 증가율 기준 */
  findingGrowthRatio: 0.5,
  /** 흐름 찾기: 새로 나타난 조합으로 보는 기간(일)과 최소 건수 */
  findingNewCellDays: 90,
  findingNewCellMin: 2,
  /** 흐름 찾기: 대규모로 보는 공개 대수 */
  findingScaleUnits: 100,
  findingScaleDays: 180,
  /** 흐름 찾기: 한 산업 쏠림을 말하려면 폼팩터 신호가 이 건수 이상이고 1위 산업 비중이 이 값 이상 */
  findingConcentrationMinSignals: 8,
  findingConcentrationShare: 0.5,
  /** 근거의 무게: 사례가 이 건수 이상이면 "근거 보통" */
  evidenceMediumMin: 3,
  /** 근거의 무게: 사례가 이 건수 이상이고 공식 발표가 evidenceStrongOfficialMin 이상이면 "근거 충분" */
  evidenceStrongMin: 6,
  evidenceStrongOfficialMin: 2,
  /** 새로 확인된 사례로 보는 기간(일) */
  newCaseWindowDays: 30,
  /** 검토 제안(산업): 칸 자격과 선점 가능/경쟁사 대응 기준 */
  industryMinCases: 3,
  industryOpenMaxVendors: 2,
  industryOpenMaxField: 2,
  industryEstablishedFieldMin: 3,
  /** 검토 제안(기술): 주제 후보의 최소 사례 수, 탐침 표본 최소, 경쟁사 대응으로 보는 보유 비중 */
  techMinCases: 3,
  techProbeMinKnown: 6,
  techStanceRespondShare: 0.3,
} as const;

// ── 검토 제안 표시와 근거의 무게 ─────────────────────────────────

export const DEMAND_STANCE_IDS = ['respond', 'lead'] as const;
export const DEMAND_STANCE_LABEL_KO: Record<(typeof DEMAND_STANCE_IDS)[number], string> = {
  respond: '경쟁사 대응',
  lead: '선점 가능',
};

export const DEMAND_WEIGHT_LABEL_KO = {
  1: '근거 부족',
  2: '근거 보통',
  3: '근거 충분',
} as const;

export function isFormFactorId(v: unknown): v is FormFactorId {
  return typeof v === 'string' && (FORM_FACTOR_IDS as readonly string[]).includes(v);
}
export function isSignalTypeId(v: unknown): v is SignalTypeId {
  return typeof v === 'string' && (SIGNAL_TYPE_IDS as readonly string[]).includes(v);
}
export function isIndustryId(v: unknown): v is IndustryId {
  return typeof v === 'string' && (INDUSTRY_IDS as readonly string[]).includes(v);
}
export function isTaskId(v: unknown): v is TaskId {
  return typeof v === 'string' && (TASK_IDS as readonly string[]).includes(v);
}
export function isRegionId(v: unknown): v is RegionId {
  return typeof v === 'string' && (REGION_IDS as readonly string[]).includes(v);
}
