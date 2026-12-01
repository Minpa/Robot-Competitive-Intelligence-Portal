/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-01
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-01.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-01)
// ============================================

interface CollectedAlert {
  competitorSlug: string;
  layerSlug: string;
  headline: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  confidence: string; // A-E
  category: 'partnership' | 'tech_spec' | 'funding' | 'production' | 'regulation';
}

const collectedData: CollectedAlert[] = [
  // ── Tesla Optimus ──
  {
    competitorSlug: 'optimus',
    layerSlug: 'hw',
    headline: 'Tesla, Giga Texas에 Optimus 로봇 생산용 IDRA Giga Press 기초 설치 — 드론 영상으로 프레임 마운트 확인, Cybertruck 주조 라인에서 전환 (11/27)',
    summary:
      '2026년 11월 27일 Tesla Oracle 보도. 드론 영상에서 Giga Texas 내 Optimus 전용 공장 건설 현장에 IDRA Giga Press 프레임 마운트가 기초(foundation) 위에 설치된 것이 확인됨. 해당 Giga Press는 기존 Cybertruck 차체 주조에 사용되던 장비로, Optimus 로봇 구조체 대량 생산을 위해 전환 배치된 것으로 해석. Tesla는 Giga Texas에 연간 1,000만 대 규모의 Optimus 전용 공장을 건설 중이며, 2027년 고용량 생산 개시를 목표로 하고 있음. Fremont 파일럿 라인(연간 100만 대 목표)과 병행 진행. Tesla 공식 확인은 없음.',
    sourceName: 'Tesla Oracle',
    sourceUrl: 'https://www.teslaoracle.com/2026/11/27/tesla-tsla-lays-giga-press-foundations-for-optimus-production-at-giga-texas/',
    confidence: 'C',
    category: 'production',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'hw',
    headline: 'Tesla AI5 칩 Samsung Taylor TX 팹 시험 생산 돌입, 2027년 양산 목표 — Optimus 및 슈퍼컴퓨터 클러스터 우선 배정 (11/30)',
    summary:
      '2026년 11월 30일 Dataconomy, NotATeslaApp, TechRadar 종합 보도. Samsung Austin Semiconductor의 Taylor, TX 신규 파운드리에서 Tesla AI5 칩 시험 생산(trial production)이 개시됨. Samsung은 2026년 말까지 수율 검증을 완료하고 2027년 양산에 돌입할 계획. Musk는 4월 15일 AI5 테이프아웃을 발표한 바 있으며, 첫 양산 물량은 Optimus 로봇과 AI 훈련 슈퍼컴퓨터 클러스터에 우선 배정될 예정. 차량용 FSD에는 당분간 기존 AI4를 유지. AI5의 구체적 성능 스펙(TOPS, 공정 노드 등)은 미공개. 양산 시점은 소스별로 2027년 초~중반으로 차이가 있음.',
    sourceName: 'Dataconomy / NotATeslaApp / TechRadar',
    sourceUrl: 'https://dataconomy.com/2026/11/30/tesla-targets-april-2027-ai5-production-for-optimus-robots/',
    confidence: 'B',
    category: 'tech_spec',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'safety',
    headline: '중국, 다리형 첨단 휴머노이드 로봇 수출 통제 발표 — 안보 사유로 관련 부품·소프트웨어 수출 허가 의무화 (Bloomberg 11/30)',
    summary:
      '2026년 11월 30일 Bloomberg 보도. 중국 정부가 다리(legs)를 갖춘 첨단 로봇 및 관련 핵심 부품·소프트웨어의 수출에 대해 허가(license) 의무를 부과하는 수출 통제를 발표. 국가안보를 사유로 명시. 이는 2026년 7월 미국의 외국산 휴머노이드 로봇 수입 금지 조치에 대한 중국의 대응 조치로 해석됨. Unitree는 2026년 8월 상하이 STAR Market에 IPO(시가총액 약 $9B)를 완료한 상태로, 글로벌 휴머노이드 시장 점유율 약 85%를 차지하는 중국 업체군의 핵심 기업. 미국 외 시장(EU, 아시아)으로의 수출 경로에 대한 불확실성 증가. 구체적 통제 대상 품목 목록 및 시행 시기는 후속 발표 예정.',
    sourceName: 'Bloomberg',
    sourceUrl: 'https://www.bloomberg.com/news/articles/2026-11-30/china-curbs-some-humanoid-robot-exports-over-security-concerns',
    confidence: 'B',
    category: 'regulation',
  },

  // ── Agibot ──
  {
    competitorSlug: 'agibot',
    layerSlug: 'safety',
    headline: '중국 휴머노이드 로봇 수출 통제, Agibot 아태 확장 전략에 불확실성 — 뉴질랜드·호주 등 해외 진출 중 규제 변수 부상 (Bloomberg 11/30)',
    summary:
      '2026년 11월 30일 Bloomberg 보도 기반 분석. 중국의 첨단 휴머노이드 로봇 수출 통제 발표가 Agibot의 아태 시장 확장 전략에 직접적 영향을 미칠 전망. Agibot은 11월 오클랜드 뉴질랜드-중국 엑스포에서 로봇을 전시하고, 시드니 AWS 로드쇼에서 호주 클라우드 노드를 시연하는 등 아태 진출을 가속화하고 있었음. 누적 20,000대 범용 로봇 생산 실적을 보유한 Agibot이 RaaS 모델로 해외 시장을 개척하는 과정에서, 수출 허가 의무화는 납기 지연 및 고객 확보 리스크로 작용할 가능성. 구체적 통제 대상 범위(완제품/부품/소프트웨어)에 따라 영향도가 달라질 전망.',
    sourceName: 'Bloomberg (규제) / News Today World (Agibot 아태 활동)',
    sourceUrl: 'https://www.bloomberg.com/news/articles/2026-11-30/china-curbs-some-humanoid-robot-exports-over-security-concerns',
    confidence: 'B',
    category: 'regulation',
  },
];

// ============================================
// INSERT 로직
// ============================================

async function lookupCompetitor(slug: string): Promise<string | null> {
  const rows = await db.select().from(ciCompetitors).where(eq(ciCompetitors.slug, slug)).limit(1);
  return rows[0]?.id ?? null;
}

async function lookupLayer(slug: string): Promise<string | null> {
  const rows = await db.select().from(ciLayers).where(eq(ciLayers.slug, slug)).limit(1);
  return rows[0]?.id ?? null;
}

async function isDuplicateAlert(headline: string): Promise<boolean> {
  const rows = await db
    .select()
    .from(ciMonitorAlerts)
    .where(eq(ciMonitorAlerts.headline, headline))
    .limit(1);
  return rows.length > 0;
}

export async function insertCiUpdate20261201() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-01) ===\n');

  let inserted = 0;
  let skipped = 0;

  for (const item of collectedData) {
    const dup = await isDuplicateAlert(item.headline);
    if (dup) {
      console.log(`  ⏭️  중복 건너뜀: ${item.headline.substring(0, 50)}...`);
      skipped++;
      continue;
    }

    const competitorId = await lookupCompetitor(item.competitorSlug);
    const layerId = await lookupLayer(item.layerSlug);

    await db.insert(ciMonitorAlerts).values({
      sourceName: item.sourceName,
      sourceUrl: item.sourceUrl,
      headline: item.headline,
      summary: item.summary,
      competitorId,
      layerId,
      status: 'pending',
    });

    await db.insert(ciStaging).values({
      updateType: item.category,
      payload: {
        competitorSlug: item.competitorSlug,
        layerSlug: item.layerSlug,
        headline: item.headline,
        summary: item.summary,
        confidence: item.confidence,
        collectedAt: '2026-12-01',
      },
      sourceChannel: 'auto_crawl',
      status: 'pending',
    });

    console.log(`  ✅ 삽입: [${item.confidence}] ${item.headline.substring(0, 60)}...`);
    inserted++;
  }

  console.log(`\n=== 완료: ${inserted}건 삽입, ${skipped}건 중복 스킵 ===`);
  return { inserted, skipped, total: collectedData.length };
}

insertCiUpdate20261201()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
