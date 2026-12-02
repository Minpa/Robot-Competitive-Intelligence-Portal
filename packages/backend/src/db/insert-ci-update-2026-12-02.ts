/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-02
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-02.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-02)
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
    headline: 'Tesla AI5 칩, Samsung 텍사스 Taylor 팹에서 시험 생산 돌입 — 2027년 중반 양산 목표, Optimus 로봇에 우선 배정 (11/30)',
    summary:
      '2026년 11월 30일 Dataconomy, NotATeslaApp 보도. Tesla의 차세대 AI5 칩(HW5)이 Samsung의 텍사스 Taylor 신규 파운드리에서 시험 생산에 돌입. Samsung은 2026년 말까지 수율 검증을 완료하고 2027년 양산을 목표로 함. AI5는 Optimus 로봇과 AI 슈퍼컴퓨터 클러스터에 우선 배정되며, 차량용 FSD에는 기존 AI4를 유지할 계획. 볼륨 생산 시점에 대해 일부 매체는 2027년 4월, 다른 매체는 2027년 중후반으로 보도해 정확한 일정은 미확정. 파운드리에 대해서도 Samsung vs TSMC 혼선이 있으나 Samsung Taylor 팹이 가장 많은 소스에서 언급됨.',
    sourceName: 'Dataconomy / NotATeslaApp / TechRadar',
    sourceUrl: 'https://dataconomy.com/2026/11/30/tesla-targets-april-2027-ai5-production-for-optimus-robots',
    confidence: 'B',
    category: 'production',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'hw',
    headline: 'Tesla Giga Texas Optimus 전용 공장 셸 65% 조립 완료 — 남동쪽 4개 강화 기초에 IDRA 기가프레스 설치 예상 (11/27)',
    summary:
      '2026년 11월 27일 TeslaOracle, Basenor 보도. Giga Texas 내 Optimus 전용 생산시설 구조물 셸이 약 65% 조립 완료. 남동쪽에 설치된 4개의 강화 콘크리트 기초는 IDRA 기가프레스 주조기용으로 추정되며, 로봇 프레임의 대형 단일 주조 부품 생산에 활용될 전망. 약 700만 평방피트 규모로 계획되었으며, 연간 1,000만대 생산 목표가 언급되나 이는 장기 비전. 현재 Fremont에서 "초기 생산" 진행 중이며, Giga Texas 양산 시작은 2027년 후반 예상. 2026년 말까지 구조물 외피(shell) 완공 목표.',
    sourceName: 'TeslaOracle / Basenor / Teslarati',
    sourceUrl: 'https://www.teslaoracle.com/2026/11/27/tesla-tsla-lays-giga-press-foundations-for-optimus-production-at-giga-texas/',
    confidence: 'B',
    category: 'production',
  },

  // ── Figure AI ──
  {
    competitorSlug: 'figure',
    layerSlug: 'sw',
    headline: 'Figure CEO Brett Adcock, Musk "스테이지드 데모" 비판에 Figure 03 Helix AI 자율 사과 집기 영상으로 반박 (11/23)',
    summary:
      '2026년 11월 23일 Interesting Engineering 보도. Elon Musk가 경쟁사 로봇 데모의 진정성을 의문시한 것에 대해, Figure AI CEO Brett Adcock이 41초 영상으로 반박. 영상에서 Figure 03가 Helix AI 시스템을 활용해 테이블 위 사과를 자율적으로 집는 과정을 시연하며, 테이블 위치가 변경되어도 적응하는 모습을 공개. 텔레오퍼레이션이 아닌 온보드 AI에 의한 자율 작업임을 강조. Figure 03의 비전-언어-행동(VLA) 모델인 Helix의 범용성 시연 목적.',
    sourceName: 'Interesting Engineering',
    sourceUrl: 'https://interestingengineering.com/ai-robotics/figure-counters-musks-staged-robot-claim',
    confidence: 'A',
    category: 'tech_spec',
  },

  // ── Agility Robotics (Digit) ──
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Agility Robotics, Digit 5 산업 창고 조기 접근(EA) 2027 H1 개시 계획 — CES 2027 공개 데모 예정, BTIG Buy 커버리지 개시 (12/1)',
    summary:
      '2026년 12월 1일 GuruFocus 보도. Agility Robotics(AGLT)가 Digit 5의 산업 창고·물류·제조 현장 조기 접근 프로그램을 2027년 상반기에 개시하고, CES 2027에서 공개 데모를 계획 중. Digit 5는 연속 가반하중 50lb(22.7kg, 40% 향상), 7.2ft 수직 도달거리, 급속 충전 배터리, 교체형 엔드이펙터 탑재. BTIG가 Buy 등급 $12 목표가로 커버리지를 개시했으며, 보도일 주가 $8.43. 시가총액 $20.5억. GXO 조지아 시설에서 100,000개 이상 토트(tote) 이동 실적 달성.',
    sourceName: 'GuruFocus / Robotics & Automation News',
    sourceUrl: 'https://www.gurufocus.com/news/9233379/agility-robotics-aglt-readies-digit-v5-humanoid-for-industrial-warehouses',
    confidence: 'B',
    category: 'production',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'biz',
    headline: 'Unitree G1 누적 생산 약 20,000대 돌파 — 왕싱싱 CEO "Physical AI 돌파 조짐" 발언, 차세대 H2-X 모델 언급 (10월)',
    summary:
      '2026년 10월 22일 항저우 컨퍼런스에서 Unitree CEO 왕싱싱(Wang Xingxing)이 G1 누적 생산이 약 10,000~20,000대에 달한다고 발표하며 세계 최다 판매 휴머노이드 로봇이라고 주장. Physical AI가 돌파의 조짐을 보이고 있다고 발언. 동시에 차세대 H2-X 모델을 언급했으나 구체적 스펙은 미공개. 일본 엔지니어들이 G1을 분해 분석한 결과 "단기간 내 따라잡기 어렵다"고 평가한 BigGo Finance 보도도 화제. Omdia 데이터 기준 2025년 Unitree의 글로벌 휴머노이드 출하량 1위.',
    sourceName: 'BigGo Finance / Humanoids Daily',
    sourceUrl: 'https://finance.biggo.com/news/1ddaa1e1-ec43-40b3-80d4-213790a46358',
    confidence: 'B',
    category: 'production',
  },

  // ── 중국 수출 규제 (Unitree/Agibot 관련) ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'safety',
    headline: '중국 상무부·해관총서, 대형 보행·바퀴형 로봇 및 훈련 소프트웨어 수출 규제 발표 — 12/29 시행, 군사 전용 가능성 근거 (12/1)',
    summary:
      '2026년 12월 1일 CNBC, Fast Company, TechTimes 등 복수 매체 보도. 중국 상무부와 해관총서가 공동으로 대형 보행 및 바퀴형 로봇(배터리 포함 80kg 이상 또는 미포함 65kg 이상)과 고성능 통합 관절, 로봇 훈련·시뮬레이션 소프트웨어 4개 범주의 수출 통제를 발표(제63호 공고). 12월 29일부터 시행되며 수출 시 상무부 허가 필요. 군사 전용 가능성(정찰·폭발물 처리)이 근거. 완성형 이족보행 휴머노이드 하드웨어 자체는 광범위하게 면제된다는 해석(Fast Company)과 대형 휴머노이드도 포함된다는 해석(Newsbytes)이 공존. Unitree G1은 무게 기준 미만이나 훈련 소프트웨어 규제는 적용 가능. Citi 애널리스트는 단기 공급망 교란은 제한적이라 평가. 발표 후 중국 로봇 주가 하락.',
    sourceName: 'CNBC / Fast Company / TechTimes / Newsbytes',
    sourceUrl: 'https://www.cnbc.com/2026/12/01/china-humanoid-robot-export-controls.html',
    confidence: 'A',
    category: 'regulation',
  },
  {
    competitorSlug: 'agibot',
    layerSlug: 'safety',
    headline: '중국 로봇 수출 규제, Agibot에 미치는 영향 — G2 Max(바퀴형, 중공업용) 등 대형 모델 수출 시 허가 필요 가능성 (12/1)',
    summary:
      '2026년 12월 1일 중국 상무부 수출 규제 발표의 Agibot 측 영향 분석. Agibot의 G2 Max(바퀴형 상반신, 중공업용)와 같은 대형 로봇은 무게 기준(배터리 포함 80kg 이상)에 해당할 가능성이 높아 수출 시 상무부 허가가 필요할 전망. 또한 Agibot이 연말까지 완전 오픈소스 전환을 목표로 발표한 로봇 OS와 GO-3 파운데이션 모델의 훈련 소프트웨어도 규제 대상에 포함될 수 있음. 다만 Agibot은 현재 홍콩 IPO 추진 중(7/24 개시)이며, 아태 시장 RaaS 확장 전략에서 중국 정부 허가 체계가 추가 변수로 작용. Citi는 허가가 대체로 승인될 것으로 전망하나, 절차적 지연은 불가피할 것으로 분석.',
    sourceName: 'Fast Company / CNBC (규제 원문 분석)',
    sourceUrl: 'https://www.fastcompany.com/91650465/why-china-tightening-export-controls-advanced-robots',
    confidence: 'B',
    category: 'regulation',
  },

  // ── Apptronik Apollo ──
  {
    competitorSlug: 'apollo',
    layerSlug: 'biz',
    headline: 'Apptronik, Apollo 3 차기 모델 2027년 공개 예고 — CEO Jeff Cardenas "실제 작업용 출하 로봇" 포지셔닝, 시리즈 A $9.35억 (11월)',
    summary:
      '2026년 11월 Forbes, Physical AI Lab 종합 보도. Apptronik CEO Jeff Cardenas가 Apollo 3를 "실제 작업을 수행하는 출하 로봇"으로 2027년 공개 예정이라고 밝힘. Apollo 2는 연구·데이터 수집 플랫폼 역할이었으나, Apollo 3는 양산·현장 배치용 최종 버전으로 포지셔닝. 시리즈 A에서 $9.35억 이상 조달(Google, Mercedes-Benz, John Deere 등 참여). GXO 최대 1,000대 LOI(11/12), Mercedes-Benz 키팅 작업 96% 성공률 실증, Jabil 제조 파트너십 등이 Apollo 3 양산의 근거. 단, 가격 미공개이며 Apollo 2 → 3 전환 일정 구체화 필요.',
    sourceName: 'Forbes / Physical AI Lab / Apptronik Official',
    sourceUrl: 'https://physicalailab.io/en/apptronik-apollo-2-2026-customers-funding-buy/',
    confidence: 'B',
    category: 'production',
  },

  // ── 1X Technologies (NEO) ──
  {
    competitorSlug: 'neo',
    layerSlug: 'biz',
    headline: '1X NEO, 12월 개발자 출하 개시 임박 — Hayward 공장 풀가동, 10,000대 핸드 자체 생산, $20K EA 가격 유지 (12월)',
    summary:
      '2026년 12월 Forbes, Humanoids Daily 종합 보도. 1X Technologies가 CEO Bernt Børnich의 Runtime 2026 발표대로 12월 개발자 출하를 개시할 예정. 캘리포니아 Hayward 공장(200명 이상 고용)에서 풀스케일 생산이 진행 중이며, NEO의 최종 버전 핸드를 포함해 연간 10,000개 핸드를 완전 자체 생산. 얼리액세스 가격 $20,000 유지, $499/월 구독 모델 병행. 10,000대 사전주문이 5일 만에 매진된 실적. 미국 우선 배송 후 2027년 글로벌 확장 예정. 미국의 중국 휴머노이드 제재로 대안 개발자 플랫폼으로서의 포지셔닝 강화. 단, 소비자 배송 완료 독립 확인은 여전히 미진.',
    sourceName: 'Forbes / Humanoids Daily / eWeek',
    sourceUrl: 'https://www.eweek.com/news/news-1x-california-factory-neo-humanoid-robot/',
    confidence: 'B',
    category: 'production',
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

export async function insertCiUpdate20261202() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-02) ===\n');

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
        collectedAt: '2026-12-02',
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

insertCiUpdate20261202()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
