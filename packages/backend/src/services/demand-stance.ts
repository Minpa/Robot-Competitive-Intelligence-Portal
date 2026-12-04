/**
 * 검토 제안의 선정과 표시(경쟁사 대응 / 선점 가능) 규칙 — 순수.
 *
 *  - 산업 칸: 폼팩터 × 산업 칸의 공급사 수, 현장 사용 건수, 방향으로 분류한다
 *  - 기술 칸: 규칙 파일의 기술 주제 5개를 공개 사양 탐침(보유 비중)으로 분류한다.
 *    단, 주제가 사양 항목과 같은 대상을 가리키면(규칙 파일의 `linkedItem`) 그 항목의 경쟁 제품 범위 비교 결과를 먼저 따른다
 *  - 액추에이터 사양 칸: 사양서 계산 결과에서 파생한다
 *
 * 같은 대상의 입장 통일 규칙: 경쟁 제품의 공개 범위와 비교할 수 있는 수치 근거가 있으면 비교 결과(요구 수준이 범위보다 높으면 선점 가능,
 * 아니면 경쟁사 대응)를 쓰고, 비교할 근거가 없을 때만 주제 규칙(보유 비중)을 쓴다.
 * 기준값은 모두 DEMAND_RULES 에서 가져온다.
 */

import { DEMAND_RULES, FORM_FACTOR_IDS, SIGNAL_TYPES, type DirectionId, type FormFactorId, type IndustryId } from '../types/demand-taxonomy.js';
import type { DemandNumericItem, DemandStanceId } from '../types/demand-report.js';
import { computeDirection, type DemandPeriod } from './demand-aggregate.js';
import { STAGE_FIELD, vendorKeyOf, type ReportSignal } from './demand-report-defs.js';
import { cohortProducts, cohortRobots, fmtNum, withUnit, type BuiltSheet, type SpecFacts } from './demand-requirement.js';
import type { RequirementRules, TechThemeRule } from './demand-requirement-rules.js';
import { quarterOfYmd, withParticle } from './demand-shared.js';
import { techProbeFact } from './demand-report-text.js';

// ── 산업 칸 ───────────────────────────────────────────────────────

export interface CellStat {
  formFactor: FormFactorId;
  industry: IndustryId;
  /** 기간 내 사례 */
  cases: ReportSignal[];
  n: number;
  vendors: number;
  field: number;
  pilot: number;
  /** 최근 2개 분기 / 그 앞 2개 분기 (기간과 별개, 진행 중 분기 포함) */
  recent: number;
  previous: number;
  dir: DirectionId;
  /** 첫 사례 날짜 (전체 이력 기준) */
  firstDate: string;
  /** 전체 이력 기준 건수 */
  historyCount: number;
  hasConversion: boolean;
}

/**
 * 폼팩터 × 산업 칸 통계 (둘 다 other 가 아닌 칸만).
 * @param all 공개 대상 사례 전체
 * @param conversionCells 실증에서 현장 사용으로 이어진 흐름이 있는 칸 키(`ff|ind`)
 */
export function computeCellStats(all: readonly ReportSignal[], cur: readonly ReportSignal[], period: DemandPeriod, conversionCells: ReadonlySet<string>): CellStat[] {
  const history = new Map<string, ReportSignal[]>();
  for (const s of all) {
    if (s.formFactor === 'other' || s.industry === 'other' || s.eventDate > period.periodEnd) continue;
    const key = `${s.formFactor}|${s.industry}`;
    const arr = history.get(key);
    if (arr) arr.push(s);
    else history.set(key, [s]);
  }
  const inPeriodByCell = new Map<string, ReportSignal[]>();
  for (const s of cur) {
    if (s.formFactor === 'other' || s.industry === 'other') continue;
    const key = `${s.formFactor}|${s.industry}`;
    const arr = inPeriodByCell.get(key);
    if (arr) arr.push(s);
    else inPeriodByCell.set(key, [s]);
  }
  const out: CellStat[] = [];
  for (const [key, cases] of inPeriodByCell) {
    const [formFactor, industry] = key.split('|') as [FormFactorId, IndustryId];
    const hist = history.get(key) ?? [];
    const recent = hist.filter((s) => period.recentQuarters.includes(quarterOfYmd(s.eventDate))).length;
    const previous = hist.filter((s) => period.previousQuarters.includes(quarterOfYmd(s.eventDate))).length;
    out.push({
      formFactor,
      industry,
      cases,
      n: cases.length,
      vendors: new Set(cases.map(vendorKeyOf).filter((k): k is string => !!k)).size,
      field: cases.filter((s) => SIGNAL_TYPES[s.signalType].countsAsField).length,
      pilot: cases.filter((s) => s.signalType === 'pilot').length,
      recent,
      previous,
      dir: computeDirection(recent, previous, period).label,
      firstDate: hist.reduce((min, s) => (s.eventDate < min ? s.eventDate : min), hist[0]?.eventDate ?? cases[0]!.eventDate),
      historyCount: hist.length,
      hasConversion: conversionCells.has(key),
    });
  }
  return out.sort((a, b) => FORM_FACTOR_IDS.indexOf(a.formFactor) - FORM_FACTOR_IDS.indexOf(b.formFactor) || (a.industry < b.industry ? -1 : 1));
}

export interface IndustryPick {
  cell: CellStat;
  stance: DemandStanceId;
  score: number;
}

/** 칸의 표시. 둘 다 아니면 null (카드를 만들지 않는다) */
export function classifyCell(c: Pick<CellStat, 'n' | 'vendors' | 'field' | 'dir'>): DemandStanceId | null {
  if (c.n < DEMAND_RULES.industryMinCases) return null;
  if (c.vendors > DEMAND_RULES.industryOpenMaxVendors || c.field >= DEMAND_RULES.industryEstablishedFieldMin) return 'respond';
  if (c.vendors <= DEMAND_RULES.industryOpenMaxVendors && c.field <= DEMAND_RULES.industryOpenMaxField && c.dir !== 'falling') return 'lead';
  return null;
}

export const cellScore = (c: Pick<CellStat, 'recent' | 'field' | 'n'>): number => 3 * c.recent + 2 * c.field + c.n;

/**
 * 한 표시당 1칸씩, 한쪽이 없으면 다른 쪽 2위로 채워 최대 2장. 순서는 경쟁사 대응 먼저.
 * 정렬: 점수 내림, 같으면 폼팩터·산업 순서
 */
export function pickPair<T extends { stance: DemandStanceId }>(sorted: readonly T[]): T[] {
  const respond = sorted.filter((c) => c.stance === 'respond');
  const lead = sorted.filter((c) => c.stance === 'lead');
  if (respond[0] && lead[0]) return [respond[0], lead[0]];
  if (respond.length) return respond.slice(0, 2);
  return lead.slice(0, 2);
}

export function pickIndustryCards(cells: readonly CellStat[]): IndustryPick[] {
  const cands: IndustryPick[] = [];
  for (const cell of cells) {
    const stance = classifyCell(cell);
    if (stance) cands.push({ cell, stance, score: cellScore(cell) });
  }
  cands.sort(
    (a, b) =>
      b.score - a.score ||
      FORM_FACTOR_IDS.indexOf(a.cell.formFactor) - FORM_FACTOR_IDS.indexOf(b.cell.formFactor) ||
      (a.cell.industry < b.cell.industry ? -1 : a.cell.industry > b.cell.industry ? 1 : 0),
  );
  return pickPair(cands);
}

// ── 기술 칸 ───────────────────────────────────────────────────────

/** 폼팩터 → 로봇 이동 방식 (사양 DB 에 없는 형태는 빈 배열) */
export const LOCOMOTION_OF: Partial<Record<FormFactorId, string[]>> = {
  biped_humanoid: ['bipedal'],
  wheeled_humanoid: ['wheeled'],
};

export interface TechProbeResult {
  known: number;
  hits: number;
}

/** 비교 결과 → 입장. 요구 수준이 경쟁 제품 범위보다 높으면 선점 가능, 범위 안이거나 이미 충족하면 경쟁사 대응 */
export const stanceOfVerdict = (v: 'harder' | 'inside' | 'met'): DemandStanceId => (v === 'harder' ? 'lead' : 'respond');

export interface LinkedBasis {
  stance: DemandStanceId;
  verdict: 'harder' | 'inside' | 'met';
  sheetUseLabel: string;
  /** 사양서 대상(비교 집단 이름) */
  who: string;
  item: DemandNumericItem;
}

/**
 * 기술 주제와 같은 대상인 사양 항목의 비교 결과.
 * @param sheets 사양서 후보. 앞에 둔 것을 먼저 쓴다 (화면에 카드로 나오는 사양서를 앞에 둔다)
 * 주제의 폼팩터가 사양서 대상에 들고, 그 사양서에 연결 항목이 있으며, 경쟁 제품 범위와 비교됐을 때만 값을 돌려준다.
 */
export function linkedItemBasis(theme: TechThemeRule, ff: FormFactorId, sheets: readonly { built: BuiltSheet }[]): LinkedBasis | null {
  if (!theme.linkedItem) return null;
  for (const { built } of sheets) {
    if (!(built.rule.match.formFactor as readonly string[]).includes(ff)) continue;
    const item = built.sheet.items.find((i) => i.id === theme.linkedItem);
    if (item && item.verdict.id !== 'unknown') return { stance: stanceOfVerdict(item.verdict.id), verdict: item.verdict.id, sheetUseLabel: built.sheet.useLabel, who: built.sheet.who, item };
  }
  return null;
}

export function linkedItemStance(theme: TechThemeRule, ff: FormFactorId, sheets: readonly { built: BuiltSheet }[]): DemandStanceId | null {
  return linkedItemBasis(theme, ff, sheets)?.stance ?? null;
}

/** 비교 근거 문장 — 사양 시트의 같은 항목 값(표본 수, 범위, 요구 수준)을 그대로 쓴다 */
export function linkedFactText(theme: TechThemeRule, basis: LinkedBasis): string | null {
  const tpl = theme.linkedFact?.[basis.verdict === 'harder' ? 'lead' : basis.verdict];
  if (!tpl) return null;
  const { item } = basis;
  const c = item.competitor;
  const same = c.lo !== null && c.lo === c.hi;
  const values: Record<string, string> = {
    n: String(c.n),
    who: basis.who,
    item: item.label,
    edge: item.dir === 'min' ? `최대 ${withUnit(fmtNum(c.hi ?? 0, 2), item.unit)}` : `최소 ${withUnit(fmtNum(c.lo ?? 0, 2), item.unit)}`,
    range: c.rangeText,
    spread: same ? `모두 ${c.rangeText}에 해당하며,` : `${c.rangeText}에 걸쳐 있으며,`,
    within: same ? '이 값과 같습니다' : '이 범위 안에 있습니다',
    sheet: basis.sheetUseLabel,
    req: `${withUnit(item.valueText, item.unit)} ${item.dirLabel}`,
  };
  return tpl.replace(/\{([a-z]+)(?:@([^}]+))?\}/g, (_m, key: string, josa: string | undefined) => {
    const v = values[key] ?? '';
    return josa ? withParticle(v, josa as Parameters<typeof withParticle>[1]) : v;
  });
}

/** 기술 카드의 첫 사실 줄: 비교 결과로 입장이 정해졌으면 그 비교 근거, 아니면 주제의 보유 비중 */
export function techPrimaryFact(p: TechPick): string {
  return (p.linked ? linkedFactText(p.theme, p.linked) : null) ?? techProbeFact(p.theme.factTarget, p.probe.known, p.theme.factClause, p.probe.hits);
}

export function techProbe(theme: TechThemeRule, ff: FormFactorId, facts: SpecFacts, rules: RequirementRules): TechProbeResult {
  const probe = theme.probe;
  if (probe.kind === 'runtimeAtLeast') {
    const loco = LOCOMOTION_OF[ff] ?? [];
    const robots = cohortRobots(facts.robots, rules, loco).filter((r) => typeof r.runtimeH === 'number' && r.runtimeH > 0);
    return { known: robots.length, hits: robots.filter((r) => (r.runtimeH as number) >= probe.hours).length };
  }
  const products = cohortProducts(facts.products, rules);
  if (probe.kind === 'backdrivable') {
    const known = products.filter((p) => p.backdrivable !== null);
    return { known: known.length, hits: known.filter((p) => p.backdrivable === true).length };
  }
  if (probe.kind === 'sensor') {
    const re = probe.match === 'torque' ? /torque|토크/i : /temp|thermal|온도/i;
    const known = products.filter((p) => p.builtInSensors !== null && p.builtInSensors.length > 0);
    return { known: known.length, hits: known.filter((p) => p.builtInSensors!.some((s) => re.test(s))).length };
  }
  const known = products.filter((p) => p.actuatorType !== null && p.actuatorType !== 'unknown');
  return { known: known.length, hits: known.filter((p) => p.actuatorType === probe.value).length };
}

export interface TechPick {
  key: string;
  theme: TechThemeRule;
  themeIndex: number;
  formFactor: FormFactorId;
  cases: ReportSignal[];
  fieldCases: number;
  pilotCases: number;
  stance: DemandStanceId;
  share: number;
  probe: TechProbeResult;
  /** 같은 대상 사양 항목의 비교 결과(있으면 입장이 이것으로 정해졌다) */
  linked: LinkedBasis | null;
}

/** 기술 주제 후보를 만들고 한 표시당 1장씩(없으면 같은 표시 2장) 최대 2장을 고른다 */
export function pickTechCards(cur: readonly ReportSignal[], facts: SpecFacts, rules: RequirementRules, sheets: readonly { built: BuiltSheet }[] = []): TechPick[] {
  const cands: TechPick[] = [];
  rules.techThemes.forEach((theme, themeIndex) => {
    let best: TechPick | null = null;
    for (const ff of theme.formFactors) {
      if (ff === 'other') continue;
      const cases = cur.filter((s) => s.formFactor === ff);
      if (cases.length < DEMAND_RULES.techMinCases) continue;
      const field = cases.filter((s) => STAGE_FIELD.includes(s.signalType)).length;
      const pilot = cases.filter((s) => s.signalType === 'pilot').length;
      const t = theme.trigger;
      if (t.kind === 'minFieldCases' && field < t.min) continue;
      if (t.kind === 'fieldShare') {
        const base = field + pilot;
        if (base < DEMAND_RULES.maturityMinBase || field / base < DEMAND_RULES.maturityEarlyBelow - 1e-9) continue;
      }
      const probe = techProbe(theme, ff, facts, rules);
      if (probe.known < DEMAND_RULES.techProbeMinKnown) continue;
      const share = probe.hits / probe.known;
      const linked = linkedItemBasis(theme, ff, sheets);
      const stance: DemandStanceId = linked?.stance ?? (share >= DEMAND_RULES.techStanceRespondShare - 1e-9 ? 'respond' : 'lead');
      const cand: TechPick = { key: `${theme.id}:${ff}`, theme, themeIndex, formFactor: ff, cases, fieldCases: field, pilotCases: pilot, stance, share, probe, linked };
      if (!best || cases.length > best.cases.length || (cases.length === best.cases.length && FORM_FACTOR_IDS.indexOf(ff) < FORM_FACTOR_IDS.indexOf(best.formFactor))) best = cand;
    }
    if (best) cands.push(best);
  });
  cands.sort((a, b) => b.cases.length - a.cases.length || a.themeIndex - b.themeIndex);
  return pickPair(cands);
}

// ── 액추에이터 사양 칸 ────────────────────────────────────────────

export interface SpecPick {
  built: BuiltSheet;
  caseCount: number;
  stance: DemandStanceId;
}

/** 시트의 표시: 비교 가능한 핵심 항목이 없으면 null, 핵심 항목 중 경쟁 제품보다 높은 수준이 있으면 선점 가능, 그 밖은 경쟁사 대응 */
export function sheetStance(b: Pick<BuiltSheet, 'hasComparableKey' | 'leadItem'>): DemandStanceId | null {
  if (!b.hasComparableKey) return null;
  return b.leadItem ? 'lead' : 'respond';
}

/** 사양 카드가 말하는 항목: 선점 가능이면 앞서는 항목, 경쟁사 대응이면 비교된 첫 핵심 항목 */
export function specCardItemId(p: Pick<SpecPick, 'built' | 'stance'>): string | null {
  if (p.stance === 'lead') return p.built.leadItem?.item.id ?? null;
  return p.built.sheet.items.find((i) => i.isKey && i.verdict.id !== 'unknown')?.id ?? null;
}

/** 사례가 많은 시트 순으로 최대 2장 */
export function pickSpecCards(sheets: readonly { built: BuiltSheet; caseCount: number }[]): SpecPick[] {
  const out: SpecPick[] = [];
  const sorted = [...sheets].sort((a, b) => b.caseCount - a.caseCount || (a.built.sheet.id < b.built.sheet.id ? -1 : 1));
  for (const s of sorted) {
    const stance = sheetStance(s.built);
    if (stance) out.push({ built: s.built, caseCount: s.caseCount, stance });
    if (out.length === 2) break;
  }
  return out;
}
