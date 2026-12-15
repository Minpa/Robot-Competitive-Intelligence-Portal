/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-15
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-15.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-15)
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
    headline: 'Tesla Optimus Fremont 생산라인 주간 ~1,000대 달성 보도, 12월 말 2,000~2,500대/주 스트레스 테스트 계획 — 누적 10,000대+ (12/12)',
    summary:
      '2026년 12월 12일 WiseVoter, CryptoBriefing 등 복수 보도. Tesla Fremont 공장의 Optimus 생산라인이 주간 약 1,000대 수준에 도달했으며, 12월 말 2,000~2,500대/주 스트레스 테스트를 계획 중. 11월 말 기준 누적 10,000대 이상 생산. 단, 2026년 전량 Alpha 하드웨어로 내부 테스트·훈련·데이터 수집용이며 외부 판매 없음. 생산라인 자동화율은 40~50% 수준. Tesla 공식 확인은 없으며, 주요 출처는 Kalshi 게시물 및 2차 매체. The Information 보도를 재인용한 구조.',
    sourceName: 'WiseVoter / CryptoBriefing / Finimize',
    sourceUrl: 'https://wisevoter.com/world/us/2026/12/12/tesla-optimus-robot-production-ramp-december',
    confidence: 'B',
    category: 'production',
  },

  // ── Figure AI ──
  {
    competitorSlug: 'figure',
    layerSlug: 'sw',
    headline: 'Figure AI, 웨어러블 로봇 교시 시스템 특허 출원 — 인간 팔 동작 캡처로 휴머노이드 훈련/원격제어 (11/23 공개)',
    summary:
      '2026년 11월 23일 Robotics & Automation News 보도. Figure AI가 인간 팔 동작을 캡처하는 웨어러블 로보틱 시스템 특허를 출원. 착용형 장비로 조작자의 팔 움직임을 기록해 휴머노이드 로봇 훈련 데이터로 활용하거나 실시간 원격제어(teleoperation)에 사용하는 구조. 특허 출원 단계이며 상용 제품 개발 여부는 미확인. Helix AI(VLA 모델) 기반 훈련 파이프라인과의 연계 가능성이 주목됨. 기존 Figure 03의 모방학습(imitation learning) 접근법을 보완하는 대안적 데이터 수집 방식으로 해석.',
    sourceName: 'Robotics & Automation News',
    sourceUrl: 'https://roboticsandautomationnews.com/2026/11/23/figure-ai-patents-wearable-system-for-teaching-humanoid-robots-through-human-movement/107567/',
    confidence: 'B',
    category: 'tech_spec',
  },
  {
    competitorSlug: 'figure',
    layerSlug: 'biz',
    headline: 'BMW Spartanburg 공장, Figure 02에서 Figure 03로 전환 진행 — Figure 02 11개월 매일 가동 후 퇴역, Figure 03 양산 대체 (12월)',
    summary:
      'Figure AI 공식 발표 및 TechCrunch 보도. BMW Group Plant Spartanburg 조립 라인에서 11개월간 매 근무일 가동되었던 Figure 02 로봇이 퇴역(retirement)을 시작하고, Figure 03로 교체가 진행 중. Figure 02는 BMW의 첫 휴머노이드 로봇 풀 디플로이먼트 사례로, 차량 30,000대 생산에 기여했다고 발표. Figure 03는 Figure 02 대비 질량 9% 감소, 고볼륨 제조에 최적화된 설계. 현재 BotQ 공장에서 시간당 1대 생산 속도로 Figure 03 양산 중.',
    sourceName: 'Figure.ai / TechCrunch / eWeek',
    sourceUrl: 'https://figure.ai/news/production-at-bmw',
    confidence: 'A',
    category: 'partnership',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'biz',
    headline: 'Unitree H1 2026 실적: 매출 RMB 11.52억(+48.5% YoY), 순이익 RMB 2.74억 — STAR Market 상장 준비 지속 (H1 2026)',
    summary:
      'Robots Daily, Venture Atlas 종합. Unitree Robotics의 2026년 상반기 실적으로 매출 RMB 11.52억(약 $1.6억), 전년 동기 대비 48.54% 성장, 순이익 RMB 2.74억 기록. 상하이 STAR Market 상장 절차가 진행 중이며 구체적 IPO 일정은 미확정. 로봇견(Go2, B2) 및 휴머노이드(G1, H1) 모두 매출 기여. 중국 수출 규제 도입(12/29 시행)이 해외 매출 비중(전체 40%+)에 미치는 영향이 향후 핵심 변수.',
    sourceName: 'Robots Daily / Venture Atlas / Wikipedia',
    sourceUrl: 'https://robots-daily.com/unitree-robotics-in-2026/',
    confidence: 'B',
    category: 'funding',
  },

  // ── Agility Robotics ──
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Agility Robotics AGLT 주가 22% 급등, 12/16 사업 업데이트 발표 임박 — Daniel Diez 사장 승진, Digit v5 추가 스펙 공개 (12/14)',
    summary:
      '2026년 12월 14일 Yahoo Finance, WiseVoter 보도. Agility Robotics(AGLT) 주가가 12/16 사업 업데이트 발표를 앞두고 22% 급등. 12/11에는 14% 상승($10.42). Daniel Diez(前 CBO)가 사장(President)으로 승진하는 경영진 개편 발표. Digit v5 추가 스펙으로 수직 도달 거리 7.2피트(약 2.2m), 고속 충전 배터리로 24시간 중 20시간 연속 운영 가능 확인. 단, 회사는 여전히 적자 상태(H1 2026 순손실 $3.62억, 매출 $17.4만)이며 밸류에이션에 대한 의문이 지속.',
    sourceName: 'Yahoo Finance / WiseVoter / GlobeNewswire / GeekWire',
    sourceUrl: 'https://finance.yahoo.com/markets/stocks/articles/agility-robotics-aglt-jumps-updates-130949669.html',
    confidence: 'B',
    category: 'production',
  },

  // ── Apptronik ──
  {
    competitorSlug: 'apollo',
    layerSlug: 'biz',
    headline: 'Apptronik CEO, Fortune Brainstorm AI서 "로봇이 인간 수 넘을 것" 발언 — Series A 총 $935M, GXO 파일럿 성공 선언(수치 미공개) (12/9)',
    summary:
      '2026년 12월 7~9일 Fortune Brainstorm AI 컨퍼런스에서 Apptronik CEO Jeff Cardenas가 로봇이 궁극적으로 인간 수를 초과할 것이라 전망하며, 로보틱스 경쟁을 미·중 간 핵심 기술 대결로 규정. Apptronik은 $520M 확장 라운드를 완료해 Series A 총액 $935M 달성. GXO와의 Apollo 피킹 파일럿을 "성공"이라 선언했으나 피킹 속도, 가동 시간, 개입 빈도 등 구체적 성능 수치는 비공개. Apollo 3(차세대 상용 모델)는 2027년 양산 개시 목표. Robot Park(오스틴) 시설에서 50개 이상 물류 작업 자율 평가 완료.',
    sourceName: 'Fortune / eWeek / Robotics & Automation News',
    sourceUrl: 'https://fortune.com/2026/12/09/robots-outnumber-people-hug-apptronik-jeff-cardenas-dynamic-creatures-marc-theermann-brainstorm-ai',
    confidence: 'A',
    category: 'funding',
  },

  // ── Agibot ──
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: 'Agibot 홍콩 IPO, 2026년 말 이후로 연기 — 프리IPO 120일 간격 요건 영향, H1 2026 매출 ~RMB 20억, 국가 AI 산업투자기금 참여 확인 (12/2)',
    summary:
      '2026년 12월 2일 TechNode, Capital Times Asia 보도. Agibot(智元机器人)가 2026년 7월부터 홍콩 IPO를 준비해왔으나, 최근 프리IPO 펀딩 라운드(밸류에이션 RMB 600억/~$9B) 완료로 인해 IPO가 2026년 말 이후로 연기. 홍콩 거래소 규정상 프리IPO 투자와 상장 사이 최소 120일 간격이 필요하며, 면제 조항이 적용되지 않을 경우 2027년 Q1~Q2로 밀릴 전망. H1 2026 매출 약 RMB 20억(약 $2.8억). 투자자에 국가 인공지능 산업투자기금(National AI Industry Investment Fund), Cathay Capital 등 참여 확인. 기존 주주 텐센트, BYD, JD.com, 힐하우스, 홍산 유지.',
    sourceName: 'TechNode / Capital Times Asia / The Crane China',
    sourceUrl: 'https://technode.com/2026/12/02/agibot-reportedly-raises-billions-of-yuan-at-valuation-above-9-billion/',
    confidence: 'B',
    category: 'funding',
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

export async function insertCiUpdate20261215() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-15) ===\n');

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
        collectedAt: '2026-12-15',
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

insertCiUpdate20261215()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
