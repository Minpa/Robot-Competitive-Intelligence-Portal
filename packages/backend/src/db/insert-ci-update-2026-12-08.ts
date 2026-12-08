/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-08
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-08.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-08)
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
    headline: 'Tesla 12/3 주주총회: Musk "Optimus 대규모 양산 2027년 말 목표, 약 1년 내 주문 가능" — Fremont 라인 연간 100만대 용량, 렌탈 모델 시사 (12/3)',
    summary:
      '2026년 12월 3일 Tesla 주주총회에서 Elon Musk가 Optimus 대규모 양산 목표를 2027년 Q4로 재확인. "친구들은 약 1년 내 받을 수 있을 것"이라 발언하며, 12월 주문 개시 루머는 직접 부정("No"). Fremont 생산라인은 연간 100만대 용량으로 가동 준비 완료, Giga Texas에 1,000만대 규모 2차 공장 건설 중. AI5 칩은 2027년 Q2 양산 예상. Musk는 장기적으로 Optimus가 Tesla 매출의 약 80%를 차지할 것이라 전망하며, 판매보다 렌탈 모델을 선호한다고 밝힘. 단, "대략적 추측"이라는 단서 첨부.',
    sourceName: 'NotATeslaApp / RuntimeWire / Forbes',
    sourceUrl: 'https://www.forbes.com/sites/johnkoetsier/2026/12/04/elon-musk-teases-launch-date-for-optimus-orders-in-shareholder-meeting/',
    confidence: 'A',
    category: 'production',
  },

  // ── Boston Dynamics Atlas ──
  {
    competitorSlug: 'atlas',
    layerSlug: 'biz',
    headline: 'GlobalFoundries, Boston Dynamics Atlas 첫 비자동차 고객으로 반도체 팹 평가 계약 — 2027년 초 현장 테스트 개시 예정 (11/18)',
    summary:
      '2026년 11월 18일 UPI, TechTimes 보도. GlobalFoundries가 Boston Dynamics Atlas의 첫 비자동차(non-automotive) 고객으로 확정, 반도체 제조 시설에서의 평가 테스트를 2027년 초 개시 예정. 구체적 작업 내용, 대상 팹 위치, 로봇 투입 대수는 미공개. Hyundai 자동차 공장 외 산업으로의 첫 확장 사례로, 반도체 클린룸 환경에서의 Atlas 적용 가능성을 타진하는 단계. GlobalFoundries는 미국 뉴욕·버몬트, 독일 드레스덴, 싱가포르에 팹 보유.',
    sourceName: 'UPI / TechTimes',
    sourceUrl: 'https://www.upi.com/Top_News/World-News/2026/11/18/boston-dynamics-atlas-robot-spot-globalfoundries/9031795035990/',
    confidence: 'B',
    category: 'partnership',
  },
  {
    competitorSlug: 'atlas',
    layerSlug: 'hw',
    headline: 'Boston Dynamics, Atlas 바퀴형 연구 프로토타입 공개 — 360도 스피닝 점프 시연, 전신 제어(whole-body control) RL 테스트베드 (11/10)',
    summary:
      '2026년 11월 10일 Korea Times, Robot Report, Unite.AI 보도. Boston Dynamics가 Atlas의 발 대신 바퀴를 장착한 연구용 프로토타입을 공개, 360도 스피닝 점프 등 고난도 동작을 시연. 강화학습(RL) 기반 전신 제어 알고리즘 테스트베드로 활용 중이며, 상용화 계획은 없음. BD는 바퀴형 플랫폼에서의 학습 결과를 표준 Atlas 이족보행 모델에 적용 중이라고 밝힘. 액추에이터·관절 제어 역량의 극한 테스트를 통해 보행형 Atlas의 안정성·민첩성 향상을 목표.',
    sourceName: 'Korea Times / Robot Report / Unite.AI',
    sourceUrl: 'https://www.therobotreport.com/boston-dynamics-adds-wheels-to-atlas-humanoid-to-test-whole-body-control/',
    confidence: 'B',
    category: 'tech_spec',
  },
  {
    competitorSlug: 'atlas',
    layerSlug: 'biz',
    headline: 'Hyundai, 자사 공장에 Atlas 25,000대 이상 배치 계획 발표 — 한국 노조 "노동 협약 필요" 반발 (11월)',
    summary:
      '2026년 11월 TechTimes 보도. Hyundai가 투자자 대상으로 자사 공장에 25,000대 이상의 Atlas 로봇 배치 계획을 공개. 그러나 한국 노동조합은 로봇 도입에 앞서 노동 협약이 필요하다고 반발. CES 2026에서 공개된 양산형 Atlas의 첫 수령처는 Hyundai와 Google DeepMind로, DeepMind는 Gemini Robotics 모델을 Atlas에 통합 중. 25,000대 규모는 Hyundai의 장기 비전이며, 실제 배치 일정과 단계별 로드맵은 미공개.',
    sourceName: 'TechTimes / Engadget',
    sourceUrl: 'https://www.techtimes.com/articles/331062/20261119/globalfoundries-test-boston-dynamics-atlas-humanoid-robot-chip-fabs-no-task-named.htm',
    confidence: 'C',
    category: 'production',
  },

  // ── Figure AI ──
  {
    competitorSlug: 'figure',
    layerSlug: 'biz',
    headline: 'Figure AI BotQ, Figure 03 누적 1,000대 생산 달성 — 시간당 1대 생산 속도, 연간 12,000대 용량 가동 (7월 이후 지속)',
    summary:
      '2026년 7월 23일 eWeek, ai2.work 등 보도. Figure AI의 BotQ 공장이 Figure 03 누적 1,000대 생산 마일스톤을 달성했다고 CEO Brett Adcock이 발표. 생산 속도는 초기 하루 1대에서 시간당 1대로 증가, 연간 12,000대 용량. 단, 350대 출하 이후의 정확한 누적 생산·출하 수치에 대해 매체 간 불일치 존재(일부는 350대, 다른 일부는 1,000대 보도). BMW Spartanburg 물류 시퀀싱, Catalyst Brands Reno 물류센터 배치 진행 중. Figure 02는 공식 퇴역, Figure 03이 현행 양산 모델. 장기 목표 4년 내 100,000대.',
    sourceName: 'eWeek / ai2.work / Forbes',
    sourceUrl: 'https://www.eweek.com/news/figure-03-humanoid-robot-production-helix-ai/',
    confidence: 'C',
    category: 'production',
  },
  {
    competitorSlug: 'figure',
    layerSlug: 'hw',
    headline: 'Figure AI, 차세대 Figure 04 설계 완료 발표 — CEO Adcock "완전 설계 완료" 언급, 출시 시기 미공개 (11월)',
    summary:
      '2026년 11월 6일 Forbes 보도. Figure AI CEO Brett Adcock이 회사 미팅에서 차세대 휴머노이드 로봇 Figure 04의 설계가 완전히 완료되었다고 밝힘. Figure 03 대비 구체적 스펙 변경 사항이나 출시 일정은 미공개. Figure 02 → 03 전환이 약 1년 주기였던 점을 감안하면 2027년 중 공개 가능성이 있으나, 이는 추정임. Figure 03의 Helix AI(비전-언어-행동 VLA 모델) 고도화와 병행하여 하드웨어 세대 교체를 준비하는 것으로 해석.',
    sourceName: 'Forbes',
    sourceUrl: 'https://www.forbes.com/sites/johnkoetsier/2026/11/06/figure-ceo-brett-adcock-every-major-announcement-from-company-meeting/',
    confidence: 'C',
    category: 'tech_spec',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'sw',
    headline: 'Horizon Robotics HoloMotion-2 전신제어 모델, Unitree G1에서 검증 — 가정 작업 80~85% 성공률, HoloBrain-0.5 병행 (12/6)',
    summary:
      '2026년 12월 6일 Pandaily 보도. Horizon Robotics가 12월 1일 공개한 전신 제어(whole-body control) 모델 HoloMotion-2를 Unitree G1 휴머노이드에서 검증. 가정형 작업(household-style tasks)에서 80~85% 성공률 달성. HoloBrain-0.5 모델과 병행 적용. 코드 및 가중치는 공개 예정이나 보도 시점에서 미공개. Unitree G1이 서드파티 AI 모델의 주요 검증 플랫폼으로 자리매김하고 있음을 보여주는 사례. Horizon Robotics는 차량용 AI 칩에서 로봇 제어 영역으로 사업 확장 중.',
    sourceName: 'Pandaily / Humanoids Daily',
    sourceUrl: 'https://pandaily.com/horizon-robotics-holomotion-2-holobrain-unitree-g1-validation',
    confidence: 'B',
    category: 'tech_spec',
  },

  // ── Agility Robotics (Digit) ──
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Agility Robotics CEO Peggy Johnson, CES 2027 "Leaders in Technology Dinner" 기조연설 — 최신 Digit 세대 쇼케이스 예정 (12/6)',
    summary:
      '2026년 12월 6일 Robotics & Automation News 보도. Agility Robotics CEO Peggy Johnson이 CES 2027(2027년 1월) "Leaders in Technology Dinner" 기조연설자로 확정. 최신 세대 Digit 로봇을 현장에서 쇼케이스할 예정. Agility는 $300M+ 조건부 다년 주문, SPAC(Churchill Capital XI) 합병 통한 상장, GXO·미 공군 등 다각화된 고객 기반을 바탕으로 CES에서 상용화 진척을 대외적으로 시연할 계획.',
    sourceName: 'Robotics & Automation News',
    sourceUrl: 'https://roboticsandautomationnews.com/2026/12/06/agility-robotics-ceo-peggy-johnson-to-keynote-ces-2027-as-robotics-takes-center-stage/108140',
    confidence: 'A',
    category: 'production',
  },
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Agility Digit, 미 공군 항공기 검사 테스트 진입 — Robins AFB에서 Asylon DroneIQ 연동 18개월 계약 (12/3)',
    summary:
      '2026년 12월 3일 Forbes, Robot Report 보도. Agility Robotics가 Asylon Robotics와 협력하여 미 공군 Robins AFB(조지아주)에서 항공기 검사에 Digit를 테스트. 18개월 계약으로 Asylon의 DroneIQ 지휘통제 플랫폼에 Digit를 통합. 초기 투입은 Digit 4, 이후 Digit 5 전환 예정. 물류·창고 외 국방 분야로의 첫 진출 사례. GXO는 추가로 노스캐롤라이나·테네시 2개 사이트에 Digit 확장 예정, 2027년 초 Digit 4 운용 후 Digit 5로 전환 계획.',
    sourceName: 'Forbes / Robot Report',
    sourceUrl: 'https://www.forbes.com/sites/johnkoetsier/2026/12/03/agilitys-digit-humanoid-robot-joins-the-air-force-to-inspect-aircraft/',
    confidence: 'A',
    category: 'partnership',
  },

  // ── Apptronik Apollo ──
  {
    competitorSlug: 'apollo',
    layerSlug: 'biz',
    headline: 'GXO, Apptronik과 Apollo 최대 1,000대 글로벌 배치 LOI 체결 — 4년간 단계적 확장, 2027년 말 북미 첫 상용 배치 (11/12)',
    summary:
      '2026년 11월 12일 Forbes, Supply Chain Digital 보도. GXO Logistics가 Apptronik과 Apollo 휴머노이드 로봇 최대 1,000대를 4년간 글로벌 배치하는 비구속적 의향서(LOI)를 체결. 2027년 확대 시범 후 2027년 말 북미 첫 상용 배치 목표. 성능·안전·운영 KPI 공동 합의 조건. Apollo 2가 현행 플랫폼이나, Apptronik은 2027년 양산·현장 배치용 Apollo 3를 "첫 진정한 제품"으로 준비 중. Jabil 제조 파트너십, Mercedes-Benz 키팅 96% 성공률 실적이 Apollo 3 양산의 기반. 시리즈 A 누적 $9.35억+ (Google, Mercedes-Benz, John Deere 참여).',
    sourceName: 'Forbes / Supply Chain Digital',
    sourceUrl: 'https://www.forbes.com/sites/johnkoetsier/2026/11/12/gxo-doubles-down-on-humanoids-with-plan-for-up-to-1000-apptronik-robots/',
    confidence: 'B',
    category: 'partnership',
  },

  // ── 1X Technologies (NEO) ──
  {
    competitorSlug: 'neo',
    layerSlug: 'hw',
    headline: '1X NEO, 콘크리트 바닥에서 백플립 착지 시연 — CEO Børnich 헤드캠 영상 공개, 텔레오퍼레이션 여부 미명시 (12/4)',
    summary:
      '2026년 12월 4일 Emergent.sh 보도. 1X Technologies CEO Bernt Børnich가 NEO 로봇의 콘크리트 바닥 백플립 착지 3.6초 헤드캠 클립을 공개. 뒤로 회전 후 스쿼트 자세로 안정적 착지. 단, 해당 동작이 텔레오퍼레이션, 스크립트, 또는 학습된 자율 행동인지는 미명시. NEO의 물리적 역량(관절 토크, 균형 제어)의 진전을 시사하나, 자율성 수준에 대한 추가 확인 필요. 12월 개발자 출하 계획과 맞물려 하드웨어 완성도를 어필하는 목적으로 해석.',
    sourceName: 'Emergent.sh',
    sourceUrl: 'https://emergent.sh/news/1x-neo-humanoid-lands-backflip-concrete',
    confidence: 'B',
    category: 'tech_spec',
  },
  {
    competitorSlug: 'neo',
    layerSlug: 'biz',
    headline: 'SoftBank, 1X Technologies 과반 지분 인수 $6B 밸류에이션 협상 중 — 1X 측 $10B 요구 대비 하향, 미확인 (11월)',
    summary:
      '2026년 11월 Startup Fortune 단독 보도. SoftBank가 1X Technologies의 과반 지분(majority stake) 인수를 위해 $6B(60억 달러) 밸류에이션으로 협상 중이라고 보도. 1X 측은 작년 $10B 밸류에이션을 요구했으나 SoftBank는 이를 하회하는 조건을 제시한 것으로 전해짐. 단, 이 보도는 Startup Fortune 단독 소스이며, 타 매체의 교차 확인이 없어 신뢰도 미확인. SoftBank의 로봇 포트폴리오(Boston Dynamics 모회사 Hyundai와의 관계, Pepper 경험 등)와의 시너지가 배경으로 추정.',
    sourceName: 'Startup Fortune',
    sourceUrl: 'https://startupfortune.com/1x-neo-robot-sells-out-preorders-even-after-teleoperation-reveal/',
    confidence: 'E',
    category: 'funding',
  },

  // ── Agibot ──
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: 'Agibot, 수십억 위안 신규 펀딩 라운드 완료 — 밸류에이션 600억 위안(~$9B) 돌파, 국가 AI 산업투자기금 참여 (12/1)',
    summary:
      '2026년 12월 1일 Caijing, BigGo Finance, Longbridge, Dealroom 등 복수 매체 보도. Agibot이 수십억 위안(multi-billion yuan) 규모의 신규 펀딩 라운드를 완료, 밸류에이션이 600억 위안(약 $9B)을 돌파. 국가인공지능산업투자기금(National AI Industry Investment Fund), Fosun, Yongda Auto 등 10여 개 산업·재무 투자자가 참여. 기존 투자자에 Tencent, BYD, JD.com 포함. 2025년 매출 10.5억 위안. 7월 24일 개시한 홍콩 IPO 절차 진행 중이며, Citic Securities·CICC·Morgan Stanley가 주관사. 15,000대 로봇 출하 실적. 중국 수출 규제(12/29 시행)가 IPO 타이밍에 미칠 영향도 변수.',
    sourceName: 'Caijing / BigGo Finance / Longbridge / Dealroom',
    sourceUrl: 'https://finance.biggo.com/news/ddb37dbf-ce53-46ad-ae94-54588058dffa',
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

export async function insertCiUpdate20261208() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-08) ===\n');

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
        collectedAt: '2026-12-08',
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

insertCiUpdate20261208()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
