/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-06
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-06.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-06)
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
    layerSlug: 'biz',
    headline: 'Tesla 주주총회(12/3-4): Musk, Optimus가 Tesla 미래 매출의 80% 차지할 것으로 전망 — SpaceX 합병 특별위원회 구성 발표 병행',
    summary:
      '2026년 12월 3-4일 Tesla 주주총회에서 Musk가 Optimus 휴머노이드 로봇이 궁극적으로 Tesla 전체 매출의 80%를 차지할 것이라고 발표. 동시에 SpaceX와의 합병 가능성을 탐색하기 위한 특별위원회 구성을 공개. Fremont 공장에 연간 100만대 규모의 Optimus 생산라인 구축 중이며, 주당 20,000대 생산 달성에는 "최소 1년, 아마 그 이상" 소요될 것이라고 언급. 애널리스트들은 Tesla의 반복적 타임라인 미달 이력을 근거로 신중한 입장.',
    sourceName: 'GuruFocus / Motley Fool',
    sourceUrl: 'https://www.gurufocus.com/news/9241146/tesla-tsla-outlines-robotics-robotaxi-and-spacex-merger-plans',
    confidence: 'A',
    category: 'production',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'hw',
    headline: 'Tesla Optimus V3(Gen 3) 공개일 여전히 미정 — 당초 2026년 4월 목표 대비 8개월 이상 지연, Humanoids Summit에서도 미발표 (12/4)',
    summary:
      '2026년 12월 4일 TeslaNorth, Yahoo Finance 보도. Tesla Optimus Gen 3는 당초 2026년 초 공개가 예상되었으나 8개월 이상 지연 중. Humanoids Summit 2026에서도 공개되지 않았으며, Musk는 구체적인 Gen 3 공개 일정을 밝히지 않음. 현재 V2.5(Gen 2 개선형)가 최신 공개 모델이며, 런던 Battersea Power Station(12/5-6) 전시에도 V2.5가 사용됨. Musk는 10월 "1-2개월 내 인터랙션 영상 공개" 약속했으나 아직 미이행.',
    sourceName: 'TeslaNorth / Yahoo Finance',
    sourceUrl: 'https://teslanorth.com/2026/12/04/tesla-optimus-gen-3-humanoids-summit/',
    confidence: 'B',
    category: 'tech_spec',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'biz',
    headline: 'Tesla Optimus V2.5, 런던 Battersea Power Station에서 일반 공개 전시 (12/5-6) — 웨이빙·물체 조작 등 제한적 데모',
    summary:
      '2026년 12월 5-6일 Tesla가 런던 Battersea Power Station에서 Optimus V2.5를 일반에 공개 전시. 로봇은 테이블 위 물체 조작, 손 흔들기 등 제한된 동작을 시연. AlexTech.ai는 전시 전 Optimus 로봇 핸드 클로즈업 영상을 공개하며 향상된 손가락 유연성을 강조. 통제된 환경의 데모로, 자율 작업 능력보다는 하드웨어 완성도 과시 목적으로 평가됨. 유럽 첫 대규모 일반 공개 이벤트.',
    sourceName: 'Basenor / AlexTech.ai / Pasquale Pillitteri',
    sourceUrl: 'https://www.basenor.com/blogs/news/tesla-brings-optimus-v2-5-to-londons-battersea-power-station',
    confidence: 'A',
    category: 'tech_spec',
  },

  // ── Agility Robotics (Digit) ──
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Asylon Robotics, 미 공군 SBIR 계약 수주 — Agility Digit을 Robins AFB 항공기 검사에 투입, 18개월 프로그램 (12/3)',
    summary:
      '2026년 12월 3일 Robotics & Automation News, Humanoids Daily 등 복수 매체 보도. Asylon Robotics가 미 공군 소규모 혁신연구(SBIR) 다년간 수백만 달러 규모 계약을 수주하여 Agility Robotics의 Digit 휴머노이드를 조지아 Robins 공군기지 항공기 검사에 투입. 기존 Asylon의 DroneIQ 소프트웨어 플랫폼에 드론·4족 로봇과 함께 Digit을 통합하는 18개월 프로그램. 구체적 금액·투입 대수·검사 시작일은 미공개. Digit의 첫 국방·군수 분야 활용 사례로 주목.',
    sourceName: 'Robotics & Automation News / Humanoids Daily / Venture Atlas',
    sourceUrl: 'https://roboticsandautomationnews.com/2026/12/03/asylon-robotics-wins-multi-million-dollar-us-air-force-contract-to-integrate-agilitys-humanoid-robot-into-aircraft-inspections/108014',
    confidence: 'A',
    category: 'partnership',
  },

  // ── 1X Technologies (NEO) ──
  {
    competitorSlug: 'neo',
    layerSlug: 'hw',
    headline: '1X NEO, 콘크리트 바닥에서 백플립(후방공중제비) 착지 성공 영상 공개 — CEO Børnich 직접 게시, 제어 방식 미공개 (12월 초)',
    summary:
      '2026년 12월 초 Emergent, Humanoids Daily 보도. 1X Technologies CEO Bernt Børnich가 NEO 휴머노이드 로봇이 콘크리트 바닥에서 3.6초 만에 백플립(후방공중제비)을 수행하고 스쿼트 자세로 착지하는 영상을 공개. 텔레오퍼레이션·스크립팅·학습 기반 중 어떤 제어 방식인지는 밝히지 않음. 가정용으로 포지셔닝된 로봇의 역학적 능력을 과시하는 목적으로 해석되나, 실제 사용 시나리오와의 연관성에 대해서는 의문도 제기됨. Boston Dynamics Atlas(유압식)의 백플립 이후 전기 휴머노이드로서는 주목할 만한 성과.',
    sourceName: 'Emergent / Humanoids Daily',
    sourceUrl: 'https://emergent.sh/news/1x-neo-humanoid-lands-backflip-concrete',
    confidence: 'B',
    category: 'tech_spec',
  },

  // ── Agibot ──
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: 'Mitsubishi Estate, Agibot A3 Ultra·G2 휴머노이드 도쿄 본사 사무실 시범운영 개시 — 2027년 2월까지 물류창고 확대 계획 (12/3 보도)',
    summary:
      '2026년 12월 3-4일 Humanoids Daily, The AI Insider, Interesting Engineering 보도. Mitsubishi Estate가 도쿄 마루노우치 본사에서 Agibot A3 Ultra(이족보행)와 G2(바퀴형) 2종의 휴머노이드 로봇 시범운영을 11월 16일 개시, 2027년 2월까지 진행. 화물 안전 취급 능력 검증이 목표이며, 성공 시 LogiCross 물류시설·도쿄유통센터로 확대 예정. INSOL-HIGH가 프로젝트 관리, Fuyo General Lease가 로봇 제공. A3 Ultra 1kg, G2 5kg 가반하중, 각 4시간 연속 운영 가능. 일본 대형 부동산 기업의 휴머노이드 도입 첫 사례.',
    sourceName: 'Humanoids Daily / The AI Insider / Interesting Engineering',
    sourceUrl: 'https://www.humanoidsdaily.com/news/mitsubishi-estate-agibot-humanoids-logistics-trial',
    confidence: 'A',
    category: 'partnership',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'biz',
    headline: 'Unitree, 인도 산업현장 최초 휴머노이드 배치 보도 — 타밀나두 Chengalpattu 물류센터 G1 파일럿 (12월 보도)',
    summary:
      '2026년 12월 RobotWale 보도. Unitree Robotics가 인도 타밀나두 Chengalpattu 지역 물류 풀필먼트 센터에서 G1 휴머노이드의 산업현장 파일럿을 시작했다는 보도. 인도 시장 최초의 중국 휴머노이드 산업 배치 사례로 보도되었으나, 단일 출처(RobotWale)이며 Unitree 공식 확인은 미진. 12/1 중국 수출 규제 발표 직전 계약이었을 가능성 있으며, G1(약 35kg)은 무게 기준 면제 대상이나 훈련 소프트웨어 규제 적용 여부는 불확실. 인도 "Make in India" 정책 하 로봇 도입 가속과 맞물려 주목.',
    sourceName: 'RobotWale News',
    sourceUrl: 'https://www.robotwale.com/news/unitree-robotics-launches-first-industrial-humanoid-deployments-in-india',
    confidence: 'C',
    category: 'production',
  },

  // ── Apptronik Apollo ──
  {
    competitorSlug: 'apollo',
    layerSlug: 'biz',
    headline: 'Apptronik, 인도 공급망 통합으로 Apollo 양산 비용 절감 추진 — 글로벌 제조 확장 전략 일환 (12월 보도)',
    summary:
      '2026년 12월 RobotWale 보도. Apptronik이 Apollo 휴머노이드 로봇 양산을 위해 인도 공급망을 통합하고 있다는 보도. 인도 부품 공급업체와의 협력을 통해 제조 비용 절감과 글로벌 생산 확대를 도모. Jabil 제조 파트너십과 병행하여 아시아 공급망 다변화 전략의 일환으로 해석됨. 단일 출처 보도이며 구체적 파트너사명·투자 금액 등은 미공개. Apollo 3 2027년 공개 예정과 연계한 사전 양산 체계 구축으로 볼 수 있음.',
    sourceName: 'RobotWale News',
    sourceUrl: 'https://www.robotwale.com/news/apptronik-scales-apollo-humanoid-production-indian-supply-chain',
    confidence: 'C',
    category: 'production',
  },

  // ── Boston Dynamics Atlas ──
  {
    competitorSlug: 'atlas',
    layerSlug: 'hw',
    headline: 'Boston Dynamics, Atlas 양산 공장 연간 30,000대 규모 "완전 커밋" — 2026년 생산 개시, Hyundai·Google DeepMind 우선 배정 확인 (Forbes 종합)',
    summary:
      '2026년 12월 Forbes, TechRadar 종합. Boston Dynamics가 Atlas 양산 공장에 대해 "완전 커밋(fully committed)"했으며 연간 30,000대 생산 역량을 목표로 하고 있다고 Forbes가 보도(원 보도 1월, 12월 재확인). 생산 시작은 2026년이며 Hyundai와 Google DeepMind이 첫 수령처. TechRadar는 2028년 본격적 공장 투입을 전망. GlobalFoundries 반도체 팹 테스트(2027년 초), 4손가락 13-DOF 핸드(10월 공개) 등 최근 하드웨어 업데이트와 결합하여 산업용 휴머노이드 양산 선두 경쟁 구도 형성.',
    sourceName: 'Forbes / TechRadar',
    sourceUrl: 'https://www.forbes.com/sites/johnkoetsier/2026/01/06/atlas-humanoid-robots-production-fully-committed-for-2026-factory-will-build-30000-per-year/',
    confidence: 'B',
    category: 'production',
  },

  // ── Figure AI ──
  {
    competitorSlug: 'figure',
    layerSlug: 'biz',
    headline: 'Figure AI, IPO 추진 중 $39B 밸류에이션 — BotQ 공장 Figure 03 누적 1,000대 돌파, 가정용 $600/월 리스 모델 계획 (종합)',
    summary:
      '2026년 12월 TechMarketBriefs, Humanoids Daily 종합. Figure AI가 $39B(약 39조원) 밸류에이션으로 IPO를 추진 중. BotQ 공장에서 Figure 03 누적 생산이 7월 23일 1,000대를 돌파했으며, 생산 속도를 1일 1대에서 1시간 1대로 가속. CEO Brett Adcock은 가정용 리스 모델을 약 $600/월로 계획 중이라고 밝힘. Figure 02 함대는 9월 30일부로 공식 퇴역(decommission)되어 Figure 03가 유일한 현행 생산 모델. BMW Leipzig 공장 배치, Catalyst Brands Reno 물류센터 계약 등 B2B 고객 확대 중.',
    sourceName: 'TechMarketBriefs / Humanoids Daily / Figure AI Official',
    sourceUrl: 'https://techmarketbriefs.com/pre-ipo/figure-ai/',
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

export async function insertCiUpdate20261206() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-06) ===\n');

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
        collectedAt: '2026-12-06',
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

insertCiUpdate20261206()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
