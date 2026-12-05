/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-05
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-05.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-05)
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
    headline: 'Tesla, Fremont Optimus 생산라인 설치·시운전 완료 — 연간 100만대 규모 설계, 2026 주주총회서 공개 (12/3)',
    summary:
      '2026년 12월 3일 Drive Tesla Canada, Electrek 보도. Tesla가 2026년 주주총회에서 Fremont 공장의 Optimus 전용 생산라인 설치 및 시운전 완료를 공식 발표. 해당 라인은 연간 100만대 생산 용량으로 설계되었으나, 현재 실제 생산량은 초기 단계. 이는 Giga Texas의 대규모 시설(약 700만 평방피트, 셸 65% 조립 완료)에 이은 두 번째 생산 거점. Musk는 "유용한 로봇의 대규모 생산"을 2027년 Q4로 예상하며, 외부 기업 대상 산업용(위험·반복·24시간 작업) 출하를 목표로 함. 12월 주문 접수 보도는 Musk가 직접 부인.',
    sourceName: 'Drive Tesla Canada / Electrek / Gizbot',
    sourceUrl: 'https://driveteslacanada.ca/news/tesla-optimus-fremont-production-line-commissioned/',
    confidence: 'A',
    category: 'production',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'biz',
    headline: 'Musk, Optimus가 Tesla 매출의 80%를 차지할 것 — 주주총회 발언, Gen 3 공개일 미확정 (12/4)',
    summary:
      '2026년 12월 3-4일 Gizbot, TeslaNorth 보도. Elon Musk가 2026년 주주총회에서 장기적으로 Optimus가 Tesla 매출의 약 80%를 점유할 것이라 발언. 동시에 Optimus Gen 3의 공식 공개일이나 예약 접수 일정은 확정되지 않았음을 TeslaNorth가 12/4 Humanoids Summit 관련 기사에서 확인. Gen 3는 현재 Fremont 라인에서 "초기 생산" 중인 Gen 2 이후 버전으로 추정되나 구체적 스펙은 미공개. Musk의 매출 전망은 장기 비전이며, 현재 Optimus의 상용 배치 실적은 Tesla 내부 테스트에 한정.',
    sourceName: 'Gizbot / TeslaNorth',
    sourceUrl: 'https://teslanorth.com/2026/12/04/tesla-optimus-gen-3-humanoids-summit/',
    confidence: 'A',
    category: 'production',
  },

  // ── Boston Dynamics Atlas ──
  {
    competitorSlug: 'atlas',
    layerSlug: 'biz',
    headline: 'Boston Dynamics Atlas, GlobalFoundries 반도체 팹에서 2027년 초 시범 운용 예정 — 자동차 외 첫 산업 확장 (12/3)',
    summary:
      '2026년 12월 3일 Polis Analysis 보도. Boston Dynamics가 반도체 제조사 GlobalFoundries와 협력하여 2027년 초부터 Atlas 휴머노이드 로봇을 반도체 팹 시설에서 시범 운용할 예정. 이는 Atlas의 자동차(Hyundai) 외 첫 산업 영역 확장. 이후 2028년부터 Hyundai 공장 본격 배치 계획도 언급. 단, 이 보도는 단일 유료 구독 매체(Polis Analysis)에서 나온 것으로 공식 확인 필요. Hyundai Mobis는 별도로 CES 2027에서 Atlas 액추에이터 포함 27개 모빌리티 기술을 전시할 계획.',
    sourceName: 'Polis Analysis / The Elec',
    sourceUrl: 'https://polisanalysis.substack.com/p/tech-intelligence-briefing-boston',
    confidence: 'C',
    category: 'partnership',
  },
  {
    competitorSlug: 'atlas',
    layerSlug: 'hw',
    headline: 'Hyundai Mobis, CES 2027에서 Atlas 로봇 액추에이터 포함 27개 모빌리티 기술 전시 예고 (12/4)',
    summary:
      '2026년 12월 4일 The Elec 보도. Hyundai Mobis가 CES 2027에서 Boston Dynamics Atlas 휴머노이드 로봇용 핵심 액추에이터를 포함한 27개 신규 모빌리티 기술을 공개할 계획. Hyundai Mobis는 Atlas의 관절 액추에이터 공급사로 확인되었으며, 이는 HMG(현대자동차그룹) 내 로봇-자동차 부품 통합 전략의 일환. CES 2026에서 Atlas 양산형 공개 후 약 1년 만의 대규모 기술 업데이트 전시.',
    sourceName: 'The Elec',
    sourceUrl: 'https://thelec.net/news/articleView.html?idxno=16151',
    confidence: 'B',
    category: 'tech_spec',
  },

  // ── Figure AI ──
  {
    competitorSlug: 'figure',
    layerSlug: 'hw',
    headline: 'Figure 03 BotQ 공장, 시간당 1대 생산 달성 — 350대 이상 출하, 120일 내 24배 처리량 향상 (11-12월)',
    summary:
      '2026년 11-12월 eWeek, Emergent.sh 보도. Figure AI의 BotQ 공장이 Figure 03를 시간당 1대(기존 하루 1대 대비 24배 향상) 속도로 생산하며, 총 350대 이상을 출하. 120일 미만의 기간에 이룬 처리량 개선. Figure 02는 공식 퇴역(retired)되어 Figure 03가 유일한 현행 생산 모델. Figure 03는 2025년 10월 발표된 재설계 감각 시스템과 핸드, 가정용 폼팩터, 낮은 제조단가를 특징으로 함. CEO Brett Adcock은 가정용 월 $600 리스 계획을 언급한 바 있으나 공식 가격은 미확정.',
    sourceName: 'eWeek / Emergent.sh / Figure AI Official',
    sourceUrl: 'https://www.figure.ai/news/ramping-figure-03-production',
    confidence: 'A',
    category: 'production',
  },

  // ── Agility Robotics (Digit) ──
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Asylon Robotics, 미 공군 SBIR 계약 수주 — Digit 휴머노이드를 Robins AFB 항공기 검사에 투입, 최초 군사 분야 시험 (12/3)',
    summary:
      '2026년 12월 3일 Forbes, GlobeNewsWire, TheAIInsider 보도. Asylon Robotics가 미 공군으로부터 $1,999,698 규모의 SBIR Phase II 직접 계약을 수주하여, Agility Robotics의 Digit 휴머노이드를 조지아주 Robins 공군기지에서 항공기 검사에 투입할 예정. 18개월 프로젝트로 Asylon의 드론·로봇 도그와 Digit을 통합 운용. 이는 Digit의 물류 창고 외 최초의 비물류 시험 배치이자, IPO 이후 첫 신규 고객 확보 사례. 발표 후 Agility 주가 약 8% 상승(시간외 거래).',
    sourceName: 'Forbes / GlobeNewsWire / TheAIInsider',
    sourceUrl: 'https://www.forbes.com/sites/johnkoetsier/2026/12/03/agilitys-digit-humanoid-robot-joins-the-air-force-to-inspect-aircraft/',
    confidence: 'A',
    category: 'partnership',
  },
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Agility Robotics, Digit 5 확정 주문 $3억+ 달성 — 30개 이상 기업 파이프라인, GXO 2개 추가 사이트 확장 (11-12월)',
    summary:
      '2026년 11-12월 GeekWire, Robotics & Automation News 종합. Agility Robotics가 Digit 5에 대해 $3억 이상의 확정 다년 주문(committed multi-year orders)을 확보하고, 30개 이상의 잠재 기업 고객 파이프라인을 보유. GXO는 11월 Digit을 미국 내 2개 추가 사이트로 확장하기로 합의. Digit 5는 연속 가반하중 50lb(22.7kg), 7.2ft 수직 도달거리, 급속 충전 배터리, 교체형 엔드이펙터를 탑재하며, 20시간 이상 연속 운용 가능. BTIG가 Buy 등급 $12 목표가로 커버리지 개시.',
    sourceName: 'GeekWire / Robotics & Automation News',
    sourceUrl: 'https://www.geekwire.com/2026/agilitys-new-digit-5-robot-lifts-50-pounds-works-20-hours-a-day-and-operates-alongside-people/',
    confidence: 'B',
    category: 'production',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'safety',
    headline: 'Unitree G1 보안 취약점 연구 공개 — Bluetooth 루트 접근(CVE-2025-60250/60251) 및 중국 서버 텔레메트리 전송 확인 (2026 하반기)',
    summary:
      '2026년 하반기 Pandaily, 보안 연구자 보도. 보안 연구진이 Unitree G1 EDU에서 Bluetooth를 통한 루트 접근 취약점(CVE-2025-60250, CVE-2025-60251)을 공개. Go2, B2, G1, H1 전 모델에 영향. 별도로 G1의 중국 서버로의 지속적 텔레메트리 데이터 전송이 확인되었으며, B2의 데이터 트래픽에 대한 공개 감사는 미실시 상태. Unitree는 보안 패치 업데이트를 예고했으나 적용 완료 여부는 미확인. 미국 FCC Covered List 정책과 맞물려 보안 우려가 확대될 소지.',
    sourceName: 'Pandaily / 보안 연구자 보고',
    sourceUrl: 'https://pandaily.com/unitree-robotics-addresses-robot-security-flaw-update-imminent',
    confidence: 'B',
    category: 'regulation',
  },
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'biz',
    headline: 'Unitree G1 기네스 세계 기록 — 151대 로봇 선전 동시 댄스, FCC 인증 확보로 미국 판매 유지 (11/17)',
    summary:
      '2026년 11월 17일 복수 매체 보도. Unitree G1을 포함한 151대 로봇이 중국 선전에서 기네스 세계 기록(최대 규모 동시 로봇 댄스)을 수립. 한편 Unitree는 G1, H2, Go2, B2, A2 등 주요 모델이 미국 FCC Covered List 정책 시행 전 FCC 인증을 확보하여, 기존 재고 기반 미국 판매는 유지 가능하나 신모델은 제한을 받을 전망. G1+ 업그레이드 버전은 2026년 9월 RMB 95,000(약 $13,000)에 출시되어 관절·인지 하드웨어·HRI 시스템 개선.',
    sourceName: 'Humanoids Daily / 복수 매체',
    sourceUrl: 'https://www.humanoidsdaily.com/companies/unitree-robotics',
    confidence: 'B',
    category: 'production',
  },

  // ── Apptronik Apollo ──
  {
    competitorSlug: 'apollo',
    layerSlug: 'biz',
    headline: 'Apptronik, Google DeepMind Gemini Robotics 모델 기반 차세대 Apollo 개발 협력 — GXO 1,000대 LOI 배경 (11-12월)',
    summary:
      '2026년 11-12월 Forbes, Humanoids Daily 종합. Apptronik이 Google DeepMind와 협력하여 Gemini Robotics 모델을 기반으로 한 차세대 휴머노이드 로봇 개발을 진행 중. 이는 GXO의 최대 1,000대 Apollo LOI(11/12), Mercedes-Benz 키팅 작업 96% 성공률 실증, Jabil 제조 파트너십과 함께 Apollo 3(2027년 공개 예정) 양산의 핵심 AI 기반. 총 자금 조달 규모는 약 $9.35억(Google, Mercedes-Benz, John Deere 등 참여). DeepMind 협력으로 자율 작업 능력 향상이 기대되나 구체적 통합 일정은 미공개.',
    sourceName: 'Forbes / Humanoids Daily / Apptronik Official',
    sourceUrl: 'https://apptronik.com/news-collection/apptronik-collaborates-with-nvidia',
    confidence: 'B',
    category: 'partnership',
  },

  // ── 1X Technologies (NEO) ──
  {
    competitorSlug: 'neo',
    layerSlug: 'hw',
    headline: '1X NEO, 콘크리트 위 백플립 성공 영상 공개 — CEO "Safe ≠ Less Capable" 주장, 12월 개발자 출하 재확인 (12/3)',
    summary:
      '2026년 12월 3일 Interesting Engineering, AIWeekly, Humanoids Daily 보도. 1X Technologies CEO Bernt Børnich가 NEO의 3.6초 콘크리트 백플립 영상(헤드캠 촬영)을 공개하며 "안전하다고 능력이 떨어지는 것은 아니다"라고 발언. 2025년 6월의 느린 조깅 시연(모션캡처 재생) 대비 극적인 역학 능력 향상. 단, 범용 컨트롤러인지 데모 전용 궤적인지는 미공개. 동시에 CDO가 12월 중 일부 고객 대상 출하를 재확인. 사전주문 10,000대가 5일 만에 매진된 실적, EA 가격 $20,000 및 $499/월 구독 모델 유지.',
    sourceName: 'Interesting Engineering / AIWeekly / Humanoids Daily',
    sourceUrl: 'https://interestingengineering.com/ai-robotics/humanoid-lands-a-backflip',
    confidence: 'A',
    category: 'tech_spec',
  },

  // ── Agibot ──
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: 'Mitsubishi Estate, 도쿄 오피스에서 AgiBot A3 Ultra·G2 휴머노이드 물류 시험 개시 — 2027년 2월까지 운용 (12/2)',
    summary:
      '2026년 12월 2-3일 TheAIInsider, TechLantis 보도. 미쓰비시 부동산(Mitsubishi Estate)이 도쿄 혁신 플랫폼과 협력하여 11월 16일부터 AgiBot의 이족보행형 A3 Ultra와 바퀴형 G2 휴머노이드를 도쿄 오피스에서 시험 운용 개시. 물체 핸들링, 카트 이동, 내비게이션, 작업자 상호작용 등을 테스트하며 2027년 2월 말까지 진행. 일본 대형 부동산사의 휴머노이드 도입 시험으로 아태 시장 확장 사례. AgiBot은 2026년 3월 기준 누적 10,000대 출하, 홍콩 IPO(2026 Q3 추진) 중. 중국 수출 규제(12/29 시행)로 G2 Max 등 대형 모델의 해외 수출 시 상무부 허가 필요 가능성.',
    sourceName: 'TheAIInsider / TechLantis',
    sourceUrl: 'https://theaiinsider.tech/2026/12/03/mitsubishi-estate-begins-testing-agibot-humanoid-robots-for-logistics-operations/',
    confidence: 'B',
    category: 'partnership',
  },

  // ── 시장 전체 동향 ──
  {
    competitorSlug: 'optimus',
    layerSlug: 'biz',
    headline: 'Goldman Sachs, 2035년 휴머노이드 연간 650만대 출하 전망 — 기존 대비 5배 상향, 시장 $87.8억 규모 (12/1)',
    summary:
      '2026년 12월 1일 GlobeNewsWire 보도. Goldman Sachs가 2035년 연간 휴머노이드 로봇 출하량 전망을 650만대로 약 5배 상향 조정. Research Nester 보고서는 동 시장이 2035년까지 $87.8억(USD 8.78B)에 달할 것으로 전망. 성장 동인으로 파운데이션 AI 모델, 중국의 대량 생산, 공장 파일럿 배치를 꼽음. 이는 Tesla, Figure, Unitree, Agility 등 주요 플레이어의 양산 가속화와 맞물린 전망. 중국 기업이 2026년 상반기 글로벌 휴머노이드 출하의 97%를 차지한다는 데이터도 함께 보도.',
    sourceName: 'GlobeNewsWire / Research Nester',
    sourceUrl: 'https://www.globenewswire.com/news-release/2026/12/01/3413117/0/en/humanoid-robot-market-to-reach-usd-8-78-billion-by-2035-as-foundation-ai-models-chinese-volume-production-and-factory-pilots-move-humanoids-from-demos-to-deployment.html',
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

export async function insertCiUpdate20261205() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-05) ===\n');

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
        collectedAt: '2026-12-05',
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

insertCiUpdate20261205()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
