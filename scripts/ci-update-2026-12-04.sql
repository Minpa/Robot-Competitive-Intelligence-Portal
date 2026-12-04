-- ARGOS 경쟁사 데이터 업데이트 - 2026-12-04
-- 자동 수집 데이터 (웹 검색 기반)
-- 수집 시간: 2026-12-04T00:00:00Z (Scheduled Routine)
-- 수집 범위: Tesla, Boston Dynamics, Figure AI, Unitree, Agility, Apptronik, 1X, Agibot
-- 이전 업데이트: 2026-10-25
-- API 연결 실패(네트워크 정책 차단)로 SQL 폴백 저장
-- DB 접속 불가 시 수동 실행: psql $DATABASE_URL -f scripts/ci-update-2026-12-04.sql

BEGIN;

-- ============================================================
-- 1. ci_monitor_alerts: 수집된 경쟁 인텔리전스 알림
-- ============================================================

-- 1. [Critical] Agility Robotics — SPAC 합병 완료, 나스닥 상장 ($465M 조달)
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Robotics & Automation News',
       'https://roboticsandautomationnews.com/2026/11/11/agility-robotics-completes-merger-and-secures-465-million-in-capital-ahead-of-nasdaq-listing/107039/',
       '[Critical] Agility Robotics — SPAC 합병 완료, 나스닥 AGLT 상장, $465M 조달(11/4)',
       'Agility Robotics(11/4): Churchill Capital Corp XI와 SPAC 합병 완료, 약 $465M 총 조달. 나스닥 티커 AGLT로 상장. Digit 5를 2026/9 출시. RoboFab(Salem, OR) 연간 10,000대 생산 역량. 휴머노이드 로봇 기업 최초 상장 사례 중 하나.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Agility Robotics%SPAC%나스닥%'
);

-- 2. [Critical] AgiBot — 수십억 위안 펀딩, 기업가치 600억 위안($9B+) 돌파
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'TechNode',
       'https://technode.com/2026/12/02/agibot-reportedly-raises-billions-of-yuan-at-valuation-above-9-billion/',
       '[Critical] AgiBot — 수십억 위안 펀딩 완료, 기업가치 600억 위안($9B+) 돌파(12/2)',
       'AgiBot(12/2): 수십억 위안 규모 신규 펀딩 라운드 완료. 기업가치 600억 위안(약 $9B 이상). 2025년 매출 10.5억 위안. 홍콩 IPO 준비 중이나 프리IPO 펀딩으로 2026년 내 상장 지연 가능. 10월 50억 위안 가치 목표 라운드에 이은 추가 조달.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%AgiBot%600억%' OR headline LIKE '%AgiBot%$9B%'
);

-- 3. [Critical] Apptronik — 시리즈 A $935M 완료, $5B 가치
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'CNBC',
       'https://www.cnbc.com/2026/02/11/apptronik-raises-520-million-at-5-billion-valuation-for-apollo-robot.html',
       '[Critical] Apptronik — Series A $520M 연장 (총 $935M), $5B 기업가치(2/11)',
       'Apptronik(2/11): Series A에 $520M 추가 조달, 총 $935M. 기업가치 $5B. 신규 투자자: AT&T Ventures, John Deere, Qatar Investment Authority. Apollo 로봇 Mercedes-Benz, GXO, Jabil에서 운영 중. Google DeepMind Gemini Robotics 모델 탑재.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Apptronik%$935M%' OR headline LIKE '%Apptronik%$520M%연장%'
);

-- 4. [Warning] Agility — 미 공군 SBIR 계약, Digit 항공기 검사 투입(12/3)
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Forbes',
       'https://www.forbes.com/sites/johnkoetsier/2026/12/03/agilitys-digit-humanoid-robot-joins-the-air-force-to-inspect-aircraft/',
       '[Warning] Agility — 미 공군 SBIR 계약 수주, Digit 항공기 자율 검사(12/3)',
       'Asylon Robotics·Agility(12/3): 미 공군 멀티밀리언 달러 SBIR 계약 수주. Robins AFB Warner Robins Air Logistics Complex에서 Digit 휴머노이드 항공기 검사 투입. 18개월 프로젝트. 공중·4족·휴머노이드 로봇 통합 시스템. Digit 5(2026/9 출시) 적용.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Agility%공군%SBIR%' OR headline LIKE '%Digit%Air Force%'
);

-- 5. [Warning] Tesla Optimus — Fremont 양산 시작, Giga Texas 제2라인 건설
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Technology.org / Tesla Oracle',
       'https://www.technology.org/2026/10/22/tesla-optimus-production-fremont-20000-per-week-2027/',
       '[Warning] Tesla Optimus — Fremont 초기 양산 시작, Giga Texas 제2 생산라인 건설(10-11월)',
       'Tesla(Q3 실적발표 10/21): Fremont 공장에서 Optimus 초기 양산 시작. 현재 주당 수백 대. 주 20,000대 목표 최소 1년 소요. TSMC·Samsung·Micron 핵심 공급파트너(7월). Giga Texas에 Giga Press 기반 제2라인 건설 중(11/27 확인). 외부 판매 2027년 후반 목표.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Tesla Optimus%Fremont%양산%Giga Texas%'
);

-- 6. [Warning] Figure AI — Nscale $3.5B 컴퓨트 딜, 10만 GPU 계약
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Yahoo Finance',
       'https://finance.yahoo.com/technology/ai/articles/figure-ai-commits-3-5-124536120.html',
       '[Warning] Figure AI — Nscale $3.5B 컴퓨트 계약, NVIDIA Vera Rubin 10만 GPU(9/15)',
       'Figure AI(9/15): Nscale과 최대 100,000 NVIDIA Vera Rubin GPU 파트너십 체결. 초기 약 $3.5B 커밋먼트. 2027 H2 Barstow, TX 데이터센터 배치. Nscale이 Figure AI 지분 취득. Figure 03: 350대+ 출하, 시간당 1대 생산(4월 기준). BMW 앵커 고객.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Figure AI%Nscale%$3.5B%'
);

-- 7. [Warning] GXO — Apptronik Apollo 최대 1,000대 글로벌 배치 LOI(11/12)
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'MLQ AI',
       'https://mlq.ai/news/gxo-sets-a-2027-us-robot-rollout-and-eyes-up-to-1000-apptronik-humanoids/',
       '[Warning] GXO-Apptronik — Apollo 최대 1,000대 4년 글로벌 롤아웃 LOI 체결(11/12)',
       'GXO Logistics(11/12): Apptronik Apollo 최대 1,000대 4년 글로벌 배치 의향서(LOI) 체결. 2027년 말 첫 북미 배치. 생산성·안전성 목표 충족 조건. GXO는 Agility Digit도 별도 운영 중.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%GXO%Apptronik%1,000%'
);

-- 8. [Warning] Unitree — G1 누적 10K-20K대, 상하이 IPO $610M 신청
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'DigiTimes / GlobeNewswire',
       'https://www.digitimes.com/news/a20261022PD252/production-robot-2026-development-production-capacity.html',
       '[Warning] Unitree — G1 누적 10K-20K대, $610M 상하이 IPO 신청(10-12월)',
       'Unitree(10월): G1 누적 10,000-20,000대 생산(2024/5 이후). 연 190,000대 규모 신공장 건설 중(75,000 휴머노이드+115,000 쿼드러펫). 2026/3 상하이 IPO 약 $610M 규모 신청. NVIDIA Isaac GR00T 플랫폼 파트너십(H2+, 6월). G1 자체 조립라인에 G1 투입 시연(UnifoLM-X1-0 모델).',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%Unitree%G1%10K-20K%IPO%'
);

-- 9. [Warning] 1X Technologies — Hayward 공장 본격 가동, SoftBank 지분 인수 $6B 협상
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Tech Funding News / Startup Fortune',
       'https://techfundingnews.com/openai-backed-1x-first-us-humanoid-factory-sold-out-production/',
       '[Warning] 1X Technologies — Hayward 공장 풀가동, SoftBank $6B 지분 인수 협상(4-10월)',
       '1X(4/30): Hayward, CA 58,000sqft 공장 본격 가동. 직원 200+명, 모터 17,000개 생산. 2027년 말 10만대 목표. NEO 사전주문 10,000대 5일만에 완판($20K 또는 $499/월). SoftBank 과반 지분 $6B 가치 인수 협상 중(이전 $10B 목표). Kind Humanoid 인수, World Model Lab 출범.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%1X Technologies%Hayward%SoftBank%'
);

-- 10. [Warning] BD Atlas — GlobalFoundries 첫 비자동차 고객, Hyundai 수만대 계획
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'The Robot Report / Boston Dynamics',
       'https://www.therobotreport.com/boston-dynamics-atlas-humanoid-lands-first-non-automotive-trial/',
       '[Warning] BD Atlas — GlobalFoundries 첫 비자동차 고객, 2027초 테스트(10/15)',
       'Boston Dynamics: GlobalFoundries가 Atlas 첫 비자동차 산업 고객. 반도체 제조시설 2027년 초 테스트. Google DeepMind 파운데이션 모델 파트너십. CES 2026 상용 Atlas 공개(110lbs 적재, 7.5ft 도달). Hyundai(88% 소유) 수만 대 자사 공장 배치 계획. 2026년 배치분 완판.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%BD Atlas%GlobalFoundries%비자동차%'
);

-- 11. [Warning] AgiBot — LG전자 전략적 투자 (최초 임바디드 인텔리전스 투자)
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Robotics & Automation News',
       'https://roboticsandautomationnews.com/2025/08/04/agibot-secures-strategic-investment-from-lg-electronics-and-mirae-asset/93485/',
       '[Warning] AgiBot — LG전자·미래에셋 전략 투자, LG 최초 임바디드 인텔리전스 투자(2025/8)',
       'AgiBot(2025/8): LG전자와 미래에셋으로부터 전략적 투자 유치. LG전자의 임바디드 인텔리전스 분야 최초 투자. Lingxi X1, Expedition A2 등 5개 신모델 공개. X-Lab에서 Lingxi X1 설계자료 오픈소스 예정(핵심 부품 제외).',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%AgiBot%LG전자%전략 투자%'
);

-- 12. [Info] GXO-Agility — Digit 미국 2개 추가 시설 배치 확대(10/20)
INSERT INTO ci_monitor_alerts (id, source_name, source_url, headline, summary, detected_at, status)
SELECT gen_random_uuid(),
       'Agility Robotics IR',
       'https://investors.agilityrobotics.com/news-releases/news-release-details/gxo-and-agility-robotics-expand-partnership-accelerate',
       '[Info] GXO-Agility — Digit 미국 2개 추가 시설 배치, AGCO 상업 계약(10/20)',
       'GXO(10/20): Digit를 Statesville NC, Lebanon TN 2개 추가 시설에 배치. AGCO: Hesston KS 생산시설 Digit 파일럿 상업 계약(2027년 시작). Toyota Canada: RaaS 계약(2/26). Agility RoboFab: 연 10,000대 역량.',
       '2026-12-04'::timestamp, 'pending'
WHERE NOT EXISTS (
  SELECT 1 FROM ci_monitor_alerts WHERE headline LIKE '%GXO-Agility%2개 추가 시설%'
);

-- ============================================================
-- 2. articles: 수집된 기사 (content_hash 기반 중복 방지)
-- ============================================================

-- Article 1: Tesla Optimus Fremont Production
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'Tesla Begins Optimus Robot Production at Fremont Factory, Targets 20,000/week',
       'Technology.org',
       'https://www.technology.org/2026/10/22/tesla-optimus-production-fremont-20000-per-week-2027/',
       '2026-10-22'::timestamp,
       'Tesla has officially started early production of Optimus humanoid robots at its Fremont, California factory. CEO Elon Musk stated reaching 20,000 robots per week would take at least a year.',
       encode(sha256(('https://www.technology.org/2026/10/22/tesla-optimus-production-fremont-20000-per-week-2027/' || '|' || '2026-10-22')::bytea), 'hex'),
       'product', 'robot',
       '{"confidence":"A","mentionedRobots":["Optimus"],"keyPoints":["Fremont factory production started","Several hundred units per week","20,000/week target in 1+ year"],"summaryKo":"테슬라가 프리몬트 공장에서 옵티머스 로봇 초기 양산을 시작, 주당 20,000대 목표 달성에 최소 1년 소요"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://www.technology.org/2026/10/22/tesla-optimus-production-fremont-20000-per-week-2027/'
);

-- Article 2: Tesla TSMC Samsung Micron Partners
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'Tesla Names TSMC, Samsung, Micron as Key Partners for Optimus Robot Scale-Up',
       'DigiTimes',
       'https://www.digitimes.com/news/a20260723VL223/tesla-optimus-robot-samsung-micron.html',
       '2026-07-23'::timestamp,
       'Tesla CEO Elon Musk named TSMC, Samsung, and Micron as critical partners for scaling Optimus robot production on July 2026 earnings call.',
       encode(sha256(('https://www.digitimes.com/news/a20260723vl223/tesla-optimus-robot-samsung-micron.html' || '|' || '2026-07-23')::bytea), 'hex'),
       'industry', 'robot',
       '{"confidence":"B","mentionedRobots":["Optimus"],"keyPoints":["TSMC, Samsung, Micron named as key suppliers","Chinese suppliers audited","Initial ~5,000 unit order"],"summaryKo":"테슬라가 옵티머스 양산을 위해 TSMC, 삼성, 마이크론을 핵심 파트너로 지목"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://www.digitimes.com/news/a20260723VL223/tesla-optimus-robot-samsung-micron.html'
);

-- Article 3: Boston Dynamics Commercial Atlas CES 2026
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'Boston Dynamics Unveils Commercial Atlas Humanoid Robot at CES 2026',
       'Boston Dynamics',
       'https://bostondynamics.com/blog/boston-dynamics-unveils-new-atlas-robot-to-revolutionize-industry/',
       '2026-01-05'::timestamp,
       'Boston Dynamics unveiled the production version of its Atlas humanoid robot at CES 2026. 110 lbs payload, 7.5 ft reach. All 2026 deployments reserved.',
       encode(sha256(('https://bostondynamics.com/blog/boston-dynamics-unveils-new-atlas-robot-to-revolutionize-industry/' || '|' || '2026-01-05')::bytea), 'hex'),
       'product', 'robot',
       '{"confidence":"A","mentionedRobots":["Atlas"],"keyPoints":["Commercial Atlas at CES 2026","110 lbs payload","2026 deployments fully reserved"],"summaryKo":"보스턴 다이내믹스가 CES 2026에서 상용 아틀라스 공개, 2026년 배치분 완판"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://bostondynamics.com/blog/boston-dynamics-unveils-new-atlas-robot-to-revolutionize-industry/'
);

-- Article 4: Figure AI Nscale $3.5B GPU Deal
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'Figure AI Commits $3.5 Billion to Nscale for Up to 100,000 NVIDIA GPUs',
       'Yahoo Finance',
       'https://finance.yahoo.com/technology/ai/articles/figure-ai-commits-3-5-124536120.html',
       '2026-09-15'::timestamp,
       'Figure AI signed a partnership with Nscale for up to 100,000 GPUs on NVIDIA Vera Rubin platform. Initial commitment ~$3.5B. Deployment from H2 2027.',
       encode(sha256(('https://finance.yahoo.com/technology/ai/articles/figure-ai-commits-3-5-124536120.html' || '|' || '2026-09-15')::bytea), 'hex'),
       'technology', 'robot',
       '{"confidence":"A","mentionedRobots":["Figure 03"],"keyPoints":["$3.5B compute deal","100K NVIDIA Vera Rubin GPUs","H2 2027 deployment"],"summaryKo":"Figure AI가 Nscale과 최대 10만 GPU 파트너십 체결, 약 35억 달러 규모"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://finance.yahoo.com/technology/ai/articles/figure-ai-commits-3-5-124536120.html'
);

-- Article 5: Unitree G1 Cumulative Output
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'Unitree G1 Cumulative Output Reaches 10,000-20,000 Units',
       'DigiTimes',
       'https://www.digitimes.com/news/a20261022PD252/production-robot-2026-development-production-capacity.html',
       '2026-10-22'::timestamp,
       'Unitree G1 humanoid cumulative output reached 10,000-20,000 units. New factory with 190,000 annual capacity under construction.',
       encode(sha256(('https://www.digitimes.com/news/a20261022pd252/production-robot-2026-development-production-capacity.html' || '|' || '2026-10-22')::bytea), 'hex'),
       'product', 'robot',
       '{"confidence":"B","mentionedRobots":["G1"],"keyPoints":["10K-20K cumulative units","190,000 annual capacity new factory"],"summaryKo":"유니트리 G1 누적 1~2만대, 연 19만대 규모 신공장 건설 중"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://www.digitimes.com/news/a20261022PD252/production-robot-2026-development-production-capacity.html'
);

-- Article 6: Agility Robotics Nasdaq Listing
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'Agility Robotics Completes Merger and Secures $465 Million Ahead of Nasdaq Listing',
       'Robotics & Automation News',
       'https://roboticsandautomationnews.com/2026/11/11/agility-robotics-completes-merger-and-secures-465-million-in-capital-ahead-of-nasdaq-listing/107039/',
       '2026-11-11'::timestamp,
       'Agility Robotics completed SPAC merger raising ~$465M. Shares trade on Nasdaq under AGLT. Digit 5 launched September 2026.',
       encode(sha256(('https://roboticsandautomationnews.com/2026/11/11/agility-robotics-completes-merger-and-secures-465-million-in-capital-ahead-of-nasdaq-listing/107039/' || '|' || '2026-11-11')::bytea), 'hex'),
       'industry', 'robot',
       '{"confidence":"A","mentionedRobots":["Digit","Digit 5"],"keyPoints":["$465M via SPAC merger","Nasdaq AGLT","Digit 5 launched Sep 2026"],"summaryKo":"어질리티 로보틱스 SPAC 합병 완료, 약 4.65억 달러 조달, 나스닥 상장"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://roboticsandautomationnews.com/2026/11/11/agility-robotics-completes-merger-and-secures-465-million-in-capital-ahead-of-nasdaq-listing/107039/'
);

-- Article 7: Agility Digit US Air Force
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'Asylon Wins U.S. Air Force Contract to Deploy Agility Digit for Aircraft Inspections',
       'Forbes',
       'https://www.forbes.com/sites/johnkoetsier/2026/12/03/agilitys-digit-humanoid-robot-joins-the-air-force-to-inspect-aircraft/',
       '2026-12-03'::timestamp,
       'Multi-million-dollar SBIR contract to deploy Digit at Robins AFB for autonomous aircraft inspections. 18-month project.',
       encode(sha256(('https://www.forbes.com/sites/johnkoetsier/2026/12/03/agilitys-digit-humanoid-robot-joins-the-air-force-to-inspect-aircraft/' || '|' || '2026-12-03')::bytea), 'hex'),
       'industry', 'robot',
       '{"confidence":"A","mentionedRobots":["Digit","Digit 5"],"keyPoints":["U.S. Air Force SBIR contract","Robins AFB aircraft inspection","Multi-robot integration"],"summaryKo":"미 공군 SBIR 계약으로 Digit 항공기 검사에 투입"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://www.forbes.com/sites/johnkoetsier/2026/12/03/agilitys-digit-humanoid-robot-joins-the-air-force-to-inspect-aircraft/'
);

-- Article 8: Apptronik $935M Series A
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'Apptronik Raises $520M Extension at $5B Valuation for Apollo Robot',
       'CNBC',
       'https://www.cnbc.com/2026/02/11/apptronik-raises-520-million-at-5-billion-valuation-for-apollo-robot.html',
       '2026-02-11'::timestamp,
       'Apptronik added $520M extension to Series A, total $935M at $5B valuation. New investors: AT&T, John Deere, Qatar IA.',
       encode(sha256(('https://www.cnbc.com/2026/02/11/apptronik-raises-520-million-at-5-billion-valuation-for-apollo-robot.html' || '|' || '2026-02-11')::bytea), 'hex'),
       'industry', 'robot',
       '{"confidence":"A","mentionedRobots":["Apollo"],"keyPoints":["$520M extension, $935M total","$5B valuation","AT&T, John Deere, Qatar IA investors"],"summaryKo":"앱트로닉 시리즈 A 5.2억 달러 추가 조달, 총 9.35억 달러, 50억 달러 기업가치"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://www.cnbc.com/2026/02/11/apptronik-raises-520-million-at-5-billion-valuation-for-apollo-robot.html'
);

-- Article 9: AgiBot $9B+ Valuation
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'AgiBot Closes Multi-Billion-Yuan Round at 60B Yuan ($9B+) Valuation',
       'TechNode',
       'https://technode.com/2026/12/02/agibot-reportedly-raises-billions-of-yuan-at-valuation-above-9-billion/',
       '2026-12-02'::timestamp,
       'AgiBot completed funding round worth several billion yuan, valuation above 60B yuan (~$9B). 2025 revenue 1.05B yuan. HK IPO planned.',
       encode(sha256(('https://technode.com/2026/12/02/agibot-reportedly-raises-billions-of-yuan-at-valuation-above-9-billion/' || '|' || '2026-12-02')::bytea), 'hex'),
       'industry', 'robot',
       '{"confidence":"B","mentionedRobots":["Lingxi X1"],"keyPoints":["60B yuan ($9B+) valuation","2025 revenue 1.05B yuan","HK IPO preparation"],"summaryKo":"아지봇 기업가치 600억 위안 돌파, 홍콩 IPO 준비 중"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://technode.com/2026/12/02/agibot-reportedly-raises-billions-of-yuan-at-valuation-above-9-billion/'
);

-- Article 10: 1X Technologies Factory Production
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       '1X Technologies Begins Full Production at Hayward Factory, Targets 100,000 NEO Robots by 2027',
       'Tech Funding News',
       'https://techfundingnews.com/openai-backed-1x-first-us-humanoid-factory-sold-out-production/',
       '2026-04-30'::timestamp,
       '1X began full production at 58,000 sq ft Hayward, CA factory. 200+ staff, 17,000 motors built. Targets 100K NEO by end 2027.',
       encode(sha256(('https://techfundingnews.com/openai-backed-1x-first-us-humanoid-factory-sold-out-production/' || '|' || '2026-04-30')::bytea), 'hex'),
       'product', 'robot',
       '{"confidence":"B","mentionedRobots":["NEO"],"keyPoints":["Hayward factory full production","100K unit target by 2027","San Carlos expansion planned"],"summaryKo":"1X 헤이워드 공장 본격 가동, 2027년 말 10만대 목표"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://techfundingnews.com/openai-backed-1x-first-us-humanoid-factory-sold-out-production/'
);

-- Article 11: GXO-Agility Expansion
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'GXO and Agility Robotics Expand Partnership to Accelerate U.S. Deployment',
       'Agility Robotics IR',
       'https://investors.agilityrobotics.com/news-releases/news-release-details/gxo-and-agility-robotics-expand-partnership-accelerate',
       '2026-10-20'::timestamp,
       'GXO deploys Digit at 2 additional US facilities. AGCO signs commercial agreement for Digit pilot.',
       encode(sha256(('https://investors.agilityrobotics.com/news-releases/news-release-details/gxo-and-agility-robotics-expand-partnership-accelerate' || '|' || '2026-10-20')::bytea), 'hex'),
       'industry', 'robot',
       '{"confidence":"A","mentionedRobots":["Digit"],"keyPoints":["GXO 2 new US facilities","AGCO commercial agreement","Toyota RaaS deal"],"summaryKo":"GXO가 Digit 배치를 미국 2개 추가 시설로 확대, AGCO도 상용 계약"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://investors.agilityrobotics.com/news-releases/news-release-details/gxo-and-agility-robotics-expand-partnership-accelerate'
);

-- Article 12: GXO-Apptronik 1000 Apollo
INSERT INTO articles (id, title, source, url, published_at, summary, content_hash, category, product_type, extracted_metadata, collected_at)
SELECT gen_random_uuid(),
       'GXO Plans Global Rollout of Up to 1,000 Apptronik Apollo Humanoids',
       'MLQ AI',
       'https://mlq.ai/news/gxo-sets-a-2027-us-robot-rollout-and-eyes-up-to-1000-apptronik-humanoids/',
       '2026-11-12'::timestamp,
       'GXO LOI for up to 1,000 Apollo humanoid robots over 4 years. First NA deployment late 2027.',
       encode(sha256(('https://mlq.ai/news/gxo-sets-a-2027-us-robot-rollout-and-eyes-up-to-1000-apptronik-humanoids/' || '|' || '2026-11-12')::bytea), 'hex'),
       'industry', 'robot',
       '{"confidence":"B","mentionedRobots":["Apollo"],"keyPoints":["GXO LOI for 1,000 robots","4-year global rollout","Late 2027 first NA deployment"],"summaryKo":"GXO가 Apollo 최대 1,000대 글로벌 배치 의향서 체결"}'::jsonb,
       NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM articles WHERE url = 'https://mlq.ai/news/gxo-sets-a-2027-us-robot-rollout-and-eyes-up-to-1000-apptronik-humanoids/'
);

COMMIT;
