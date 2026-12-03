import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  decimal,
  jsonb,
  boolean,
  date,
  index,
  uniqueIndex,
  serial,
  bigint,
  customType,
  smallint,
  char,
  primaryKey,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// Company entity
export const companies = pgTable(
  'companies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    logoUrl: varchar('logo_url', { length: 500 }),
    country: varchar('country', { length: 100 }).notNull(),
    city: varchar('city', { length: 100 }),
    foundingYear: integer('founding_year'),
    category: varchar('category', { length: 100 }).notNull(),
    mainBusiness: varchar('main_business', { length: 255 }),
    homepageUrl: varchar('homepage_url', { length: 500 }),
    description: text('description'),
    valuationUsd: decimal('valuation_usd', { precision: 15, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    nameIdx: index('companies_name_idx').on(table.name),
    countryIdx: index('companies_country_idx').on(table.country),
  })
);

// Product entity
export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    series: varchar('series', { length: 100 }),
    type: varchar('type', { length: 50 }).notNull(), // humanoid, service, logistics, home
    releaseDate: date('release_date'),
    targetMarket: varchar('target_market', { length: 255 }),
    status: varchar('status', { length: 50 }).default('announced'), // announced, available, discontinued
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    companyIdx: index('products_company_idx').on(table.companyId),
    typeIdx: index('products_type_idx').on(table.type),
    releaseDateIdx: index('products_release_date_idx').on(table.releaseDate),
  })
);


// ProductSpec entity
export const productSpecs = pgTable('product_specs', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id')
    .notNull()
    .unique()
    .references(() => products.id, { onDelete: 'cascade' }),
  // 로봇 공통 스펙
  dof: integer('dof'),
  payloadKg: decimal('payload_kg', { precision: 10, scale: 2 }),
  speedMps: decimal('speed_mps', { precision: 10, scale: 2 }),
  batteryMinutes: integer('battery_minutes'),
  sensors: jsonb('sensors').$type<SensorConfig[]>(),
  controlArchitecture: varchar('control_architecture', { length: 255 }),
  os: varchar('os', { length: 100 }),
  sdk: varchar('sdk', { length: 100 }),
  priceMin: decimal('price_min', { precision: 15, scale: 2 }),
  priceMax: decimal('price_max', { precision: 15, scale: 2 }),
  priceCurrency: varchar('price_currency', { length: 10 }).default('USD'),
  // Form Factor 스펙 (로봇용)
  arms: integer('arms'), // 팔 개수: 0, 1, 2
  hands: varchar('hands', { length: 50 }), // none, gripper, 3finger, 4finger, 5finger
  mobility: varchar('mobility', { length: 50 }), // fixed, wheel, track, quadruped, biped
  heightCm: decimal('height_cm', { precision: 10, scale: 2 }),
  // 동적 스펙 (SoC, 액츄에이터 등 다양한 제품 타입용)
  dynamicSpecs: jsonb('dynamic_specs').$type<DynamicSpecs>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 동적 스펙 타입 정의
export interface DynamicSpecs {
  // SoC 스펙
  tops?: number; // AI 연산 성능 (TOPS)
  npuTops?: number; // NPU 전용 TOPS
  process?: string; // 공정 (예: "7nm", "TSMC N5")
  tdpWatts?: string; // 전력 소비 (예: "15-60W")
  memory?: string; // 메모리 타입 (예: "HBM2", "LPDDR5")
  memorySize?: string; // 메모리 용량 (예: "64GB")
  memoryBandwidth?: string; // 메모리 대역폭 (예: "1.2 TB/s")
  cpuCores?: string; // CPU 코어 구성 (예: "12-core Arm CPU")
  gpuCores?: string; // GPU 코어 (예: "2048-core Ampere GPU")
  gpuModel?: string; // GPU 모델명 (예: "Adreno 750")
  // 액츄에이터 스펙
  torqueNm?: number; // 토크 (Nm)
  rpmMax?: number; // 최대 RPM
  gearRatio?: string; // 기어비
  // 기타 동적 필드
  [key: string]: string | number | boolean | null | undefined;
}

export interface SensorConfig {
  type: string;
  model?: string;
  specs?: Record<string, unknown>;
}

// Article entity
export const articles = pgTable(
  'articles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'set null' }),
    submittedBy: uuid('submitted_by').references(() => users.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 500 }).notNull(),
    source: varchar('source', { length: 255 }).notNull(),
    url: varchar('url', { length: 1000 }).notNull(),
    publishedAt: timestamp('published_at'),
    summary: text('summary'),
    content: text('content'),
    language: varchar('language', { length: 10 }).default('en'),
    category: varchar('category', { length: 50 }).default('other'), // product, technology, industry, other
    productType: varchar('product_type', { length: 50 }).default('none'), // robot, rfm, soc, actuator, none
    contentHash: varchar('content_hash', { length: 64 }).notNull(),
    extractedMetadata: jsonb('extracted_metadata').$type<ExtractedMetadata>(),
    collectedAt: timestamp('collected_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    contentHashIdx: uniqueIndex('articles_content_hash_idx').on(table.contentHash),
    companyIdx: index('articles_company_idx').on(table.companyId),
    productIdx: index('articles_product_idx').on(table.productId),
    publishedAtIdx: index('articles_published_at_idx').on(table.publishedAt),
    languageIdx: index('articles_language_idx').on(table.language),
  })
);

export interface ExtractedMetadata {
  mentionedCompanies?: string[];
  mentionedRobots?: string[];
  technologies?: string[];
  marketInsights?: string[];
  keyPoints?: string[];
  // Gemini 영상 내용 상세 분석 (video-content-analysis.service.ts)
  geminiAnalysis?: {
    task: string;
    environment: string;
    autonomy: 'autonomous' | 'teleoperated' | 'assisted' | 'unclear';
    autonomyEvidence?: string;
    robotCount: number | null;
    durationSec: number | null;
    capabilities: string[];
    keyMoments: { timestampSec: number; description: string }[];
    summaryKo: string;
    model: string;
    analyzedAt: string;
  };
  geminiAnalyzedAt?: string;
  geminiAnalysisAttempts?: number;
  // 기술 트렌드 리포트 도메인 관련성 판정 (tech-trend-analysis.service.ts) — 도메인 키별 병합 저장
  domainFocus?: {
    hand?: DomainFocusJudgement;
    actuator?: DomainFocusJudgement;
  };
  // 핸드 기술 서브토픽 분류 (hand-topic-classification.service.ts) — 버전 1부터, 단일 UPDATE 병합 저장
  handTopics?: DomainTopicsValue;
  handTopicsAttempts?: number;
  // 핸드 외 도메인(actuator 등) 서브토픽 분류 — domainTopics.{domain} / domainTopicsAttempts.{domain} (hand 는 하위 호환으로 위 키 유지)
  domainTopics?: {
    actuator?: DomainTopicsValue;
  };
  domainTopicsAttempts?: {
    actuator?: number;
  };
  // 수요 사례 추출을 마친 시각 (demand-signal-extraction.service.ts) — 있으면 다시 보내지 않는다
  demandChecked?: string;
}

export interface DomainFocusJudgement {
  level: 'primary' | 'secondary' | 'none';
  reason: string;
  judgedAt: string;
  source: 'gemini' | 'haiku';
}

export interface DomainTopicsValue {
  topics: string[];
  primary: string;
  classifiedAt: string;
  version: number;
  inputLevel?: 'rich' | 'basic';
  model?: string;
}

// Keyword entity
export const keywords = pgTable(
  'keywords',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    term: varchar('term', { length: 255 }).notNull(),
    language: varchar('language', { length: 10 }).default('en'),
    category: varchar('category', { length: 100 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    termLanguageIdx: uniqueIndex('keywords_term_language_idx').on(table.term, table.language),
  })
);

// KeywordStats entity
export const keywordStats = pgTable(
  'keyword_stats',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    keywordId: uuid('keyword_id')
      .notNull()
      .references(() => keywords.id, { onDelete: 'cascade' }),
    periodType: varchar('period_type', { length: 20 }).notNull(), // week, month
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    count: integer('count').default(0).notNull(),
    delta: integer('delta').default(0),
    deltaPercent: decimal('delta_percent', { precision: 10, scale: 2 }),
    relatedCompanyId: uuid('related_company_id').references(() => companies.id),
    relatedProductId: uuid('related_product_id').references(() => products.id),
    calculatedAt: timestamp('calculated_at').defaultNow().notNull(),
  },
  (table) => ({
    keywordPeriodIdx: index('keyword_stats_keyword_period_idx').on(
      table.keywordId,
      table.periodType,
      table.periodStart
    ),
  })
);


// ProductKeyword junction table
export const productKeywords = pgTable(
  'product_keywords',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    keywordId: uuid('keyword_id')
      .notNull()
      .references(() => keywords.id, { onDelete: 'cascade' }),
    relevanceScore: decimal('relevance_score', { precision: 5, scale: 4 }),
  },
  (table) => ({
    pk: uniqueIndex('product_keywords_pk').on(table.productId, table.keywordId),
  })
);

// ArticleKeyword junction table
export const articleKeywords = pgTable(
  'article_keywords',
  {
    articleId: uuid('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    keywordId: uuid('keyword_id')
      .notNull()
      .references(() => keywords.id, { onDelete: 'cascade' }),
    frequency: integer('frequency').default(1),
    tfidfScore: decimal('tfidf_score', { precision: 10, scale: 6 }),
  },
  (table) => ({
    pk: uniqueIndex('article_keywords_pk').on(table.articleId, table.keywordId),
  })
);

// CrawlTarget entity
export const crawlTargets = pgTable('crawl_targets', {
  id: uuid('id').primaryKey().defaultRandom(),
  domain: varchar('domain', { length: 255 }).notNull(),
  urls: jsonb('urls').$type<string[]>().default([]),
  patterns: jsonb('patterns').$type<CrawlPattern[]>().default([]),
  cronExpression: varchar('cron_expression', { length: 100 }).default('0 0 * * 0'), // weekly
  rateLimit: jsonb('rate_limit').$type<RateLimitConfig>(),
  enabled: boolean('enabled').default(true),
  lastCrawled: timestamp('last_crawled'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export interface CrawlPattern {
  type: 'product_page' | 'spec_sheet' | 'article' | 'press_release' | 'pricing';
  selectors: Record<string, string>;
}

export interface RateLimitConfig {
  requestsPerMinute: number;
  requestsPerHour: number;
  delayBetweenRequests: number;
}

// CrawlJob entity
export const crawlJobs = pgTable(
  'crawl_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    targetId: uuid('target_id').references(() => crawlTargets.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 50 }).default('pending'), // pending, running, completed, failed
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    successCount: integer('success_count').default(0),
    failureCount: integer('failure_count').default(0),
    duplicateCount: integer('duplicate_count').default(0),
    metadata: jsonb('metadata'),
  },
  (table) => ({
    targetIdx: index('crawl_jobs_target_idx').on(table.targetId),
    statusIdx: index('crawl_jobs_status_idx').on(table.status),
  })
);

// CrawlError entity
export const crawlErrors = pgTable(
  'crawl_errors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: uuid('job_id').references(() => crawlJobs.id, { onDelete: 'cascade' }),
    url: varchar('url', { length: 1000 }).notNull(),
    errorType: varchar('error_type', { length: 50 }).notNull(),
    message: text('message').notNull(),
    stackTrace: text('stack_trace'),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (table) => ({
    jobIdx: index('crawl_errors_job_idx').on(table.jobId),
    occurredAtIdx: index('crawl_errors_occurred_at_idx').on(table.occurredAt),
  })
);


// User entity
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    role: varchar('role', { length: 50 }).default('viewer'), // admin, analyst, viewer
    permissions: jsonb('permissions').$type<string[]>().default([]),
    lastLogin: timestamp('last_login'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    emailIdx: uniqueIndex('users_email_idx').on(table.email),
  })
);

// AuditLog entity
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 100 }).notNull(),
    entityType: varchar('entity_type', { length: 100 }),
    entityId: uuid('entity_id'),
    changes: jsonb('changes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    userIdx: index('audit_logs_user_idx').on(table.userId),
    createdAtIdx: index('audit_logs_created_at_idx').on(table.createdAt),
  })
);

// AllowedEmail entity - 회원가입 허용 이메일 관리
export const allowedEmails = pgTable(
  'allowed_emails',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),
    note: varchar('note', { length: 500 }), // 메모 (예: "팀원 홍길동")
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    emailIdx: uniqueIndex('allowed_emails_email_idx').on(table.email),
  })
);

// ============================================
// 휴머노이드 로봇 전용 테이블
// ============================================

// HumanoidRobot entity - 휴머노이드 로봇 제품
export const humanoidRobots = pgTable(
  'humanoid_robots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    announcementYear: integer('announcement_year'),
    announcementQuarter: integer('announcement_quarter'), // 1-4 (Q1-Q4)
    status: varchar('status', { length: 50 }).default('development'), // development, poc, commercial
    purpose: varchar('purpose', { length: 50 }), // industrial, home, service
    locomotionType: varchar('locomotion_type', { length: 50 }), // bipedal, wheeled, hybrid
    handType: varchar('hand_type', { length: 50 }), // gripper, multi_finger, interchangeable
    commercializationStage: varchar('commercialization_stage', { length: 50 }), // concept, prototype, poc, pilot, commercial
    region: varchar('region', { length: 50 }), // north_america, europe, china, japan, korea, other
    imageUrl: varchar('image_url', { length: 500 }),
    description: text('description'),
    // Forecast vs confirmed
    dataType: varchar('data_type', { length: 20 }).default('confirmed').notNull(), // 'confirmed' | 'forecast'
    forecastRationale: text('forecast_rationale'), // why we predict this robot will appear (used when dataType='forecast')
    forecastSources: text('forecast_sources'), // semicolon-separated source strings (CES booth assignments, exec quotes, supply-chain signals, etc)
    forecastConfidence: varchar('forecast_confidence', { length: 10 }), // 'high' | 'medium' | 'low'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    companyIdx: index('humanoid_robots_company_idx').on(table.companyId),
    purposeIdx: index('humanoid_robots_purpose_idx').on(table.purpose),
    locomotionIdx: index('humanoid_robots_locomotion_idx').on(table.locomotionType),
    handTypeIdx: index('humanoid_robots_hand_type_idx').on(table.handType),
    stageIdx: index('humanoid_robots_stage_idx').on(table.commercializationStage),
    regionIdx: index('humanoid_robots_region_idx').on(table.region),
    dataTypeIdx: index('humanoid_robots_data_type_idx').on(table.dataType),
  })
);

// BodySpec entity - 로봇 신체 스펙
export const bodySpecs = pgTable('body_specs', {
  id: uuid('id').primaryKey().defaultRandom(),
  robotId: uuid('robot_id')
    .notNull()
    .unique()
    .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
  heightCm: decimal('height_cm', { precision: 6, scale: 2 }),
  weightKg: decimal('weight_kg', { precision: 6, scale: 2 }),
  payloadKg: decimal('payload_kg', { precision: 6, scale: 2 }),
  dofCount: integer('dof_count'),
  maxSpeedMps: decimal('max_speed_mps', { precision: 4, scale: 2 }),
  operationTimeHours: decimal('operation_time_hours', { precision: 4, scale: 2 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// HandSpec entity - 로봇 손 스펙
export const handSpecs = pgTable('hand_specs', {
  id: uuid('id').primaryKey().defaultRandom(),
  robotId: uuid('robot_id')
    .notNull()
    .unique()
    .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
  handType: varchar('hand_type', { length: 50 }),
  fingerCount: integer('finger_count'),
  handDof: integer('hand_dof'),
  gripForceN: decimal('grip_force_n', { precision: 6, scale: 2 }),
  isInterchangeable: boolean('is_interchangeable').default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ComputingSpec entity - 컴퓨팅 스펙
export const computingSpecs = pgTable('computing_specs', {
  id: uuid('id').primaryKey().defaultRandom(),
  robotId: uuid('robot_id')
    .notNull()
    .unique()
    .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
  mainSoc: varchar('main_soc', { length: 255 }),
  topsMin: decimal('tops_min', { precision: 8, scale: 2 }),
  topsMax: decimal('tops_max', { precision: 8, scale: 2 }),
  architectureType: varchar('architecture_type', { length: 50 }), // onboard, edge, cloud, hybrid
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// SensorSpec entity - 센서 스펙
export const sensorSpecs = pgTable('sensor_specs', {
  id: uuid('id').primaryKey().defaultRandom(),
  robotId: uuid('robot_id')
    .notNull()
    .unique()
    .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
  cameras: jsonb('cameras').$type<{ type: string; count: number; resolution?: string }[]>(),
  depthSensor: varchar('depth_sensor', { length: 255 }),
  lidar: varchar('lidar', { length: 255 }),
  imu: varchar('imu', { length: 255 }),
  forceTorque: varchar('force_torque', { length: 255 }),
  touchSensors: jsonb('touch_sensors').$type<{ location: string; type: string }[]>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// PowerSpec entity - 전원 스펙
export const powerSpecs = pgTable('power_specs', {
  id: uuid('id').primaryKey().defaultRandom(),
  robotId: uuid('robot_id')
    .notNull()
    .unique()
    .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
  batteryType: varchar('battery_type', { length: 100 }),
  capacityWh: decimal('capacity_wh', { precision: 8, scale: 2 }),
  operationTimeHours: decimal('operation_time_hours', { precision: 4, scale: 2 }),
  chargingMethod: varchar('charging_method', { length: 100 }), // fixed, swappable, both
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// WorkforceData entity - 회사 인력 데이터
export const workforceData = pgTable('workforce_data', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .unique()
    .references(() => companies.id, { onDelete: 'cascade' }),
  totalHeadcountMin: integer('total_headcount_min'),
  totalHeadcountMax: integer('total_headcount_max'),
  humanoidTeamSize: integer('humanoid_team_size'),
  jobDistribution: jsonb('job_distribution').$type<JobDistribution>(),
  recordedAt: timestamp('recorded_at'),
  source: varchar('source', { length: 255 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export interface JobDistribution {
  rd?: number;
  software?: number;
  controlAi?: number;
  mechatronics?: number;
  operations?: number;
  business?: number;
}

// TalentTrend entity - 연도별 인력 추이
export const talentTrends = pgTable(
  'talent_trends',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    totalHeadcount: integer('total_headcount'),
    humanoidTeamSize: integer('humanoid_team_size'),
    jobPostingCount: integer('job_posting_count'),
    recordedAt: timestamp('recorded_at'),
    source: varchar('source', { length: 255 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    companyYearIdx: index('talent_trends_company_year_idx').on(table.companyId, table.year),
  })
);

// Component entity - 부품 (액추에이터, SoC, 센서, 전원)
export const components = pgTable(
  'components',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: varchar('type', { length: 50 }).notNull(), // actuator, soc, sensor, power
    name: varchar('name', { length: 255 }).notNull(),
    vendor: varchar('vendor', { length: 255 }),
    specifications: jsonb('specifications').$type<ComponentSpecs>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    typeIdx: index('components_type_idx').on(table.type),
    vendorIdx: index('components_vendor_idx').on(table.vendor),
  })
);

export interface ComponentSpecs {
  // Actuator specs
  actuatorType?: string; // harmonic, cycloidal, direct_drive
  ratedTorqueNm?: number;
  maxTorqueNm?: number;
  speedRpm?: number;
  weightKg?: number;
  integrationLevel?: string; // motor_only, motor_gear, motor_gear_driver, fully_integrated
  builtInSensors?: string[];
  // SoC specs
  processNode?: string;
  topsMin?: number;
  topsMax?: number;
  location?: string; // onboard, edge
  // Sensor specs
  sensorType?: string;
  resolution?: string;
  range?: string;
  // Power specs
  batteryType?: string;
  capacityWh?: number;
  // Generic
  [key: string]: string | number | boolean | string[] | undefined;
}

// RobotComponent junction table - 로봇-부품 연결
export const robotComponents = pgTable(
  'robot_components',
  {
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    componentId: uuid('component_id')
      .notNull()
      .references(() => components.id, { onDelete: 'cascade' }),
    usageLocation: varchar('usage_location', { length: 100 }), // head, torso, arm, leg, hand
    quantity: integer('quantity').default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    pk: uniqueIndex('robot_components_pk').on(table.robotId, table.componentId),
  })
);

// ApplicationCase entity - 적용 사례
export const applicationCases = pgTable(
  'application_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    environmentType: varchar('environment_type', { length: 50 }), // factory, warehouse, retail, healthcare, hospitality, home, research_lab, other
    taskType: varchar('task_type', { length: 50 }), // assembly, picking, packing, inspection, delivery, cleaning, assistance, other
    taskDescription: text('task_description'),
    deploymentStatus: varchar('deployment_status', { length: 50 }), // concept, pilot, production
    demoEvent: varchar('demo_event', { length: 255 }),
    demoDate: date('demo_date'),
    videoUrl: varchar('video_url', { length: 500 }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    robotIdx: index('application_cases_robot_idx').on(table.robotId),
    environmentIdx: index('application_cases_environment_idx').on(table.environmentType),
    taskIdx: index('application_cases_task_idx').on(table.taskType),
  })
);

// ArticleRobotTag junction table - 기사-로봇 태그 연결
export const articleRobotTags = pgTable(
  'article_robot_tags',
  {
    articleId: uuid('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    pk: uniqueIndex('article_robot_tags_pk').on(table.articleId, table.robotId),
  })
);

// ============================================
// Relations
// ============================================

export const companiesRelations = relations(companies, ({ many, one }) => ({
  products: many(products),
  articles: many(articles),
  humanoidRobots: many(humanoidRobots),
  workforceData: one(workforceData),
  talentTrends: many(talentTrends),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  company: one(companies, {
    fields: [products.companyId],
    references: [companies.id],
  }),
  spec: one(productSpecs, {
    fields: [products.id],
    references: [productSpecs.productId],
  }),
  articles: many(articles),
  keywords: many(productKeywords),
}));

export const productSpecsRelations = relations(productSpecs, ({ one }) => ({
  product: one(products, {
    fields: [productSpecs.productId],
    references: [products.id],
  }),
}));

export const articlesRelations = relations(articles, ({ one, many }) => ({
  company: one(companies, {
    fields: [articles.companyId],
    references: [companies.id],
  }),
  product: one(products, {
    fields: [articles.productId],
    references: [products.id],
  }),
  keywords: many(articleKeywords),
}));

export const keywordsRelations = relations(keywords, ({ many }) => ({
  stats: many(keywordStats),
  products: many(productKeywords),
  articles: many(articleKeywords),
}));

export const crawlTargetsRelations = relations(crawlTargets, ({ many }) => ({
  jobs: many(crawlJobs),
}));

export const crawlJobsRelations = relations(crawlJobs, ({ one, many }) => ({
  target: one(crawlTargets, {
    fields: [crawlJobs.targetId],
    references: [crawlTargets.id],
  }),
  errors: many(crawlErrors),
}));

// 휴머노이드 로봇 Relations
export const humanoidRobotsRelations = relations(humanoidRobots, ({ one, many }) => ({
  company: one(companies, {
    fields: [humanoidRobots.companyId],
    references: [companies.id],
  }),
  bodySpec: one(bodySpecs),
  handSpec: one(handSpecs),
  computingSpec: one(computingSpecs),
  sensorSpec: one(sensorSpecs),
  powerSpec: one(powerSpecs),
  components: many(robotComponents),
  applicationCases: many(applicationCases),
  articleTags: many(articleRobotTags),
  pocScores: many(pocScores),
  rfmScores: many(rfmScores),
  positioningData: many(positioningData),
  // v1.4 War Room relations
  partnerAdoptions: many(partnerRobotAdoptions),
  domainFits: many(domainRobotFit),
  scoreHistories: many(scoreHistory),
  competitiveAlerts: many(competitiveAlerts),
  whatifScenarios: many(whatifScenarios),
  specChangeLogs: many(specChangeLogs),
}));

export const bodySpecsRelations = relations(bodySpecs, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [bodySpecs.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const handSpecsRelations = relations(handSpecs, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [handSpecs.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const computingSpecsRelations = relations(computingSpecs, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [computingSpecs.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const sensorSpecsRelations = relations(sensorSpecs, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [sensorSpecs.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const powerSpecsRelations = relations(powerSpecs, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [powerSpecs.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const workforceDataRelations = relations(workforceData, ({ one }) => ({
  company: one(companies, {
    fields: [workforceData.companyId],
    references: [companies.id],
  }),
}));

export const talentTrendsRelations = relations(talentTrends, ({ one }) => ({
  company: one(companies, {
    fields: [talentTrends.companyId],
    references: [companies.id],
  }),
}));

export const componentsRelations = relations(components, ({ many }) => ({
  robots: many(robotComponents),
}));

export const robotComponentsRelations = relations(robotComponents, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [robotComponents.robotId],
    references: [humanoidRobots.id],
  }),
  component: one(components, {
    fields: [robotComponents.componentId],
    references: [components.id],
  }),
}));

export const applicationCasesRelations = relations(applicationCases, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [applicationCases.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const articleRobotTagsRelations = relations(articleRobotTags, ({ one }) => ({
  article: one(articles, {
    fields: [articleRobotTags.articleId],
    references: [articles.id],
  }),
  robot: one(humanoidRobots, {
    fields: [articleRobotTags.robotId],
    references: [humanoidRobots.id],
  }),
}));

// ============================================
// 기사-엔티티 관계 테이블 (분석 파이프라인용)
// ============================================

// 기사-회사 관계 테이블
export const articleCompanies = pgTable(
  'article_companies',
  {
    articleId: uuid('article_id').notNull().references(() => articles.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    pk: uniqueIndex('article_companies_pk').on(table.articleId, table.companyId),
  })
);

// 기사-부품 관계 테이블
export const articleComponents = pgTable(
  'article_components',
  {
    articleId: uuid('article_id').notNull().references(() => articles.id, { onDelete: 'cascade' }),
    componentId: uuid('component_id').notNull().references(() => components.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    pk: uniqueIndex('article_components_pk').on(table.articleId, table.componentId),
  })
);

// 기사-적용사례 관계 테이블
export const articleApplications = pgTable(
  'article_applications',
  {
    articleId: uuid('article_id').notNull().references(() => articles.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id').notNull().references(() => applicationCases.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    pk: uniqueIndex('article_applications_pk').on(table.articleId, table.applicationId),
  })
);

// ============================================
// 파이프라인 로그 테이블
// ============================================

// 파이프라인 실행 로그
export const pipelineRuns = pgTable('pipeline_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  status: varchar('status', { length: 50 }).notNull().default('running'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
  totalDurationMs: integer('total_duration_ms'),
  triggeredBy: uuid('triggered_by').references(() => users.id, { onDelete: 'set null' }),
});

// 파이프라인 단계 로그
export const pipelineStepLogs = pgTable(
  'pipeline_step_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id').notNull().references(() => pipelineRuns.id, { onDelete: 'cascade' }),
    stepName: varchar('step_name', { length: 100 }).notNull(),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
    durationMs: integer('duration_ms'),
    inputCount: integer('input_count').default(0),
    successCount: integer('success_count').default(0),
    failureCount: integer('failure_count').default(0),
    errorMessage: text('error_message'),
    errorStack: text('error_stack'),
  },
  (table) => ({
    runIdx: index('pipeline_step_logs_run_idx').on(table.runId),
  })
);

// 데이터 생성기 배치 잡 (AI 데이터 수집 비동기 실행)
export const dataGeneratorJobs = pgTable(
  'data_generator_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    provider: varchar('provider', { length: 20 }).notNull(),
    webSearch: boolean('web_search').notNull().default(false),
    totalTopics: integer('total_topics').notNull().default(0),
    completed: integer('completed').notNull().default(0),
    failed: integer('failed').notNull().default(0),
    currentTopicIndex: integer('current_topic_index'),
    currentTopicLabel: text('current_topic_label'),
    currentStep: varchar('current_step', { length: 40 }),
    results: jsonb('results').$type<unknown[]>().notNull().default([]),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    statusIdx: index('data_generator_jobs_status_idx').on(table.status),
    createdAtIdx: index('data_generator_jobs_created_at_idx').on(table.createdAt),
  })
);

// ============================================
// 신규 Relations
// ============================================

export const articleCompaniesRelations = relations(articleCompanies, ({ one }) => ({
  article: one(articles, { fields: [articleCompanies.articleId], references: [articles.id] }),
  company: one(companies, { fields: [articleCompanies.companyId], references: [companies.id] }),
}));

export const articleComponentsRelations = relations(articleComponents, ({ one }) => ({
  article: one(articles, { fields: [articleComponents.articleId], references: [articles.id] }),
  component: one(components, { fields: [articleComponents.componentId], references: [components.id] }),
}));

export const articleApplicationsRelations = relations(articleApplications, ({ one }) => ({
  article: one(articles, { fields: [articleApplications.articleId], references: [articles.id] }),
  applicationCase: one(applicationCases, { fields: [articleApplications.applicationId], references: [applicationCases.id] }),
}));

export const pipelineRunsRelations = relations(pipelineRuns, ({ many, one }) => ({
  steps: many(pipelineStepLogs),
  triggeredByUser: one(users, { fields: [pipelineRuns.triggeredBy], references: [users.id] }),
}));

export const pipelineStepLogsRelations = relations(pipelineStepLogs, ({ one }) => ({
  run: one(pipelineRuns, { fields: [pipelineStepLogs.runId], references: [pipelineRuns.id] }),
}));

// ============================================
// v1.2 신규 테이블
// ============================================

// Entity_Alias 테이블 — 다국어 별칭 관리 (pg_trgm GIN 인덱스 기반 fuzzy 매칭)
export const entityAliases = pgTable(
  'entity_aliases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entityType: varchar('entity_type', { length: 50 }).notNull(), // 'company' | 'robot'
    entityId: uuid('entity_id').notNull(),
    aliasName: varchar('alias_name', { length: 300 }).notNull(),
    language: varchar('language', { length: 5 }), // 'ko' | 'en' | 'zh' | null
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    entityIdx: index('entity_aliases_entity_idx').on(table.entityType, table.entityId),
    // GIN 인덱스는 SQL 마이그레이션으로 생성:
    // CREATE INDEX entity_aliases_alias_gin ON entity_aliases USING gin (alias_name gin_trgm_ops);
  })
);

// Entity_Alias Relations
export const entityAliasesRelations = relations(entityAliases, ({ }) => ({
  // entityType에 따라 동적 참조 — 애플리케이션 레벨에서 처리
}));

// View_Cache 테이블 — 뷰별 캐시 영속화 (서버 재시작 시 warm-up용)
export const viewCache = pgTable(
  'view_cache',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    viewName: varchar('view_name', { length: 100 }).notNull().unique(),
    data: jsonb('data').notNull(),
    cachedAt: timestamp('cached_at').defaultNow().notNull(),
    ttlMs: integer('ttl_ms').notNull(),
  },
  (table) => ({
    viewNameIdx: uniqueIndex('view_cache_view_name_idx').on(table.viewName),
  })
);

// AI 사용량 로그 — OpenAI/Claude API 호출 추적
export const aiUsageLogs = pgTable(
  'ai_usage_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: varchar('provider', { length: 20 }).notNull(), // 'chatgpt' | 'claude'
    model: varchar('model', { length: 100 }).notNull(),
    webSearch: boolean('web_search').default(false).notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    estimatedCostUsd: decimal('estimated_cost_usd', { precision: 10, scale: 6 }).notNull().default('0'),
    query: text('query'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    providerIdx: index('ai_usage_logs_provider_idx').on(table.provider),
    createdAtIdx: index('ai_usage_logs_created_at_idx').on(table.createdAt),
  })
);

// ============================================
// 휴머노이드 동향 대시보드 테이블
// ============================================

// PoC Scores — 산업용 PoC 팩터별 역량 점수
export const pocScores = pgTable(
  'poc_scores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    payloadScore: integer('payload_score').notNull(),           // 1–10
    operationTimeScore: integer('operation_time_score').notNull(), // 1–10
    fingerDofScore: integer('finger_dof_score').notNull(),      // 1–10
    formFactorScore: integer('form_factor_score').notNull(),    // 1–10
    pocDeploymentScore: integer('poc_deployment_score').notNull(), // 1–10
    costEfficiencyScore: integer('cost_efficiency_score').notNull(), // 1–10
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    robotIdx: index('poc_scores_robot_idx').on(table.robotId),
  })
);

// RFM Scores — Robot Foundation Model 역량 점수
export const rfmScores = pgTable(
  'rfm_scores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    rfmModelName: varchar('rfm_model_name', { length: 255 }).notNull(),
    generalityScore: integer('generality_score').notNull(),          // 1–5
    realWorldDataScore: integer('real_world_data_score').notNull(),   // 1–5
    edgeInferenceScore: integer('edge_inference_score').notNull(),    // 1–5
    multiRobotCollabScore: integer('multi_robot_collab_score').notNull(), // 1–5
    openSourceScore: integer('open_source_score').notNull(),         // 1–5
    commercialMaturityScore: integer('commercial_maturity_score').notNull(), // 1–5
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    robotIdx: index('rfm_scores_robot_idx').on(table.robotId),
  })
);

// Positioning Data — 버블 차트용 포지셔닝 데이터
export const positioningData = pgTable(
  'positioning_data',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chartType: varchar('chart_type', { length: 50 }).notNull(), // 'rfm_competitiveness' | 'poc_positioning' | 'soc_ecosystem'
    robotId: uuid('robot_id')
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 255 }).notNull(),
    xValue: decimal('x_value', { precision: 10, scale: 4 }).notNull(),
    yValue: decimal('y_value', { precision: 10, scale: 4 }).notNull(),
    bubbleSize: decimal('bubble_size', { precision: 10, scale: 4 }).notNull(),
    colorGroup: varchar('color_group', { length: 50 }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    robotIdx: index('positioning_data_robot_idx').on(table.robotId),
    chartTypeIdx: index('positioning_data_chart_type_idx').on(table.chartType),
  })
);

// ============================================
// v1.5 비전 센서 원가 분석 테이블
// ============================================

// Vision Sensor BOM Parts — 센서/컴퓨트 부품 단가 기준표
export const visionSensorBomParts = pgTable(
  'vision_sensor_bom_parts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    partName: varchar('part_name', { length: 255 }).notNull(),          // 부품명
    partType: varchar('part_type', { length: 50 }).notNull(),           // 'camera' | 'lidar' | 'depth' | 'compute'
    unitPriceMin: integer('unit_price_min').notNull(),                   // 최소 단가 ($)
    unitPriceMax: integer('unit_price_max').notNull(),                   // 최대 단가 ($)
    unitPriceMid: integer('unit_price_mid').notNull(),                   // 중간 단가 ($)
    priceUnit: varchar('price_unit', { length: 30 }).notNull().default('ea'), // 'ea' | 'pair' | 'set'
    sourceBasis: varchar('source_basis', { length: 500 }),              // 채택 근거
    sourceReliability: varchar('source_reliability', { length: 10 }).notNull().default('D'), // [A]~[E]
    exampleRobot: varchar('example_robot', { length: 255 }),            // 대표 사례 로봇
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  }
);

// Vision Sensor Robot Costs — 로봇별 비전 시스템 원가 타임라인
export const visionSensorRobotCosts = pgTable(
  'vision_sensor_robot_costs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    robotId: uuid('robot_id')
      .references(() => humanoidRobots.id, { onDelete: 'set null' }),
    robotLabel: varchar('robot_label', { length: 255 }).notNull(),      // 표시명 (e.g. "Optimus Gen1")
    companyName: varchar('company_name', { length: 100 }).notNull(),    // 'Tesla' | 'Boston Dynamics' | 'Figure AI'
    releaseYear: integer('release_year').notNull(),                     // 출시/추정 연도
    isForecast: boolean('is_forecast').notNull().default(false),        // true=전망, false=실적
    cameraDesc: varchar('camera_desc', { length: 300 }),               // 카메라 구성 설명
    cameraCostUsd: integer('camera_cost_usd').notNull().default(0),    // 카메라 원가 ($)
    lidarDepthDesc: varchar('lidar_depth_desc', { length: 300 }),      // LiDAR/Depth 설명
    lidarDepthCostUsd: integer('lidar_depth_cost_usd').notNull().default(0),
    computeDesc: varchar('compute_desc', { length: 300 }),             // 컴퓨트 설명
    computeCostUsd: integer('compute_cost_usd').notNull().default(0),
    totalCostUsd: integer('total_cost_usd').notNull(),                  // 합계 ($)
    performanceLevel: decimal('performance_level', { precision: 3, scale: 1 }).notNull(), // P1~P5 (소수 허용: 3.5)
    performanceNote: varchar('performance_note', { length: 300 }),     // 성능 레벨 설명
    reliabilityGrade: varchar('reliability_grade', { length: 10 }).notNull().default('D'), // [A]~[E]
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    companyIdx: index('vision_robot_costs_company_idx').on(table.companyName),
    yearIdx: index('vision_robot_costs_year_idx').on(table.releaseYear),
  })
);

// ============================================
// 휴머노이드 동향 대시보드 Relations
// ============================================

export const pocScoresRelations = relations(pocScores, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [pocScores.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const rfmScoresRelations = relations(rfmScores, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [rfmScores.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const positioningDataRelations = relations(positioningData, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [positioningData.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const visionSensorRobotCostsRelations = relations(visionSensorRobotCosts, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [visionSensorRobotCosts.robotId],
    references: [humanoidRobots.id],
  }),
}));

// ============================================
// v1.4 전략 워룸 (War Room) 테이블
// ============================================

// Partners — 전략 파트너
export const partners = pgTable(
  'partners',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    category: varchar('category', { length: 50 }).notNull(), // 'component' | 'rfm' | 'data' | 'platform' | 'integration'
    subCategory: varchar('sub_category', { length: 100 }), // 'vision_sensor' | 'battery' | 'ai_chip' | 'actuator' | 'motor' | 'reducer' | 'force_sensor' | null
    country: varchar('country', { length: 100 }),
    description: text('description'),
    logoUrl: varchar('logo_url', { length: 500 }),
    websiteUrl: varchar('website_url', { length: 500 }),
    techCapability: integer('tech_capability'), // 1-10
    lgCompatibility: integer('lg_compatibility'), // 1-10
    marketShare: decimal('market_share', { precision: 5, scale: 4 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    categoryIdx: index('partners_category_idx').on(table.category),
    subCategoryIdx: index('partners_sub_category_idx').on(table.subCategory),
    countryIdx: index('partners_country_idx').on(table.country),
  })
);

// Partner Robot Adoptions — 파트너-로봇 채택 관계
export const partnerRobotAdoptions = pgTable(
  'partner_robot_adoptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    adoptionStatus: varchar('adoption_status', { length: 50 }).notNull().default('evaluating'), // 'evaluating' | 'adopted' | 'strategic'
    adoptedAt: timestamp('adopted_at'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    partnerRobotUniq: uniqueIndex('partner_robot_adoptions_partner_robot_uniq').on(table.partnerId, table.robotId),
    partnerIdx: index('partner_robot_adoptions_partner_idx').on(table.partnerId),
    robotIdx: index('partner_robot_adoptions_robot_idx').on(table.robotId),
  })
);

// Partner Evaluations — 파트너 평가
export const partnerEvaluations = pgTable(
  'partner_evaluations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    evaluatedBy: uuid('evaluated_by')
      .references(() => users.id, { onDelete: 'set null' }),
    techScore: integer('tech_score').notNull(), // 1-10
    qualityScore: integer('quality_score').notNull(), // 1-10
    costScore: integer('cost_score').notNull(), // 1-10
    deliveryScore: integer('delivery_score').notNull(), // 1-10
    supportScore: integer('support_score').notNull(), // 1-10
    overallScore: decimal('overall_score', { precision: 4, scale: 2 }), // auto-calculated average
    comments: text('comments'),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    partnerIdx: index('partner_evaluations_partner_idx').on(table.partnerId),
    evaluatedByIdx: index('partner_evaluations_evaluated_by_idx').on(table.evaluatedBy),
  })
);

// Application Domains — 사업화 분야
export const applicationDomains = pgTable(
  'application_domains',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull().unique(),
    marketSizeBillionUsd: decimal('market_size_billion_usd', { precision: 10, scale: 2 }),
    cagrPercent: decimal('cagr_percent', { precision: 6, scale: 2 }),
    somBillionUsd: decimal('som_billion_usd', { precision: 10, scale: 2 }),
    keyTasks: jsonb('key_tasks').$type<string[]>(),
    entryBarriers: jsonb('entry_barriers').$type<string[]>(),
    lgExistingBusiness: decimal('lg_existing_business', { precision: 3, scale: 2 }), // 0-1 scale
    lgReadiness: decimal('lg_readiness', { precision: 3, scale: 2 }), // 0-1 scale, auto-calculated
    description: text('description'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    nameIdx: uniqueIndex('application_domains_name_idx').on(table.name),
  })
);

// Domain Robot Fit — 로봇-분야 적합도
export const domainRobotFit = pgTable(
  'domain_robot_fit',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    domainId: uuid('domain_id')
      .notNull()
      .references(() => applicationDomains.id, { onDelete: 'cascade' }),
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    fitScore: decimal('fit_score', { precision: 3, scale: 2 }), // 0-1
    fitDetails: jsonb('fit_details'),
    calculatedAt: timestamp('calculated_at').defaultNow().notNull(),
  },
  (table) => ({
    domainRobotUniq: uniqueIndex('domain_robot_fit_domain_robot_uniq').on(table.domainId, table.robotId),
    domainIdx: index('domain_robot_fit_domain_idx').on(table.domainId),
    robotIdx: index('domain_robot_fit_robot_idx').on(table.robotId),
  })
);

// Score History — 월별 스코어 스냅샷
export const scoreHistory = pgTable(
  'score_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    snapshotMonth: varchar('snapshot_month', { length: 7 }).notNull(), // 'YYYY-MM'
    pocScores: jsonb('poc_scores'), // PocScoreValues
    rfmScores: jsonb('rfm_scores'), // RfmScoreValues
    combinedScore: decimal('combined_score', { precision: 6, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    robotMonthUniq: uniqueIndex('score_history_robot_month_uniq').on(table.robotId, table.snapshotMonth),
    robotIdx: index('score_history_robot_idx').on(table.robotId),
    snapshotMonthIdx: index('score_history_snapshot_month_idx').on(table.snapshotMonth),
  })
);

// Competitive Alerts — 경쟁 알림
export const competitiveAlerts = pgTable(
  'competitive_alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    robotId: uuid('robot_id')
      .references(() => humanoidRobots.id, { onDelete: 'set null' }),
    type: varchar('type', { length: 50 }).notNull(), // 'score_spike' | 'mass_production' | 'funding' | 'partnership'
    severity: varchar('severity', { length: 20 }).default('info'), // 'info' | 'warning' | 'critical'
    title: varchar('title', { length: 500 }).notNull(),
    summary: text('summary'),
    triggerData: jsonb('trigger_data'),
    isRead: boolean('is_read').default(false).notNull(),
    readBy: uuid('read_by')
      .references(() => users.id, { onDelete: 'set null' }),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    robotIdx: index('competitive_alerts_robot_idx').on(table.robotId),
    typeIdx: index('competitive_alerts_type_idx').on(table.type),
    isReadIdx: index('competitive_alerts_is_read_idx').on(table.isRead),
    createdAtIdx: index('competitive_alerts_created_at_idx').on(table.createdAt),
  })
);

// What-If Scenarios — What-If 시나리오
export const whatifScenarios = pgTable(
  'whatif_scenarios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    createdBy: uuid('created_by')
      .references(() => users.id, { onDelete: 'set null' }),
    baseRobotId: uuid('base_robot_id')
      .references(() => humanoidRobots.id, { onDelete: 'set null' }),
    parameterOverrides: jsonb('parameter_overrides').notNull(),
    calculatedScores: jsonb('calculated_scores'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    createdByIdx: index('whatif_scenarios_created_by_idx').on(table.createdBy),
    baseRobotIdx: index('whatif_scenarios_base_robot_idx').on(table.baseRobotId),
  })
);

// Strategic Goals — 전략 목표
export const strategicGoals = pgTable(
  'strategic_goals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: varchar('title', { length: 500 }).notNull(),
    description: text('description'),
    metricType: varchar('metric_type', { length: 100 }).notNull(), // 'poc_rank' | 'rfm_rank' | 'combined_rank' | 'partner_count' | 'domain_coverage' | 'custom'
    targetValue: decimal('target_value', { precision: 10, scale: 2 }).notNull(),
    currentValue: decimal('current_value', { precision: 10, scale: 2 }),
    deadline: date('deadline'),
    status: varchar('status', { length: 50 }).default('on_track'), // 'achieved' | 'on_track' | 'at_risk' | 'behind'
    requiredActions: jsonb('required_actions').$type<string[]>(),
    createdBy: uuid('created_by')
      .references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    metricTypeIdx: index('strategic_goals_metric_type_idx').on(table.metricType),
    statusIdx: index('strategic_goals_status_idx').on(table.status),
    createdByIdx: index('strategic_goals_created_by_idx').on(table.createdBy),
  })
);

// Spec Change Logs — 스펙 변경 이력
export const specChangeLogs = pgTable(
  'spec_change_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    robotId: uuid('robot_id')
      .notNull()
      .references(() => humanoidRobots.id, { onDelete: 'cascade' }),
    changedBy: uuid('changed_by')
      .references(() => users.id, { onDelete: 'set null' }),
    fieldName: varchar('field_name', { length: 255 }).notNull(),
    tableName: varchar('table_name', { length: 100 }).notNull(),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    changedAt: timestamp('changed_at').defaultNow().notNull(),
  },
  (table) => ({
    robotIdx: index('spec_change_logs_robot_idx').on(table.robotId),
    changedByIdx: index('spec_change_logs_changed_by_idx').on(table.changedBy),
    changedAtIdx: index('spec_change_logs_changed_at_idx').on(table.changedAt),
  })
);

// ============================================
// v1.4 전략 워룸 Relations
// ============================================

export const partnersRelations = relations(partners, ({ many }) => ({
  adoptions: many(partnerRobotAdoptions),
  evaluations: many(partnerEvaluations),
}));

export const partnerRobotAdoptionsRelations = relations(partnerRobotAdoptions, ({ one }) => ({
  partner: one(partners, {
    fields: [partnerRobotAdoptions.partnerId],
    references: [partners.id],
  }),
  robot: one(humanoidRobots, {
    fields: [partnerRobotAdoptions.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const partnerEvaluationsRelations = relations(partnerEvaluations, ({ one }) => ({
  partner: one(partners, {
    fields: [partnerEvaluations.partnerId],
    references: [partners.id],
  }),
  evaluator: one(users, {
    fields: [partnerEvaluations.evaluatedBy],
    references: [users.id],
  }),
}));

export const applicationDomainsRelations = relations(applicationDomains, ({ many }) => ({
  robotFits: many(domainRobotFit),
}));

export const domainRobotFitRelations = relations(domainRobotFit, ({ one }) => ({
  domain: one(applicationDomains, {
    fields: [domainRobotFit.domainId],
    references: [applicationDomains.id],
  }),
  robot: one(humanoidRobots, {
    fields: [domainRobotFit.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const scoreHistoryRelations = relations(scoreHistory, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [scoreHistory.robotId],
    references: [humanoidRobots.id],
  }),
}));

export const competitiveAlertsRelations = relations(competitiveAlerts, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [competitiveAlerts.robotId],
    references: [humanoidRobots.id],
  }),
  reader: one(users, {
    fields: [competitiveAlerts.readBy],
    references: [users.id],
  }),
}));

export const whatifScenariosRelations = relations(whatifScenarios, ({ one }) => ({
  creator: one(users, {
    fields: [whatifScenarios.createdBy],
    references: [users.id],
  }),
  baseRobot: one(humanoidRobots, {
    fields: [whatifScenarios.baseRobotId],
    references: [humanoidRobots.id],
  }),
}));

export const strategicGoalsRelations = relations(strategicGoals, ({ one }) => ({
  creator: one(users, {
    fields: [strategicGoals.createdBy],
    references: [users.id],
  }),
}));

export const specChangeLogsRelations = relations(specChangeLogs, ({ one }) => ({
  robot: one(humanoidRobots, {
    fields: [specChangeLogs.robotId],
    references: [humanoidRobots.id],
  }),
  changedByUser: one(users, {
    fields: [specChangeLogs.changedBy],
    references: [users.id],
  }),
}));

// ============================================
// v1.6 CI 업데이트 시스템 테이블
// ============================================

// CI Competitors — 경쟁 로봇
export const ciCompetitors = pgTable('ci_competitors', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  manufacturer: varchar('manufacturer', { length: 255 }).notNull(),
  country: varchar('country', { length: 100 }),
  stage: varchar('stage', { length: 50 }).default('development'), // concept | prototype | poc | pilot | commercial
  imageUrl: varchar('image_url', { length: 500 }),
  sortOrder: integer('sort_order').default(0),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// CI Layers — 비교 레이어 (HW, SW/AI, Data, Biz, Safety, Patent)
export const ciLayers = pgTable('ci_layers', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 30 }).notNull().unique(),
  name: varchar('name', { length: 100 }).notNull(),
  icon: varchar('icon', { length: 10 }),
  sortOrder: integer('sort_order').default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// CI Categories — 레이어 내 카테고리
export const ciCategories = pgTable('ci_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  layerId: uuid('layer_id').notNull().references(() => ciLayers.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 200 }).notNull(),
  sortOrder: integer('sort_order').default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  layerIdx: index('ci_categories_layer_idx').on(table.layerId),
}));

// CI Items — 카테고리 내 비교 항목
export const ciItems = pgTable('ci_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  categoryId: uuid('category_id').notNull().references(() => ciCategories.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 200 }).notNull(),
  sortOrder: integer('sort_order').default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  categoryIdx: index('ci_items_category_idx').on(table.categoryId),
}));

// CI Values — 경쟁사 × 항목별 값
export const ciValues = pgTable('ci_values', {
  id: uuid('id').primaryKey().defaultRandom(),
  competitorId: uuid('competitor_id').notNull().references(() => ciCompetitors.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').notNull().references(() => ciItems.id, { onDelete: 'cascade' }),
  value: text('value'),
  confidence: varchar('confidence', { length: 1 }).default('D'), // A B C D F
  source: text('source'),
  sourceUrl: varchar('source_url', { length: 1000 }),
  sourceDate: date('source_date'),
  lastVerified: timestamp('last_verified'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  competitorItemUniq: uniqueIndex('ci_values_competitor_item_uniq').on(table.competitorId, table.itemId),
  competitorIdx: index('ci_values_competitor_idx').on(table.competitorId),
  itemIdx: index('ci_values_item_idx').on(table.itemId),
}));

// CI Monitor Alerts — 자동 수집 알림
export const ciMonitorAlerts = pgTable('ci_monitor_alerts', {
  id: uuid('id').primaryKey().defaultRandom(),
  sourceName: varchar('source_name', { length: 200 }),
  sourceUrl: text('source_url'),
  headline: text('headline').notNull(),
  summary: text('summary'),
  competitorId: uuid('competitor_id').references(() => ciCompetitors.id, { onDelete: 'set null' }),
  layerId: uuid('layer_id').references(() => ciLayers.id, { onDelete: 'set null' }),
  detectedAt: timestamp('detected_at').defaultNow().notNull(),
  status: varchar('status', { length: 20 }).default('pending').notNull(), // pending | reviewed | applied | dismissed
  appliedTo: uuid('applied_to').references(() => ciValues.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  reviewedBy: varchar('reviewed_by', { length: 100 }),
}, (table) => ({
  statusIdx: index('ci_monitor_alerts_status_idx').on(table.status),
  competitorIdx: index('ci_monitor_alerts_competitor_idx').on(table.competitorId),
  detectedAtIdx: index('ci_monitor_alerts_detected_at_idx').on(table.detectedAt),
}));

// CI Value History — 값 변경 이력
export const ciValueHistory = pgTable('ci_value_history', {
  id: uuid('id').primaryKey().defaultRandom(),
  valueId: uuid('value_id').notNull().references(() => ciValues.id, { onDelete: 'cascade' }),
  oldValue: text('old_value'),
  newValue: text('new_value'),
  oldConfidence: varchar('old_confidence', { length: 1 }),
  newConfidence: varchar('new_confidence', { length: 1 }),
  changeSource: varchar('change_source', { length: 20 }).notNull(), // auto | ai_assist | manual
  changeReason: text('change_reason'),
  changedAt: timestamp('changed_at').defaultNow().notNull(),
  changedBy: varchar('changed_by', { length: 100 }),
}, (table) => ({
  valueIdx: index('ci_value_history_value_idx').on(table.valueId),
  changedAtIdx: index('ci_value_history_changed_at_idx').on(table.changedAt),
}));

// CI Freshness — 데이터 신선도 추적
export const ciFreshness = pgTable('ci_freshness', {
  id: uuid('id').primaryKey().defaultRandom(),
  layerId: uuid('layer_id').notNull().references(() => ciLayers.id, { onDelete: 'cascade' }),
  competitorId: uuid('competitor_id').notNull().references(() => ciCompetitors.id, { onDelete: 'cascade' }),
  lastVerified: timestamp('last_verified'),
  nextReview: timestamp('next_review'),
  tier: integer('tier').default(2).notNull(), // 1: weekly, 2: monthly, 3: quarterly
}, (table) => ({
  layerCompetitorUniq: uniqueIndex('ci_freshness_layer_competitor_uniq').on(table.layerId, table.competitorId),
}));

// CI Staging — 스테이징 (검증 대기)
export const ciStaging = pgTable('ci_staging', {
  id: uuid('id').primaryKey().defaultRandom(),
  updateType: varchar('update_type', { length: 20 }).notNull(), // value_update | new_competitor | score_adjust
  payload: jsonb('payload').notNull(),
  sourceChannel: varchar('source_channel', { length: 20 }).notNull(), // auto | ai_assist | manual
  status: varchar('status', { length: 20 }).default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
  reviewedBy: varchar('reviewed_by', { length: 100 }),
  appliedAt: timestamp('applied_at'),
}, (table) => ({
  statusIdx: index('ci_staging_status_idx').on(table.status),
  createdAtIdx: index('ci_staging_created_at_idx').on(table.createdAt),
}));

// ============================================
// v1.6 CI 업데이트 시스템 Relations
// ============================================

export const ciCompetitorsRelations = relations(ciCompetitors, ({ many }) => ({
  values: many(ciValues),
  monitorAlerts: many(ciMonitorAlerts),
  freshness: many(ciFreshness),
}));

export const ciLayersRelations = relations(ciLayers, ({ many }) => ({
  categories: many(ciCategories),
  monitorAlerts: many(ciMonitorAlerts),
  freshness: many(ciFreshness),
}));

export const ciCategoriesRelations = relations(ciCategories, ({ one, many }) => ({
  layer: one(ciLayers, { fields: [ciCategories.layerId], references: [ciLayers.id] }),
  items: many(ciItems),
}));

export const ciItemsRelations = relations(ciItems, ({ one, many }) => ({
  category: one(ciCategories, { fields: [ciItems.categoryId], references: [ciCategories.id] }),
  values: many(ciValues),
}));

export const ciValuesRelations = relations(ciValues, ({ one, many }) => ({
  competitor: one(ciCompetitors, { fields: [ciValues.competitorId], references: [ciCompetitors.id] }),
  item: one(ciItems, { fields: [ciValues.itemId], references: [ciItems.id] }),
  history: many(ciValueHistory),
}));

export const ciMonitorAlertsRelations = relations(ciMonitorAlerts, ({ one }) => ({
  competitor: one(ciCompetitors, { fields: [ciMonitorAlerts.competitorId], references: [ciCompetitors.id] }),
  layer: one(ciLayers, { fields: [ciMonitorAlerts.layerId], references: [ciLayers.id] }),
  appliedValue: one(ciValues, { fields: [ciMonitorAlerts.appliedTo], references: [ciValues.id] }),
}));

export const ciValueHistoryRelations = relations(ciValueHistory, ({ one }) => ({
  value: one(ciValues, { fields: [ciValueHistory.valueId], references: [ciValues.id] }),
}));

export const ciFreshnessRelations = relations(ciFreshness, ({ one }) => ({
  layer: one(ciLayers, { fields: [ciFreshness.layerId], references: [ciLayers.id] }),
  competitor: one(ciCompetitors, { fields: [ciFreshness.competitorId], references: [ciCompetitors.id] }),
}));

// ============================================
// v1.7 Perfect Robot Benchmark 테이블
// ============================================

// Benchmark Axes — 10축 정의
export const ciBenchmarkAxes = pgTable('ci_benchmark_axes', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: varchar('key', { length: 50 }).notNull().unique(),
  icon: varchar('icon', { length: 10 }),
  label: varchar('label', { length: 100 }).notNull(),
  description: text('description'),
  perfectDef: text('perfect_def'),
  sortOrder: integer('sort_order').default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Benchmark Scores — 경쟁사별 현재/목표 점수
export const ciBenchmarkScores = pgTable('ci_benchmark_scores', {
  id: uuid('id').primaryKey().defaultRandom(),
  competitorId: uuid('competitor_id').notNull().references(() => ciCompetitors.id, { onDelete: 'cascade' }),
  axisKey: varchar('axis_key', { length: 50 }).notNull(),
  currentScore: integer('current_score').notNull().default(0),
  targetScore: integer('target_score').notNull().default(0),
  rationale: text('rationale'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  competitorAxisUniq: uniqueIndex('ci_benchmark_scores_competitor_axis_uniq').on(table.competitorId, table.axisKey),
  competitorIdx: index('ci_benchmark_scores_competitor_idx').on(table.competitorId),
}));

// Relations
export const ciBenchmarkScoresRelations = relations(ciBenchmarkScores, ({ one }) => ({
  competitor: one(ciCompetitors, { fields: [ciBenchmarkScores.competitorId], references: [ciCompetitors.id] }),
}));

// ============================================
// Hand Benchmark Tables — 다지형 핸드 Perfect 대비 분석 (로봇 벤치마크와 독립)
// ============================================

// Hand Competitors — 비교 대상 핸드 제품
export const handCompetitors = pgTable('hand_competitors', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  manufacturer: varchar('manufacturer', { length: 255 }).notNull(),
  country: varchar('country', { length: 100 }),
  category: varchar('category', { length: 50 }).default('dexterous'), // dexterous | industrial-5f
  imageUrl: varchar('image_url', { length: 500 }),
  sortOrder: integer('sort_order').default(0),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Hand Benchmark Axes — 6축 (DoF, 페이로드, 그립력, 응답속도, 촉각 채널, 무게 효율)
export const handBenchmarkAxes = pgTable('hand_benchmark_axes', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: varchar('key', { length: 50 }).notNull().unique(),
  label: varchar('label', { length: 100 }).notNull(),
  description: text('description'),
  perfectDef: text('perfect_def'),
  unit: varchar('unit', { length: 30 }), // 'DoF', 'kg', 'N', 'Hz', '채널', '비율'
  sortOrder: integer('sort_order').default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Hand Benchmark Scores — 핸드별 점수
export const handBenchmarkScores = pgTable('hand_benchmark_scores', {
  id: uuid('id').primaryKey().defaultRandom(),
  competitorId: uuid('competitor_id').notNull().references(() => handCompetitors.id, { onDelete: 'cascade' }),
  axisKey: varchar('axis_key', { length: 50 }).notNull(),
  currentScore: integer('current_score').notNull().default(0),
  targetScore: integer('target_score').notNull().default(0),
  rawValue: varchar('raw_value', { length: 100 }), // '24 DoF', '5 kg' 등 원본 수치
  rationale: text('rationale'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  competitorAxisUniq: uniqueIndex('hand_benchmark_scores_competitor_axis_uniq').on(table.competitorId, table.axisKey),
  competitorIdx: index('hand_benchmark_scores_competitor_idx').on(table.competitorId),
}));

export const handBenchmarkScoresRelations = relations(handBenchmarkScores, ({ one }) => ({
  competitor: one(handCompetitors, { fields: [handBenchmarkScores.competitorId], references: [handCompetitors.id] }),
}));

// ============================================
// Strategic Intelligence Tables
// ============================================

// Data Audit Reports — 데이터 자기검열 리포트
export const dataAuditReports = pgTable('data_audit_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  runId: uuid('run_id').references(() => pipelineRuns.id, { onDelete: 'set null' }),
  reportData: jsonb('report_data').notNull(),
  totalRobots: integer('total_robots').notNull(),
  averageCompleteness: decimal('average_completeness', { precision: 5, scale: 2 }).notNull(),
  criticalCount: integer('critical_count').notNull().default(0),
  warningCount: integer('warning_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  createdAtIdx: index('data_audit_reports_created_at_idx').on(table.createdAt),
}));

// Strategic Briefings — 전략 AI 브리핑 결과
export const strategicBriefings = pgTable('strategic_briefings', {
  id: uuid('id').primaryKey().defaultRandom(),
  lgRobotId: uuid('lg_robot_id').notNull().references(() => humanoidRobots.id, { onDelete: 'cascade' }),
  briefingData: jsonb('briefing_data').notNull(),
  triggerType: varchar('trigger_type', { length: 20 }).notNull().default('manual'),
  aiModel: varchar('ai_model', { length: 100 }),
  aiCostUsd: decimal('ai_cost_usd', { precision: 10, scale: 6 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  robotIdx: index('strategic_briefings_robot_idx').on(table.lgRobotId),
  createdAtIdx: index('strategic_briefings_created_at_idx').on(table.createdAt),
}));

// ============================================
// Compliance (컴플라이언스) Tables
// ============================================

// Regulations — 규제 원문/요약 DB
export const regulations = pgTable('regulations', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 500 }).notNull(),
  titleKo: varchar('title_ko', { length: 500 }), // Korean translation
  category: varchar('category', { length: 50 }).notNull(), // policy, safety, legal, privacy
  region: varchar('region', { length: 50 }).notNull(), // korea, us, eu, china, international
  jurisdiction: varchar('jurisdiction', { length: 100 }), // specific jurisdiction (e.g., California, MIIT)
  status: varchar('status', { length: 30 }).notNull().default('active'), // active, proposed, draft, repealed
  effectiveDate: date('effective_date'),
  lastAmendedDate: date('last_amended_date'),
  summary: text('summary'), // AI-generated summary
  summaryKo: text('summary_ko'),
  lgImpact: varchar('lg_impact', { length: 20 }).default('medium'), // critical, high, medium, low, none
  lgImpactAnalysis: text('lg_impact_analysis'), // AI-generated LG impact analysis
  sourceUrl: varchar('source_url', { length: 1000 }),
  sourceName: varchar('source_name', { length: 255 }),
  originalText: text('original_text'), // Full text or key excerpts
  tags: jsonb('tags').$type<string[]>().default([]),
  metadata: jsonb('metadata').$type<Record<string, any>>().default({}),
  createdBy: varchar('created_by', { length: 100 }).default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  categoryIdx: index('regulations_category_idx').on(table.category),
  regionIdx: index('regulations_region_idx').on(table.region),
  statusIdx: index('regulations_status_idx').on(table.status),
  lgImpactIdx: index('regulations_lg_impact_idx').on(table.lgImpact),
  effectiveDateIdx: index('regulations_effective_date_idx').on(table.effectiveDate),
}));

// Regulatory Updates — 규제 변경 이력/피드
export const regulatoryUpdates = pgTable('regulatory_updates', {
  id: uuid('id').primaryKey().defaultRandom(),
  regulationId: uuid('regulation_id').references(() => regulations.id, { onDelete: 'set null' }),
  title: varchar('title', { length: 500 }).notNull(),
  titleKo: varchar('title_ko', { length: 500 }),
  updateType: varchar('update_type', { length: 30 }).notNull(), // new_regulation, amendment, enforcement, proposal, repeal, guidance
  category: varchar('category', { length: 50 }).notNull(),
  region: varchar('region', { length: 50 }).notNull(),
  summary: text('summary').notNull(),
  summaryKo: text('summary_ko'),
  lgImpact: varchar('lg_impact', { length: 20 }).default('medium'),
  lgActionRequired: text('lg_action_required'), // What LG needs to do
  sourceUrl: varchar('source_url', { length: 1000 }),
  sourceName: varchar('source_name', { length: 255 }),
  publishedAt: timestamp('published_at'),
  detectedAt: timestamp('detected_at').defaultNow().notNull(),
  isRead: boolean('is_read').default(false),
  detectedBy: varchar('detected_by', { length: 50 }).default('manual'), // manual, crawler, api
  metadata: jsonb('metadata').$type<Record<string, any>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  regulationIdx: index('regulatory_updates_regulation_idx').on(table.regulationId),
  categoryIdx: index('regulatory_updates_category_idx').on(table.category),
  regionIdx: index('regulatory_updates_region_idx').on(table.region),
  publishedAtIdx: index('regulatory_updates_published_at_idx').on(table.publishedAt),
  isReadIdx: index('regulatory_updates_is_read_idx').on(table.isRead),
}));

// Compliance Checklist — LG 체크리스트
export const complianceChecklist = pgTable('compliance_checklist', {
  id: uuid('id').primaryKey().defaultRandom(),
  regulationId: uuid('regulation_id').references(() => regulations.id, { onDelete: 'set null' }),
  category: varchar('category', { length: 50 }).notNull(),
  region: varchar('region', { length: 50 }).notNull(),
  title: varchar('title', { length: 500 }).notNull(),
  description: text('description'),
  priority: varchar('priority', { length: 20 }).notNull().default('medium'), // critical, high, medium, low
  status: varchar('status', { length: 30 }).notNull().default('not_started'), // not_started, in_progress, completed, blocked, na
  dueDate: date('due_date'),
  assignee: varchar('assignee', { length: 100 }),
  notes: text('notes'),
  evidence: jsonb('evidence').$type<{ url: string; description: string; uploadedAt: string }[]>().default([]),
  // 산업용 규제 비교 정보
  industrialRegComparison: text('industrial_reg_comparison'), // 기존 산업용 규제와의 차이점
  industrialRegWhyDifferent: text('industrial_reg_why_different'), // 왜 다른지
  industrialRegApproach: text('industrial_reg_approach'), // 어떻게 접근해야 하는지
  progressPct: integer('progress_pct').default(0), // 0-100 진행률
  sortOrder: integer('sort_order').default(0),
  parentId: uuid('parent_id'), // for sub-items
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  categoryIdx: index('compliance_checklist_category_idx').on(table.category),
  regionIdx: index('compliance_checklist_region_idx').on(table.region),
  statusIdx: index('compliance_checklist_status_idx').on(table.status),
  priorityIdx: index('compliance_checklist_priority_idx').on(table.priority),
}));

// Compliance Progress Logs — 체크리스트 항목별 진행 이력
export const complianceProgressLogs = pgTable('compliance_progress_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  checklistItemId: uuid('checklist_item_id').references(() => complianceChecklist.id, { onDelete: 'cascade' }).notNull(),
  content: text('content').notNull(), // 진행 내용
  progressPctBefore: integer('progress_pct_before'), // 변경 전 진행률
  progressPctAfter: integer('progress_pct_after'), // 변경 후 진행률
  statusBefore: varchar('status_before', { length: 30 }),
  statusAfter: varchar('status_after', { length: 30 }),
  author: varchar('author', { length: 100 }).default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  checklistItemIdx: index('compliance_progress_logs_checklist_item_idx').on(table.checklistItemId),
  createdAtIdx: index('compliance_progress_logs_created_at_idx').on(table.createdAt),
}));

// Regulatory Documents — 규제 문서 라이브러리 (PDF 등)
export const regulatoryDocuments = pgTable('regulatory_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  regulationId: uuid('regulation_id').references(() => regulations.id, { onDelete: 'set null' }),
  title: varchar('title', { length: 500 }).notNull(),
  description: text('description'),
  filename: varchar('filename', { length: 500 }).notNull(), // original filename
  storedFilename: varchar('stored_filename', { length: 500 }).notNull(), // uuid-based stored name
  mimeType: varchar('mime_type', { length: 100 }).notNull(),
  fileSize: integer('file_size').notNull(), // bytes
  pageCount: integer('page_count'), // for PDFs
  category: varchar('category', { length: 50 }), // policy, safety, legal, privacy
  region: varchar('region', { length: 50 }),
  tags: jsonb('tags').$type<string[]>().default([]),
  // Checklist item links — which checklist items reference this doc
  linkedChecklistItems: jsonb('linked_checklist_items').$type<{ checklistItemId: string; pages?: string; note?: string }[]>().default([]),
  uploadedBy: varchar('uploaded_by', { length: 100 }).default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  regulationIdx: index('regulatory_documents_regulation_idx').on(table.regulationId),
  categoryIdx: index('regulatory_documents_category_idx').on(table.category),
}));

// Regulatory Sources — 크롤링 대상 규제 소스
export const regulatorySources = pgTable('regulatory_sources', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  url: varchar('url', { length: 1000 }).notNull(),
  type: varchar('type', { length: 30 }).notNull(), // rss, api, webpage
  region: varchar('region', { length: 50 }).notNull(),
  category: varchar('category', { length: 50 }),
  schedule: varchar('schedule', { length: 50 }).default('daily'), // hourly, daily, weekly
  isActive: boolean('is_active').default(true),
  lastCrawledAt: timestamp('last_crawled_at'),
  lastStatus: varchar('last_status', { length: 30 }), // success, error, no_updates
  config: jsonb('config').$type<Record<string, any>>().default({}), // selectors, API keys, etc
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const regulationsRelations = relations(regulations, ({ many }) => ({
  updates: many(regulatoryUpdates),
  checklistItems: many(complianceChecklist),
  documents: many(regulatoryDocuments),
}));

export const regulatoryDocumentsRelations = relations(regulatoryDocuments, ({ one }) => ({
  regulation: one(regulations, { fields: [regulatoryDocuments.regulationId], references: [regulations.id] }),
}));

export const regulatoryUpdatesRelations = relations(regulatoryUpdates, ({ one }) => ({
  regulation: one(regulations, { fields: [regulatoryUpdates.regulationId], references: [regulations.id] }),
}));

export const complianceChecklistRelations = relations(complianceChecklist, ({ one, many }) => ({
  regulation: one(regulations, { fields: [complianceChecklist.regulationId], references: [regulations.id] }),
  progressLogs: many(complianceProgressLogs),
}));

export const complianceProgressLogsRelations = relations(complianceProgressLogs, ({ one }) => ({
  checklistItem: one(complianceChecklist, { fields: [complianceProgressLogs.checklistItemId], references: [complianceChecklist.id] }),
}));

// ============ CLOiD Exhibition Simulator Scenarios ============
// User-saved booth layouts + robot choreography. The full simulator state is
// stored as a single JSON blob — easier than normalizing each furniture/robot
// row, and the simulator already serializes its state shape internally.
export const cloidScenarios = pgTable('cloid_scenarios', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 200 }).notNull(),
  description: text('description'),
  category: varchar('category', { length: 50 }).default('user'), // 'preset' (built-in like LG_AI_HOME) | 'user'
  thumbnailUrl: varchar('thumbnail_url', { length: 500 }),
  data: jsonb('data').$type<{
    booth: { widthFt: number; depthFt: number };
    duration?: number;
    furniture: any[];
    robots: any[];
  }>().notNull(),
  createdBy: varchar('created_by', { length: 100 }).default('anonymous'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  categoryIdx: index('cloid_scenarios_category_idx').on(table.category),
  nameIdx: index('cloid_scenarios_name_idx').on(table.name),
}));

// ============================================
// LG 휴머노이드 스펙 (Task 2 — JSONB hybrid)
// ============================================
// 핵심 식별 필드는 컬럼, 8개 카테고리(basic/physical/locomotion/manipulation/
// perception/ai_compute/safety/commercial)는 JSONB로 그룹핑.
// EE 옵션(9-카테고리 보유 여부)은 별도 JSONB 컬럼.

// 8개 카테고리 JSONB 키 정의 (입력 폼이 이 구조를 source-of-truth로 씀)
export interface HumanoidBasicInfo {
  form_factor_detail?: string;
  cumulative_shipped?: number;
  major_customers?: string;
  target_price_usd_k?: number;
}
export interface HumanoidPhysical {
  height_mm?: number;
  weight_kg?: number;
  base_width_mm?: number;
  total_dof?: number;
  arm_dof_each?: number;
  hand_dof_each?: number;
  torso_dof?: number;
  leg_dof_each?: number | null;
  ip_rating?: string;
  temp_min_c?: number;
  temp_max_c?: number;
}
export interface HumanoidLocomotion {
  locomotion_type?: 'Wheel' | 'Biped' | 'Quadruped';
  max_speed_ms?: number;
  max_run_speed_ms?: number | null;
  turning_time_sec?: number;
  stair_climbing?: boolean;
  stair_height_max_cm?: number | null;
  slope_max_deg?: number;
  slippery_surface?: boolean;
  uneven_terrain?: boolean;
  battery_capacity_wh?: number;
  runtime_hr?: number;
  charging_time_hr?: number;
  auto_docking?: boolean;
  fall_recovery?: boolean | null;
}
export interface HumanoidManipulation {
  payload_single_kg?: number;
  payload_dual_kg?: number;
  arm_reach_mm?: number;
  reach_height_max_mm?: number;
  grip_force_n?: number;
  grip_precision_mm?: number;
  hand_type?: string;
  gripper_change?: 'auto' | 'manual' | 'none';
  force_torque_control?: boolean;
  bimanual_coordination?: boolean;
  tool_use?: 'full' | 'partial' | 'none';
}
export interface HumanoidPerception {
  rgb_camera_count?: number;
  depth_sensor_type?: 'ToF' | 'Structured Light' | 'Stereo' | 'Stereo + ToF' | 'None';
  lidar?: boolean;
  imu_axis?: number;
  ft_sensor_wrist?: boolean;
  ft_sensor_ankle?: boolean;
  palm_camera?: boolean;
  microphone_speaker?: boolean;
  pose_estimation_precision_mm?: number;
  slam_capable?: boolean;
  special_sensors?: string;
}
export interface HumanoidAiCompute {
  main_soc?: string;
  npu_tops?: number;
  memory_gb?: number;
  storage_gb?: number;
  vla_onboard?: 'onboard' | 'cloud' | 'hybrid' | 'none';
  online_learning?: boolean;
  cloud_connected?: boolean;
  voice_recognition?: boolean;
  multistep_autonomous?: boolean;
}
export interface HumanoidSafety {
  iso_10218?: '인증' | '진행 중' | '미인증' | '미해당';
  iso_13482?: '인증' | '진행 중' | '미인증' | '미해당';
  iso_ts_15066?: '인증' | '진행 중' | '미인증' | '미해당';
  ce_certified?: boolean;
  ul_certified?: boolean;
  kc_certified?: boolean;
  emergency_stop?: boolean;
  human_collab_mode?: 'PFL' | 'SSM' | 'Both' | 'None';
  cleanroom_class?: string;
  fall_safety?: 'High' | 'Mid' | 'Low' | 'None';
  noise_db?: number;
}
export interface HumanoidCommercial {
  current_price_usd_k?: number;
  target_price_usd_k?: number;
  production_phase?: '시제품' | 'Pilot' | '양산 중' | '조사 중' | '미정';
  cumulative_shipped?: number;
  major_customers?: string;
  remarks?: string;
}

// EE 옵션 9-카테고리 (작업 3 ee_categories.code와 키 일치 필수)
export type EeOptionLevel = 'full' | 'partial' | 'none';
export interface HumanoidEeOptions {
  dex_5f?: EeOptionLevel;
  dex_4f?: EeOptionLevel;
  dex_3f?: EeOptionLevel;
  jaw_2f?: EeOptionLevel;
  vac?: EeOptionLevel;
  hook?: EeOptionLevel;
  tool?: EeOptionLevel;
  soft?: EeOptionLevel;
  swap?: EeOptionLevel;
}

export const humanoidModels = pgTable(
  'humanoid_models',
  {
    id: serial('id').primaryKey(),
    modelName: varchar('model_name', { length: 100 }).notNull().unique(),
    codeName: varchar('code_name', { length: 100 }),
    formFactor: varchar('form_factor', { length: 50 }).notNull(),
    isPotential: boolean('is_potential').notNull().default(false),
    releasePhase: varchar('release_phase', { length: 50 }),
    releaseTargetDate: date('release_target_date'),
    basicInfo: jsonb('basic_info').$type<HumanoidBasicInfo>().notNull().default({}),
    physical: jsonb('physical').$type<HumanoidPhysical>().notNull().default({}),
    locomotion: jsonb('locomotion').$type<HumanoidLocomotion>().notNull().default({}),
    manipulation: jsonb('manipulation').$type<HumanoidManipulation>().notNull().default({}),
    perception: jsonb('perception').$type<HumanoidPerception>().notNull().default({}),
    aiCompute: jsonb('ai_compute').$type<HumanoidAiCompute>().notNull().default({}),
    safety: jsonb('safety').$type<HumanoidSafety>().notNull().default({}),
    commercial: jsonb('commercial').$type<HumanoidCommercial>().notNull().default({}),
    eeOptions: jsonb('ee_options').$type<HumanoidEeOptions>().notNull().default({}),
    customFields: jsonb('custom_fields').$type<Record<string, unknown>>().notNull().default({}),
    notes: text('notes'),
    createdBy: varchar('created_by', { length: 100 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    formFactorIdx: index('humanoid_models_form_factor_idx').on(table.formFactor),
    isPotentialIdx: index('humanoid_models_is_potential_idx').on(table.isPotential),
    releaseDateIdx: index('humanoid_models_release_date_idx').on(table.releaseTargetDate),
  })
);

// ============================================
// EE 카테고리 마스터 (Task 3) — 9-카테고리 정의
// humanoid_models.ee_options JSONB key는 이 테이블의 code와 일치.
// ============================================
export const eeCategories = pgTable('ee_categories', {
  code: varchar('code', { length: 20 }).primaryKey(),
  nameKo: varchar('name_ko', { length: 50 }).notNull(),
  description: text('description'),
  benchmarkExamples: text('benchmark_examples'),
  displayOrder: integer('display_order').notNull().unique(),
});

// ============================================
// 셀별 EE 요구사항 (Task 3)
// 진입 매트릭스 13 진입적합 셀 × 4 Lv = 52 row.
// task_idx / industry_idx / lv는 frontend v11-matrix.json과 일치.
// ============================================
export const cellEeRequirements = pgTable(
  'cell_ee_requirements',
  {
    id: serial('id').primaryKey(),
    taskIdx: integer('task_idx').notNull(),
    industryIdx: integer('industry_idx').notNull(),
    lv: integer('lv').notNull(),
    tier1Codes: text('tier1_codes').array().notNull().default(sql`'{}'::text[]`),
    tier2Codes: text('tier2_codes').array().notNull().default(sql`'{}'::text[]`),
    tier3Codes: text('tier3_codes').array().notNull().default(sql`'{}'::text[]`),
    rationale: text('rationale'),
    benchmarkEe: text('benchmark_ee'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    cellLookup: uniqueIndex('cell_ee_req_cell_lookup_idx').on(table.taskIdx, table.industryIdx, table.lv),
  })
);

// ============================================
// 리포트 다운로드 이력 (Task 3)
// ============================================
export const reportDownloads = pgTable(
  'report_downloads',
  {
    id: serial('id').primaryKey(),
    reportType: varchar('report_type', { length: 50 }).notNull(),
    humanoidModelsSnapshot: jsonb('humanoid_models_snapshot').$type<Record<string, unknown>>(),
    userId: varchar('user_id', { length: 100 }),
    filename: varchar('filename', { length: 200 }).notNull(),
    fileSizeBytes: integer('file_size_bytes'),
    buildTimeMs: integer('build_time_ms'),
    downloadedAt: timestamp('downloaded_at').defaultNow().notNull(),
  },
  (table) => ({
    reportTypeIdx: index('report_downloads_report_type_idx').on(table.reportType),
    downloadedAtIdx: index('report_downloads_downloaded_at_idx').on(table.downloadedAt),
  })
);

// ============================================
// CLOiD W/B 커버리지 — sub-cell 현장 확인 / PoC / 배포 진행 이벤트 로그
//
// CELLS_V13 (frontend) 의 sub-cell taxonomy 는 stable definition 으로 코드에 두고,
// 방문/PoC/배포 같은 mutable 한 진행 이벤트만 DB 에 누적한다.
// subcellKey = `${cell.id}-lv${lv}` (e.g. 'tote-electronics-lv2').
// 현재 sub-cell status 는 (subcellKey 별) 가장 최근 event 의 status 로 derive.
// ============================================
export const coverageFieldEvents = pgTable(
  'coverage_field_events',
  {
    id: serial('id').primaryKey(),
    subcellKey: varchar('subcell_key', { length: 120 }).notNull(),
    cellId: varchar('cell_id', { length: 100 }).notNull(),
    lv: integer('lv').notNull(),
    eventDate: date('event_date').notNull(),
    // visit | poc-planned | poc-active | poc-milestone | deployed | note
    kind: varchar('kind', { length: 32 }).notNull(),
    // observed | poc-planned | poc-active | deployed (event 이후의 sub-cell status)
    status: varchar('status', { length: 32 }).notNull(),
    site: varchar('site', { length: 200 }),
    source: varchar('source', { length: 300 }),
    note: text('note'),
    nextStep: text('next_step'),
    priorityRank: integer('priority_rank'), // ★1~4 (LG·BCG 우선순위)
    createdBy: varchar('created_by', { length: 100 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    subcellIdx: index('coverage_field_events_subcell_idx').on(table.subcellKey),
    cellIdx: index('coverage_field_events_cell_idx').on(table.cellId),
    eventDateIdx: index('coverage_field_events_date_idx').on(table.eventDate),
  })
);

// ════════════════════════════════════════════════════════════════
// ARGOS Projects — 프로젝트·일정 통합 관리 모듈 (spec v2.1)
// 테이블 프리픽스 pm_. user 참조는 ARGOS users.id (uuid).
// ════════════════════════════════════════════════════════════════

export const pmProjects = pgTable('pm_projects', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  code: varchar('code', { length: 30 }),
  description: text('description'),
  status: varchar('status', { length: 12 }).default('active').notNull(), // active | archived
  color: varchar('color', { length: 7 }),
  ownerUserId: uuid('owner_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const pmMemberships = pgTable(
  'pm_memberships',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => pmProjects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    role: varchar('role', { length: 10 }).notNull(), // owner | editor | viewer
  },
  (table) => ({
    projUserIdx: uniqueIndex('pm_memberships_proj_user_idx').on(table.projectId, table.userId),
  })
);

export const pmBoards = pgTable('pm_boards', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .notNull()
    .references(() => pmProjects.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 120 }).notNull(),
  description: text('description'),
  reportCycle: varchar('report_cycle', { length: 12 }).default('none'), // weekly|monthly|quarterly|none
  orderIndex: integer('order_index').default(0).notNull(),
});

export const pmGroups = pgTable('pm_groups', {
  id: serial('id').primaryKey(),
  boardId: integer('board_id')
    .notNull()
    .references(() => pmBoards.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 80 }).notNull(),
  color: varchar('color', { length: 7 }),
  orderIndex: integer('order_index').default(0).notNull(),
  collapsed: boolean('collapsed').default(false).notNull(),
});

export const pmColumns = pgTable('pm_columns', {
  id: serial('id').primaryKey(),
  boardId: integer('board_id')
    .notNull()
    .references(() => pmBoards.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 80 }).notNull(),
  type: varchar('type', { length: 20 }).notNull(), // 5장 컬럼 타입 카탈로그
  settings: jsonb('settings').$type<Record<string, unknown>>().default({}),
  orderIndex: integer('order_index').default(0).notNull(),
  width: integer('width').default(160).notNull(),
});

export const pmItems = pgTable(
  'pm_items',
  {
    id: serial('id').primaryKey(),
    boardId: integer('board_id')
      .notNull()
      .references(() => pmBoards.id, { onDelete: 'cascade' }),
    groupId: integer('group_id')
      .notNull()
      .references(() => pmGroups.id, { onDelete: 'cascade' }),
    parentItemId: integer('parent_item_id'),
    name: varchar('name', { length: 300 }).notNull(),
    orderIndex: integer('order_index').default(0).notNull(),
    lane: integer('lane'),
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    boardIdx: index('pm_items_board_idx').on(table.boardId),
    groupIdx: index('pm_items_group_idx').on(table.groupId),
    parentIdx: index('pm_items_parent_idx').on(table.parentItemId),
  })
);

export const pmCells = pgTable(
  'pm_cells',
  {
    itemId: integer('item_id')
      .notNull()
      .references(() => pmItems.id, { onDelete: 'cascade' }),
    columnId: integer('column_id')
      .notNull()
      .references(() => pmColumns.id, { onDelete: 'cascade' }),
    value: jsonb('value').$type<Record<string, unknown>>().default({}),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    pk: uniqueIndex('pm_cells_pk').on(table.itemId, table.columnId),
  })
);

export const pmUpdates = pgTable('pm_updates', {
  id: serial('id').primaryKey(),
  itemId: integer('item_id')
    .notNull()
    .references(() => pmItems.id, { onDelete: 'cascade' }),
  userId: uuid('user_id'),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 작업 간 의존관계 (FS/SS/FF/SF + lag) — Gantt 의존선 (REQ-15)
export const pmDependencies = pgTable(
  'pm_dependencies',
  {
    id: serial('id').primaryKey(),
    boardId: integer('board_id')
      .notNull()
      .references(() => pmBoards.id, { onDelete: 'cascade' }),
    predecessorItemId: integer('predecessor_item_id')
      .notNull()
      .references(() => pmItems.id, { onDelete: 'cascade' }),
    successorItemId: integer('successor_item_id')
      .notNull()
      .references(() => pmItems.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 2 }).default('FS').notNull(), // FS|SS|FF|SF
    lagDays: integer('lag_days').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    boardIdx: index('pm_deps_board_idx').on(table.boardId),
    uniq: uniqueIndex('pm_deps_uniq').on(table.predecessorItemId, table.successorItemId),
  })
);

export const pmViews = pgTable('pm_views', {
  id: serial('id').primaryKey(),
  boardId: integer('board_id')
    .notNull()
    .references(() => pmBoards.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 80 }).notNull(),
  type: varchar('type', { length: 12 }).notNull(), // table|timeline|kanban|calendar
  config: jsonb('config').$type<Record<string, unknown>>().default({}),
  isDefault: boolean('is_default').default(false).notNull(),
  scope: varchar('scope', { length: 10 }).default('shared').notNull(), // shared|personal
  ownerUserId: uuid('owner_user_id'),
});

export const pmActivityLog = pgTable(
  'pm_activity_log',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id'),
    boardId: integer('board_id'),
    itemId: integer('item_id'),
    userId: uuid('user_id'),
    action: varchar('action', { length: 40 }).notNull(),
    entityType: varchar('entity_type', { length: 20 }).notNull(),
    diff: jsonb('diff').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    projIdx: index('pm_activity_log_proj_idx').on(table.projectId),
    boardIdx: index('pm_activity_log_board_idx').on(table.boardId),
  })
);

// pm_templates — 프로젝트 템플릿 (Phase 2 REQ-18). payload 는 보드/그룹/컬럼 구조 JSON.
export const pmTemplates = pgTable('pm_templates', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  description: text('description'),
  category: varchar('category', { length: 50 }),
  payload: jsonb('payload').$type<Record<string, unknown>>().default({}),
  isSystem: boolean('is_system').default(false).notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// pm_automations — Phase 3 REQ-21 자동화 MVP.
// trigger: { type: 'cell_changed_to', columnId, labelId } | { type: 'cell_set', columnId }
// actions: [{ type: 'set_cell', columnId, value: {...} }]
export const pmAutomations = pgTable('pm_automations', {
  id: serial('id').primaryKey(),
  boardId: integer('board_id')
    .notNull()
    .references(() => pmBoards.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 120 }).notNull(),
  trigger: jsonb('trigger').$type<Record<string, unknown>>().default({}),
  actions: jsonb('actions').$type<Array<Record<string, unknown>>>().default([]),
  enabled: boolean('enabled').default(true).notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// pm_snapshots — 보고 스냅샷 (§10.3). payload 는 그 시점 보드 데이터 전체 JSON.
export const pmSnapshots = pgTable('pm_snapshots', {
  id: serial('id').primaryKey(),
  boardId: integer('board_id')
    .notNull()
    .references(() => pmBoards.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 120 }),
  takenAt: timestamp('taken_at').defaultNow().notNull(),
  takenBy: uuid('taken_by'),
  payload: jsonb('payload').$type<Record<string, unknown>>().default({}),
});

// ════════════════════════════════════════════════════════════════
// ARGOS Issue Tracking Module — spec docs/issues/SPEC.md
// 테이블 프리픽스 issue_. user 참조는 ARGOS users.id (uuid).
// ════════════════════════════════════════════════════════════════

export interface AiSuggestedAction {
  step: string;
  rationale: string;
  estimatedEffortHours: number | null;
  requiresCompetitorData: boolean;
}

// 3.1.1 Tickets
export const issueTickets = pgTable(
  'issue_tickets',
  {
    id:          uuid('id').primaryKey().defaultRandom(),
    code:        varchar('code', { length: 16 }).notNull().unique(), // ARG-001
    title:       varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    priority:    varchar('priority', { length: 1 }).notNull(), // H|M|L
    status:      varchar('status', { length: 16 }).notNull().default('draft'),
    type:        varchar('type', { length: 16 }).notNull().default('task'), // task|research|response|epic
    parentTicketId: uuid('parent_ticket_id'),
    reporterId:  uuid('reporter_id').notNull(),
    ownerId:     uuid('owner_id'),
    linkedCompetitorIds:  jsonb('linked_competitor_ids').$type<string[]>().default([]),
    linkedStrategyDocIds: jsonb('linked_strategy_doc_ids').$type<string[]>().default([]),
    linkedKeywordIds:     jsonb('linked_keyword_ids').$type<number[]>().default([]),
    aiSummary:            text('ai_summary'),
    aiSuggestedActions:   jsonb('ai_suggested_actions').$type<AiSuggestedAction[]>(),
    aiEnrichedAt:         timestamp('ai_enriched_at'),
    dueAt:     timestamp('due_at'),
    closedAt:  timestamp('closed_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    reporterIdx: index('issue_tickets_reporter_idx').on(t.reporterId),
    ownerIdx:    index('issue_tickets_owner_idx').on(t.ownerId),
    statusIdx:   index('issue_tickets_status_idx').on(t.status),
    priorityIdx: index('issue_tickets_priority_idx').on(t.priority),
    typeIdx:     index('issue_tickets_type_idx').on(t.type),
    parentIdx:   index('issue_tickets_parent_idx').on(t.parentTicketId),
    createdIdx:  index('issue_tickets_created_idx').on(t.createdAt),
  }),
);

// 3.1.2 Comments
export const issueComments = pgTable(
  'issue_comments',
  {
    id:               uuid('id').primaryKey().defaultRandom(),
    ticketId:         uuid('ticket_id').notNull().references(() => issueTickets.id, { onDelete: 'cascade' }),
    authorId:         uuid('author_id').notNull(),
    body:             text('body').notNull(),
    mentionedUserIds: jsonb('mentioned_user_ids').$type<string[]>().default([]),
    isAiGenerated:    boolean('is_ai_generated').notNull().default(false),
    createdAt:        timestamp('created_at').notNull().defaultNow(),
    editedAt:         timestamp('edited_at'),
  },
  (t) => ({ ticketIdx: index('issue_comments_ticket_idx').on(t.ticketId, t.createdAt) }),
);

// 3.1.3 Activity log
export const issueActivity = pgTable(
  'issue_activity',
  {
    id:         uuid('id').primaryKey().defaultRandom(),
    ticketId:   uuid('ticket_id').notNull().references(() => issueTickets.id, { onDelete: 'cascade' }),
    actorId:    uuid('actor_id'), // null = system
    actionType: varchar('action_type', { length: 32 }).notNull(),
    payload:    jsonb('payload').notNull().default({}),
    at:         timestamp('at').notNull().defaultNow(),
  },
  (t) => ({ ticketIdx: index('issue_activity_ticket_idx').on(t.ticketId, t.at) }),
);

// 3.1.4 Attachments
export const issueAttachments = pgTable('issue_attachments', {
  id:         uuid('id').primaryKey().defaultRandom(),
  ticketId:   uuid('ticket_id').references(() => issueTickets.id, { onDelete: 'cascade' }),
  commentId:  uuid('comment_id').references(() => issueComments.id, { onDelete: 'cascade' }),
  fileUrl:    text('file_url').notNull(),
  fileName:   varchar('file_name', { length: 255 }).notNull(),
  mimeType:   varchar('mime_type', { length: 128 }).notNull(),
  fileSize:   integer('file_size').notNull(),
  uploadedBy: uuid('uploaded_by').notNull(),
  at:         timestamp('at').notNull().defaultNow(),
});

// 3.1.5 Notifications (in-app)
export const issueNotifications = pgTable(
  'issue_notifications',
  {
    id:          uuid('id').primaryKey().defaultRandom(),
    recipientId: uuid('recipient_id').notNull(),
    ticketId:    uuid('ticket_id').references(() => issueTickets.id, { onDelete: 'cascade' }),
    type:        varchar('type', { length: 32 }).notNull(), // assigned|mentioned|status_changed|overdue|comment
    payload:     jsonb('payload').notNull().default({}),
    readAt:      timestamp('read_at'),
    createdAt:   timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    recipIdx: index('issue_notif_recipient_idx').on(t.recipientId, t.createdAt),
  }),
);

// 3.1.6 Ticket links (blocks / duplicates / relates_to)
export const issueTicketLinks = pgTable(
  'issue_ticket_links',
  {
    id:           uuid('id').primaryKey().defaultRandom(),
    fromTicketId: uuid('from_ticket_id').notNull().references(() => issueTickets.id, { onDelete: 'cascade' }),
    toTicketId:   uuid('to_ticket_id').notNull().references(() => issueTickets.id, { onDelete: 'cascade' }),
    relation:     varchar('relation', { length: 16 }).notNull(), // blocks|duplicates|relates_to
    createdBy:    uuid('created_by').notNull(),
    createdAt:    timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    uniqLink: uniqueIndex('issue_ticket_links_uniq').on(t.fromTicketId, t.toTicketId, t.relation),
    fromIdx:  index('issue_ticket_links_from_idx').on(t.fromTicketId),
    toIdx:    index('issue_ticket_links_to_idx').on(t.toTicketId),
  }),
);

// 3.1.7 AI call log (cost circuit breaker)
export const issueAiCallLog = pgTable(
  'issue_ai_call_log',
  {
    id:           uuid('id').primaryKey().defaultRandom(),
    callerUserId: uuid('caller_user_id'),
    endpoint:     varchar('endpoint', { length: 64 }).notNull(), // 'ask'|'enrich'|'search'
    model:        varchar('model', { length: 64 }).notNull(),
    inputTokens:  integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    success:      boolean('success').notNull().default(true),
    error:        text('error'),
    at:           timestamp('at').notNull().defaultNow(),
  },
  (t) => ({ dayIdx: index('issue_ai_call_log_day_idx').on(t.at) }),
);

// 3.1.8 Ask 질의 이력 — 사용자별 자연어 질의 기록
export const issueAskHistory = pgTable(
  'issue_ask_history',
  {
    id:                    uuid('id').primaryKey().defaultRandom(),
    userId:                uuid('user_id').notNull(),
    query:                 text('query').notNull(),
    intent:                varchar('intent', { length: 16 }), // lookup|task|ambiguous
    confidence:            integer('confidence'), // 0~100
    hitCount:              integer('hit_count').notNull().default(0),
    autoCreatedTicketCode: varchar('auto_created_ticket_code', { length: 16 }),
    at:                    timestamp('at').notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index('issue_ask_history_user_idx').on(t.userId, t.at),
  }),
);

// 데이터 마이그레이션/작업 완료 마커 — 키 규약: `actuator-update:<sha12>`, `pipeline:last`, `arxiv-backfill:actuator:12m`
// 정식 생성 경로는 런타임 dataMigrationService.ensureTable() (CREATE TABLE IF NOT EXISTS). drizzle/0027 은 수동 migrate 호환용.
export const dataMigrations = pgTable('data_migrations', {
  key:       varchar('key', { length: 200 }).primaryKey(),
  appliedAt: timestamp('applied_at').defaultNow().notNull(),
  summary:   jsonb('summary').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
});

// ─────────────────────────────────────────────────────────────────────────────
// 액추에이터 조달 태세 · 수요 사례 · 공급사 타깃 시장
// 정식 생성 경로는 런타임 ensureActuatorSourcingTables() (src/db/actuator-sourcing.ddl.ts, CREATE TABLE IF NOT EXISTS).
// drizzle/0028 은 수동 migrate 호환용 (동일 DDL).
// ─────────────────────────────────────────────────────────────────────────────

export interface ActuatorSourcingEvidenceJson {
  claim: string;
  source: string | null;
  url: string | null;
  grade: string | null;
  date: string | null;
}

export interface ActuatorSourcingVendorJson {
  vendor: string;
  role: string | null;
  grade: string | null;
  url: string | null;
  /** module = 통합 관절·모듈 단위 공급, component = 모터·감속기 등 부품 단위 공급 */
  level: 'module' | 'component';
}

export interface ActuatorAdoptionSourceJson {
  url: string;
  title: string | null;
  date: string | null;
}

// 로봇당 1행 조달 태세 (sourcing: in_house_confirmed|in_house_presumed|external|mixed|unknown)
export const actuatorSourcing = pgTable('actuator_sourcing', {
  robotId:         uuid('robot_id').primaryKey().references(() => humanoidRobots.id, { onDelete: 'cascade' }),
  sourcing:        varchar('sourcing', { length: 24 }).notNull(),
  sellsExternally: boolean('sells_externally'),
  evidenceGrade:   varchar('evidence_grade', { length: 8 }),
  evidence:        jsonb('evidence').$type<ActuatorSourcingEvidenceJson[]>().notNull().default(sql`'[]'::jsonb`),
  externalVendors: jsonb('external_vendors').$type<ActuatorSourcingVendorJson[]>().notNull().default(sql`'[]'::jsonb`),
  noteKo:          text('note_ko'),
  updatedAt:       timestamp('updated_at').defaultNow().notNull(),
});

// 외부 액추에이터 공개 채택 사례 (humanoid_robots 와 무관: 사족·외골격·로봇 암 포함)
export const actuatorAdoptions = pgTable('actuator_adoptions', {
  id:             uuid('id').primaryKey().defaultRandom(),
  caseKey:        varchar('case_key', { length: 400 }).notNull().unique(),
  robotName:      varchar('robot_name', { length: 255 }).notNull(),
  company:        varchar('company', { length: 255 }).notNull(),
  country:        varchar('country', { length: 100 }),
  segment:        varchar('segment', { length: 32 }).notNull(),
  level:          varchar('level', { length: 16 }).notNull().default('module'),
  robotClass:     varchar('robot_class', { length: 100 }),
  actuatorVendor: varchar('actuator_vendor', { length: 255 }).notNull(),
  actuatorModel:  varchar('actuator_model', { length: 255 }),
  usageText:      text('usage_text'),
  evidenceGrade:  varchar('evidence_grade', { length: 8 }),
  sources:        jsonb('sources').$type<ActuatorAdoptionSourceJson[]>().notNull().default(sql`'[]'::jsonb`),
  noteKo:         text('note_ko'),
  adoptedYear:    integer('adopted_year'),
  updatedAt:      timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  vendorIdx: index('actuator_adoptions_vendor_idx').on(table.actuatorVendor),
}));

// 공급사 공개 타깃 시장 (vendor_key = vendorKey(vendor))
export const actuatorVendorMarkets = pgTable('actuator_vendor_markets', {
  vendorKey:       varchar('vendor_key', { length: 200 }).primaryKey(),
  vendor:          varchar('vendor', { length: 255 }).notNull(),
  targetMarketsKo: jsonb('target_markets_ko').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  segments:        jsonb('segments').$type<string[] | null>(),
  grade:           varchar('grade', { length: 8 }),
  url:             text('url'),
  updatedAt:       timestamp('updated_at').defaultNow().notNull(),
});

// ─────────────────────────────────────────────────────────────────────────────
// 주간 브리프 (주당 1행, week_start = KST 월요일)
// 정식 생성 경로는 런타임 ensureWeeklyBriefTables() (src/db/weekly-brief.ddl.ts, CREATE TABLE IF NOT EXISTS).
// drizzle/0029 는 수동 migrate 호환용 (동일 DDL). week_start 는 끝까지 문자열(string 모드)로 다룬다.
// ─────────────────────────────────────────────────────────────────────────────
export const weeklyBriefs = pgTable('weekly_briefs', {
  weekStart:    date('week_start', { mode: 'string' }).primaryKey(),
  periodStart:  timestamp('period_start', { withTimezone: true }).notNull(),
  periodEnd:    timestamp('period_end', { withTimezone: true }).notNull(),
  generatedAt:  timestamp('generated_at', { withTimezone: true }).defaultNow().notNull(),
  status:       varchar('status', { length: 10 }).notNull(), // ok | partial | failed
  payload:      jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  stats:        jsonb('stats').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  model:        varchar('model', { length: 100 }),
  inputTokens:  integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  costUsd:      decimal('cost_usd', { precision: 10, scale: 6 }).notNull().default('0'),
  error:        text('error'),
});

// ─────────────────────────────────────────────────────────────────────────────
// 주간 브리프 v3 발행 전 초안·편집본 (주당 1행). 정식 생성 경로는 런타임 ensureWeeklyBriefTables(),
// drizzle/0031 은 수동 migrate 호환용 (동일 DDL). ARGOS_I 전체 DB 덤프에서 제외된다.
// ─────────────────────────────────────────────────────────────────────────────
export const weeklyBriefDrafts = pgTable('weekly_brief_drafts', {
  weekStart:    date('week_start', { mode: 'string' }).primaryKey(),
  periodStart:  timestamp('period_start', { withTimezone: true }).notNull(),
  periodEnd:    timestamp('period_end', { withTimezone: true }).notNull(),
  generatedAt:  timestamp('generated_at', { withTimezone: true }).notNull(),
  status:       varchar('status', { length: 10 }).notNull(), // ok | partial
  aiPayload:    jsonb('ai_payload').$type<Record<string, unknown>>().notNull(),
  edits:        jsonb('edits').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
  editRev:      integer('edit_rev').notNull().default(0),
  editedBy:     varchar('edited_by', { length: 100 }),
  editedAt:     timestamp('edited_at', { withTimezone: true }),
  history:      jsonb('history').$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
  publishState: varchar('publish_state', { length: 10 }).notNull().default('draft'), // draft | published
  publishedAt:  timestamp('published_at', { withTimezone: true }),
  publishedBy:  varchar('published_by', { length: 100 }),
  publishedRev: integer('published_rev'),
  stats:        jsonb('stats').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  model:        varchar('model', { length: 100 }),
  inputTokens:  integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  costUsd:      decimal('cost_usd', { precision: 10, scale: 6 }).notNull().default('0'),
  error:        text('error'),
  createdAt:    timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ─────────────────────────────────────────────────────────────────────────────
// 수요 분석 문장 (AI 가 쓴 기술 제안 문장과 해석의 초안·편집본·발행본)
// 정식 생성 경로는 런타임 ensureDemandAnalysisTables() (src/db/demand-analysis.ddl.ts, CREATE TABLE IF NOT EXISTS).
// drizzle/0034 는 수동 migrate 호환용 (동일 DDL). 기간(months)당 활성 초안 1개, 발행본 1개(부분 유니크 인덱스).
// 미발행 초안과 편집자 식별자가 있어 ARGOS_I 전체 DB 덤프에서 제외된다.
// ─────────────────────────────────────────────────────────────────────────────
export const robotDemandAnalyses = pgTable('robot_demand_analyses', {
  id:               uuid('id').primaryKey().defaultRandom(),
  months:           smallint('months').notNull(), // 6 | 12 | 24
  rulesVersion:     varchar('rules_version', { length: 20 }).notNull(),
  factsHash:        char('facts_hash', { length: 64 }).notNull(),
  generatedAt:      timestamp('generated_at', { withTimezone: true }).notNull(),
  status:           varchar('status', { length: 10 }).notNull(), // ok | partial | failed
  facts:            jsonb('facts').$type<Record<string, unknown>>().notNull(),
  aiPayload:        jsonb('ai_payload').$type<Record<string, unknown>>().notNull(),
  edits:            jsonb('edits').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
  editRev:          integer('edit_rev').notNull().default(0),
  editedBy:         varchar('edited_by', { length: 100 }),
  editedAt:         timestamp('edited_at', { withTimezone: true }),
  history:          jsonb('history').$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
  publishState:     varchar('publish_state', { length: 10 }).notNull().default('draft'), // draft | published | retired
  publishedAt:      timestamp('published_at', { withTimezone: true }),
  publishedBy:      varchar('published_by', { length: 100 }),
  publishedRev:     integer('published_rev'),
  publishedPayload: jsonb('published_payload').$type<Record<string, unknown>>(),
  stats:            jsonb('stats').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  model:            varchar('model', { length: 100 }),
  inputTokens:      integer('input_tokens').notNull().default(0),
  outputTokens:     integer('output_tokens').notNull().default(0),
  costUsd:          decimal('cost_usd', { precision: 10, scale: 6 }).notNull().default('0'),
  error:            text('error'),
  createdAt:        timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  monthsGeneratedIdx: index('robot_demand_analyses_months_generated_idx').on(table.months, table.generatedAt),
  onePublishedIdx:    uniqueIndex('robot_demand_analyses_one_published_idx').on(table.months).where(sql`publish_state = 'published'`),
  oneDraftIdx:        uniqueIndex('robot_demand_analyses_one_draft_idx').on(table.months).where(sql`publish_state = 'draft'`),
}));

// ─────────────────────────────────────────────────────────────────────────────
// ARGOS_I 일일 스냅샷 내보내기 (번들 메타 날짜당 1행 + 파일 본문 BYTEA)
// 정식 생성 경로는 런타임 ensureArgosIExportTables() (src/db/argos-i-export.ddl.ts, CREATE TABLE IF NOT EXISTS).
// drizzle/0030 은 수동 migrate 호환용 (동일 DDL). export_date 는 끝까지 문자열(string 모드)로 다룬다.
// drizzle-orm 0.29 에는 bytea 내장 타입이 없어 customType 으로 정의한다 (Buffer <-> bytea).
// ─────────────────────────────────────────────────────────────────────────────
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
  toDriver(value: Buffer): Buffer {
    return value;
  },
  fromDriver(value: Buffer): Buffer {
    return Buffer.isBuffer(value) ? value : Buffer.from(value);
  },
});

export const argosIExports = pgTable('argos_i_exports', {
  exportDate:    date('export_date', { mode: 'string' }).primaryKey(),
  status:        varchar('status', { length: 10 }).notNull(), // ok | partial
  schemaVersion: integer('schema_version').notNull(),
  generatedAt:   timestamp('generated_at', { withTimezone: true }).notNull(),
  asOf:          timestamp('as_of', { withTimezone: true }).notNull(),
  reason:        varchar('reason', { length: 16 }).notNull(), // cron | startup | manual | weekly-brief
  fileCount:     integer('file_count').notNull(),
  totalBytes:    bigint('total_bytes', { mode: 'number' }).notNull(),
  bundleSha256:  varchar('bundle_sha256', { length: 64 }).notNull(),
  durationMs:    integer('duration_ms').notNull(),
  warnings:      jsonb('warnings').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
});

export const argosIExportFiles = pgTable('argos_i_export_files', {
  exportDate:  date('export_date', { mode: 'string' }).notNull().references(() => argosIExports.exportDate, { onDelete: 'cascade' }),
  path:        varchar('path', { length: 100 }).notNull(),
  area:        varchar('area', { length: 40 }),
  format:      varchar('format', { length: 8 }).notNull(), // md | json
  content:     bytea('content').notNull(),
  sha256:      varchar('sha256', { length: 64 }).notNull(),
  byteSize:    integer('byte_size').notNull(),
  recordCount: integer('record_count'),
}, (table) => ({
  pk: primaryKey({ columns: [table.exportDate, table.path] }),
}));

// ─────────────────────────────────────────────────────────────────────────────
// 폼팩터별 수요 사례 (공개 자료 한 건 이상에 근거한 도입 계획·실증·현장 배치·수주·양산·중단 기록)
// 정식 생성 경로는 런타임 ensureDemandSignalTables() (src/db/demand-signals.ddl.ts, CREATE TABLE IF NOT EXISTS).
// drizzle/0033 은 수동 migrate 호환용 (동일 DDL). event_date 는 끝까지 문자열(string 모드)로 다룬다.
// 조회 API·집계·내보내기는 review_state 가 auto_accepted 또는 approved 인 행만 쓴다.
// ─────────────────────────────────────────────────────────────────────────────
export interface DemandSignalExtraSourceJson {
  url: string;
  title: string;
  publishedAt: string | null;
  articleId: string | null;
}

export const robotDemandSignals = pgTable('robot_demand_signals', {
  id:                uuid('id').primaryKey().defaultRandom(),
  signalType:        varchar('signal_type', { length: 30 }).notNull(),
  formFactor:        varchar('form_factor', { length: 30 }).notNull(),
  formFactorBasis:   varchar('form_factor_basis', { length: 20 }).notNull(), // catalog | ai | manual
  robotId:           uuid('robot_id').references(() => humanoidRobots.id, { onDelete: 'set null' }),
  robotName:         varchar('robot_name', { length: 255 }),
  vendorCompanyId:   uuid('vendor_company_id').references(() => companies.id, { onDelete: 'set null' }),
  vendorName:        varchar('vendor_name', { length: 255 }),
  customerName:      varchar('customer_name', { length: 255 }),
  industry:          varchar('industry', { length: 30 }).notNull().default('other'),
  task:              varchar('task', { length: 40 }).notNull().default('other'),
  region:            varchar('region', { length: 20 }).notNull().default('unknown'),
  units:             integer('units'),
  unitsKind:         varchar('units_kind', { length: 20 }),
  eventDate:         date('event_date', { mode: 'string' }).notNull(),
  eventDateBasis:    varchar('event_date_basis', { length: 20 }).notNull(), // stated | published
  summaryKo:         varchar('summary_ko', { length: 300 }).notNull(),
  evidenceGrade:     varchar('evidence_grade', { length: 1 }).notNull(), // A | B | C
  sourceArticleId:   uuid('source_article_id').references(() => articles.id, { onDelete: 'set null' }),
  sourceUrl:         varchar('source_url', { length: 1000 }).notNull(),
  sourceTitle:       varchar('source_title', { length: 500 }).notNull(),
  sourcePublishedAt: timestamp('source_published_at'),
  extraSources:      jsonb('extra_sources').$type<DemandSignalExtraSourceJson[]>().notNull().default(sql`'[]'::jsonb`),
  reviewState:       varchar('review_state', { length: 20 }).notNull(), // auto_accepted | pending | approved | rejected
  reviewReasons:     jsonb('review_reasons').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  reviewedBy:        varchar('reviewed_by', { length: 255 }),
  reviewedAt:        timestamp('reviewed_at'),
  origin:            varchar('origin', { length: 20 }).notNull(), // ai | manual | application_case
  dedupeKey:         varchar('dedupe_key', { length: 300 }).notNull().unique(),
  createdAt:         timestamp('created_at').defaultNow().notNull(),
  updatedAt:         timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  reviewStateIdx:    index('robot_demand_signals_review_state_idx').on(table.reviewState),
  formFactorDateIdx: index('robot_demand_signals_form_factor_date_idx').on(table.formFactor, table.eventDate),
  industryIdx:       index('robot_demand_signals_industry_idx').on(table.industry),
  signalTypeIdx:     index('robot_demand_signals_signal_type_idx').on(table.signalType),
  sourceArticleIdx:  index('robot_demand_signals_source_article_idx').on(table.sourceArticleId),
}));
