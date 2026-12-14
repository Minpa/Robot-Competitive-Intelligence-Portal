/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-14
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-14.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-14)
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
    headline: 'Tesla, Fremont 공장 Optimus 생산라인 가동 — 주당 2,000~2,500대 목표 램프업 (12월)',
    summary:
      'Tesla가 Q3 2026 주주 보고에서 Fremont 공장의 Optimus 생산 가동을 확인. Model S/X 생산 종료 후 확보한 공간에서 가동 중이며, 연간 100만대 설계 용량. 12월 중 주당 2,000~2,500대 램프업 목표가 Wisevoter를 통해 보도되었으나 Tesla 공식 확인 불가. 10월 초기 가동 시 수율 문제로 주당 약 1,000대 수준이었던 것으로 알려짐. 2026년 전체 생산분은 내부 Alpha 하드웨어이며 외부 판매는 2027년 말 예정.',
    sourceName: 'Technology.org / Wisevoter / DriveTeslaCanada',
    sourceUrl: 'https://wisevoter.com/world/us/2026/12/12/tesla-optimus-robot-production-ramp-december',
    confidence: 'B',
    category: 'production',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'hw',
    headline: 'Tesla Giga Texas에 Optimus 전용 Giga Press 기초공사 착수 — 연간 1,000만대 규모 계획 (11월)',
    summary:
      '2026년 11월 말 TeslaOracle 보도. Tesla가 Giga Texas에 Optimus 로봇 대량생산을 위한 Giga Press 기초공사를 시작. 연간 1,000만대 생산 규모의 제2 생산시설로 계획. Fremont의 100만대 용량 대비 10배 규모. 상업용 Beta 모델은 AI5 칩 기반으로 2027년 4월경 예상되나 Gen 3 공개일은 여전히 미확정 상태. 중국 공급업체 감사가 Gen 3 양산 준비와 맞물려 진행 중이라는 보도도 있음.',
    sourceName: 'TeslaOracle / Memesita / Optimusk.blog',
    sourceUrl: 'https://www.teslaoracle.com/2026/11/27/tesla-tsla-lays-giga-press-foundations-for-optimus-production-at-giga-texas/',
    confidence: 'C',
    category: 'production',
  },

  // ── Boston Dynamics Atlas ──
  {
    competitorSlug: 'atlas',
    layerSlug: 'biz',
    headline: 'Boston Dynamics Atlas, GlobalFoundries 반도체 팹 배치 확정 — 자동차 산업 외 첫 확장 (11월)',
    summary:
      '2026년 11월 서울경제 영문판 보도. GlobalFoundries가 Boston Dynamics의 초기 도입 프로그램(early adopter program)에 합류, 2027년 초부터 반도체 팹에 Atlas를 배치. 자동차 산업(Hyundai) 외 최초의 고객 확장 사례. 배치 대수는 미공개. 기존에 Hyundai 및 Google DeepMind와의 2026년 배치가 계획되어 있었으며, 2027년부터 추가 고객 온보딩 예정. 현재까지 단가는 공개되지 않음.',
    sourceName: 'Seoul Economic Daily / Boston Dynamics blog / Humanoid Analytics',
    sourceUrl: 'https://en.sedaily.com/economy/2026/11/18/boston-dynamics-atlas-moves-from-car-plants-to-chip-fabs',
    confidence: 'B',
    category: 'partnership',
  },
  {
    competitorSlug: 'atlas',
    layerSlug: 'hw',
    headline: 'Boston Dynamics, CES 2026에서 Atlas 상업 버전 공개 — 물류 핸들링/주문 이행용 (1월)',
    summary:
      '2026년 1월 CES에서 Boston Dynamics가 산업용 Atlas 상업 버전을 공개. 소재 핸들링(material handling) 및 주문 이행(order fulfillment)이 주 용도. Boston 본사에서 생산 시작. 한편, 애널리스트들은 "2026년 배치가 예정되어 있지만 현재까지 공개된 증거는 내부 테스트 및 초기 약정 배치 수준에 가깝다"고 평가.',
    sourceName: 'Boston Dynamics blog / IMechE / AI2.work',
    sourceUrl: 'https://bostondynamics.com/blog/boston-dynamics-unveils-new-atlas-robot-to-revolutionize-industry/',
    confidence: 'A',
    category: 'tech_spec',
  },

  // ── Figure AI ──
  {
    competitorSlug: 'figure',
    layerSlug: 'biz',
    headline: 'Nvidia, Figure AI에 $1B 추가 투자 논의 — 기존 $39B 밸류에이션에서 추가 확대 가능 (12월)',
    summary:
      '2026년 12월 eWeek, PeterTheil.com 보도. Nvidia가 Figure AI에 10억 달러 추가 투자를 논의 중이라는 보도. 2025년 9월 Series C($39B 밸류에이션) 이후 후속 라운드 가능성. 아직 거래 조건이 확정되지 않았으며 미확인 상태. Figure AI의 총 조달 규모는 약 $1.9B이며, BMW가 앵커 고객으로 Figure 03 초기 40대 플릿을 운영 중. 2026년 4월 기준 350대 이상 출하, 시간당 1대 생산 속도 달성.',
    sourceName: 'eWeek / PeterTheil.com / Sacra',
    sourceUrl: 'https://www.eweek.com/news/nvidia-figure-ai-1-billion-investment-humanoid-robots/',
    confidence: 'C',
    category: 'funding',
  },
  {
    competitorSlug: 'figure',
    layerSlug: 'sw',
    headline: 'Figure AI, Nscale과 최대 100,000 Nvidia Vera Rubin GPU 접근 계약 체결 — 2027년 하반기 초기 배치 (9월)',
    summary:
      '2026년 9월 Figure AI가 Nscale과 계약 체결, 최대 100,000개의 Nvidia Vera Rubin GPU에 접근. 2027년 하반기 초기 배치 계획. Helix VLA(Vision-Language-Action) 모델 프리트레이닝용으로 활용 예정. Brookfield가 전략 파트너로서 Helix 프리트레이닝 데이터셋 작업 지원. 2025년 2월 OpenAI 협업 종료 후 AI 수직 통합 전략 추진 중.',
    sourceName: 'Forge Global / Hokai.io / Wikipedia',
    sourceUrl: 'https://forgeglobal.com/insights/figure-ai-robotics-growth-2026/',
    confidence: 'B',
    category: 'partnership',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'biz',
    headline: 'Unitree G1 누적 생산 10,000~20,000대 — "세계 최다 판매 휴머노이드" 주장 (10월)',
    summary:
      '2026년 10월 세계 물리 AI 컨퍼런스에서 Unitree 창업자 왕싱싱이 G1의 누적 출하량이 약 10,000~20,000대라고 발표, 세계 최다 판매 휴머노이드라고 주장. 2026년 9월에는 G1+ 업그레이드 모델을 세전 $15,000에 출시. 한편 G1의 보안 취약점(UniPwn Bluetooth 결함, 중국 서버 데이터 전송 의혹)이 Alias Robotics 등에 의해 보고되어 보안 우려 지속.',
    sourceName: 'BigGo Finance / Gagadget / Robot24 / Humanoid Guide',
    sourceUrl: 'https://finance.biggo.com/news/1ddaa1e1-ec43-40b3-80d4-213790a46358',
    confidence: 'B',
    category: 'production',
  },
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'safety',
    headline: '중국 다리형 로봇 수출 허가제 도입 (12/29 시행) — Unitree G1/B2 직접 영향 (12월)',
    summary:
      '2026년 12월 1일 발효 예정인 중국 상무부 수출통제 규정으로, 다리형 로봇(로봇견, 휠레그 포함) 수출에 허가제 도입. 고토크 관절, 훈련 소프트웨어 4종, 10개 관련 기술도 이중용도 수출통제 목록에 추가. TechTimes 보도에 따르면 훈련 소프트웨어는 대상이나 하드웨어 테스트는 면제. Unitree의 해외 매출 비중이 40% 이상인 점이 리스크 요인.',
    sourceName: 'TechTimes / The Next Web',
    sourceUrl: 'https://www.techtimes.com/articles/331882/20261201/china-imposes-robot-export-controls-training-software-humanoids-exempt-hardware-tests.htm',
    confidence: 'A',
    category: 'regulation',
  },

  // ── Agility Robotics (Digit) ──
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Agility Robotics Digit, 미 공군 항공기 검사 계약 수주 — Asylon Robotics 파트너, 18개월 계약 (12월)',
    summary:
      '2026년 12월 Forbes 보도. Agility Robotics의 Digit이 Asylon Robotics를 통해 미 공군 수백만 달러 규모의 계약 수주. 조지아주 Robins 공군기지에서 18개월간 항공기 검사 임무 수행 예정. 창고 물류를 넘어 군수 분야로의 첫 확장. GXO와의 창고 배치 확대(노스캐롤라이나, 테네시 추가), $300M+ 사전주문 확보와 함께 상업적 모멘텀 가속.',
    sourceName: 'Forbes / Agility Robotics 공식 / The Robot Report',
    sourceUrl: 'https://www.forbes.com/sites/johnkoetsier/2026/12/03/agilitys-digit-humanoid-robot-joins-the-air-force-to-inspect-aircraft/',
    confidence: 'A',
    category: 'partnership',
  },
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'GXO-Agility, Digit 배치 확대 — 2027년 초 노스캐롤라이나·테네시 2개 사이트 추가 (10월)',
    summary:
      '2026년 10월 26일 GXO Logistics와 Agility Robotics가 Digit 휴머노이드 배치를 미국 2개 사이트 추가로 확대 발표. Statesville NC 및 Lebanon TN에 2027년 초 배치 시작, 초기 Digit 4 운용 후 Digit 5로 전환 예정. 조지아 Flowery Branch 시설에서 10만개 이상 토트를 처리한 실적 기반. 2024년 6월 체결된 다년간 RaaS(Robots-as-a-Service) 계약의 확대.',
    sourceName: 'Unite.AI / Automated Warehouse Online / Stock Titan',
    sourceUrl: 'https://www.unite.ai/gxo-agility-robotics-expand-digit-humanoid-deployments-to-more-u-s-sites/',
    confidence: 'A',
    category: 'partnership',
  },

  // ── Apptronik Apollo ──
  {
    competitorSlug: 'apollo',
    layerSlug: 'hw',
    headline: 'Apptronik Apollo 2 공개 — 이족·바퀴형 2가지 버전, Mercedes-Benz·GXO와 운용 중 (6월)',
    summary:
      '2026년 6월 30일 Apptronik이 Apollo 2를 이족(bipedal)과 바퀴형(wheeled) 2가지 버전으로 공개. Mercedes-Benz 공장에서 부품 키팅 작업에 투입(Google DeepMind Gemini Robotics 2.5 기반, 96% 성공률 보고). GXO는 2027년 시험 성공 시 최대 1,000대 도입 의향서(LOI) 체결. Jabil이 제조 파트너. $520M 조달($5B 밸류에이션) 보도 있으나 1차 출처 미확인.',
    sourceName: 'PhysicalAILab / The Gadgeteer / Apptronik.com',
    sourceUrl: 'https://physicalailab.io/en/apptronik-apollo-2-2026-customers-funding-buy/',
    confidence: 'B',
    category: 'tech_spec',
  },
  {
    competitorSlug: 'apollo',
    layerSlug: 'biz',
    headline: 'GXO, Apptronik Apollo 창고 시험 확대 의향서 체결 — 성공 시 최대 1,000대 (11월)',
    summary:
      '2026년 11월 The Gadgeteer 보도. GXO Logistics가 Apptronik과 Apollo 휴머노이드 창고 시험 확대 의향서(LOI) 체결. 2027년 시험 목표 달성 시 최대 1,000대 규모로 확대 경로. 단, 구매 주문이 아니며 계약 금액이나 배치 사이트는 미공개. GXO가 Digit(Agility)과 Apollo(Apptronik) 모두를 시험하는 듀얼 소싱 전략 주목.',
    sourceName: 'The Gadgeteer / Apptronik',
    sourceUrl: 'https://the-gadgeteer.com/2026/11/16/gxo-apptronik-apollo-1000-humanoids-2027-trials/',
    confidence: 'B',
    category: 'partnership',
  },

  // ── 1X Technologies (NEO) ──
  {
    competitorSlug: 'neo',
    layerSlug: 'biz',
    headline: '1X Technologies, EQT와 최대 10,000대 NEO 공급 파트너십 — 2026~2030년 300개 기업 대상 (2026)',
    summary:
      '1X Technologies가 EQT와 파트너십 체결, 2026~2030년 사이 300개 이상 기업에 최대 10,000대의 NEO 휴머노이드 로봇을 공급하는 계약. Hayward 공장에서 2026년 4월 풀스케일 생산 개시. Early Access 가격 $20,000, 구독 $499/월. 10,000건 이상 예약 접수 보도. 2024년 $100M Series B 이후 2025년 9월 $10B 밸류에이션으로 최대 $1B 추가 조달 추진(미확인). SoftBank 과반 지분 인수 논의($6B)도 보도되었으나 미확정.',
    sourceName: 'Interesting Engineering / 1X.tech / Humanoids Daily',
    sourceUrl: 'https://interestingengineering.com/ai-robotics/1x-to-deploy-humanoid-robots-for-warehouses',
    confidence: 'B',
    category: 'partnership',
  },
  {
    competitorSlug: 'neo',
    layerSlug: 'biz',
    headline: '1X NEO, 개발자·소비자 대상 12월 출하 개시 발표 — 실제 배송 완료 미확인 (10월 발표)',
    summary:
      '2026년 10월 Runtime 2026 컨퍼런스에서 1X CEO Bernt Børnich가 NEO의 12월 개발자/소비자 출하를 발표. CDO도 "연내 선별 고객 출하" 확인. 그러나 12월 14일 현재 실제 고객 배송 완료 확인 보도 없음. 11월 한 보도에서는 "2026년 배송 실적 여전히 0건"이라 지적. Kind Humanoid 인수 및 World Model Lab 출범 등 기술 역량 확대도 병행.',
    sourceName: 'Humanoids Daily / Notebookcheck',
    sourceUrl: 'https://www.humanoidsdaily.com/news/1x-neo-developers-december-runtime-2026-bornich',
    confidence: 'C',
    category: 'production',
  },

  // ── Agibot ──
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: 'AgiBot, 수십억 위안 신규 펀딩 완료 — 밸류에이션 600억 위안(~$9B) 돌파 (12월)',
    summary:
      '2026년 12월 Caijing/Global Times 보도. AgiBot이 수십억 위안 규모의 신규 펀딩 라운드를 완료, 밸류에이션이 600억 위안(약 $9B)을 돌파. 국가 인공지능 산업투자펀드, Cathay Capital 등 10곳 이상의 산업 투자자 참여. 기존 투자자에 Tencent, BYD, JD.com, Sequoia China 포함. 10차 이상의 펀딩 라운드 완료. Counterpoint Research에 따르면 2026년 상반기 약 9,700대 출하(시장점유율 43.1%).',
    sourceName: 'Global Times / Dealroom / BigGo Finance / InforCapital',
    sourceUrl: 'https://www.globaltimes.cn/page/202612/1375420.shtml',
    confidence: 'B',
    category: 'funding',
  },
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: 'AgiBot, LG전자·미래에셋으로부터 전략 투자 유치 (8월 2025)',
    summary:
      '2025년 8월 AgiBot이 LG전자 및 미래에셋으로부터 전략적 투자를 유치했다고 Reuters를 통해 발표. 투자 규모 및 재무 세부 사항은 미공개. LG전자의 로봇 사업 전략과 연계된 전략적 투자로 해석. AgiBot은 홍콩 IPO도 검토 중이라는 보도 있음(밸류에이션 $6.4B 목표, 미확인).',
    sourceName: 'Robotics and Automation News / Reuters',
    sourceUrl: 'https://roboticsandautomationnews.com/2025/08/04/agibot-secures-strategic-investment-from-lg-electronics-and-mirae-asset/93485/',
    confidence: 'A',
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

export async function insertCiUpdate20261214() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-14) ===\n');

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
        collectedAt: '2026-12-14',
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

insertCiUpdate20261214()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
