import { describe, it, expect } from 'vitest';
import { evidenceWeight, evidenceWeightOf, weightLevelOf } from '../../services/demand-evidence.js';
import { DEMAND_RULES, DEMAND_WEIGHT_LABEL_KO } from '../../types/demand-taxonomy.js';
import { makeRow } from './demand-report-fixture.js';

describe('evidence weight levels', () => {
  it('uses the rule values from the taxonomy', () => {
    expect(DEMAND_RULES).toMatchObject({ evidenceMediumMin: 3, evidenceStrongMin: 6, evidenceStrongOfficialMin: 2 });
  });
  it.each([
    [0, 0, 1], [1, 1, 1], [2, 2, 1], [3, 0, 2], [5, 5, 2], [6, 0, 2], [6, 1, 2], [6, 2, 3], [5, 5, 2], [20, 1, 2], [20, 2, 3],
  ])('%i cases with %i official -> level %i', (total, official, level) => {
    expect(weightLevelOf(total, official)).toBe(level);
  });
  it('2 vs 3 cases and 5 vs 6 cases and 1 vs 2 official are the boundaries', () => {
    expect(weightLevelOf(2, 2)).toBe(1);
    expect(weightLevelOf(3, 0)).toBe(2);
    expect(weightLevelOf(5, 2)).toBe(2);
    expect(weightLevelOf(6, 1)).toBe(2);
    expect(weightLevelOf(6, 2)).toBe(3);
  });
  it('builds the sentence, the label and drops the jump when there are no cases', () => {
    const jump = { count: 6, label: 'x', filter: {} };
    expect(evidenceWeight(6, 2, jump)).toEqual({ level: 3, levelLabel: '근거 충분', total: 6, official: 2, sentence: '근거 충분 · 6건 가운데 공식 발표 2건', jump });
    expect(evidenceWeight(4, 0, jump).sentence).toBe('근거 보통 · 4건 가운데 공식 발표 0건');
    expect(evidenceWeight(1, 1, jump).levelLabel).toBe('근거 부족');
    expect(evidenceWeight(0, 0, jump).jump).toBeNull();
    for (const l of [1, 2, 3] as const) expect(Object.values(DEMAND_WEIGHT_LABEL_KO)).toContain(DEMAND_WEIGHT_LABEL_KO[l]);
  });
  it('counts only grade A as official', () => {
    const sigs = [makeRow({ type: 'pilot', ff: 'amr', ind: 'retail', date: '2026-01-01', grade: 'A' }), makeRow({ type: 'pilot', ff: 'amr', ind: 'retail', date: '2026-01-01', grade: 'B' })].map((r) => ({ ...r, evidenceGrade: r.evidenceGrade })) as never[];
    expect(evidenceWeightOf(sigs, null)).toMatchObject({ total: 2, official: 1, level: 1 });
  });
});
