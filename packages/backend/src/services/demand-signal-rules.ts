/**
 * 수요 사례 추출의 정규식 규칙 — 순수 모듈 (DB·LLM 접근 없음).
 *
 *  - DEMAND_PREFILTER: LLM 에 보낼 자료를 고르는 사전 필터. 같은 문자열을 PostgreSQL `~*` 와 JS RegExp 에 함께 쓰므로
 *    두 엔진에서 뜻이 같은 구문만 쓴다 (`\b`·전후방 탐색·명명 그룹 금지. `\d` `\s` `.` `?` `{m,n}` 그룹·선택만 사용).
 *  - SIGNAL_TYPE_PATTERNS: AI 가 고른 단계가 본문 표현과 맞는지 확인하는 정규식. 맞아야 자동 반영 후보가 된다.
 */

import { SIGNAL_TYPE_IDS, type SignalTypeId } from '../types/demand-taxonomy.js';

// ── 사전 필터 ─────────────────────────────────────────────────────

/** 기존 적용 사례 추출(application-case-extraction)의 현장 도입 표현 */
const DEPLOY_WORDS =
  'deploy|deployment|pilot|trial|installed|operating|production line|factory|warehouse|fulfillment|on the job|working at|real.world|현장|투입|배치|도입|실증|파일럿|양산 라인';

/** 기술 트렌드 리포트(production 축)의 양산·출하 표현 중 핵심어 */
const PRODUCTION_WORDS =
  'mass.?produc|production (line|ramp|capacity|target|start)|units? (per|a) (week|month|year)|\\d[\\d,]* units|annual capacity|manufacturing (facility|capacity|plant)|start.{0,12}production|deliver(y|ies|ed)|shipment|양산|생산능력|생산라인|출하';

/** 계약·수주 표현 */
const CONTRACT_WORDS =
  'order|purchase|contract|agreement|MOU|signed|supply|customer|fleet|units|수주|계약|공급|납품|주문|협약|양해각서|대 규모|\\d+\\s?대';

/** PostgreSQL `~*` 에 그대로 넘기는 문자열 */
export const DEMAND_PREFILTER_SOURCE = `${DEPLOY_WORDS}|${PRODUCTION_WORDS}|${CONTRACT_WORDS}`;

/** 같은 규칙의 JS 정규식 (대소문자 무시) */
export const DEMAND_PREFILTER = new RegExp(DEMAND_PREFILTER_SOURCE, 'i');

/** 제목·요약·설명·영상 요약 중 하나라도 사전 필터에 걸리는지 */
export function passesDemandPrefilter(texts: ReadonlyArray<string | null | undefined>): boolean {
  return texts.some((t) => typeof t === 'string' && t.length > 0 && DEMAND_PREFILTER.test(t));
}

// ── 단계(신호 종류)별 확인 정규식 ─────────────────────────────────

/**
 * 영어는 단어 경계를 둔다 ("border" 가 order 로, "power plant" 가 plan 으로, "William" 이 will 로 잡히지 않게).
 * 한국어는 조사가 붙으므로 경계 없이 부분 일치로 본다.
 */
export const SIGNAL_TYPE_PATTERNS: Readonly<Record<SignalTypeId, RegExp>> = {
  pilot: /\bpilot(?:s|ed|ing)?\b|\btrial(?:s|ed|ing)?\b|\bproof.of.concept\b|\bPoCs?\b|실증|시범|파일럿/i,
  deployment:
    /\bdeploy(?:s|ed|ing|ment|ments)?\b|\bin operation\b|\boperating\b|\bcommercial operations?\b|\brolled out\b|\broll(?:s|ing)? out\b|투입|배치|상용 운영|가동/i,
  order: /\border(?:s|ed|ing)?\b|\bpurchas(?:e|es|ed|ing)\b|\bcontract(?:s|ed)?\b|\bsigned\b|수주|계약|주문|공급 계약/i,
  production_rampup:
    /\bmass.?produc(?:e|es|ed|ing|tion)\b|\bproduction lines?\b|\bramp(?:s|ed|ing)?\b|\bramp.?up\b|\bcapacity\b|\bfactory opens?\b|양산|증설|생산 능력|생산능력/i,
  announcement:
    /\bplan(?:s|ned|ning)?\b|\bwill\b|\bto deploy\b|\bMOUs?\b|\bpartnerships?\b|\bagreements?\b|계획|협약|양해각서/i,
  discontinued:
    /\bdiscontinu(?:e|es|ed|ing|ation)\b|\bhalt(?:s|ed|ing)?\b|\bsuspend(?:s|ed|ing)?\b|\bscal(?:e|es|ed|ing) back\b|\bretir(?:e|es|ed|ing|ement)\b|중단|축소|철수/i,
};

/** AI 가 고른 단계가 본문 표현과 맞는지 */
export function corroboratesSignalType(signalType: SignalTypeId, text: string): boolean {
  if (typeof text !== 'string' || text.length === 0) return false;
  return SIGNAL_TYPE_PATTERNS[signalType].test(text);
}

/** 본문 표현과 맞는 단계 전부 (검수 화면·테스트용) */
export function corroboratedSignalTypes(text: string): SignalTypeId[] {
  return SIGNAL_TYPE_IDS.filter((t) => corroboratesSignalType(t, text));
}
