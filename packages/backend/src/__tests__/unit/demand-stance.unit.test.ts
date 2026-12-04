/**
 * 산업 칸 분류 경계(공급사 2/3, 현장 사용 2/3, 감소 추세 제외, 사례 3 미만), 점수와 선정, 기술 주제 임계 0.30 경계와 표본 6 미만 제외, 사양 카드 표시
 */
import { describe, it, expect } from 'vitest';
import { cellScore, classifyCell, computeCellStats, linkedItemStance, pickIndustryCards, pickPair, pickSpecCards, pickTechCards, sheetStance, specCardItemId, stanceOfVerdict, techProbe, type CellStat } from '../../services/demand-stance.js';
import { resolvePeriod } from '../../services/demand-aggregate.js';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import { buildSheet, EMPTY_SPEC_FACTS, type SpecFacts, type SpecProduct, type SpecRobot } from '../../services/demand-requirement.js';
import type { ReportSignal } from '../../services/demand-report-defs.js';

const rules = loadRequirementRules('v1');
const NOW = new Date('2026-12-03T03:00:00Z');
const period = resolvePeriod(12, NOW);
let n = 0;
const sig = (o: Partial<ReportSignal> = {}): ReportSignal => {
  n += 1;
  return {
    id: `s${String(n).padStart(3, '0')}`, signalType: 'pilot', formFactor: 'biped_humanoid', vendorName: `V${n}`, robotName: null, customerName: null, industry: 'logistics', task: 'other', units: null, unitsKind: null,
    eventDate: '2026-02-01', sourceCount: 1, region: 'us', eventDateBasis: 'stated', evidenceGrade: 'B', summaryKo: 's', sourceUrl: 'https://a.example.com', sourceTitle: 't', createdAt: '2026-01-01T00:00:00.000Z', ...o,
  };
};

describe('classifyCell', () => {
  const c = (o: Partial<Pick<CellStat, 'n' | 'vendors' | 'field' | 'dir'>>) => classifyCell({ n: 3, vendors: 1, field: 0, dir: 'steady', ...o });
  it('needs 3 cases', () => {
    expect(c({ n: 2 })).toBeNull();
    expect(c({ n: 3 })).toBe('lead');
  });
  it('lead: at most 2 vendors and at most 2 field cases and not falling', () => {
    expect(c({ vendors: 2, field: 2 })).toBe('lead');
    expect(c({ vendors: 2, field: 2, dir: 'rising' })).toBe('lead');
    expect(c({ vendors: 2, field: 2, dir: 'insufficient' })).toBe('lead');
    expect(c({ vendors: 2, field: 2, dir: 'falling' })).toBeNull();
  });
  it('respond: 3 vendors or 3 field cases, even when falling', () => {
    expect(c({ vendors: 3 })).toBe('respond');
    expect(c({ vendors: 1, field: 3 })).toBe('respond');
    expect(c({ vendors: 3, dir: 'falling' })).toBe('respond');
    expect(c({ vendors: 2, field: 3 })).toBe('respond');
  });
  it('score is 3R + 2F + n', () => {
    expect(cellScore({ recent: 4, field: 3, n: 7 })).toBe(12 + 6 + 7);
  });
});

describe('cells and selection', () => {
  it('computes per-cell vendors, field and pilot counts and the direction from the calendar quarters', () => {
    const all = [
      sig({ eventDate: '2026-08-01', signalType: 'deployment', vendorName: 'A' }), sig({ eventDate: '2026-09-01', signalType: 'order', vendorName: 'B' }), sig({ eventDate: '2026-11-01', vendorName: 'a' }),
      sig({ eventDate: '2026-02-01', vendorName: 'C' }), sig({ eventDate: '2026-04-01', vendorName: 'C' }),
      sig({ formFactor: 'other' }), sig({ industry: 'other' }),
    ];
    const cur = all.filter((s) => s.eventDate >= period.periodStart);
    const cells = computeCellStats(all, cur, period, new Set(['biped_humanoid|logistics']));
    expect(cells).toHaveLength(1);
    expect(cells[0]).toMatchObject({ formFactor: 'biped_humanoid', industry: 'logistics', n: 5, vendors: 3, field: 2, pilot: 3, recent: 3, previous: 2, hasConversion: true, firstDate: '2026-02-01', historyCount: 5 });
  });
  it('picks one cell per stance, falls back to the second of the same stance, and orders respond first', () => {
    const cell = (o: Partial<CellStat>): CellStat => ({ formFactor: 'biped_humanoid', industry: 'logistics', cases: [], n: 3, vendors: 1, field: 0, pilot: 3, recent: 0, previous: 0, dir: 'steady', firstDate: '2026-01-01', historyCount: 3, hasConversion: false, ...o });
    const picks = pickIndustryCards([cell({ industry: 'food', vendors: 1 }), cell({ industry: 'battery', vendors: 4, recent: 5, field: 3, n: 8 }), cell({ industry: 'retail', vendors: 5, n: 4 })]);
    expect(picks.map((p) => `${p.cell.industry}:${p.stance}`)).toEqual(['battery:respond', 'food:lead']);
    const onlyLead = pickIndustryCards([cell({ industry: 'food', n: 5 }), cell({ industry: 'home', n: 3 }), cell({ industry: 'retail', n: 4 })]);
    expect(onlyLead.map((p) => p.cell.industry)).toEqual(['food', 'retail']);
    expect(pickIndustryCards([cell({ n: 2 })])).toEqual([]);
    expect(pickPair([])).toEqual([]);
  });
});

function product(o: Partial<SpecProduct>): SpecProduct {
  return { id: Math.random().toString(36), name: 'p', vendor: 'Acme', maxTorqueNm: null, ratedTorqueNm: null, speedRpm: null, ratedSpeedRpm: null, weightKg: null, diameterMm: null, backdrivable: null, builtInSensors: null, voltageV: null, communication: null, actuatorType: null, integrationLevel: 'fully_integrated', confidence: 'A', ...o };
}
const backdrivableFacts = (known: number, trues: number): SpecFacts => ({ products: Array.from({ length: known }, (_, i) => product({ backdrivable: i < trues })), robots: [] });
const cases = (ff: ReportSignal['formFactor'], count: number, type: ReportSignal['signalType'] = 'pilot') => Array.from({ length: count }, () => sig({ formFactor: ff, signalType: type }));

describe('technical themes', () => {
  const backdrivable = rules.techThemes.find((t) => t.id === 'backdrivable_direct')!;
  it('the share boundary is 0.30: 3 of 10 responds, 2 of 10 leads', () => {
    expect(pickTechCards(cases('biped_humanoid', 3), backdrivableFacts(10, 3), rules).find((p) => p.theme.id === 'backdrivable_direct')).toMatchObject({ stance: 'respond', share: 0.3 });
    expect(pickTechCards(cases('biped_humanoid', 3), backdrivableFacts(10, 2), rules).find((p) => p.theme.id === 'backdrivable_direct')).toMatchObject({ stance: 'lead' });
  });
  it('a probe with fewer than 6 known samples drops the theme', () => {
    expect(pickTechCards(cases('biped_humanoid', 3), backdrivableFacts(5, 5), rules)).toEqual([]);
    expect(pickTechCards(cases('biped_humanoid', 3), backdrivableFacts(6, 6), rules)).toHaveLength(1);
    expect(techProbe(backdrivable, 'biped_humanoid', backdrivableFacts(6, 2), rules)).toEqual({ known: 6, hits: 2 });
  });
  it('needs 3 cases in the applicable form factor, picks the form with most cases and ignores forms the theme does not apply to', () => {
    expect(pickTechCards(cases('biped_humanoid', 2), backdrivableFacts(10, 5), rules)).toEqual([]);
    expect(pickTechCards(cases('amr', 9), backdrivableFacts(10, 5), rules)).toEqual([]);
    const both = [...cases('biped_humanoid', 3), ...cases('quadruped', 5)];
    expect(pickTechCards(both, backdrivableFacts(10, 5), rules)[0]).toMatchObject({ key: 'backdrivable_direct:quadruped' });
  });
  it('keeps one respond and one lead and at most two cards', () => {
    const products = [
      ...Array.from({ length: 10 }, (_, i) => product({ backdrivable: i < 5, builtInSensors: i < 1 ? ['torque'] : ['encoder'], actuatorType: i < 1 ? 'linear_screw' : 'harmonic' })),
    ];
    const picks = pickTechCards(cases('biped_humanoid', 6), { products, robots: [] }, rules);
    expect(picks.length).toBeLessThanOrEqual(2);
    expect(picks.map((p) => p.stance).sort()).toEqual(['lead', 'respond']);
    expect(picks[0]!.stance).toBe('respond');
  });
  it('the continuous-duty theme needs a judgeable field share of at least 30% and robot runtimes', () => {
    const robots: SpecRobot[] = Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, name: 'r', vendor: 'Acme', locomotion: 'bipedal', weightKg: 60, payloadKg: 10, runtimeH: i < 3 ? 6 : 2 }));
    const facts: SpecFacts = { products: [], robots };
    const lowField = [...cases('biped_humanoid', 6, 'pilot')];
    expect(pickTechCards(lowField, facts, rules).some((p) => p.theme.id === 'continuous_duty')).toBe(false);
    const enough = [...cases('biped_humanoid', 3, 'pilot'), ...cases('biped_humanoid', 3, 'deployment')];
    expect(pickTechCards(enough, facts, rules).find((p) => p.theme.id === 'continuous_duty')).toMatchObject({ stance: 'respond', probe: { known: 6, hits: 3 } });
    const fewBase = [...cases('biped_humanoid', 2, 'pilot'), ...cases('biped_humanoid', 1, 'deployment')];
    expect(pickTechCards(fewBase, facts, rules).some((p) => p.theme.id === 'continuous_duty')).toBe(false); // 실증+현장 3건 < 4건
  });
  it('the thermal theme needs 2 field cases', () => {
    const products = Array.from({ length: 10 }, (_, i) => product({ builtInSensors: i < 5 ? ['temperature'] : ['encoder'] }));
    const one = [...cases('amr', 3, 'pilot'), ...cases('amr', 1, 'deployment')];
    expect(pickTechCards(one, { products, robots: [] }, rules).some((p) => p.theme.id === 'thermal_monitoring')).toBe(false);
    const two = [...cases('amr', 3, 'pilot'), ...cases('amr', 2, 'deployment')];
    expect(pickTechCards(two, { products, robots: [] }, rules).find((p) => p.theme.id === 'thermal_monitoring')).toMatchObject({ stance: 'respond' });
  });
});

describe('spec cards', () => {
  const jump = { count: 1, label: 'x', filter: {} };
  const facts = (peakVal: number): SpecFacts => ({
    products: [
      ...Array.from({ length: 6 }, (_, i) => product({ maxTorqueNm: peakVal + i, weightKg: 1.8, ratedTorqueNm: 60, speedRpm: 100, ratedSpeedRpm: 30 })),
      ...Array.from({ length: 6 }, (_, i) => product({ maxTorqueNm: 40 + i, weightKg: 0.6, ratedTorqueNm: 15, speedRpm: 180 })),
    ],
    // 무게와 가반 하중이 비어 있어 요구 수준의 DB 대체에는 쓰이지 않고, 연속 가동 비교에만 쓰인다
    robots: Array.from({ length: 3 }, (_, i) => ({ id: `r${i}`, name: 'r', vendor: 'A', locomotion: 'bipedal', weightKg: null, payloadKg: null, runtimeH: 2 })),
  });
  const built = (id: string, f: SpecFacts) => buildSheet(rules.sheets.find((s) => s.id === id)!, rules, f, jump);
  it('no card when no key item is comparable', () => {
    const b = built('fastening_assembly', facts(100));
    expect(b.hasComparableKey).toBe(false);
    expect(sheetStance(b)).toBeNull();
    expect(pickSpecCards([{ built: b, caseCount: 9 }])).toEqual([]);
  });
  it('lead when a key item is harder than the competitor range, respond otherwise', () => {
    const b = built('tote_transport', facts(100));
    expect(b.leadItem?.item.id).toBe('density'); // 요구 71 Nm/kg, 경쟁 제품은 최대 58 Nm/kg
    expect(sheetStance(b)).toBe('lead');
    const noLead = built('tote_transport', { products: facts(130).products, robots: [] }); // 경쟁 제품의 토크 밀도가 요구 수준 이상
    expect(noLead.hasComparableKey).toBe(true);
    expect(noLead.leadItem).toBeNull();
    expect(sheetStance(noLead)).toBe('respond');
  });
  it('takes the sheets with the most cases first, at most two', () => {
    const f = facts(100);
    const a = built('tote_transport', f);
    const c = built('biped_walking', f);
    const d = built('quadruped_patrol', f);
    const picks = pickSpecCards([{ built: a, caseCount: 3 }, { built: c, caseCount: 9 }, { built: d, caseCount: 5 }]);
    expect(picks.map((p) => p.built.sheet.id)).toEqual(['biped_walking', 'quadruped_patrol']);
    expect(pickSpecCards([{ built: built('tote_transport', EMPTY_SPEC_FACTS), caseCount: 3 }])).toEqual([]);
  });
});

describe('same-target stance (technical theme linked to a sheet item)', () => {
  const jump = { count: 1, label: 'x', filter: {} };
  const robots = (runtimes: number[]): SpecRobot[] => runtimes.map((h, i) => ({ id: `r${i}`, name: 'r', vendor: 'A', locomotion: 'bipedal', weightKg: 62, payloadKg: 15, runtimeH: h }));
  const theme = rules.techThemes.find((t) => t.id === 'continuous_duty')!;
  const tote = (f: SpecFacts) => ({ built: buildSheet(rules.sheets.find((s) => s.id === 'tote_transport')!, rules, f, jump) });
  const enough = [...cases('biped_humanoid', 3, 'pilot'), ...cases('biped_humanoid', 3, 'deployment')];

  it('verdict to stance', () => {
    expect(stanceOfVerdict('harder')).toBe('lead');
    expect(stanceOfVerdict('inside')).toBe('respond');
    expect(stanceOfVerdict('met')).toBe('respond');
  });
  it('the comparison result wins over the topic share rule', () => {
    const facts: SpecFacts = { products: [], robots: robots([3, 4, 5, 6, 6, 7]) }; // 4시간 이상 5/6 이므로 주제 규칙만으로는 경쟁사 대응
    expect(pickTechCards(enough, facts, rules).find((p) => p.theme.id === 'continuous_duty')).toMatchObject({ stance: 'respond' });
    expect(linkedItemStance(theme, 'biped_humanoid', [tote(facts)])).toBe('lead'); // 요구 8시간은 경쟁 로봇의 최대 7시간보다 높다
    expect(pickTechCards(enough, facts, rules, [tote(facts)]).find((p) => p.theme.id === 'continuous_duty')).toMatchObject({ stance: 'lead' });
  });
  it('falls back to the topic rule when nothing is comparable or the form factor is not covered', () => {
    const facts: SpecFacts = { products: [], robots: robots([3, 4, 5, 6, 6, 7]) };
    expect(linkedItemStance(theme, 'biped_humanoid', [tote(EMPTY_SPEC_FACTS)])).toBeNull();
    expect(linkedItemStance(theme, 'mobile_manipulator', [tote(facts)])).toBeNull();
    expect(linkedItemStance(rules.techThemes.find((t) => t.id === 'torque_sensing')!, 'biped_humanoid', [tote(facts)])).toBeNull();
    expect(pickTechCards(enough, facts, rules, [tote(EMPTY_SPEC_FACTS)]).find((p) => p.theme.id === 'continuous_duty')).toMatchObject({ stance: 'respond' });
  });
  it('a spec card names the lead item, or the first compared key item when it responds', () => {
    const b = tote({ products: [], robots: robots([3, 4, 5, 6, 6, 7]) }).built;
    expect(b.leadItem?.item.id).toBe('duty');
    expect(specCardItemId({ built: b, stance: 'lead' })).toBe('duty');
    expect(specCardItemId({ built: b, stance: 'respond' })).toBe('duty'); // 비교된 핵심 항목은 이것뿐
  });
});
