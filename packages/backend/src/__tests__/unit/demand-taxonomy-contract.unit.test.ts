/**
 * 폼팩터별 수요 분류 체계 — 백엔드/프론트 types/demand-taxonomy.ts 동일성, 화면 문구에 금칙어가 없는지,
 * id 목록과 정의 표가 서로 맞는지, 기준값이 계산에 쓸 수 있는 범위인지
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as taxonomy from '../../types/demand-taxonomy.js';
import {
  DEMAND_RULES,
  DEMAND_STANCE_IDS,
  DEMAND_STANCE_LABEL_KO,
  DEMAND_WEIGHT_LABEL_KO,
  DIRECTION_IDS,
  DIRECTION_LABEL_KO,
  EVIDENCE_GRADE_IDS,
  EVIDENCE_GRADE_LABEL_KO,
  FORM_FACTORS,
  FORM_FACTOR_IDS,
  INDUSTRIES,
  INDUSTRY_IDS,
  MATURITY_LABEL_KO,
  MATURITY_LEVEL_IDS,
  REGION_IDS,
  REGION_LABEL_KO,
  SIGNAL_TYPES,
  SIGNAL_TYPE_IDS,
  TASKS,
  TASK_IDS,
  UNITS_KIND_IDS,
  UNITS_KIND_LABEL_KO,
  isFormFactorId,
  isIndustryId,
  isRegionId,
  isSignalTypeId,
  isTaskId,
} from '../../types/demand-taxonomy.js';
import { DEMAND_BANNED_WORDS } from '../../services/demand-shared.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const backendFile = path.resolve(here, '../../types/demand-taxonomy.ts');
const frontendFile = path.resolve(here, '../../../../frontend/src/types/demand-taxonomy.ts');

/** weekly-brief-wording-contract 와 같은 방식: 블록 주석, 줄 주석, 공백을 모두 제거 */
function normalize(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    .replace(/\s+/g, '');
}

function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

describe('demand taxonomy contract', () => {
  it('backend and frontend copies are identical apart from comments and whitespace', () => {
    const be = normalize(fs.readFileSync(backendFile, 'utf-8'));
    const fe = normalize(fs.readFileSync(frontendFile, 'utf-8'));
    expect(be.length).toBeGreaterThan(2000);
    expect(fe).toBe(be);
  });

  it('no visible string (labels, definitions) contains analyst-tool wording', () => {
    const text = strings(Object.values(taxonomy).filter((v) => typeof v !== 'function')).join('\n');
    expect(text.length).toBeGreaterThan(500);
    for (const banned of ['신호', '관측', '판정', '격차', '시그널', '추격']) expect(text, banned).not.toContain(banned);
    expect([...DEMAND_BANNED_WORDS].sort()).toEqual(['격차', '관측', '시그널', '신호', '추격', '판정']);
  });

  it('definitions are 합니다체 sentences without questions or requests', () => {
    const defs = [...Object.values(FORM_FACTORS).map((f) => f.definitionKo), ...Object.values(SIGNAL_TYPES).map((s) => s.definitionKo)];
    for (const d of defs) {
      expect(d, d).toMatch(/니다\.$/);
      expect(d, d).not.toMatch(/\?|주세요|하십시오|바랍니다/);
    }
  });

  it('has 8 form factors, 6 stages, 18 industries, 18 tasks, 7 regions and every id has its definition', () => {
    expect(FORM_FACTOR_IDS).toHaveLength(8);
    expect(SIGNAL_TYPE_IDS).toHaveLength(6);
    expect(INDUSTRY_IDS).toHaveLength(18);
    expect(TASK_IDS).toHaveLength(18);
    expect(REGION_IDS).toHaveLength(7);
    expect(Object.keys(FORM_FACTORS)).toEqual([...FORM_FACTOR_IDS]);
    expect(Object.keys(SIGNAL_TYPES)).toEqual([...SIGNAL_TYPE_IDS]);
    expect(Object.keys(INDUSTRIES)).toEqual([...INDUSTRY_IDS]);
    expect(Object.keys(TASKS)).toEqual([...TASK_IDS]);
    expect(Object.keys(REGION_LABEL_KO)).toEqual([...REGION_IDS]);
    expect(Object.keys(UNITS_KIND_LABEL_KO)).toEqual([...UNITS_KIND_IDS]);
    expect(Object.keys(EVIDENCE_GRADE_LABEL_KO)).toEqual([...EVIDENCE_GRADE_IDS]);
    expect(Object.keys(MATURITY_LABEL_KO)).toEqual([...MATURITY_LEVEL_IDS]);
    expect(Object.keys(DIRECTION_LABEL_KO)).toEqual([...DIRECTION_IDS]);
    for (const [id, def] of [...Object.entries(FORM_FACTORS), ...Object.entries(SIGNAL_TYPES), ...Object.entries(INDUSTRIES), ...Object.entries(TASKS)]) expect(def.id).toBe(id);
    for (const ids of [FORM_FACTOR_IDS, INDUSTRY_IDS, TASK_IDS]) expect(ids[ids.length - 1]).toBe('other');
  });

  it('ids fit the table columns (30 / 30 / 30 / 40 / 20 / 20 / 1 chars)', () => {
    for (const id of SIGNAL_TYPE_IDS) expect(id.length).toBeLessThanOrEqual(30);
    for (const id of FORM_FACTOR_IDS) expect(id.length).toBeLessThanOrEqual(30);
    for (const id of INDUSTRY_IDS) expect(id.length).toBeLessThanOrEqual(30);
    for (const id of TASK_IDS) expect(id.length).toBeLessThanOrEqual(40);
    for (const id of REGION_IDS) expect(id.length).toBeLessThanOrEqual(20);
    for (const id of UNITS_KIND_IDS) expect(id.length).toBeLessThanOrEqual(20);
    for (const id of EVIDENCE_GRADE_IDS) expect(id).toHaveLength(1);
  });

  it('maturity counts pilot + deployment + order in the base and deployment + order as field use', () => {
    expect(SIGNAL_TYPE_IDS.filter((t) => SIGNAL_TYPES[t].countsInMaturity)).toEqual(['pilot', 'deployment', 'order']);
    expect(SIGNAL_TYPE_IDS.filter((t) => SIGNAL_TYPES[t].countsAsField)).toEqual(['deployment', 'order']);
  });

  it('rule values are usable thresholds', () => {
    expect(DEMAND_RULES.maturityEarlyBelow).toBeGreaterThan(0);
    expect(DEMAND_RULES.maturityEarlyBelow).toBeLessThan(DEMAND_RULES.maturityCommercialFrom);
    expect(DEMAND_RULES.maturityCommercialFrom).toBeLessThanOrEqual(1);
    for (const k of ['maturityMinBase', 'directionMinBase', 'findingGrowthMinRecent', 'findingNewCellDays', 'findingNewCellMin', 'findingScaleUnits', 'findingScaleDays', 'findingConcentrationMinSignals'] as const) {
      expect(Number.isInteger(DEMAND_RULES[k]) && DEMAND_RULES[k] > 0, k).toBe(true);
    }
    for (const k of ['directionChangeRatio', 'findingGrowthRatio', 'findingConcentrationShare'] as const) {
      expect(DEMAND_RULES[k] > 0 && DEMAND_RULES[k] <= 1, k).toBe(true);
    }
  });

  it('direction labels are exactly the four approved phrases', () => {
    expect(DIRECTION_LABEL_KO).toEqual({ insufficient: '판단 보류', rising: '증가 추세', steady: '비슷한 수준', falling: '감소 추세' });
  });

  it('stance labels are exactly 경쟁사 대응 and 선점 가능, and weight labels are the three levels', () => {
    expect([...DEMAND_STANCE_IDS]).toEqual(['respond', 'lead']);
    expect(Object.values(DEMAND_STANCE_LABEL_KO)).toEqual(['경쟁사 대응', '선점 가능']);
    for (const w of ['추격', '우위 확보', '검토 필요']) for (const l of Object.values(DEMAND_STANCE_LABEL_KO)) expect(l).not.toContain(w);
    expect(DEMAND_WEIGHT_LABEL_KO).toEqual({ 1: '근거 부족', 2: '근거 보통', 3: '근거 충분' });
  });

  it('report rule keys exist with the decided values and the direction base is 6', () => {
    expect(DEMAND_RULES).toMatchObject({
      directionMinBase: 6, maturityMinBase: 4,
      evidenceMediumMin: 3, evidenceStrongMin: 6, evidenceStrongOfficialMin: 2, newCaseWindowDays: 30,
      industryMinCases: 3, industryOpenMaxVendors: 2, industryOpenMaxField: 2, industryEstablishedFieldMin: 3,
      techMinCases: 3, techProbeMinKnown: 6, techStanceRespondShare: 0.3,
    });
  });

  it('type guards accept only listed ids', () => {
    expect(isFormFactorId('amr')).toBe(true);
    expect(isFormFactorId('drone')).toBe(false);
    expect(isSignalTypeId('pilot')).toBe(true);
    expect(isSignalTypeId('PILOT')).toBe(false);
    expect(isIndustryId('logistics')).toBe(true);
    expect(isIndustryId(null)).toBe(false);
    expect(isTaskId('bin_picking')).toBe(true);
    expect(isTaskId(3)).toBe(false);
    expect(isRegionId('korea')).toBe(true);
    expect(isRegionId('mars')).toBe(false);
  });
});
