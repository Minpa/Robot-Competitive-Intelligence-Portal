# 폼팩터별 수요 사례 (demand signals)

> 화면 `/demand` "폼팩터별 수요", 관리자 화면의 "수요 사례" 카드, ARGOS_I 번들의 `demand-signals` 영역이 쓰는 백엔드 구조를 설명한다.
> 사용자에게 보이는 말은 **"수요 사례"**(줄여서 "사례")다. 코드 식별자에는 `signal` 을 쓴다.

## 1. 목적

매일 수집되는 공개 자료에서 **"어떤 형태의 로봇이, 어느 산업의, 어떤 작업에, 어느 단계까지 쓰이고 있는가"**를 한 건씩 기록하고, 그것을 로봇 형태·산업·작업·분기별로 집계해 수요와 흐름을 읽을 수 있게 한다. 개발 아이템을 정할 때 "어떤 로봇이 필요한가"의 근거로 쓰기 위한 것이다.

지키는 원칙:

- **합법 수집만.** 이미 수집된 기사·영상의 메타데이터(제목, 요약, 설명, 영상 요약)와 링크, YouTube 썸네일 주소만 쓴다. 기사 원문(`articles.content`)은 읽지 않는다. 새 크롤링을 추가하지 않는다.
- **근거 없는 사례는 없다.** 모든 사례는 https 출처 주소를 가진다. 출처가 없는 정적 자료(진입 매트릭스의 사례 설명)는 가져오지 않는다.
- **AI 는 문장과 주소를 쓰지 않는다.** AI 는 분류 값(enum)·이름·숫자·날짜만 돌려주고, 요약 문장은 규칙으로 조립하며, 출처는 우리 DB 의 자료 주소를 쓴다.
- **원문에 없는 값은 싣지 않는다.** AI 가 준 이름·대수·날짜는 원문 텍스트와 대조하고, 없으면 비운다.
- LG 내부 자료는 쓰지 않는다. 기존 화면·테이블(적용 사례, 진입 매트릭스, 주간 브리프, ARGOS_I)은 바꾸지 않는다.

## 2. 분류 체계

`packages/backend/src/types/demand-taxonomy.ts` 와 `packages/frontend/src/types/demand-taxonomy.ts` 는 같은 내용이다(계약 테스트 `demand-taxonomy-contract.unit.test.ts` 가 강제한다). 모든 id·라벨·기준값은 이 파일에서만 가져온다.

| 축 | 값 |
|---|---|
| 로봇 형태 (`formFactor`, 8종) | `biped_humanoid` 이족 휴머노이드, `wheeled_humanoid` 바퀴형 휴머노이드, `mobile_manipulator` 모바일 매니퓰레이터, `quadruped` 사족 보행 로봇, `cobot_arm` 협동로봇 팔, `industrial_arm` 산업용 로봇 팔, `amr` 자율이동로봇, `other` 기타·미분류 |
| 단계 (`signalType`, 6종) | `announcement` 도입 계획·협약, `pilot` 실증·시범 운영, `deployment` 현장 배치·상용 운영, `order` 수주·구매 계약, `production_rampup` 양산·증설, `discontinued` 중단·축소 |
| 산업 (`industry`, 18종) | 자동차, 배터리, 물류, 전자·가전, 반도체, 조선, 제약, 식품, 화학, 의류, 에너지·시설, 건설, 유통·매장, 의료·돌봄, 외식·숙박, 가정, 연구·교육, 기타·미상 |
| 작업 (`task`, 18종) | 빈 피킹, 키팅·분류, 머신 텐딩, 외관 검사, 나사·커넥터 체결, 케이블 배선, 토트·상자 이송, 상자 적재, 포장·상자 마감, 용접·도장, 시설 점검·계측, 조립 일반, 자재 운반 일반, 배송·서빙, 청소, 안내·응대, 가사, 기타·미상 |
| 지역 (`region`, 7종) | 미국, 중국, 한국, 일본, 유럽, 그 밖의 지역, 지역 미상 |
| 공개 대수의 종류 (`unitsKind`) | `deployed` 배치된 대수, `ordered` 계약 대수, `planned` 계획 대수, `capacity_per_year` 연간 생산 능력 |
| 근거 등급 (`evidenceGrade`) | `A` 당사자 공식 발표, `B` 언론 보도, `C` 그 밖의 공개 자료 |

## 3. 데이터 모델

테이블 `robot_demand_signals` (사례 한 건 = 한 행).

- DDL: `packages/backend/src/db/demand-signals.ddl.ts` (`ensureDemandSignalTables()` 가 기동 시 멱등 실행) 와 `packages/backend/drizzle/0033_add_robot_demand_signals.sql` (같은 문장, journal 미등록). drizzle 정의는 `schema.ts` 의 `robotDemandSignals`.
- 주요 컬럼: 단계·형태(`form_factor_basis` = `catalog` | `ai` | `manual`), 로봇·공급사(카탈로그에 매칭되면 `robot_id`, `vendor_company_id`), 고객, 산업·작업·지역, 공개 대수(`units`, `units_kind`), 사례 날짜(`event_date`, `event_date_basis` = `stated` | `published`), 요약 문장(`summary_ko`, 최대 300자), 근거 등급, 출처(`source_url` 은 https 만, `source_title`, `source_published_at`, `source_article_id`), 같은 사건을 다룬 다른 자료(`extra_sources`, 최대 10건), 검토 상태(`review_state`)와 대기 이유(`review_reasons`), 출처 종류(`origin` = `ai` | `manual` | `application_case`), 중복 키(`dedupe_key`, unique).
- **공개 대상** = `review_state` 가 `auto_accepted` 또는 `approved`. 조회 API·집계·내보내기는 공개 대상만 쓴다(관리자 API 제외).
- 공개 자료의 메타데이터와 규칙으로 조립한 요약만 담으므로 ARGOS_I 전체 DB 덤프의 제외 목록에 넣지 않는다.

## 4. 추출 파이프라인

`packages/backend/src/services/demand-signal-extraction.service.ts`. 한 번 실행의 흐름:

1. **기존 적용 사례 옮기기** — `application_cases` 중 영상 주소가 https 인 행만 옮긴다(§4.10).
2. **대상 고르기** — `articles` 중 논문·코드·공시·특허가 아니고(`source NOT IN ('arxiv','github','sec_edgar','patent')`), 아직 처리하지 않았고(`extracted_metadata.demandChecked` 없음), 게시일(없으면 수집일)이 `DEMAND_SIGNALS_LOOKBACK_DAYS` 이내이고, 제목·요약·설명·영상 요약 중 하나가 **사전 필터**에 걸리는 자료. 최신순, 한 번에 `DEMAND_SIGNALS_MAX_PER_RUN` 건, 12건씩 한 배치.
3. **AI 추출** — 배치마다 한 번 호출한다. 프롬프트 인젝션 방어 공통 가드를 쓴다: 지시문은 시스템 영역에만, 외부 텍스트는 정제해서 사용자 메시지의 데이터 블록에만 둔다. 출력은 스키마(enum·길이·범위)로 거른다. 자료 한 건에서 사례는 최대 2건.
4. **근거 대조 → 카탈로그 매칭 → 형태 결정 → 근거 등급 → 자동 반영 판단 → 중복 병합 또는 새 행.**
5. **처리 표시** — 처리한 자료는 사례든 아니든 `extracted_metadata.demandChecked` 에 시각을 적는다. AI 호출이 실패하거나 응답을 해석하지 못한 배치는 표시하지 않아 다음 실행에서 다시 시도한다.
6. **실행 요약 저장** — `data_migrations` 키 `demand-signals:last` 에 `{ranAt, scanned, extracted, autoAccepted, pending, merged, dropped, appCasesSynced, backlog, skipped?, appCasesSkippedNoUrl?, failedBatches?}`. `skipped` 는 `no_api_key`(AI 키 없음) 또는 `disabled`(킬 스위치가 켜진 채 수동 실행)이다.
   - **`dropped` 는 여러 사유를 합친 값이다.** ① 근거 대조 뒤 로봇과 공급사를 모두 확인하지 못함(일반 단어·너무 짧은 이름 포함), ② 자료 주소가 https 공개 주소가 아님, ③ 반려된 사건의 재등장, ④ 저장하는 사이 같은 키가 생긴 충돌, ⑤ 저장 실패, ⑥ 지시문 패턴이 탐지된 자료가 기존 사례와 같은 사건인 경우. 요약에는 합계만 저장한다. 사유별 건수는 서버 로그 한 줄(`[DemandSignals] … dropped=3 droppedReasons=no_vendor_or_robot:2,flagged_source:1`)과 실행 함수의 반환값에만 있다(코드: `no_vendor_or_robot`, `bad_source_url`, `rejected_reappeared`, `key_conflict`, `store_failed`, `flagged_source`).
   - `extracted` = `autoAccepted` + `pending` + `merged` 이고, `dropped` 는 여기에 들지 않는다. 집계 캐시(`view_cache` 의 `demand-overview:*`)를 무효화한다.

`ANTHROPIC_API_KEY` 가 없으면 2~5 단계는 하지 않고 요약에 `skipped: "no_api_key"` 를 남긴다(1 단계는 AI 가 필요 없으므로 한다). 같은 프로세스에서 동시에 두 번 돌지 않는다.

### 4.1 사전 필터와 단계 확인 정규식 (`demand-signal-rules.ts`)

- `DEMAND_PREFILTER`: 현장 도입 표현(deploy, pilot, trial, warehouse, 현장, 투입, 배치, 도입, 실증 …) + 양산·출하 표현(mass production, annual capacity, shipment, 양산, 출하 …) + 계약 표현(order, purchase, contract, agreement, MOU, supply, customer, fleet, units, 수주, 계약, 공급, 납품, 협약, 양해각서, `\d+\s?대` …). 같은 문자열을 PostgreSQL `~*` 와 JS 에서 함께 쓰므로 두 엔진에서 뜻이 같은 구문만 쓴다.
- 단계별 확인 정규식: AI 가 고른 단계가 본문 표현과 맞아야 자동 반영 후보가 된다. 예: `pilot` = pilot·trial·proof of concept·PoC·실증·시범·파일럿, `deployment` = deploy·in operation·operating·rolled out·투입·배치·상용 운영·가동, `order` = order·purchase·contract·signed·수주·계약·주문, `production_rampup` = mass production·production line·ramp·capacity·양산·증설·생산 능력, `announcement` = plan·will·MOU·partnership·agreement·계획·협약·양해각서, `discontinued` = discontinue·halt·suspend·scale back·retire·중단·축소·철수. 영어는 단어 경계를 둔다("border" 가 order 로 잡히지 않게).

### 4.2 근거 대조 (`demand-signal-grounding.ts`)

AI 가 준 값이 AI 에게 보낸 텍스트(제목 + 요약 + 설명 + 영상 요약)에 실제로 있는지 본다.

- **이름**(로봇·공급사·고객): 이름이 텍스트에 **토큰 경계로** 있어야 한다. 부분 문자열은 인정하지 않는다("Digit" 은 "digital"·"digits" 와 일치하지 않는다). 통과하지 못하면 그 값을 비우고 이유 코드(`ungrounded_robot`, `ungrounded_vendor`, `ungrounded_customer`)를 남긴다.
  - 영문·숫자 쪽 경계는 바깥 글자가 영문·숫자가 아니어야 한다. 한글 이름은 앞 글자가 한글이 아니어야 하고, 뒤에는 조사가 붙을 수 있어 뒤 경계는 보지 않는다.
  - 이름 안의 공백·하이픈 차이는 같은 이름으로 본다("Figure 02" = "Figure-02" = "Figure02").
  - 이름이 대문자로 시작하면 텍스트에서도 대문자로 시작해야 한다(고유 이름 "Optimus" 가 소문자 일반 표현 "optimus prime" 과 일치하지 않게). 다만 "Atlas Mountains" 처럼 대문자로 적힌 다른 고유명사와는 구별하지 못한다.
  - **일반 단어는 이름이 아니다**: `AI`, `robot(s)`, `robotics`, `humanoid(s)`, `company`, `startup`, `factory`, `warehouse`, `로봇`, `휴머노이드`, `회사`, `업체`, `공장`, `기업` 등(앞의 the/a 는 떼고 본다)은 로봇·공급사·고객 어느 자리에서도 근거 없음으로 처리한다.
  - **너무 짧은 이름**: 로봇·공급사 이름이 영문·숫자 3자 미만(한글이 섞이면 2자 미만)이면 근거 없음으로 처리한다.
  - 위 두 규칙은 카탈로그(`humanoid_robots`, `companies`)에 등록된 이름에는 적용하지 않는다. 등록된 이름에서 일반 접미어(Technologies, Robotics, Inc, AI, Dynamics …)를 뗀 축약 이름도 등록된 이름으로 본다(카탈로그의 "1X Technologies" → "1X"). 축약 이름이 일반 단어면("AI Robotics" → "AI") 예외로 보지 않는다.
- **대수**: 그 숫자가 텍스트에 **대수로** 적혀 있어야 한다(`5,000`, `5 000`, `5k`, `5천`, `1만`, `1만 5천`, `1.5만`, `5 thousand`, `1 million` 표기 포함). 없으면 비우고 `ungrounded_units`.
  - 더 큰 숫자의 일부("2,500"·"2 500" 안의 500)와 소수는 인정하지 않는다.
  - 공백 천 단위("2 500")로 보는 것은 좁게 잡는다. 모델 이름 끝의 숫자 뒤에 대수가 오는 경우가 많기 때문이다("G1 500대", "Walker S2 500 units", "Figure 02 500 units", "모델 3 500대", "Optimus Gen 2 20 robots" 는 모두 대수로 인정한다). 더 큰 수의 일부로 보는 조건은 넷을 모두 만족할 때다: ① 대상 숫자가 정확히 세 자리, ② 바로 앞 토큰이 글자가 붙지 않은 1~3자리 숫자, ③ 그 숫자가 0 으로 시작하지 않음, ④ 그 앞이 수량 문맥(문장·구의 첫머리, 다른 숫자, 소문자 영어 단어, of·for·ordered·총·약 같은 말, 조사로 끝나는 한글 어절). 앞이 대문자로 시작하는 영어 단어("Model 3 500 units")나 그 밖의 한글 명사("모델 3 500대")면 모델 이름으로 본다.
  - 금액·비율은 인정하지 않는다: 앞에 통화 기호·통화 코드가 있거나, 뒤에 million·billion·%·percent·달러·원·억·만 등이 오는 경우("$500 million", "500 million dollars", "100% increase", "500만 원").
  - 숫자 뒤 같은 구절(40자 이내, 문장 부호나 "and 20 …" 같은 새 숫자 앞까지)에 대수를 뜻하는 단어(`units`, `robots`, `humanoids`, `systems`, `machines`, `bots`)가 있거나, 숫자 바로 뒤에 `대`·`台` 가 있어야 한다("March 500", "500 employees and 20 robots", "포춘 500대 기업"은 인정하지 않는다).
  - 병합할 때 기존 행의 빈 대수를 채우는 값도 같은 판정을 거친 값이다.
- **날짜**: 텍스트에 그 연도와 월이 있어야 "자료에 적힌 날짜"(`stated`)로 쓴다. 아니면 자료 게시일을 쓰고 `published` 로 표시한다. 오늘보다 7일 넘게 뒤이거나 2015년 이전인 날짜도 게시일로 바꾼다.
- 로봇과 공급사가 **모두** 비면 그 사례는 버린다(누구의 로봇인지 모르는 사례는 쓸 수 없다).
- 고객이 공급사와 같은 회사면 그대로 두되, 요약 문장에서는 "자사 현장"으로 쓰고 고객사 수에는 세지 않는다.

### 4.3 카탈로그 매칭과 형태 결정 (`demand-form-factor.ts`)

- 로봇 이름: 정규화 후 정확히 같은 카탈로그 로봇(`humanoid_robots`) → 없으면 "회사명 + 로봇명" 형태 허용. 둘 이상에 걸리면 매칭 실패. 다만 공급사가 이미 매칭돼 있고 그 회사의 로봇이 정확히 하나면 그것을 고른다.
- 회사 이름(`companies`): 정규화 후 정확 일치(`exact`). 없으면 일반 접미어(Technologies, Robotics, Robot, Inc, Corp, AI, Dynamics, Group …)를 뗀 축약 이름끼리 비교해 **한 회사에만** 걸릴 때 후보로 삼는다(`abbreviated` — "1X" ↔ "1X Technologies", "Agility" ↔ "Agility Robotics", "Unitree Robotics" ↔ "Unitree"). 둘 이상의 회사에 걸리거나 축약 이름이 일반 단어면 후보로 삼지 않는다.
- **축약 이름으로만 걸린 공급사는 확인될 때만 그 회사로 인정한다.** "Boston" 은 Boston Dynamics 일 수도, 도시 이름일 수도 있기 때문이다. 아래 중 하나면 인정한다.
  - (a) 같은 사례의 로봇이 카탈로그에 매칭됐고 그 로봇의 회사다("1X" + 로봇 "NEO").
  - (b) 원문 텍스트에 그 회사의 카탈로그 전체 이름이 토큰 경계로 있다(본문에 "Agility Robotics" 가 있고 공급사로 "Agility" 가 추출된 경우).
  - 둘 다 아니면 회사를 연결하지 않는다: `vendor_company_id` 는 비우고, 공급사 이름은 **본문에 적힌 표기 그대로**("Boston", "1X") 저장하며, 사례는 `abbreviated_vendor` 이유로 검토 대기가 된다. 근거 등급도 공식 채널·공식 사이트 비교를 하지 않으므로 A 가 되지 않는다. 관리자가 승인하거나 이름을 고친다.
  - 관리자 수동 등록·수정에는 대조할 원문이 없으므로 축약 이름은 연결하지 않는다(전체 이름을 넣으면 연결된다).
- 매칭되면 저장하는 이름은 카탈로그의 표기를 쓴다. 로봇이 매칭되면 공급사는 그 로봇의 회사다.
- 형태: ① 카탈로그 로봇이면 이동 방식으로 정한다 — `bipedal` → 이족 휴머노이드, `wheeled` → 바퀴형 휴머노이드, `hybrid` → AI 값이 두 휴머노이드 중 하나면 그 값, 아니면 바퀴형 휴머노이드 (`catalog`). ② 매칭이 없으면 AI 가 준 값이 유효할 때 그 값 (`ai`). ③ 둘 다 없으면 `other` (`ai`).

### 4.4 근거 등급 (`demand-signal-review.ts`)

| 등급 | 기준 |
|---|---|
| A | **영상**: 수집기가 로봇 회사 공식 채널로 분류한 영상(제3자 채널 표시 `thirdParty` 가 없고 채널 축 `domain` 이 `robot`)이고, 그 채널의 회사(`mentionedCompanies[0]` 또는 채널 이름)가 이 사례의 매칭된 공급사와 같은 회사. **기사**: 주소의 호스트가 매칭된 공급사의 홈페이지(`companies.homepage_url`) 호스트와 같거나 그 하위 도메인(여러 회사가 함께 쓰는 플랫폼 호스트는 제외) |
| B | 영상이 아닌 그 밖의 기사 (뉴스 RSS·언론) |
| C | 그 밖 (제3자 영상, 공급사와 무관한 채널의 영상, 적용 사례에서 옮긴 행, 관리자 등록의 기본값) |

확실할 때만 A 를 준다. 고객사의 공식 채널·사이트는 수집 대상이 아니어서 A 로 올리지 않는다. 공급사가 축약 이름으로만 걸리고 확인되지 않은 사례(§4.3)는 매칭된 공급사가 없는 것이므로 A 가 되지 않는다(영상은 C, 기사는 B).

### 4.5 자동 반영 조건

아래를 **모두** 만족하면 `auto_accepted`, 하나라도 어기면 `pending` 이고 이유 코드를 `review_reasons` 에 남긴다.

| # | 조건 | 어겼을 때 이유 코드 |
|---|---|---|
| 1 | `DEMAND_SIGNAL_AUTO_ACCEPT` 가 `false` 가 아니다 (기본 켜짐) | `auto_accept_off` |
| 2 | 로봇 또는 공급사가 카탈로그에 매칭됐다 | `unmatched_vendor`. 공급사가 카탈로그 회사의 축약 이름으로만 걸리고 확인되지 않은 경우(§4.3)는 `abbreviated_vendor` 를 남기며, 이때 `unmatched_vendor` 는 함께 붙이지 않는다 |
| 3 | 근거 대조에서 비운 값이 없다 | `ungrounded_robot` / `ungrounded_vendor` / `ungrounded_customer` / `ungrounded_units` |
| 4 | AI 가 고른 단계가 본문 표현과 맞는다 | `type_not_corroborated` |
| 5 | 근거 등급이 A 또는 B | `weak_source` |
| 6 | 입력 가드가 지시문 패턴을 탐지한 자료가 아니다 | `input_flagged` |

### 4.6 중복 병합 (`demand-signal-dedupe.ts`)

중복 키 = `norm(공급사 || 로봇) | norm(고객 || '-') | 단계 | 산업 | YYYY-MM(사례 날짜)`.

- 같은 키가 있으면 새 행을 만들지 않고 기존 행의 `extra_sources` 에 자료를 더한다(같은 주소는 무시, 최대 10건).
- 기존 행에 비어 있던 대수는 새 자료가 근거와 함께 주면 채운다. 이미 있는 값은 덮어쓰지 않는다.
- 새 자료에 고객이 있고 고객이 비어 있는 같은 사건의 행이 있으면, 그 행에 병합하고 고객을 채운다. 새 자료에 고객이 없고 같은 사건의 행이 정확히 하나면 그 행에 병합한다.
- **지시문 패턴이 탐지된 자료는 기존 행에 아무것도 더하지 않는다.** 값도 채우지 않고 "다른 자료"(`extra_sources`)에도 붙이지 않으며, 버린 건수(`dropped`)로 센다. (같은 사건의 기존 행이 없으면 새 행으로 들어가되 `input_flagged` 로 검토 대기가 된다.)
- **반려된 행은 건드리지 않는다.** 같은 키가 다시 나와도 되살리지 않고 새 행도 만들지 않는다.

### 4.7 요약 문장 (`demand-signal-summary.ts`)

규칙으로 조립한다. 합니다체 평서문이고, 산업·작업이 `other` 면 그 부분을 빼며, 고객이 없으면 고객 언급을 뺀다. 대수는 공개된 경우에만 쓰고 무엇을 센 숫자인지 함께 적는다. 조사는 `korean-josa.ts` 로 고르되 영어 단어의 받침 소리를 조금 보정한다(Digit, Samsung 등).

- `Agility Robotics의 Digit이 GXO의 물류 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다.`
- `Figure AI가 BMW와 자동차 분야 실증을 진행했습니다.`
- `UBTECH가 자동차 분야에서 500대 규모의 구매 계약을 맺었습니다.`
- `Agility Robotics가 Digit 양산 또는 증설 계획을 밝혔습니다. 자료에 공개된 연간 생산 능력은 10,000대입니다.`

### 4.8 실행

- 스케줄러 태스크 `demand-signals` ("수요 사례 추출"), 기본 `50 5 * * *` (KST 매일 05:50). `CRON_DEMAND_SIGNALS` 로 바꾼다.
- 킬 스위치 `DISABLE_DEMAND_SIGNALS=true`: 태스크는 등록되지만 실행 시 아무것도 하지 않는다(요약도 쓰지 않는다). 관리자가 수동 실행을 누르면 자료는 처리하지 않고 실행 요약에 `skipped: "disabled"` 만 남긴다.
- 관리자 수동 실행: `POST /api/admin/demand-signals/run`.

### 4.9 배포 직후 첫 실행 (따라잡기)

배포되면 관리자가 버튼을 누르지 않아도 서버가 스스로 밀린 자료를 처리한다(`demand-signal-boot.ts`, `demand-signal-catchup.ts`).

- **언제**: 서버가 요청을 받기 시작한 뒤 `DEMAND_SIGNALS_BOOT_DELAY_MS`(기본 90초) 지나서, 백그라운드로 시작한다. 부팅을 기다리게 하지 않고, 실패해도 경고 로그(`[DemandSignals] boot catch-up failed: …`)만 남긴다. 스케줄러를 끈 인스턴스(`DISABLE_SCHEDULER=true`)와 테스트 실행 환경에서는 스케줄하지 않는다.
- **시작 조건** (전부 만족): 킬 스위치가 꺼져 있고, `ANTHROPIC_API_KEY` 가 있고, `DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS` 가 1 이상이고, 처리 대기 자료가 1건 이상이며, **한 번도 실행한 적이 없거나**(`demand-signals:last` 가 없거나 건너뛴 기록뿐) **대기 자료가 한 번 실행분(`DEMAND_SIGNALS_MAX_PER_RUN`)보다 많다.** 한 번 실행분 이하로 밀린 것은 매일 도는 정기 실행이 처리한다.
- **동작**: 일반 실행(한 번에 `DEMAND_SIGNALS_MAX_PER_RUN` 건)을 최대 `DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS`(기본 5) 라운드 반복한다. 라운드 사이에 2초 쉰다. 기본값이면 한 번 부팅에 최대 1,500건이다. 적용 사례 옮기기는 첫 라운드에서만 한다.
- **중단 조건**: 대기 자료가 0 이 됨 / 한 라운드가 한 건도 처리하지 못함 / 한 라운드의 모든 배치가 실패함(AI 장애 — 같은 자료를 계속 다시 보내지 않는다) / 킬 스위치가 켜짐 / 라운드 상한.
- **잠금**: 수동 실행·정기 실행과 같은 프로세스 안 잠금을 쓴다. 따라잡기가 도는 동안(라운드 사이에 쉬는 동안 포함) `POST /run` 은 `409 already_running` 이고 `/status` 의 `running` 은 `true` 다. 다른 실행이 이미 돌고 있으면 따라잡기는 시작하지 않는다.
- **기록**: 라운드마다 실행 요약을 평소와 같은 형식으로 `demand-signals:last` 에 저장하고 집계 캐시를 무효화한다(화면에는 라운드가 끝날 때마다 사례가 늘어난다). 전체 합계는 로그 한 줄로 남긴다: `[DemandSignals] boot catch-up: rounds=…, scanned=…, extracted=…, autoAccepted=…, pending=…, backlog=…, stopped=…`. 시작하지 않았으면 `[DemandSignals] boot catch-up: skipped=<이유>`.
- **비용**: 각 자료는 한 번만 처리된다(처리 표시 `demandChecked`). 그래서 따라잡기는 밀린 자료가 있을 때만 돌고, 다 처리한 뒤의 재배포에서는 AI 를 호출하지 않는다. 한 번 부팅에서 쓰는 호출 수의 상한은 `라운드 수 × ⌈MAX_PER_RUN ÷ 12⌉` 다(기본 5 × 25 = 125회). 끄려면 `DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS=0`.

### 4.10 기존 적용 사례 옮기기 (`demand-app-case-map.ts`)

`application_cases` 중 `video_url` 이 https 인 행만 옮긴다. 주소가 없는 행은 건너뛰고 건수(`appCasesSkippedNoUrl`)만 요약에 남긴다. 중복 키가 `appcase:<id>` 라서 매 실행에서 같은 행이 다시 생기지 않는다(이미 옮긴 행은 바꾸지 않으므로 관리자의 수정·반려가 유지된다).

| 적용 사례 | 수요 사례 |
|---|---|
| `deployment_status` concept / pilot / production | `announcement` / `pilot` / `deployment` |
| `environment_type` warehouse / retail / healthcare / hospitality / home / research_lab | `logistics` / `retail` / `healthcare` / `hospitality` / `home` / `research` |
| `environment_type` factory, other | `other` (공장은 어느 산업인지 알 수 없다) |
| `task_type` assembly / picking / packing / inspection / delivery / cleaning / assistance | `assembly_general` / `bin_picking` / `packing` / `visual_inspection` / `delivery` / `cleaning` / `customer_service` |
| 형태 | 로봇 카탈로그의 이동 방식 (`catalog`) |
| 사례 날짜 | `demo_date`, 없으면 등록일 |
| 등급·상태 | C, `approved` (이미 관리자가 승인한 자료) |

## 5. 집계 (`demand-aggregate.ts`, `demand-findings.ts`, `demand-overview.ts`)

입력은 공개 대상 사례 전체다. 건수·대수·고객·공급사·상위 목록·분기 추이는 사례 날짜가 최근 `months`(6 · 12 · 24, 기본 12)개월 안인 것만 센다. 분기는 달력 분기(`2026-Q3`)이고, 기간에 걸친 모든 분기를 빈 분기까지 낸다. 날짜는 KST 달력 기준이다.

기준값은 분류 체계 파일의 `DEMAND_RULES` 에 있고, 계산과 설명 문장이 같은 값을 쓴다.

| 항목 | 정의 |
|---|---|
| 사례 건수 (`signals`) | 기간 안의 공개 대상 사례 수 |
| 공개 대수 (`disclosedUnits`) | `units_kind` 가 `deployed` 또는 `ordered` 인 `units` 의 합. 대수를 밝힌 자료만 더했고, 밝히지 않은 사례가 더 많아 실제보다 작다 |
| 고객사 수·공급사 수 | 정규화한 이름이 서로 다른 수. 공급사 자신의 현장(고객 = 공급사)은 고객사로 세지 않는다 |
| 성숙도 (`maturity`) | 분모 = 실증 + 현장 배치 + 구매 계약, 분자 = 현장 배치 + 구매 계약. 분모가 `maturityMinBase`(4)건 미만이면 판단 보류. 비중이 `maturityEarlyBelow`(30%) 미만이면 실증 위주, `maturityCommercialFrom`(60%) 이상이면 현장 사용 위주, 그 사이는 배치로 넘어가는 중. 설명 문장의 비중은 소수 첫째 자리까지 **내림**해 적는다(29.63% → "29.6%"). 반올림하면 29.6% 가 "30%" 로 보여 "30% 미만" 이라는 기준과 어긋나기 때문이다 |
| 방향 (`direction`) | 진행 중인 분기를 포함한 최근 2개 분기의 건수와 그 앞 2개 분기의 건수를 비교한다. 합이 `directionMinBase`(6)건 미만이면 판단 보류(성숙도의 기준 4건과 다르다). `(최근 − 앞) / max(앞, 1)` 이 `directionChangeRatio`(30%) 이상이면 증가 추세, −30% 이하면 감소 추세, 그 밖은 비슷한 수준. 기간을 6개월로 골라도 앞 2개 분기를 온전히 세기 위해 달력 분기 4개를 그대로 본다. 설명 문장에 "이번 분기는 아직 끝나지 않았습니다"가 들어간다 |
| 상위 산업·작업·공급사·고객 | 건수 많은 순 5개. `other` 는 맨 뒤 |
| 형태 × 산업 표 (`industryMatrix`) | 사례가 있는 조합만. `pilot` 은 실증, `field` 는 현장 배치 + 구매 계약 건수 |
| `empty` | 공개 대상 사례가 (기간과 무관하게) 한 건도 없을 때 `true` |

### 5.1 눈에 띄는 흐름 (`findings`)

규칙으로 찾고 문장은 템플릿이다. 각 항목은 머리 문장, 건수와 기준을 풀어 쓴 설명 문장, 근거 사례 id(최대 5개)를 가진다. 정렬은 `conversion`, `scale`, `growth`, `new_cell`, `concentration`, `slowdown` 순이고 같은 종류 안에서는 건수(대수)가 큰 것이 먼저다. 최대 12개.

| 종류 | 조건 | 예 |
|---|---|---|
| `growth` | 형태 × 산업에서 최근 2개 분기 건수 ≥ `findingGrowthMinRecent`(3), 그 앞 2개 분기 대비 증가율 ≥ `findingGrowthRatio`(50%). 앞이 0건이면 `new_cell` 이 맡는다 | 물류에서 바퀴형 휴머노이드 사례가 늘고 있습니다. |
| `conversion` | 같은 공급사(또는 로봇)와 같은 고객 사이에서 실증이 먼저 있고, 그 뒤 현장 배치나 구매 계약이 기간 안에 있다 | Agility Robotics와 GXO의 실증이 현장 배치로 이어졌습니다. |
| `new_cell` | 형태 × 산업의 첫 사례(전체 이력 기준)가 최근 `findingNewCellDays`(90)일 안이고 건수 ≥ `findingNewCellMin`(2) | 사족 보행 로봇이 에너지·시설 분야에 처음 나타났습니다. |
| `scale` | 최근 `findingScaleDays`(180)일 안의 현장 배치·구매 계약 중 공개 대수 ≥ `findingScaleUnits`(100) | UBTECH가 500대 규모의 구매 계약을 공개했습니다. |
| `concentration` | 기간 안의 형태 사례 ≥ `findingConcentrationMinSignals`(8)건이고 1위 산업 비중 ≥ `findingConcentrationShare`(50%). 설명 문장의 비중도 소수 첫째 자리까지 내림해 적는다 | 이족 휴머노이드 사례가 자동차 분야에 몰려 있습니다. |
| `slowdown` | 최근 180일 안의 중단·축소 사례 | GXO에서 진행하던 … 실증 또는 운영이 중단되거나 축소되었습니다. |

`growth` · `new_cell` · `concentration` 은 형태나 산업이 "기타"인 묶음을 다루지 않는다.

모든 문장은 합니다체 평서문이며, 질문·요청과 분석 도구 말투(`신호`, `관측`, `판정`, `격차`, `시그널`, `추격`)를 쓰지 않는다. 테스트가 강제한다.

## 6. API

오류 형식은 `{ "error": "<code>" }`.

### 6.1 조회 (로그인 사용자, `Authorization: Bearer`)

| 메서드·경로 | 설명 |
|---|---|
| `GET /api/demand/overview?months=6\|12\|24` | 기간 집계 + 흐름 + 마지막 실행 요약. 기본 12. `view_cache` 10분. 잘못된 `months` 는 `400 invalid_months` |
| `GET /api/demand/report?months=6\|12\|24` | 리포트 틀 전체(머리, 핵심 숫자, 요약, 검토 제안, 구역 5개, 반대되는 움직임, 방법). 기본 12. `view_cache` 10분(키 `demand-report:<스키마>:<규칙>:<기간>`). 잘못된 `months` 는 `400 invalid_months`. 응답 형식은 `types/demand-report.ts` |
| `GET /api/demand/signals` | 공개 대상 사례 목록. 쿼리: `formFactor`, `industry`, `task`, `signalType`, `region`(쉼표로 여러 값, 최대 8개), `quarter`(`2026-Q3,2026-Q4`, 최대 8개), `vendor`(공급사 표시 이름, 100자), `isNew=true`, `unitsDisclosed=true`, `months`(6 \| 12 \| 24 \| all, 기본 12), `q`(로봇·공급사·고객 부분 일치, 100자), `ids`(쉼표 구분 UUID, 최대 20), `page`(1~), `limit`(1~100, 기본 30). 사례 날짜 최신순. 잘못된 값은 `400 invalid_query`. 응답 항목에 `isNew`, `firstSeenAt` 이 더해졌다 |

`ids` 를 주면 기간 조건을 걸지 않는다(흐름의 근거 사례는 기간보다 오래됐을 수 있다). 기간을 건 조회는 사례 날짜가 기간의 시작일 이후이고 오늘 이하인 사례만 센다(오늘보다 뒤 날짜의 사례는 세지 않는다).

**숫자와 목록은 같은 계산이다.** 리포트의 모든 클릭 숫자(`DemandJump`)는 `demand-filter.ts` 한 함수로 세고, 새 조건(여러 값, 분기, 공급사, 신규, 대수 공개)이 있는 `/signals` 요청도 같은 함수로 거른다. 그래서 숫자를 누르면 그 숫자와 같은 건수의 목록이 나온다. 기존 조건만 있는 요청은 기존 SQL 경로를 쓰고 두 경로의 결과가 같은지 테스트가 본다.

응답 형식(`DemandOverview`, `DemandSignalView`)은 `packages/backend/src/types/demand-signals.ts` 에 있다. 사례의 `thumbnailUrl` 은 출처가 YouTube 영상일 때만 `https://i.ytimg.com/vi/<id>/hqdefault.jpg` 이다.

### 6.2 관리자 (`/api/admin/demand-signals`, 관리자만)

| 메서드·경로 | 설명 |
|---|---|
| `GET /status` | `{enabled, apiKeyConfigured, autoAccept, lastRun, backlog, counts:{auto_accepted, approved, pending, rejected}, running}`. `backlog` 는 사전 필터에 걸리고 아직 처리하지 않은 자료 수 |
| `GET /?state=pending\|auto_accepted\|approved\|rejected\|all&page&limit` | 관리자용 목록 (조회 형식 + 전체 `reviewState` + `reviewReasons` + `origin`). 기본 `pending` |
| `POST /run` `{limit?: 1~1000}` | 실행을 시작하고 바로 `202 {started:true}`. 실행 중이면 `409 {error:"already_running"}`. 결과는 `/status` 의 `lastRun` (킬 스위치가 켜져 있으면 `lastRun.skipped` 가 `disabled`) |
| `POST /` | 수동 등록. 필수 `signalType`, `formFactor`, `sourceUrl`(https), `sourceTitle`, `eventDate`. `vendorName` 또는 `robotName` 중 하나 필수. 선택 `customerName`, `industry`, `task`, `region`, `units`(1~10,000,000) + `unitsKind`, `evidenceGrade`(기본 C). `approved` 로 들어가고 `201`. 같은 사건이 있으면 `409 {error:"duplicate"}` |
| `PATCH /:id` | 필드 수정. 요약 문장과 중복 키를 다시 만든다 |
| `POST /:id/approve`, `POST /:id/reject` | 승인(대기·자동 반영·반려 → 승인), 반려(어느 상태에서든) |

변경 뒤에는 집계 캐시(개요와 리포트)를 무효화한다. 문자열 입력은 제어문자를 지우고 길이를 제한하며, 주소는 https 공개 호스트만 받는다.

분석 문장 검토와 발행 API(`/api/admin/demand-analysis`)는 10.5절을 본다.

## 7. ARGOS_I 내보내기

일일 번들에 `demand-signals` 영역(P1, `areaSchemaVersion` 1)이 추가됐다. 공개 대상 사례(최근 24개월)와 12개월 집계(형태별 건수·성숙도·방향, 흐름)를 담는다. 발행된 분석이 있으면 `data.analysis`(검토 제안, 해석, 요구 수준 사양서)와 MD 절 `검토 제안` 이 더해진다(없으면 `null`. 초안·편집 이력·편집자는 싣지 않는다). 번들 스키마 버전은 올리지 않았다(추가 영역). 필드는 `docs/argos-i-interface.md` 8.31절을 본다.

## 8. 환경변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `DEMAND_SIGNAL_MODEL` | 스펙 보강과 같은 기본 추출 모델 (`services/llm-default-models.ts` 의 `DEFAULT_EXTRACTION_MODEL`) | 추출에 쓰는 모델. 비워 두면 기본값 |
| `DEMAND_SIGNAL_AUTO_ACCEPT` | 켜짐 | `false` 면 추출 결과를 모두 검토 대기로 둔다 |
| `DEMAND_SIGNALS_MAX_PER_RUN` | `300` | 한 번 실행에 처리할 자료 수 (1~1000) |
| `DEMAND_SIGNALS_LOOKBACK_DAYS` | `365` | 며칠 전 자료까지 볼지 (1~3650) |
| `CRON_DEMAND_SIGNALS` | `50 5 * * *` | 스케줄 (KST) |
| `DISABLE_DEMAND_SIGNALS` | 꺼짐 | `true` 면 추출을 멈춘다 (킬 스위치) |
| `DEMAND_SIGNALS_BOOT_CATCHUP_ROUNDS` | `5` | 배포 직후 따라잡기의 최대 라운드 수 (0~20). `0` 이면 따라잡기를 하지 않는다 (§4.9) |
| `DEMAND_SIGNALS_BOOT_DELAY_MS` | `90000` | 부팅 뒤 따라잡기를 시작하기까지의 지연(ms, 0~3600000). 주로 테스트용 |

추출에는 기존 `ANTHROPIC_API_KEY` 가 필요하다. 없으면 추출은 건너뛰고 적용 사례 옮기기만 한다.

## 9. 한계

- **수집 자료가 휴머노이드 중심이다.** 수집 채널과 키워드가 휴머노이드 위주여서 협동로봇 팔·산업용 로봇 팔·자율이동로봇·사족 보행 로봇의 사례는 실제보다 적게 잡힌다. 형태 사이의 건수 비교는 시장 크기 비교가 아니다.
- **대수는 공개분만이다.** 대수를 밝힌 자료만 더하므로 공개 대수는 실제보다 작다. 계획 대수와 연간 생산 능력은 합계에 넣지 않는다.
- **메타데이터만 본다.** 제목·요약·설명에 없는 내용(본문에만 있는 고객 이름, 대수)은 잡지 못한다.
- **카탈로그가 휴머노이드 로봇과 그 회사 위주다.** 카탈로그에 없는 공급사의 사례는 자동 반영되지 않고 검토 대기로 간다.
- **근거 등급 A 는 좁게 준다.** 수집기가 공식 채널로 분류한 로봇 회사의 영상과, 공급사 홈페이지 호스트의 기사만 A 다.
- **날짜는 근사값일 수 있다.** 본문에서 연도와 월을 확인하지 못하면 게시일을 쓴다(`event_date_basis = published`).
- **월 경계를 넘는 보도는 별도 사례가 된다.** 같은 사건의 판별은 키(공급사·고객·단계·산업·사례 날짜의 연-월) 기반이라, 같은 사건이 월말과 다음 달 초에 따로 보도되거나 달을 넘겨 다시 보도되면 사례가 둘이 된다. 관리자 화면에서 반려로 정리한다.
- **전부 소문자로 적힌 제목·설명은 검토 대기로 간다.** 이름 대조는 대문자로 시작하는 이름이 텍스트에서도 대문자로 시작할 것을 요구한다. 해시태그나 소문자 제목("#optimus #tesla")에만 이름이 있으면 그 이름은 근거 없음이 되어, 사례가 검토 대기로 가거나(다른 이름이 남으면) 버려진다.
- **텍스트에 대문자로 적힌 다른 고유명사는 구별하지 못한다.** "Atlas Mountains", "Optimus Prime" 처럼 로봇 이름과 같은 단어로 시작하는 다른 고유명사가 대문자로 적혀 있으면 그 로봇 이름이 텍스트에 있는 것으로 본다(단어의 뜻은 보지 않는다).
- **대수는 숫자 근처의 단위어만 본다.** 숫자 뒤 같은 구절에 units·robots·대 같은 말이 있는지만 확인하고 문장의 뜻은 보지 않는다. "a fleet of 20" 처럼 단위어가 없는 표현은 대수로 인정하지 않고(검토 대기), 반대로 "500 units of a battery pack" 처럼 로봇이 아닌 것을 센 숫자도 단위어가 있으면 통과한다. 공백 천 단위("2 500")와 모델 번호 뒤의 대수("모델 3 500대")는 앞 문맥으로 가르므로 드물게 틀릴 수 있다.
- **축약 이름은 확인될 때만 회사에 연결한다.** "Boston"(Boston Dynamics), "Figure"(Figure AI) 처럼 축약 이름이 다른 뜻으로도 쓰이는 단어일 수 있어서, 로봇 매칭이나 본문의 전체 이름으로 확인되지 않으면 연결하지 않고 검토 대기(`abbreviated_vendor`)로 둔다. 그래서 본문이 회사를 줄여서만 부르는 자료("1X said …")는 자동 반영되지 않는다. 본문에 전체 이름이 있지만 다른 뜻인 경우(예: 축약 이름이 도시로 쓰이고 전체 이름은 다른 문장에 있는 경우)는 가리지 못한다.
- 적용 사례에서 옮긴 행은 한 번 옮긴 뒤 원본이 바뀌어도 따라 바뀌지 않는다.

## 10. 리포트 틀 (`/demand`, v7)

`/demand` 는 승인된 리포트 틀로 그린다. 숫자, 분류, 경쟁사 대응/선점 가능 표시, 사양 비교, 제목, 요약은 모두 규칙으로 계산하고, AI 는 기술 제안 문장과 구역 해석만 쓴다. 그 문장은 관리자가 검토해 발행한 뒤에만 화면에 나온다.

### 10.1 구성과 모듈

| 모듈(`services/`) | 내용 |
|---|---|
| `demand-report-build.ts` | `buildDemandReport` — 응답 전체를 조립하는 순수 함수 |
| `demand-report-defs.ts` | 단계 묶음(실증, 현장 사용, 기준), 공개 대수 사례, 공식 발표, 신규, 공급사 키 |
| `demand-filter.ts` | 숫자 클릭 조건(`DemandFilter`)을 적용하는 한 함수. 리포트와 `/signals` 가 함께 쓴다 |
| `demand-evidence.ts` | 근거의 무게 |
| `demand-report-text.ts` | 제목, 요약, 제안, 방법의 문구 템플릿 |
| `demand-stance.ts` | 산업·기술·사양 제안의 선정과 표시 |
| `demand-requirement*.ts`, `demand-expression.ts` | 요구 수준 규칙 파일 로더, 식 계산기, 사양서 계산, 경쟁 제품 집단 |
| `demand-spec-facts*.ts` | 공개 사양(액추에이터 제품, 로봇 신체 사양)을 읽는 부분과 보유 현황 |
| `demand-analysis-*.ts`, `demand-analysis.service.ts` | 사실 묶음, 문장 가드, 편집, 저장소, 생성·발행 서비스 |

화면 순서는 머리(결론형 제목, 메타, 새로 확인된 사례 단추), 핵심 숫자 4개, 요약 3개, 검토 제안 3칸, 형태별, 분기별, 산업별, 요구 수준, 규모, 반대되는 움직임, 사례 목록, 접힌 방법이다. 제목과 구역 제목은 규칙 템플릿이 만든 결론형 문어체이며 화면에는 마침표 없이 낸다.

새로 확인된 사례는 처음 수집된 시각이 최근 `newCaseWindowDays`(30)일 이내인 사례다. 공개 사례의 가장 이른 수집 시각이 30일 안이면(시스템이 30일이 안 됨) 단추와 신규 표시를 모두 숨긴다.

### 10.2 근거의 무게

모든 근거 표시가 같은 기준을 쓴다. 기준값은 `DEMAND_RULES` 에 있다.

| 단계 | 조건 | 라벨 |
|---|---|---|
| 3 | 사례 `evidenceStrongMin`(6)건 이상이고 당사자 공식 발표(등급 A) `evidenceStrongOfficialMin`(2)건 이상 | 근거 충분 |
| 2 | 사례 `evidenceMediumMin`(3)건 이상 | 근거 보통 |
| 1 | 그 밖 | 근거 부족 |

등급 A 는 좁게만 부여되어 비율 기준으로는 "충분"이 거의 나오지 않으므로 절대 건수를 쓴다.

### 10.3 경쟁사 대응과 선점 가능

표시 라벨은 `경쟁사 대응`과 `선점 가능` 둘뿐이다.

- **산업 칸**: 형태 × 산업 칸(기타 제외)의 사례 ≥ `industryMinCases`(3)일 때만 본다. 공급사 수가 `industryOpenMaxVendors`(2) 이하이고 현장 사용 건수가 `industryOpenMaxField`(2) 이하이며 방향이 감소 추세가 아니면 선점 가능. 공급사가 3곳 이상이거나 현장 사용이 `industryEstablishedFieldMin`(3)건 이상이면 경쟁사 대응. 둘 다 아니면 카드를 만들지 않는다. 표시마다 점수(`3 × 최근 2개 분기 + 2 × 현장 사용 + 사례 수`)가 가장 높은 칸 하나, 한쪽이 없으면 다른 쪽 2위로 채워 최대 2장.
- **기술 칸**: 규칙 파일의 기술 주제 5개를 쓴다. 주제마다 적용 폼팩터 중 사례가 `techMinCases`(3)건 이상이고 가장 많은 형태를 짝짓고, 공개 사양의 탐침(보유 비중) 표본이 `techProbeMinKnown`(6) 미만이면 뺀다. 보유 비중이 `techStanceRespondShare`(0.30) 이상이면 경쟁사 대응, 미만이면 선점 가능. 발행된 분석이 없으면 주제명과 사실 한 줄만 보이고 "기술 제안은 검토 후 게시됩니다."가 붙는다.
- **액추에이터 사양 칸**: 요구 수준 사양서 계산 결과에서 파생한다. 핵심 항목 중 경쟁 제품과 비교 가능한 것이 없으면 카드를 만들지 않고, 핵심 항목에 "경쟁 제품보다 높은 수준"이 있으면 선점 가능, 그 밖은 경쟁사 대응이다.

### 10.4 요구 수준 규칙 v1

- 파일: `packages/backend/src/db/seed-data/demand/requirement-rules.v1.json` (빌드가 `dist/db/seed-data` 로 복사한다). 값을 바꿀 때는 `requirement-rules.v2.json` 을 새로 만든다. v1 은 고치지 않으며 골든 값 테스트가 지킨다.
- 구성: 활용 사례 시트 5개(물류 토트 이송 · 어깨, 부품 체결 · 팔꿈치, 공장 내 연속 보행 · 무릎, 시설 점검 순찰 · 무릎, 설비 반입·반출 · 어깨), 작업 조건(값, 공개/가정 구분, 한 줄 근거), 식, 환산 근거 문구, 숫자 항목(방향, 핵심 표시, 경쟁 범위 규칙), 문장 항목, 기술 주제 5개.
- 계산은 코드가 한다. 작은 식 계산기가 숫자, 식별자, `+ - * /`, 괄호, `min`, `max`, `sqrt` 만 처리한다. 동적 코드 실행 기능은 쓰지 않으며 정적 테스트가 막는다. 표시 반올림은 항목별로 지정하고 다음 식에는 반올림 전 값을 쓴다.
- **공개/가정**: 로봇 무게와 가반 하중은 공개 사양 중앙값(표본 3 이상)이면 `공개`로 바꾸어 쓰고, 아니면 기본값과 `가정`이다. 그 밖에 `공개`는 인체 분절 계수, M6 볼트 체결 토크표뿐이다. 출처 주소는 확인한 것만 넣는 원칙이며 v1 은 모두 라벨만 있다(`url: null`).
- **경쟁 제품 집단**: LG 계열(공급사 이름이 `^(LG|엘지)`), 신뢰 등급 D 이하, 감속기 단품을 뺀 공개 사양. 같은 급은 두 가지다. 피크·정격 토크 비교는 무게가 요구 무게의 0.6~1.7배인 제품, 그 밖의 항목은 피크 토크가 요구 피크 토크의 0.6~1.7배인 제품이다. 연속 가동은 같은 이동 방식 로봇의 가동 시간이다. 표본이 3종 미만이면 `공개 자료 부족`이며, 표본 8 이상이면 P10~P90, 아니면 최소~최대를 범위로 쓴다.
- **판정**: 클수록 어려운 항목은 요구가 범위 위면 "경쟁 제품보다 높은 수준", 범위 안이면 "경쟁 범위 안", 아래면 "경쟁 제품이 이미 충족". 작을수록 어려운 항목은 반대다. 표본이 부족하면 "공개 자료 부족"이다.
- 시트 A 의 백래시는 계산값 3.5255 arcmin 을 0.5 단위로 가장 가까운 값(3.5)으로 표시한다(명세 문구의 "올림"과 골든 값 3.5 가 서로 맞지 않아 골든 값에 맞췄다).

### 10.5 분석 문장 생성과 발행

기술 제안 카드의 문장(`text`)과 근거 한 줄(`why`), 분기별·산업별 구역의 해석만 AI 가 쓴다. 생성 호출은 `demand-analysis.service.ts` 한 곳이고, 호출 1회로 기술 후보 최대 2개와 해석 2개를 모두 받는다.

1. 규칙이 사실 묶음(주제, 표시, 사실 문장, 언급해도 되는 이름)을 만든다. 해시(`factsHash`)에는 질적 구조(주제, 표시, 제목 종류, 상위 산업)만 넣어, 사례 수만 바뀐 날에는 새 초안을 만들지 않는다(`unchanged`).
2. 외부에서 온 이름은 `sanitizeExternalText` 와 `buildUserMessage` 를 거쳐 보낸다. 지시문 패턴이 탐지된 이름은 사실과 이름 목록에서 뺀다.
3. 출력은 스키마와 문장 가드로 항목별로 걸러, 통과한 문장만 초안에 둔다. 가드는 합니다체, 질문·요청형 금지, 금칙어 6개와 `우위 확보`·`검토 필요` 라벨 문구와 과장 표현, **숫자 금지**(아라비아 숫자, 한글 수 표현, %, 배수), 사실에 없는 회사·로봇 이름, 표시와 말끝 일치(경쟁사 대응은 `필요가 있습니다.`, 선점 가능은 `여지가 있는 것으로 판단됩니다.` 등), 방향 모순, 길이(문장 90자, 근거 100자, 해석 160자)를 본다.
4. 초안은 관리자 카드에서 편집·발행한다. 발행 전 재검증에서 위반이 남아 있으면 발행이 막힌다(422). 편집 경로는 `tech.N.text`, `tech.N.why`, `interp.quarter`, `interp.industry` 이고 `null` 은 되돌리기, 빈 문자열은 그 항목 숨기기다. `rev` 가 다르면 409 다.
5. 발행하면 같은 기간의 이전 발행본은 대체되고, 발행 시점의 화면 내용이 `published_payload` 로 저장된다. 리포트와 ARGOS_I 는 이 스냅샷만 읽는다.
6. 발행본은 `DEMAND_ANALYSIS_MAX_AGE_DAYS`(45)일이 지나거나, 요청한 기간이 다르거나, 현재 규칙의 카드(같은 `key`, 같은 표시)와 어긋나면 해당 문장이 자동으로 규칙 전용 표시로 돌아간다. 해석은 구역의 `basisKey` 가 같을 때만 보인다.
7. 실패해도 `/demand` 는 규칙 기반 내용으로 정상 표시된다. API 키가 없으면 아무것도 하지 않는다. 호출·파싱 실패는 1회 재시도 뒤 실패 행(`failed`, 보이지 않는 상태)만 남기고 발행본은 건드리지 않는다.

관리자 API (`/api/admin/demand-analysis`, 관리자만):

| 메서드·경로 | 설명 |
|---|---|
| `GET /status` | `{enabled, apiKeyConfigured, requireReview, rulesVersion, rulesLabel, active:{draft, published}, lastRun, running, specCoverage}` |
| `GET /drafts?months=12` | 최근 10건 |
| `GET /rules` | 요구 수준 규칙 요약(읽기 전용) |
| `GET /:id` | 초안 상세(항목별 AI 원문, 편집본, 경고, 입력 사실, 글자 한도, 이력) |
| `PATCH /:id/edits` `{rev, edits}` | 편집 저장. `409 rev_conflict`, `400 invalid_edit` |
| `POST /:id/publish` `{rev}` | 발행. `422 guard_failed`, `409 rev_conflict` |
| `POST /:id/unpublish` | 발행 취소(초안으로 되돌림, 같은 기간의 다른 활성 초안은 보관 처리) |
| `POST /generate` `{force?, discardEdits?}` | `202 {started:true}`, `200 {started:false, skipped}`, `409 already_running` |

스케줄: 태스크 `demand-analysis`(수요 분석 문장 생성), 매일 06:15 KST. 결과는 `data_migrations` 키 `demand-analysis:last` 에 남는다.

테이블 `robot_demand_analyses`(DDL 0034): 기간당 활성 초안 1개와 발행본 1개를 부분 유니크 인덱스가 지킨다. 미발행 초안과 편집자 식별자가 있어 ARGOS_I 전체 DB 덤프에서 제외한다.

### 10.6 리포트 환경변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `DEMAND_ANALYSIS_MODEL` | 추출과 같은 기본 모델 (`DEFAULT_EXTRACTION_MODEL`) | 분석 문장 모델 |
| `DEMAND_ANALYSIS_REQUIRE_REVIEW` | `true` | `false` 면 가드를 모두 통과한 초안을 자동 발행 |
| `DEMAND_ANALYSIS_MONTHS` | `12` | 문장을 만들 기간(6, 12, 24). 그 기간 보기에서만 AI 문장이 보인다 |
| `DEMAND_ANALYSIS_MAX_AGE_DAYS` | `45` | 발행본의 화면 노출 한도(1~365) |
| `DEMAND_ANALYSIS_MAX_RUNS_PER_DAY` | `2` | LLM 호출 일일 한도(1~10, KST 하루 기준, 실패한 호출도 센다) |
| `CRON_DEMAND_ANALYSIS` | `15 6 * * *` | 스케줄(KST) |
| `DISABLE_DEMAND_ANALYSIS` | 꺼짐 | `true` 면 비활성(킬 스위치) |

호출 1회의 비용은 입력 약 3,000토큰, 출력 약 800토큰이며 하루 2회 상한이라 월 1달러 미만이다. 사용량은 기존 사용량 기록에 남는다.

### 10.7 리포트의 한계 (공개 사양 부족 항목)

- 구조화된 공개 사양이 없는 항목은 요구 수준만 보이고 경쟁 제품 쪽은 `공개 자료 부족`이다: 백래시, 효율, 엔코더 비트 수, 보호 등급, 충격 하중, 사용 온도, 냉각, 유지 브레이크, 역구동 마찰 토크, 반복 위치 정밀도, 토크 측정 오차.
- 경쟁 범위를 실제로 그릴 수 있는 숫자 항목은 피크 토크, 정격 토크, 속도, 무게, 토크 밀도, (일부) 외경, (일부) 로봇 가동 시간이다. 액추에이터의 부위 정보가 다리, 팔, 손, 전체 네 값뿐이라 무릎·어깨 같은 관절 단위 비교는 하지 못한다.
- 사족, 협동로봇 팔, 자율이동로봇은 휴머노이드 전용 로봇 표에 없어 로봇 무게와 가반 하중을 공개 사양으로 바꾸지 못하고 `가정`으로 남는다.
- 요구 수준 값은 엔지니어링 통상치이며 연구소 검토 전 추정값이다. 화면 위쪽 라벨과 `specCoverage`(관리자 카드)로 한계를 드러낸다.
- 흐름의 판단 보류 기준(`directionMinBase`)을 4건에서 6건으로 올려, 사례가 적은 형태는 "판단 보류"로 표시되는 일이 늘었다. ARGOS_I 번들의 방향 라벨도 경계 사례에서 달라질 수 있다. 성숙도 기준(4건)은 그대로다.
