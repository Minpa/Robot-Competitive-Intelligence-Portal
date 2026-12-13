import { FastifyInstance } from 'fastify';
import { companyRoutes } from './companies.js';
import { productRoutes } from './products.js';
import { articleRoutes } from './articles.js';
import { keywordsRoutes } from './keywords.js';
import { searchRoutes } from './search.js';
import { dashboardRoutes } from './dashboard.js';
import { exportRoutes } from './export.js';
import { adminRoutes } from './admin.js';
import { authRoutes } from './auth.js';
import { analyzeRoutes } from './analyze.js';
import { humanoidRobotRoutes } from './humanoid-robots.js';
import { workforceRoutes } from './workforce.js';
import { componentRoutes } from './components.js';
import { applicationCaseRoutes } from './application-cases.js';
import { articleAnalyzerRoutes } from './article-analyzer.js';
import { analysisRoutes } from './analysis.js';
import { aggregationRoutes } from './aggregation.js';
import { insightsRoutes } from './insights.js';
import { reviewRoutes } from './review.js';
import { executiveRoutes } from './executive.js';
import { entityAliasRoutes } from './entity-aliases.js';
import { humanoidTrendRoutes } from './humanoid-trend.js';
import { visionCostRoutes } from './vision-cost.js';
import { scoringPipelineRoutes } from './scoring-pipeline.js';
import { warRoomRoutes } from './war-room.js';
import { seedScoresRoutes } from './seed-scores.js';
import { ciUpdateRoutes } from './ci-update.js';
import { complianceRoutes } from './compliance.js';
import { regulatoryDocumentRoutes } from './regulatory-documents.js';
import { videoSyncRoutes } from './video-sync.js';
import { designerRoutes } from './designer/index.js';
import { cloidSimulatorRoutes } from './cloid-simulator.js';
import { eventRoutes } from './events.js';
import { humanoidSpecRoutes } from './humanoid-specs.js';
import { coverageFieldRoutes } from './coverage-field.js';
import { pmRoutes } from './pm.js';
import { issueRoutes } from './issues.js';
import { ingestRoutes } from './ingest.js';
import { actuatorMapRoutes } from './actuator-map.js';
import { weeklyBriefRoutes, weeklyBriefAdminRoutes } from './weekly-brief.js';
import { argosIRoutes, argosIAdminRoutes } from './argos-i.js';
import { argosIRequestsRoutes } from './argos-i-requests.js';
import { dataCoverageAdminRoutes } from './data-coverage.js';
import { demandRoutes, demandSignalsAdminRoutes } from './demand.js';
import { demandAnalysisAdminRoutes } from './demand-analysis-admin.js';
import { specRangeAdminRoutes } from './spec-range-admin.js';

export async function registerRoutes(fastify: FastifyInstance) {
  fastify.register(companyRoutes, { prefix: '/api/companies' });
  fastify.register(productRoutes, { prefix: '/api/products' });
  fastify.register(articleRoutes, { prefix: '/api/articles' });
  fastify.register(keywordsRoutes, { prefix: '/api/keywords' });
  fastify.register(searchRoutes, { prefix: '/api/search' });
  fastify.register(dashboardRoutes, { prefix: '/api/dashboard' });
  fastify.register(exportRoutes, { prefix: '/api/export' });
  fastify.register(adminRoutes, { prefix: '/api/admin' });
  fastify.register(authRoutes, { prefix: '/api/auth' });
  fastify.register(analyzeRoutes, { prefix: '/api/analyze' });
  
  // 휴머노이드 로봇 전용 라우트
  fastify.register(humanoidRobotRoutes, { prefix: '/api/humanoid-robots' });
  fastify.register(workforceRoutes, { prefix: '/api/workforce' });
  fastify.register(componentRoutes, { prefix: '/api/components' });
  fastify.register(applicationCaseRoutes, { prefix: '/api/application-cases' });
  fastify.register(articleAnalyzerRoutes, { prefix: '/api/article-analyzer' });

  // 분석 파이프라인 라우트
  fastify.register(analysisRoutes, { prefix: '/api/analysis' });
  fastify.register(aggregationRoutes, { prefix: '/api/aggregation' });
  fastify.register(insightsRoutes, { prefix: '/api/insights' });
  fastify.register(reviewRoutes, { prefix: '/api/review' });
  fastify.register(executiveRoutes, { prefix: '/api/executive' });
  fastify.register(entityAliasRoutes, { prefix: '/api/entity-aliases' });

  // 휴머노이드 동향 대시보드 라우트
  fastify.register(humanoidTrendRoutes, { prefix: '/api/humanoid-trend' });

  // 비전 센서 원가 분석 라우트
  fastify.register(visionCostRoutes, { prefix: '/api/vision-cost' });

  // 스코어링 파이프라인 라우트
  fastify.register(scoringPipelineRoutes, { prefix: '/api/scoring-pipeline' });

  // 전략 워룸 라우트
  fastify.register(warRoomRoutes, { prefix: '/api/war-room' });

  // 스코어 시드 라우트 (일회성)
  fastify.register(seedScoresRoutes, { prefix: '/api/seed-scores' });

  // CI 업데이트 시스템 라우트
  fastify.register(ciUpdateRoutes, { prefix: '/api/ci-update' });

  // 컴플라이언스 시스템 라우트
  fastify.register(complianceRoutes, { prefix: '/api/compliance' });

  // 규제 문서 라이브러리
  fastify.register(regulatoryDocumentRoutes, { prefix: '/api/regulatory-documents' });
  fastify.register(videoSyncRoutes, { prefix: '/api/video-sync' });

  // ARGOS-Designer (Phase 1 PoC, microservice-isolated under services/designer/)
  fastify.register(designerRoutes, { prefix: '/api/designer' });

  // CLOiD Exhibition Simulator — booth/scenario save/load
  fastify.register(cloidSimulatorRoutes, { prefix: '/api/cloid-simulator' });

  // Event calendar — AI-driven event discovery via Claude + web_search
  fastify.register(eventRoutes, { prefix: '/api/events' });

  // LG 휴머노이드 스펙 (Task 2) — 8탭 폼 CRUD + EE 옵션 JSONB
  fastify.register(humanoidSpecRoutes, { prefix: '/api/humanoid-specs' });

  // CLOiD 커버리지 sub-cell 현장 확인 / PoC / 배포 진행 이벤트 로그
  fastify.register(coverageFieldRoutes, { prefix: '/api/coverage/field' });

  // ARGOS Projects — 프로젝트·일정 통합 관리 (spec v2.1)
  fastify.register(pmRoutes, { prefix: '/api/pm' });

  // ARGOS Issue Tracking — 티켓·이슈 (docs/issues/SPEC.md)
  fastify.register(issueRoutes, { prefix: '/api/issues' });

  // HTTPS 배치 수집(ingest) API — 외부 에이전트(Claude Routine)가 API 키로 기사/알림 저장 (docs/ingest/SPEC.md)
  fastify.register(ingestRoutes, { prefix: '/api/ingest' });

  // 액추에이터 관점 경쟁사 포지션·공급망 맵 (공유 리포트용, 읽기 전용)
  fastify.register(actuatorMapRoutes, { prefix: '/api/actuator-map' });

  // 주간 브리프 — 조회(로그인) / 수동 생성·상태(admin). admin.ts 는 무거운 서비스 import 가 많아 별도 모듈로 둔다
  fastify.register(weeklyBriefRoutes, { prefix: '/api/weekly-brief' });
  fastify.register(weeklyBriefAdminRoutes, { prefix: '/api/admin/weekly-brief' });

  // ARGOS_I 일일 스냅샷 — 토큰(Bearer) 인증 pull API / 관리자 수동 생성·상태(adminOnly). 기존 /api/export(엑셀·PPT)와 별개
  fastify.register(argosIRoutes, { prefix: '/api/argos-i' });
  fastify.register(argosIAdminRoutes, { prefix: '/api/admin/argos-i' });
  // 요청 인터페이스: 별도 캡슐화 컨텍스트 + 별도 토큰 (pull 토큰의 훅이 적용되지 않는다)
  fastify.register(argosIRequestsRoutes, { prefix: '/api/argos-i/requests' });
  // 데이터 커버리지 현황 — 읽기 전용 집계(adminOnly). ops/status 와 별개
  fastify.register(dataCoverageAdminRoutes, { prefix: '/api/admin/data-coverage' });
  // 폼팩터별 수요 — 조회(로그인) / 상태·실행·검토(adminOnly)
  fastify.register(demandRoutes, { prefix: '/api/demand' });
  fastify.register(demandSignalsAdminRoutes, { prefix: '/api/admin/demand-signals' });
  fastify.register(demandAnalysisAdminRoutes, { prefix: '/api/admin/demand-analysis' });
  fastify.register(specRangeAdminRoutes, { prefix: '/api/admin/spec-ranges' });
}
