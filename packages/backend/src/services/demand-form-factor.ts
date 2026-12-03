/**
 * 수요 사례의 폼팩터 결정과 카탈로그 매칭 — 순수 함수 (DB·LLM 접근 없음).
 *
 * 폼팩터 결정 순서
 *  1. 카탈로그 로봇(humanoid_robots)에 매칭되면 그 로봇의 이동 방식으로 정한다 (basis = catalog)
 *     bipedal → biped_humanoid, wheeled → wheeled_humanoid,
 *     hybrid → AI 값이 두 휴머노이드 중 하나면 그 값, 아니면 wheeled_humanoid
 *  2. 매칭되지 않았으면 AI 가 준 값이 유효할 때 그 값 (basis = ai)
 *  3. 둘 다 없으면 other (basis = ai)
 *
 * 이름 매칭
 *  - 로봇: 정규화(소문자, 공백·하이픈·문장부호 제거) 후 정확 일치 → 없으면 "회사명 + 로봇명" 형태 허용.
 *    둘 이상에 걸리면 매칭 실패. 단, 공급사가 이미 매칭돼 있고 그 회사의 로봇이 정확히 하나면 그것을 고른다.
 *  - 회사: 같은 정규화로 정확 일치. 없으면 일반 접미어(Technologies, Robotics, Inc …)를 뗀 축약 이름끼리 비교해
 *    한 회사에만 걸릴 때 매칭한다 ("1X" ↔ "1X Technologies"). 둘 이상에 걸리면 매칭 실패.
 *    축약 이름으로만 걸린 공급사는 로봇 매칭이나 원문의 전체 이름으로 확인될 때만 그 회사로 인정한다 (matchCatalog).
 */

import { isFormFactorId, type FormFactorId } from '../types/demand-taxonomy.js';
import { normName } from './demand-shared.js';
import { GENERIC_NAME_KEYS, isNameGrounded, type GroundingText } from './demand-signal-grounding.js';

export type FormFactorBasis = 'catalog' | 'ai' | 'manual';

export interface CatalogRobot {
  id: string;
  name: string;
  companyId: string | null;
  locomotionType: string | null;
  region?: string | null;
}

export interface CatalogCompany {
  id: string;
  name: string;
  homepageUrl?: string | null;
}

export interface FormFactorDecision {
  formFactor: FormFactorId;
  basis: FormFactorBasis;
}

const HUMANOID_FORMS: readonly FormFactorId[] = ['biped_humanoid', 'wheeled_humanoid'];

/** 카탈로그 로봇의 이동 방식 → 폼팩터. 표에 없는 값이면 null (AI 값으로 넘어간다) */
export function formFactorFromLocomotion(locomotionType: string | null | undefined, aiFormFactor: unknown): FormFactorId | null {
  const loco = (locomotionType ?? '').trim().toLowerCase();
  if (loco === 'bipedal') return 'biped_humanoid';
  if (loco === 'wheeled') return 'wheeled_humanoid';
  if (loco === 'hybrid') {
    return isFormFactorId(aiFormFactor) && HUMANOID_FORMS.includes(aiFormFactor) ? aiFormFactor : 'wheeled_humanoid';
  }
  return null;
}

export function decideFormFactor(input: { robot: Pick<CatalogRobot, 'locomotionType'> | null; aiFormFactor: unknown }): FormFactorDecision {
  if (input.robot) {
    const fromCatalog = formFactorFromLocomotion(input.robot.locomotionType, input.aiFormFactor);
    if (fromCatalog) return { formFactor: fromCatalog, basis: 'catalog' };
  }
  if (isFormFactorId(input.aiFormFactor)) return { formFactor: input.aiFormFactor, basis: 'ai' };
  return { formFactor: 'other', basis: 'ai' };
}

/** 회사·로봇 이름 끝에 붙는 일반 접미어 (normName 형태) — "1X Technologies" 를 "1X" 로, "Agility Robotics" 를 "Agility" 로 줄여 부른다 */
const NAME_SUFFIX_KEYS: ReadonlySet<string> = new Set([
  'technologies', 'technology', 'tech', 'robotics', 'robotic', 'robot', 'robots', 'inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'ltd', 'limited',
  'llc', 'plc', 'gmbh', 'ag', 'sa', 'bv', 'ai', 'dynamics', 'labs', 'lab', 'group', 'holdings', 'motors', 'motor', 'systems', 'intelligence',
  '로보틱스', '로봇', '테크놀로지', '테크', '주식회사', '그룹',
]);

/**
 * 이름에서 뒤따르는 일반 접미어를 뗀 축약 키 ("1X Technologies" → "1x", "Hyundai Motor Group" → "hyundai").
 * 뗄 것이 없거나, 떼고 남은 것이 일반 단어("AI Robotics" → "ai")이거나 2자 미만이면 null.
 */
export function shortNameKey(name: string | null | undefined): string | null {
  if (typeof name !== 'string') return null;
  const tokens = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  let end = tokens.length;
  while (end > 1 && NAME_SUFFIX_KEYS.has(normName(tokens[end - 1]))) end--;
  if (end === tokens.length) return null;
  const key = normName(tokens.slice(0, end).join(' '));
  return key.length >= 2 && !GENERIC_NAME_KEYS.has(key) ? key : null;
}

/** 축약해서 비교하는 키: 접미어를 뗀 키, 뗄 수 없으면 전체 키 */
const looseKey = (name: string | null | undefined) => shortNameKey(name) ?? normName(name);

/**
 * 회사 이름 매칭.
 *  1. 정규화 후 정확 일치 (둘 이상이면 실패)
 *  2. 정확 일치가 없으면 일반 접미어를 뗀 축약 키끼리 비교 ("1X" ↔ "1X Technologies", "Agility" ↔ "Agility Robotics",
 *     "Unitree Robotics" ↔ "Unitree"). 한 회사에만 걸릴 때 매칭하고, 둘 이상이면 실패.
 */
export function matchCompany(name: string | null | undefined, companies: readonly CatalogCompany[]): CatalogCompany | null {
  return matchCompanyDetailed(name, companies)?.company ?? null;
}

/** 회사가 어떻게 매칭됐는지: exact = 전체 이름 일치, abbreviated = 접미어를 뗀 축약 이름으로만 일치 */
export type CompanyMatchMode = 'exact' | 'abbreviated';

export interface CompanyMatch {
  company: CatalogCompany;
  mode: CompanyMatchMode;
}

/** matchCompany 와 같은 규칙이되, 매칭 방식을 함께 돌려준다 */
export function matchCompanyDetailed(name: string | null | undefined, companies: readonly CatalogCompany[]): CompanyMatch | null {
  const key = normName(name);
  if (key.length < 2) return null;
  const exact = companies.filter((c) => normName(c.name) === key);
  if (exact.length > 0) return new Set(exact.map((c) => c.id)).size === 1 ? { company: exact[0]!, mode: 'exact' } : null;
  const loose = looseKey(name);
  if (loose.length < 2 || GENERIC_NAME_KEYS.has(loose)) return null;
  const hits = companies.filter((c) => looseKey(c.name) === loose);
  return new Set(hits.map((c) => c.id)).size === 1 ? { company: hits[0]!, mode: 'abbreviated' } : null;
}

/**
 * 로봇 이름 매칭. vendorCompanyId 는 이미 매칭된 공급사(없으면 null) — 같은 이름의 로봇이 여러 회사에 있을 때만 쓴다.
 */
export function matchRobot(
  name: string | null | undefined,
  robots: readonly CatalogRobot[],
  companies: readonly CatalogCompany[],
  vendorCompanyId: string | null = null,
): CatalogRobot | null {
  const key = normName(name);
  if (key.length < 2) return null;
  let hits = robots.filter((r) => normName(r.name) === key);
  if (hits.length === 0) {
    const companyKey = new Map(companies.map((c) => [c.id, normName(c.name)]));
    hits = robots.filter((r) => {
      const ck = r.companyId ? companyKey.get(r.companyId) : undefined;
      return !!ck && ck + normName(r.name) === key;
    });
  }
  const distinct = [...new Map(hits.map((r) => [r.id, r])).values()];
  if (distinct.length === 1) return distinct[0]!;
  if (distinct.length > 1 && vendorCompanyId) {
    const sameVendor = distinct.filter((r) => r.companyId === vendorCompanyId);
    if (sameVendor.length === 1) return sameVendor[0]!;
  }
  return null;
}

/**
 * 카탈로그에 등록된 이름의 비교 키 — 근거 대조에서 일반 단어·짧은 이름 규칙의 예외로 쓴다.
 * 전체 이름과 함께, 일반 접미어를 뗀 축약 이름("1X Technologies" 의 "1x")도 넣는다 (축약 이름이 일반 단어면 넣지 않는다).
 */
export function catalogNameKeys(robots: readonly CatalogRobot[], companies: readonly CatalogCompany[]): { robotKeys: Set<string>; vendorKeys: Set<string> } {
  const vendorKeys = new Set<string>();
  for (const c of companies) {
    const key = normName(c.name);
    if (key.length >= 2) vendorKeys.add(key);
    const short = shortNameKey(c.name);
    if (short) vendorKeys.add(short);
  }
  const companyKey = new Map(companies.map((c) => [c.id, normName(c.name)]));
  const robotKeys = new Set<string>();
  for (const r of robots) {
    const key = normName(r.name);
    if (key.length < 2) continue;
    robotKeys.add(key);
    const short = shortNameKey(r.name);
    if (short) robotKeys.add(short);
    const ck = r.companyId ? companyKey.get(r.companyId) : undefined;
    if (ck) robotKeys.add(ck + key);
  }
  return { robotKeys, vendorKeys };
}

export interface CatalogMatch {
  robot: CatalogRobot | null;
  /** 로봇이 매칭되면 그 로봇의 회사, 아니면 공급사 이름으로 매칭된 회사. 축약 이름으로만 걸리고 확인되지 않았으면 null */
  vendorCompany: CatalogCompany | null;
  /** 저장할 이름: 매칭되면 카탈로그의 표기, 아니면 입력값 그대로 */
  robotName: string | null;
  vendorName: string | null;
  /**
   * 공급사가 정해진 경로: robot = 매칭된 로봇의 회사, exact = 회사 전체 이름 일치,
   * abbreviated = 축약 이름 일치 + 원문에 전체 이름이 있어 확인됨, null = 매칭 없음(또는 미확인)
   */
  vendorMatch: 'robot' | CompanyMatchMode | null;
  /**
   * 공급사 이름이 카탈로그 회사의 축약 이름으로만 걸렸고 확인되지 않았다 ("Boston" → Boston Dynamics 일 수도, 도시 이름일 수도 있다).
   * 이때는 회사를 연결하지 않고 이름도 입력값 그대로 둔다 — 자동 반영하지 않고 관리자가 확인한다.
   */
  abbreviatedVendorUnconfirmed: boolean;
}

/**
 * 근거 대조를 통과한 로봇·공급사 이름을 카탈로그에 맞춘다.
 *
 * 축약 이름으로만 걸린 공급사("1X" ↔ "1X Technologies", "Boston" ↔ "Boston Dynamics")는 아래 중 하나일 때만 그 회사로 인정한다.
 *  (a) 같은 사례의 로봇이 카탈로그에 매칭됐고 그 로봇의 회사다 (이때 공급사는 로봇의 회사로 정해진다)
 *  (b) 원문 텍스트에 그 회사의 카탈로그 전체 이름이 토큰 경계로 있다 (text 를 넘겨야 확인할 수 있다)
 * 둘 다 아니면 회사를 연결하지 않고 abbreviatedVendorUnconfirmed 를 켠다.
 */
export function matchCatalog(
  input: { robotName: string | null; vendorName: string | null },
  robots: readonly CatalogRobot[],
  companies: readonly CatalogCompany[],
  text?: GroundingText,
): CatalogMatch {
  const byName = matchCompanyDetailed(input.vendorName, companies);
  const robot = matchRobot(input.robotName, robots, companies, byName?.company.id ?? null);
  const robotCompany = robot?.companyId ? (companies.find((c) => c.id === robot.companyId) ?? null) : null;
  const robotName = robot ? robot.name : input.robotName;
  if (robotCompany) {
    return { robot, vendorCompany: robotCompany, robotName, vendorName: robotCompany.name, vendorMatch: 'robot', abbreviatedVendorUnconfirmed: false };
  }
  if (byName && (byName.mode === 'exact' || (text !== undefined && isNameGrounded(byName.company.name, text)))) {
    return { robot, vendorCompany: byName.company, robotName, vendorName: byName.company.name, vendorMatch: byName.mode, abbreviatedVendorUnconfirmed: false };
  }
  return { robot, vendorCompany: null, robotName, vendorName: input.vendorName, vendorMatch: null, abbreviatedVendorUnconfirmed: byName !== null };
}
