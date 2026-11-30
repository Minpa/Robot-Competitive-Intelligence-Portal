/**
 * CI 경쟁사 데이터 자동 업데이트 — 2026-11-30
 *
 * 사용법: DATABASE_URL=... npx tsx packages/backend/src/db/insert-ci-update-2026-11-30.ts
 *
 * 대상 테이블:
 *   - ci_monitor_alerts: 수집된 뉴스/알림 (headline, summary, source, confidence)
 *   - ci_staging: 값 업데이트 대기 (payload에 구조화된 데이터)
 */

import { db } from './index.js';
import { ciMonitorAlerts, ciStaging, ciCompetitors, ciLayers } from './schema.js';
import { eq } from 'drizzle-orm';

// ============================================
// 수집 데이터 (2026-11-30)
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
    headline: 'Tesla Giga Texas Optimus 전용 공장 건설 65% 진척 — 4기 기가프레스 기초 공사 확인, 2027년 말 한정 생산 목표 (11/27)',
    summary:
      '2026년 11월 27일 Tesla Oracle, Basenor 보도. 항공 관측가 Joe Tegtmeyer의 11/18 비행 촬영 분석에서 Giga Texas 북동측 Optimus 전용 공장이 약 65% 조립 완료 상태이며, IDRA 기가프레스 캐스팅 머신용으로 추정되는 4기 보강 기초가 확인됨. 2026년 3월 23일 착공. Tegtmeyer는 2027년 말 한정 생산(limited production) 개시를 전망. 최종 풀 램프 시 연간 최대 1,000만 대 생산 용량 설계로 보도되나, Tesla 공식 확인 없음. 기초 위치에 대한 보도 간 불일치(남동/동쪽) 존재.',
    sourceName: 'Tesla Oracle / Basenor / Joe Tegtmeyer Aerial Survey',
    sourceUrl: 'https://www.teslaoracle.com/2026/11/27/tesla-tsla-lays-giga-press-foundations-for-optimus-production-at-giga-texas/',
    confidence: 'B',
    category: 'production',
  },

  // ── Boston Dynamics Atlas ──
  {
    competitorSlug: 'atlas',
    layerSlug: 'biz',
    headline: 'Hyundai Motor Group, Boston Dynamics 완전 자회사화 완료 — SoftBank 잔여 지분 ~10% 약 $325M에 인수 (11/18)',
    summary:
      '2026년 11월 18일 Just Auto, Automotive World, Korea JoongAng Daily, Dealroom 보도. Hyundai Motor Group이 SoftBank가 행사한 풋옵션(put option)에 의해 Boston Dynamics의 잔여 지분 약 9.65~10%를 약 $325M(KRW 500bn)에 인수하여 완전 자회사화를 완료. 2021년 80% 취득 후 나머지 소수 지분 정리. 한국 기업으로의 완전 귀속으로 의사결정 속도 향상 기대. 애널리스트들은 2027년 Boston Dynamics IPO 가능성을 거론. 다만 Boston Dynamics는 아직 풀스케일 상용 매출을 달성하지 못한 상태.',
    sourceName: 'Just Auto / Automotive World / Korea JoongAng Daily / Dealroom',
    sourceUrl: 'https://www.just-auto.com/newsletters/hyundai-acquires-full-ownership-of-boston-dynamics',
    confidence: 'A',
    category: 'funding',
  },

  // ── Figure AI ──
  {
    competitorSlug: 'figure',
    layerSlug: 'biz',
    headline: 'Nvidia, Figure AI에 추가 ~$1B 투자 협의 중 — 프리머니 밸류에이션 ~$38B, 기존 Series C 참여에 추가 (The Information)',
    summary:
      'The Information, eWeek, CryptoBriefing 보도 (날짜 미명시). Nvidia가 Figure AI에 약 $1B 추가 투자를 논의 중이며, 프리머니 밸류에이션 약 $38B 수준. 2025년 9월 Series C($1B+, 포스트머니 $39B)에 이미 참여한 Nvidia가 추가 지분 확대를 검토하는 형태. 양사 모두 공식 확인 없음. 별도로 Figure는 Nscale과 $3.5B+ Vera Rubin GPU 컴퓨트 딜(2026.9.3 발표)을 체결한 상태이며, Nvidia가 양사 모두에 투자한 "클로즈드 루프" 구조가 형성됨.',
    sourceName: 'The Information / eWeek / CryptoBriefing',
    sourceUrl: 'https://www.eweek.com/news/nvidia-figure-ai-1-billion-investment-humanoid-robots/',
    confidence: 'C',
    category: 'funding',
  },

  // ── Unitree ──
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'biz',
    headline: 'Unitree Q3 2026 휴머노이드 출하 ~4,400대, 글로벌 분기 점유율 27% — 2026년 9개월 매출 +55.7% (SAG 리포트)',
    summary:
      'Digitimes, SAG 리포트 보도 (10월 취합). Unitree가 2026년 Q3에 약 4,400대 휴머노이드 로봇을 출하하여 글로벌 분기 시장 점유율 27%를 기록. CEO Wang Xingxing은 G1 누적 생산이 10,000~20,000대에 달하며 "세계 베스트셀러 휴머노이드"라고 주장. 2026년 1~9월 매출은 전년 동기 대비 55.7% 증가한 18.2억 위안. G1 가격은 출처마다 불일치($5,900~$16,000). 2026년 연간 출하 목표는 10,000~20,000대 범위.',
    sourceName: 'Digitimes / SAG Report / BigGo Finance',
    sourceUrl: 'https://www.digitimes.com/news/a20261022PD252/production-robot-2026-development-production-capacity.html',
    confidence: 'B',
    category: 'production',
  },
  {
    competitorSlug: 'unitree-g1',
    layerSlug: 'biz',
    headline: 'Goldman Sachs, Unitree에 Sell 등급 개시 — 48% 하방 전망, 현재 밸류에이션 과대평가 판단 (SCMP)',
    summary:
      'SCMP(South China Morning Post) 보도. Goldman Sachs가 Unitree Robotics(688836.SS)에 Sell 등급을 개시하며 현재 주가 대비 48% 하방 가능성을 제시. 2026년 8월 상하이 STAR Market IPO 후 주가가 첫날 460% 급등에서 55%+ 하락한 상황에서의 비관적 평가. 한편 JPMorgan은 10월 말 Underweight→Overweight 2단계 상향(목표가 CNY 995)으로 대조적 의견. 주요 리스크: 미 DoD 1260H 목록 등재(6월), FCC 제한, 범용 작업 능력 미달.',
    sourceName: 'SCMP / Goldman Sachs Research',
    sourceUrl: 'https://scmp.com/tech/big-tech/article/3376095/why-goldman-sachs-gives-unitree-robotics-sell-rating-and-sees-48-downside',
    confidence: 'B',
    category: 'funding',
  },

  // ── Agility Robotics (Digit) ──
  {
    competitorSlug: 'digit',
    layerSlug: 'biz',
    headline: 'Agility Robotics, 피츠버그에 50,000 sqft 신규 HW/AI 시설 계획 — Salem RoboFab·Fremont AI 허브에 이은 제3 거점 (2026)',
    summary:
      'IoT Digital Twin PLM 분석 보도. Agility Robotics가 피츠버그에 50,000 sqft 규모의 신규 하드웨어/AI 개발 시설을 계획 중. 기존 Salem, Oregon RoboFab(연 10,000대 양산 용량)과 Fremont, CA HW/AI 허브에 이은 제3 거점. 로봇 AI 연구개발과 고객 지원 역량 확대가 목적. 카네기멜론 대학 등 피츠버그 로보틱스 인재풀 활용 의도. 착공·완공 일정 미확인.',
    sourceName: 'IoT Digital Twin PLM / Agility Robotics',
    sourceUrl: 'https://iotdigitaltwinplm.com/agility-robotics-digit-raas-deployment-analysis-2026/',
    confidence: 'C',
    category: 'production',
  },

  // ── Apptronik Apollo ──
  {
    competitorSlug: 'apollo',
    layerSlug: 'biz',
    headline: 'GXO CEO "휴머노이드 로봇 ROI 아직 미달성" 인정 — 그럼에도 Apptronik Apollo 1,000대 4년 도입 계획 유지 (The Terminal 11월)',
    summary:
      '2026년 11월 The Terminal 보도. GXO Logistics CEO가 Apptronik Apollo와 Agility Digit 양쪽 휴머노이드 도입에 대해 "아직 ROI를 달성하지 못했다(We have not achieved ROI on humanoids yet)"고 공식 인정. 그럼에도 Apollo 최대 1,000대 4년 RaaS 도입 LOI(11/16)와 Digit 2개 사이트 추가 배치를 유지. 사실상 ROI 미달 인정은 업계 전체 휴머노이드 상용화의 현실적 한계를 보여주는 지표. 기존 성공률·생산성 주장에 대한 중요한 반론.',
    sourceName: 'The Terminal',
    sourceUrl: 'https://theterminal.space/hardware/gxo-no-roi-humanoids-apptronik-1000-agility-digit',
    confidence: 'A',
    category: 'production',
  },

  // ── 1X Technologies (NEO) ──
  {
    competitorSlug: 'neo',
    layerSlug: 'hw',
    headline: '1X NEO "인지 코어(Cognitive Core)" 자율성 vs. 텔레오퍼레이션 논쟁 심화 — 가정 테스터 "원격 조종자 없이 가사 완수 불가" 보고 (11월)',
    summary:
      'Startup Fortune, Technology.org 11월 보도 종합. 1X Technologies가 "인지 코어(Cognitive Core)" AI를 통한 자율 가사 역량을 주장하는 가운데, 얼리 액세스 테스터들로부터 "원격 조종자(Turing Operator) 개입 없이는 가사를 완수할 수 없었다"는 보고가 등장. CEO Børnich의 12월 개발자 출하 타임라인은 유지되나, 완전 자율 작동 vs. 텔레오퍼레이션 의존의 간극이 NEO의 $20,000 소비자 가치 제안의 핵심 과제로 부각. $499/월 구독 모델에 원격 조종 비용이 포함되는지 미명확.',
    sourceName: 'Startup Fortune / Technology.org',
    sourceUrl: 'https://startupfortune.com/1x-starts-delivering-its-20000-neo-home-robot-teleoperator-and-all/',
    confidence: 'B',
    category: 'tech_spec',
  },

  // ── Agibot ──
  {
    competitorSlug: 'agibot',
    layerSlug: 'biz',
    headline: 'Agibot, Minth Group 파트너십 유럽 확장 — 세르비아 양산 거점 구축, 중국 외 최초 대규모 휴머노이드 제조 시설 (2026)',
    summary:
      'Humanoids Daily 보도. Agibot이 Tier 1 자동차 부품 공급사 Minth Group과의 유럽 파트너십을 확대하여 세르비아에 대규모 양산(mass-production) 거점을 구축. 2026년 2월 뮌헨 론칭(독일 시장 진출) → 유럽 공동 확장 → 세르비아 양산 허브로 단계적 확장. 중국 본토 외 최초의 대규모 휴머노이드 로봇 제조 시설이 될 가능성. 세르비아는 EU 접경 + 낮은 인건비 + 중국과 FTA 보유로 전략적 위치. 생산 규모·일정·투자 금액 미공개.',
    sourceName: 'Humanoids Daily',
    sourceUrl: 'https://www.humanoidsdaily.com/companies/agibot/news',
    confidence: 'C',
    category: 'partnership',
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

export async function insertCiUpdate20261130() {
  console.log('=== CI 경쟁사 데이터 업데이트 (2026-11-30) ===\n');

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
        collectedAt: '2026-11-30',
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

insertCiUpdate20261130()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
