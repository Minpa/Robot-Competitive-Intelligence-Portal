/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-09
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-09.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-09)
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
    headline: 'Tesla Optimus Gen 3, 당초 일정 대비 8개월 이상 지연 확인 — Humanoids Summit·주주총회 모두 미공개, 출시일 미정 (12/4)',
    summary:
      '2026년 12월 4일 Yahoo Finance, TeslaNorth 보도. Tesla Optimus Gen 3가 당초 2026년 여름 양산 개시 예정에서 8개월 이상 지연되었으며, 12월 1-2일 Humanoids Summit(San Mateo)과 12/3 주주총회 양쪽 모두에서 Gen 3가 미공개. TeslaNorth는 "어느 세대 Optimus가 전시되는지, 예약 가능 여부 모두 미확인"이라 보도. Musk는 주주총회에서 2027 Q4 대규모 양산 목표만 재확인하며 Gen 3 구체 출시일을 명시하지 않음. 현재 Fremont에서 Gen 2 계열(V2.5 추정) 초기 생산만 진행 중.',
    sourceName: 'Yahoo Finance / TeslaNorth',
    sourceUrl: 'https://finance.yahoo.com/markets/stocks/article/teslas-optimus-v3-robot-is-8-months-late-and-musk-still-isnt-saying-when-well-see-it-170918981.html',
    confidence: 'A',
    category: 'production',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'biz',
    headline: 'Tesla Optimus, 런던 Battersea Power Station Glide에서 대중 공개 — 12/5-6 무료 전시, 유럽 2회차 대중 접점 (12/5)',
    summary:
      '2026년 12월 5-6일 Basenor, AutoExpress, SupercarBlondie 보도. Tesla가 런던 Battersea Power Station의 Glide 아이스링크에서 Optimus를 무료 대중 공개. 전시 로봇은 V2.5로 보도되나 Tesla 공식 스펙시트는 미발표. 2025년 12월 Westfield London에 이은 유럽 2회차 대중 전시. 팝콘 서빙 등 간단한 인터랙션 시연을 진행. 단, heise.de는 "느린 AI 어시스턴트, 불안정한 보행"이라 평가하여 현 세대의 한계를 시사.',
    sourceName: 'Basenor / AutoExpress / heise.de',
    sourceUrl: 'https://www.basenor.com/blogs/news/tesla-brings-optimus-v2-5-to-londons-battersea-power-station',
    confidence: 'A',
    category: 'tech_spec',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'sw',
    headline: 'Musk, "2개월 내 Optimus 무편집 실제 환경 인터랙션 영상 공개" 약속 — 자율 AI 역량 시연 의도, 실현 불확실 (12월 초)',
    summary:
      '2026년 12월 초 BigGo Finance 보도. Elon Musk가 Optimus의 무편집(unedited) 실제 환경 인터랙션 영상을 2개월 내에 공개하겠다고 약속. 경쟁사들의 "스테이지드 데모" 비판(특히 Figure AI CEO와의 공방)에 대응하여 Optimus의 자율 AI 역량을 증명하려는 의도로 해석. 구체적 작업 내용, 환경, AI 모델 버전은 미공개. 약 2027년 2월경 영상 공개 예상이나, Musk의 타임라인 약속은 과거 빈번한 지연 이력이 있어 실현 여부 불확실.',
    sourceName: 'BigGo Finance',
    sourceUrl: 'https://finance.biggo.com/news/a7c1b6ff-5d7b-4360-9219-64b5dc185080',
    confidence: 'C',
    category: 'tech_spec',
  },

  // ── Boston Dynamics Atlas ──
  {
    competitorSlug: 'atlas',
    layerSlug: 'hw',
    headline: 'Samsung·LG, Hyundai 주도 휴머노이드 로봇 부품 공급망에 본격 도전 — 액추에이터·배터리·SoC 전방위 경쟁 (12/8)',
    summary:
      '2026년 12월 8일 KED Global 보도. Samsung과 LG가 Hyundai Motor의 Boston Dynamics Atlas 중심 휴머노이드 로봇 부품 공급망 주도권에 본격 도전. Samsung SDI는 울산에 16조 원 투자하여 휴머노이드용 배터리 양산 준비, Samsung Electro-Mechanics는 액추에이터 시장 진출 검토. LG는 Axiom 브랜드로 액추에이터 사업 진출, 자사 Cloid 외 외부 고객 수주도 목표. Hyundai Mobis는 Atlas용 액추에이터 공급 계약 확보 상태로 2028년 30,000대 양산 계획. 한국 정부는 2030년 핵심 부품 국산화율 80% 목표.',
    sourceName: 'KED Global',
    sourceUrl: 'https://kedglobal.com/robotics/newsView/ked202612080008',
    confidence: 'B',
    category: 'partnership',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'biz',
    headline: '중국 상무부, 첨단 보행 로봇·훈련 소프트웨어 수출 통제 12/29 시행 — Unitree G1·H1 등 중국 업체 직접 영향 (11/30 발표)',
    summary:
      '2026년 11월 30일 중국 상무부·해관총서 발표, 12월 1일 TechTimes, SCMP, Bloomberg Government 보도. 첨단 보행 로봇(배터리 포함 약 80kg+, 미포함 65kg+), 고토크 일체형 관절, 로봇 운영체제·시뮬레이션 플랫폼·클라우드-엣지-디바이스 협업 시스템, 데이터 수집·모델 훈련 시스템에 수출 허가제 시행 예정. 완전 금지가 아닌 허가 요건이나, 미국 FCC의 외국산 휴머노이드 수입 금지(7월)에 대한 보복 조치로 해석. Unitree G1(약 35kg)은 하드웨어 체중 기준 미달 가능성이 있으나, 훈련 소프트웨어 통제는 직접 적용 가능. H1(약 47kg)도 유사.',
    sourceName: 'TechTimes / SCMP / Bloomberg Government',
    sourceUrl: 'https://www.techtimes.com/articles/331882/20261201/china-imposes-robot-export-controls-training-software-humanoids-exempt-hardware-tests.htm',
    confidence: 'A',
    category: 'regulation',
  },

  // ── 1X Technologies (NEO) ──
  {
    competitorSlug: 'neo',
    layerSlug: 'biz',
    headline: '1X NEO, 예약 주문 체계 공개 — $20,000 조기 구매 또는 $499/월 구독, 첫해 생산분 5일 만에 완판 (12월)',
    summary:
      '2026년 12월 Particle News, NotebookCheck, Humanoids Daily 보도. 1X Technologies가 NEO 가정용 휴머노이드의 예약 주문 체계를 공개: $200 보증금 후 $20,000 조기 접근 구매 또는 월 $499 구독 선택 가능. 첫해 생산분은 예약 개시 5일 만에 완판. 단, "전문가 모드" 텔레오퍼레이션 의존성에 대해 Wall Street Journal 등이 "느리고 오류 빈발"이라 평가. 개인정보·보안 우려도 제기(1X 직원이 가정 내 로봇을 원격 조종). 미국 내 첫 배송 2026년 말 목표이나 구체 월은 미확인. 개발자 출하는 12월 계획.',
    sourceName: 'Particle News / NotebookCheck / Humanoids Daily',
    sourceUrl: 'https://startupfortune.com/1x-neo-robot-sells-out-preorders-even-after-teleoperation-reveal/',
    confidence: 'B',
    category: 'production',
  },

  // ── Agibot ──
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: 'Agibot 홍콩 IPO, 120일 갭 규정으로 2026년 내 상장 불투명 — HK$400~500억 목표 vs 최근 펀딩 $9B 괴리 (12월)',
    summary:
      '2026년 12월 Caijing, TheRoboticsMedia, openstock 보도. Agibot의 홍콩 IPO가 7/24 절차 개시 이후 지속 진행 중이나, 10월 완료된 수십억 위안 사전 펀딩 라운드와 상장 사이 120일 갭 규정으로 2026년 내 상장이 불투명해진 상황. 목표 밸류에이션은 HK$400~500억($5.1~6.4B)이나, 최근 펀딩 라운드 600억 위안(~$9B) 밸류에이션과의 괴리 존재. CICC, CITIC Securities, Morgan Stanley가 주관사. 12/29 시행 예정인 중국 수출 통제가 IPO 타이밍과 밸류에이션에 미칠 추가 불확실 요소.',
    sourceName: 'Caijing / TheRoboticsMedia / openstock',
    sourceUrl: 'https://theroboticsmedia.com/article/agibot-hong-kong-ipo-40-50-billion-valuation-cicc-citic-morgan-stanley-september-2026',
    confidence: 'C',
    category: 'funding',
  },
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: '중국 수출 통제(12/29 시행), Agibot 해외 확장·IPO에 이중 리스크 — 훈련 소프트웨어 통제 직접 적용 가능성 (12/1)',
    summary:
      '2026년 12월 1일 SCMP, Analytics India Magazine 보도. 12/29 시행 예정인 중국 첨단 로봇 수출 통제가 Agibot의 해외 확장과 홍콩 IPO에 이중 리스크로 작용. A3 풀사이즈 휴머노이드(55kg)는 하드웨어 체중 기준(배터리 미포함 65kg)에 미달 가능성이 있으나, 훈련 소프트웨어·시뮬레이션 플랫폼·데이터 수집 시스템 통제는 직접 적용 가능. 말레이시아 경험센터(1월 오픈) 등 해외 거점 운영에도 영향 예상. SCMP 인용 애널리스트는 "해외 제조 이전으로 하드웨어 우회 가능"이라 분석하나, 소프트웨어 통제는 우회가 곤란하다고 지적.',
    sourceName: 'SCMP / Analytics India Magazine',
    sourceUrl: 'https://www.scmp.com/tech/tech-war/article/3376470/chinas-new-robotics-export-controls-will-harm-us-innovation-analysts-warn',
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

export async function insertCiUpdate20261209() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-09) ===\n');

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
        collectedAt: '2026-12-09',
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

insertCiUpdate20261209()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
