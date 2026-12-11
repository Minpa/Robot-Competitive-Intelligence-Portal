/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-12-11
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-12-11.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-12-11)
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
  // ── Unitree (중국 수출 규제) ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'safety',
    headline: '중국, 다리형 로봇 수출 허가제 도입 — 12/29 시행, Unitree B2 속도 기준 초과 해당, 주가 8% 급락 (11/30 발표)',
    summary:
      '2026년 11월 30일 중국 상무부가 다리형 로봇(로봇견, 휠레그 포함) 수출에 대해 허가제를 도입한다고 발표, 12월 29일 시행. 고토크 관절, 4종 소프트웨어, 10개 관련 기술도 이중용도 수출통제 목록에 추가. Unitree B2 산업용 쿼드러펙은 공개 스펙 기준으로 신규 속도 임계값을 초과하여 수출 허가 대상에 해당. 발표 다음 거래일 Unitree 주가 약 8% 하락. Unitree 측은 "영향 평가 중"이라 밝혔으며, 해외 매출 비중이 전체의 40% 이상인 점이 리스크. Citi는 "중국 휴머노이드 공급망에 즉각적 영향 없음"이라 평가하면서도 지정학적 리스크 확대를 경고. 경량 연구용 모델은 대부분 면제될 것으로 분석.',
    sourceName: 'The Next Web / DevDiscourse / Business Today MY / Reuters-CNA',
    sourceUrl: 'https://thenextweb.com/news/china-robot-export-controls-legged-robots-joints-software',
    confidence: 'A',
    category: 'regulation',
  },

  // ── Tesla Optimus ──
  {
    competitorSlug: 'optimus',
    layerSlug: 'biz',
    headline: 'Tesla Optimus V2.5, 런던 Battersea Power Station에서 첫 영국 공개 — 12/5~6 이틀간 일반 대중 체험 (12/5)',
    summary:
      '2026년 12월 5~6일 Tesla가 런던 Battersea Power Station에서 Optimus V2.5를 영국 일반 대중에 처음 공개. 미국 외 지역에서의 대중 대면 전시 사례. 2일간 진행된 이벤트에서 참석자들이 로봇을 직접 체험. 단, 보도 출처가 Basenor 단일 소스이며, Tesla 공식 발표 확인 불가. Gen 3 공개 전 V2.5 플랫폼의 글로벌 홍보 활동으로 해석.',
    sourceName: 'Basenor',
    sourceUrl: 'https://www.basenor.com/blogs/news/tesla-brings-optimus-v2-5-to-londons-battersea-power-station',
    confidence: 'C',
    category: 'production',
  },
  {
    competitorSlug: 'optimus',
    layerSlug: 'hw',
    headline: 'Tesla Optimus Gen 3, Humanoids Summit에서도 공개일 미확정 — V3 8개월 이상 지연, "마무리 작업 중" 반복 (12/4)',
    summary:
      '2026년 12월 4일 TeslaNorth, Yahoo Finance 보도. Humanoids Summit 프로그램에 Optimus가 포함되었으나 Tesla는 Gen 3의 공개일이나 예약 개시 일정을 여전히 확정하지 않음. Yahoo Finance는 "V3가 8개월 이상 지연되었으며 Musk가 여전히 공개 시점을 말하지 않고 있다"고 보도. 초기 2026년 Q1 공개 목표는 미달. Musk는 "마무리 작업 중(finishing touches)"이라고 반복 발언. 한편 Tesla 앱 코드에서 Gen 3 디자인이 유출(손 자유도 22DOF, Gen 2의 11DOF 대비 2배)되었으나 공식 확인은 없음. 중국 공급업체 감사(supplier audit)가 Gen 3 양산 준비와 맞물려 진행 중이라는 보도도 있음.',
    sourceName: 'TeslaNorth / Yahoo Finance / DriveTeslaCanada / NotATeslaApp',
    sourceUrl: 'https://finance.yahoo.com/markets/stocks/article/teslas-optimus-v3-robot-is-8-months-late-and-musk-still-isnt-saying-when-well-see-it-170918981.html',
    confidence: 'B',
    category: 'tech_spec',
  },

  // ── Agility Robotics (Digit) ──
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Agility Robotics, Churchill Capital XI SPAC 합병으로 나스닥 상장 — 티커 AGLT, 기업가치 ~$2.5B, 약 $465M 조달 (11월)',
    summary:
      '2026년 11월 Agility Robotics가 Michael Klein 주도의 Churchill Capital Corp XI와 SPAC 합병을 완료하고 나스닥에 티커 AGLT로 상장. 기업가치 약 $2.5B(25억 달러), 비용 전 총 조달액 약 $465M. 초일 주가 $11.26(SPAC 기준 $10 대비 프리미엄). 기존 주주 및 스폰서 보유분은 거래 완료 후 180일간 락업(주가 조건 조기 해제 조항 있음). 순수 휴머노이드 로봇 기업으로는 최초의 상장 사례. SiliconAngle, GCN, GeekWire, Robot Report 등 복수 매체 보도.',
    sourceName: 'SiliconAngle / GCN / GeekWire / The Robot Report',
    sourceUrl: 'https://siliconangle.com/2026/11/05/humanoid-robot-maker-agility-robotics-debuts-on-the-nasdaq-after-spac-merger/',
    confidence: 'A',
    category: 'funding',
  },
  {
    competitorSlug: 'digit',
    layerSlug: 'hw',
    headline: 'Agility, Digit v5 2027년 상반기 조기접속 프로그램 예고 — 연속 가반하중 50lb(40%↑), $300M+ 사전주문 확보 (12/1)',
    summary:
      '2026년 12월 1일 GuruFocus 보도. Agility Robotics가 차세대 Digit v5를 산업 창고 및 제조 환경용으로 준비 중이라고 발표. 연속 가반하중이 기존 대비 40% 증가한 50lb(약 23kg). 2027년 상반기 조기접속(Early Access) 프로그램으로 출시 예정이며, 일반 출시는 2027년 하반기. $300M(3억 달러) 이상의 사전주문(pre-orders)을 확보했다고 밝힘. 단, GuruFocus 단일 소스이며 가용 타임라인에 대해 일부 불일치 보도 존재.',
    sourceName: 'GuruFocus',
    sourceUrl: 'https://www.gurufocus.com/news/9233379/agility-robotics-aglt-readies-digit-v5-humanoid-for-industrial-warehouses',
    confidence: 'B',
    category: 'tech_spec',
  },

  // ── 1X Technologies (NEO) ──
  {
    competitorSlug: 'neo',
    layerSlug: 'biz',
    headline: '1X, NEO 개발자·일부 소비자 대상 12월 출하 개시 발표 — CEO Runtime 2026 발언, 실제 배송 미확인 (10/1 발표)',
    summary:
      '2026년 10월 1일 Runtime 2026 컨퍼런스에서 1X Technologies CEO Bernt Børnich가 NEO를 12월부터 개발자 및 일부 소비자에게 출하하겠다고 발표(11/2 Humanoids Daily, YouTube 공개). CDO도 "연내 선별 고객에게 출하"를 확인(Mark Gurman 경유 보도). 주간 리더보드와 라이브 로봇 런(live robot runs) 프로그램도 병행 예고. Early Access 가격 $20,000, 구독 모델 $499/월은 추후 출하. 단, 2026년 12월 11일 현재 실제 고객 배송이 완료되었다는 확인 보도는 없음. 11월 한 보도에서는 "2026년 배송 실적 여전히 0건"이라고 지적.',
    sourceName: 'Humanoids Daily / Notebookcheck / Offbrand Human',
    sourceUrl: 'https://www.humanoidsdaily.com/news/1x-neo-developers-december-runtime-2026-bornich',
    confidence: 'C',
    category: 'production',
  },

  // ── Figure AI ──
  {
    competitorSlug: 'figure',
    layerSlug: 'sw',
    headline: 'Figure AI, Musk의 "휴머노이드 데모는 연출" 비판에 Figure 03 자율 사과 집기 영상으로 반박 — 제로샷·완전자율 주장 (11/23)',
    summary:
      '2026년 11월 23일 Interesting Engineering, Notebookcheck 보도. Figure AI CEO Brett Adcock이 Elon Musk의 "대부분의 휴머노이드 데모는 연출(staged)"이라는 비판에 대해 Figure 03가 테이블 위치가 변경된 후에도 사과를 자율적으로 집는 영상을 공개하며 반박. Adcock은 "제로샷(zero shot), 완전 자율(fully autonomous)"이라고 주장. 단, Notebookcheck는 "Musk가 의도한 시나리오를 실제로 증명하는지는 불명확"이라 평가. Helix AI(VLA 모델) 기반의 적응적 조작(adaptive manipulation) 역량을 시연한 것으로 해석되며, Figure 03의 실환경 자율성 수준에 대한 업계 논쟁을 촉발.',
    sourceName: 'Interesting Engineering / Notebookcheck',
    sourceUrl: 'https://interestingengineering.com/ai-robotics/figure-counters-musks-staged-robot-claim',
    confidence: 'B',
    category: 'tech_spec',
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

export async function insertCiUpdate20261211() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-12-11) ===\n');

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
        collectedAt: '2026-12-11',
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

insertCiUpdate20261211()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
