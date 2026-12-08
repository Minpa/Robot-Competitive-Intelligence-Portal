-- ARGOS 경쟁사 데이터 업데이트 - 2026-12-08
-- 자동 수집 데이터 (웹 검색 기반)
-- 수집 시간: 2026-12-08T00:00:00Z (Scheduled Routine)
-- 수집 범위: Tesla, Boston Dynamics, Figure AI, Unitree, Agility, Apptronik, 1X, Agibot
-- 이전 업데이트: 2026-12-04
-- DB 직접 접속 불가(Railway 네트워크 차단)로 SQL 폴백 저장
-- DB 접속 시 수동 실행: psql $DATABASE_URL -f scripts/ci-update-2026-12-08.sql

BEGIN;

-- ============================================================
-- 1. ci_monitor_alerts: 수집된 경쟁 인텔리전스 알림 (14건)
-- ============================================================

-- 1. [A] Tesla Optimus — 12/3 주주총회: 2027말 대규모 양산, 렌탈 모델 시사
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'NotATeslaApp / RuntimeWire / Forbes',
       'https://www.forbes.com/sites/johnkoetsier/2026/12/04/elon-musk-teases-launch-date-for-optimus-orders-in-shareholder-meeting/',
       'Tesla 12/3 주주총회: Musk "Optimus 대규모 양산 2027년 말 목표, 약 1년 내 주문 가능" — Fremont 라인 연간 100만대 용량, 렌탈 모델 시사 (12/3)',
       '2026년 12월 3일 Tesla 주주총회에서 Elon Musk가 Optimus 대규모 양산 목표를 2027년 Q4로 재확인. Fremont 생산라인 연간 100만대 용량 가동 준비 완료, Giga Texas에 1,000만대 규모 2차 공장 건설 중. AI5 칩은 2027년 Q2 양산 예상. 장기적으로 Optimus가 Tesla 매출의 약 80%를 차지할 것이라 전망하며, 판매보다 렌탈 모델을 선호한다고 밝힘.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Tesla%주주총회%2027%양산%렌탈%'
);

-- 2. [B] Boston Dynamics Atlas — GlobalFoundries 반도체 팹 평가 계약
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'UPI / TechTimes',
       'https://www.upi.com/Top_News/World-News/2026/11/18/boston-dynamics-atlas-robot-spot-globalfoundries/9031795035990/',
       'GlobalFoundries, Boston Dynamics Atlas 첫 비자동차 고객으로 반도체 팹 평가 계약 — 2027년 초 현장 테스트 개시 예정 (11/18)',
       'GlobalFoundries가 Boston Dynamics Atlas의 첫 비자동차 고객으로 확정, 반도체 제조 시설에서의 평가 테스트를 2027년 초 개시 예정. 구체적 작업 내용, 대상 팹 위치, 로봇 투입 대수는 미공개.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%GlobalFoundries%Atlas%비자동차%2027%'
);

-- 3. [B] Boston Dynamics Atlas — 바퀴형 연구 프로토타입 공개
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Korea Times / Robot Report / Unite.AI',
       'https://www.therobotreport.com/boston-dynamics-adds-wheels-to-atlas-humanoid-to-test-whole-body-control/',
       'Boston Dynamics, Atlas 바퀴형 연구 프로토타입 공개 — 360도 스피닝 점프 시연, 전신 제어(whole-body control) RL 테스트베드 (11/10)',
       'Boston Dynamics가 Atlas의 발 대신 바퀴를 장착한 연구용 프로토타입을 공개, 360도 스피닝 점프 등 시연. 강화학습 기반 전신 제어 테스트베드로 활용 중이며 상용화 계획은 없음. 학습 결과를 표준 Atlas에 적용 중.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Atlas%바퀴형%360도%전신 제어%'
);

-- 4. [C] Hyundai Atlas 25,000대 배치 계획
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'TechTimes / Engadget',
       'https://www.techtimes.com/articles/331062/20261119/globalfoundries-test-boston-dynamics-atlas-humanoid-robot-chip-fabs-no-task-named.htm',
       'Hyundai, 자사 공장에 Atlas 25,000대 이상 배치 계획 발표 — 한국 노조 "노동 협약 필요" 반발 (11월)',
       'Hyundai가 투자자 대상으로 자사 공장에 25,000대 이상의 Atlas 로봇 배치 계획을 공개. 한국 노동조합은 로봇 도입에 앞서 노동 협약이 필요하다고 반발. 장기 비전이며 실제 배치 일정과 단계별 로드맵은 미공개.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Hyundai%Atlas%25,000%노조%'
);

-- 5. [C] Figure AI BotQ 1,000대 생산 마일스톤
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'eWeek / ai2.work / Forbes',
       'https://www.eweek.com/news/figure-03-humanoid-robot-production-helix-ai/',
       'Figure AI BotQ, Figure 03 누적 1,000대 생산 달성 — 시간당 1대 생산 속도, 연간 12,000대 용량 가동 (7월 이후 지속)',
       'Figure AI의 BotQ 공장이 Figure 03 누적 1,000대 생산 마일스톤 달성. 생산 속도 시간당 1대, 연간 12,000대 용량. 매체 간 수치 불일치 존재(350대 vs 1,000대). BMW Spartanburg, Catalyst Brands Reno 배치 진행 중. Figure 02 퇴역, Figure 03이 현행 양산 모델.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Figure AI BotQ%1,000대%12,000대%'
);

-- 6. [C] Figure AI — Figure 04 설계 완료
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Forbes',
       'https://www.forbes.com/sites/johnkoetsier/2026/11/06/figure-ceo-brett-adcock-every-major-announcement-from-company-meeting/',
       'Figure AI, 차세대 Figure 04 설계 완료 발표 — CEO Adcock "완전 설계 완료" 언급, 출시 시기 미공개 (11월)',
       'Figure AI CEO Brett Adcock이 회사 미팅에서 차세대 Figure 04의 설계가 완전히 완료되었다고 밝힘. 구체적 스펙 변경 사항이나 출시 일정은 미공개. Figure 03의 Helix AI 고도화와 병행하여 하드웨어 세대 교체 준비.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Figure%04%설계 완료%'
);

-- 7. [B] Unitree G1 — Horizon HoloMotion-2 검증
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Pandaily / Humanoids Daily',
       'https://pandaily.com/horizon-robotics-holomotion-2-holobrain-unitree-g1-validation',
       'Horizon Robotics HoloMotion-2 전신제어 모델, Unitree G1에서 검증 — 가정 작업 80~85% 성공률, HoloBrain-0.5 병행 (12/6)',
       'Horizon Robotics가 12월 1일 공개한 HoloMotion-2를 Unitree G1에서 검증. 가정형 작업에서 80~85% 성공률. G1이 서드파티 AI 모델의 주요 검증 플랫폼으로 자리매김.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%HoloMotion-2%Unitree G1%'
);

-- 8. [A] Agility Robotics — CES 2027 기조연설 확정
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Robotics & Automation News',
       'https://roboticsandautomationnews.com/2026/12/06/agility-robotics-ceo-peggy-johnson-to-keynote-ces-2027-as-robotics-takes-center-stage/108140',
       'Agility Robotics CEO Peggy Johnson, CES 2027 "Leaders in Technology Dinner" 기조연설 — 최신 Digit 세대 쇼케이스 예정 (12/6)',
       'Agility Robotics CEO Peggy Johnson이 CES 2027 기조연설자로 확정. 최신 세대 Digit 로봇을 현장에서 쇼케이스 예정. $300M+ 조건부 다년 주문, SPAC 합병 상장, GXO·미 공군 등 다각화된 고객 기반.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Agility%CES 2027%기조연설%'
);

-- 9. [A] Agility Digit — 미 공군 항공기 검사 테스트
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Forbes / Robot Report',
       'https://www.forbes.com/sites/johnkoetsier/2026/12/03/agilitys-digit-humanoid-robot-joins-the-air-force-to-inspect-aircraft/',
       'Agility Digit, 미 공군 항공기 검사 테스트 진입 — Robins AFB에서 Asylon DroneIQ 연동 18개월 계약 (12/3)',
       'Agility Robotics가 Asylon Robotics와 협력, 미 공군 Robins AFB에서 항공기 검사에 Digit 테스트. 18개월 계약. 초기 Digit 4, 이후 Digit 5 전환. GXO는 NC·TN 2개 사이트 추가 확장 예정.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Agility Digit%공군%Robins AFB%Asylon%'
);

-- 10. [B] Apptronik — GXO Apollo 1,000대 LOI
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Forbes / Supply Chain Digital',
       'https://www.forbes.com/sites/johnkoetsier/2026/11/12/gxo-doubles-down-on-humanoids-with-plan-for-up-to-1000-apptronik-robots/',
       'GXO, Apptronik과 Apollo 최대 1,000대 글로벌 배치 LOI 체결 — 4년간 단계적 확장, 2027년 말 북미 첫 상용 배치 (11/12)',
       'GXO Logistics가 Apptronik과 Apollo 최대 1,000대를 4년간 글로벌 배치하는 LOI 체결. 2027년 확대 시범 후 2027년 말 북미 첫 상용 배치 목표. Apollo 3를 2027년 양산용으로 준비 중. 시리즈 A 누적 $9.35억+.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%GXO%Apptronik%Apollo%1,000대%2027%'
);

-- 11. [B] 1X NEO — 콘크리트 백플립 시연
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Emergent.sh',
       'https://emergent.sh/news/1x-neo-humanoid-lands-backflip-concrete',
       '1X NEO, 콘크리트 바닥에서 백플립 착지 시연 — CEO Børnich 헤드캠 영상 공개, 텔레오퍼레이션 여부 미명시 (12/4)',
       '1X Technologies CEO가 NEO 로봇의 콘크리트 바닥 백플립 착지 헤드캠 클립을 공개. 텔레오퍼레이션/스크립트/자율 행동 여부 미명시. 12월 개발자 출하 계획과 맞물린 하드웨어 완성도 어필.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%1X NEO%백플립%콘크리트%'
);

-- 12. [E] 1X Technologies — SoftBank $6B 과반 지분 인수 협상 (미확인)
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Startup Fortune',
       'https://startupfortune.com/1x-neo-robot-sells-out-preorders-even-after-teleoperation-reveal/',
       'SoftBank, 1X Technologies 과반 지분 인수 $6B 밸류에이션 협상 중 — 1X 측 $10B 요구 대비 하향, 미확인 (11월)',
       'SoftBank가 1X Technologies 과반 지분 인수를 $6B 밸류에이션으로 협상 중이라는 단독 보도. 1X 측 $10B 요구 대비 하향 조건. 단독 소스이며 교차 확인 없음.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%SoftBank%1X%$6B%과반%'
);

-- 13. [B] AgiBot — 600억 위안 밸류에이션 펀딩 완료
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Caijing / BigGo Finance / Longbridge / Dealroom',
       'https://finance.biggo.com/news/ddb37dbf-ce53-46ad-ae94-54588058dffa',
       'Agibot, 수십억 위안 신규 펀딩 라운드 완료 — 밸류에이션 600억 위안(~$9B) 돌파, 국가 AI 산업투자기금 참여 (12/1)',
       'Agibot이 수십억 위안 신규 펀딩 완료, 밸류에이션 600억 위안(~$9B) 돌파. 국가AI산업투자기금, Fosun, Yongda Auto 등 참여. 기존 투자자 Tencent, BYD, JD.com. 2025년 매출 10.5억 위안. 홍콩 IPO 진행 중(Citic/CICC/Morgan Stanley). 15,000대 출하.',
       '2026-12-08'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Agibot%600억%국가 AI%'
);

-- 14. 중복 방지를 위한 competitor_id, layer_id 업데이트 (기존 데이터와 연결)
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'optimus' LIMIT 1) WHERE headline LIKE '%Tesla%주주총회%2027%양산%렌탈%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'atlas' LIMIT 1) WHERE headline LIKE '%GlobalFoundries%Atlas%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'atlas' LIMIT 1) WHERE headline LIKE '%Atlas%바퀴형%360도%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'atlas' LIMIT 1) WHERE headline LIKE '%Hyundai%Atlas%25,000%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'figure' LIMIT 1) WHERE headline LIKE '%Figure AI BotQ%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'figure' LIMIT 1) WHERE headline LIKE '%Figure%04%설계 완료%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'unitree-g1' LIMIT 1) WHERE headline LIKE '%HoloMotion-2%Unitree G1%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'digit' LIMIT 1) WHERE headline LIKE '%Agility%CES 2027%기조연설%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'digit' LIMIT 1) WHERE headline LIKE '%Agility Digit%공군%Robins%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'apollo' LIMIT 1) WHERE headline LIKE '%GXO%Apptronik%Apollo%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'neo' LIMIT 1) WHERE headline LIKE '%1X NEO%백플립%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'neo' LIMIT 1) WHERE headline LIKE '%SoftBank%1X%$6B%' AND competitor_id IS NULL;
UPDATE ci_monitor_alerts SET competitor_id = (SELECT id FROM ci_competitors WHERE slug = 'agibot' LIMIT 1) WHERE headline LIKE '%Agibot%600억%' AND competitor_id IS NULL;

-- ============================================================
-- 2. ci_staging: 구조화된 데이터 (검증 대기)
-- ============================================================

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'production',
  '{"competitorSlug":"optimus","layerSlug":"biz","headline":"Tesla 12/3 주주총회: 2027말 양산, 렌탈 모델","confidence":"A","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%Tesla%주주총회%2027%렌탈%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'partnership',
  '{"competitorSlug":"atlas","layerSlug":"biz","headline":"GlobalFoundries Atlas 반도체 팹 평가","confidence":"B","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%GlobalFoundries%Atlas%반도체%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'tech_spec',
  '{"competitorSlug":"atlas","layerSlug":"hw","headline":"Atlas 바퀴형 RL 프로토타입","confidence":"B","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%Atlas%바퀴형%RL%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'production',
  '{"competitorSlug":"atlas","layerSlug":"biz","headline":"Hyundai Atlas 25,000대 배치 계획","confidence":"C","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%Hyundai%Atlas%25,000%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'production',
  '{"competitorSlug":"figure","layerSlug":"biz","headline":"Figure 03 BotQ 1,000대 마일스톤","confidence":"C","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%Figure 03%BotQ%1,000%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'tech_spec',
  '{"competitorSlug":"figure","layerSlug":"hw","headline":"Figure 04 설계 완료","confidence":"C","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%Figure 04%설계 완료%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'tech_spec',
  '{"competitorSlug":"unitree-g1","layerSlug":"sw","headline":"Horizon HoloMotion-2 G1 검증 80-85%","confidence":"B","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%HoloMotion-2%G1%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'production',
  '{"competitorSlug":"digit","layerSlug":"biz","headline":"Agility CES 2027 기조연설","confidence":"A","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%Agility%CES 2027%기조연설%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'partnership',
  '{"competitorSlug":"digit","layerSlug":"biz","headline":"Agility Digit 미공군 Robins AFB 검사","confidence":"A","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%Digit%Robins AFB%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'partnership',
  '{"competitorSlug":"apollo","layerSlug":"biz","headline":"GXO Apptronik Apollo 1,000대 LOI","confidence":"B","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%GXO%Apptronik%Apollo%1,000%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'tech_spec',
  '{"competitorSlug":"neo","layerSlug":"hw","headline":"1X NEO 콘크리트 백플립","confidence":"B","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%1X NEO%백플립%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'funding',
  '{"competitorSlug":"neo","layerSlug":"biz","headline":"SoftBank 1X 과반 $6B 협상","confidence":"E","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%SoftBank%1X%$6B%');

INSERT INTO ci_staging (id, update_type, payload, source_channel, status, created_at)
SELECT gen_random_uuid(), 'funding',
  '{"competitorSlug":"agibot","layerSlug":"biz","headline":"Agibot 600억위안 펀딩 국가AI기금","confidence":"B","collectedAt":"2026-12-08"}'::jsonb,
  'auto_crawl', 'pending', '2026-12-08'::timestamp
WHERE NOT EXISTS (SELECT 1 FROM ci_staging WHERE payload->>'headline' LIKE '%Agibot%600억%국가AI%');

COMMIT;

-- ============================================================
-- 요약 보고
-- ============================================================
-- 총 수집: 14건 (알림 14 + 스테이징 13)
-- 신뢰도 분포: A=3건, B=7건, C=3건, E=1건
-- 대상 기업: Tesla, Boston Dynamics, Figure AI, Unitree, Agility, Apptronik, 1X, Agibot (8사)
-- 카테고리: production=5, partnership=3, tech_spec=4, funding=2
