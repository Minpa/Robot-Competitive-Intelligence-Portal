/**
 * 수요 분석 문장의 입력 사실 묶음 — 규칙 결과에서 조립한다 (순수).
 *
 * AI 는 이 묶음에 적힌 사실만 근거로 기술 제안 문장과 구역 해석을 쓴다.
 * factsHash 는 질적 구조(주제, 표시, 제목 종류, 상위 산업)만 해시에 넣는다. 사례 수만 바뀌어서는 새 초안이 생기지 않는다.
 */

import { createHash } from 'node:crypto';
import { FORM_FACTORS, INDUSTRIES } from '../types/demand-taxonomy.js';
import type { DemandMonths, DemandReport, DemandStanceId } from '../types/demand-report.js';
import type { ReportStructure } from './demand-report-build.js';
import { QUARTER_TITLE, techProbeFact, techStageFact, type QuarterBasisKey } from './demand-report-text.js';
import { vendorLabelOf, type ReportSignal } from './demand-report-defs.js';
import { ANALYSIS_TECH_MAX } from './demand-analysis-types.js';
import { clipName } from './demand-shared.js';

export interface AnalysisFact {
  id: string;
  text: string;
}

export interface AnalysisTechCandidate {
  key: string;
  themeLabel: string;
  formFactorLabel: string;
  stance: DemandStanceId;
  requiredEnding: DemandStanceId;
  facts: AnalysisFact[];
  /** 이 카드에서 언급해도 되는 고유명사(공급사, 고객사) */
  names: string[];
}

export interface AnalysisInterpCandidate {
  section: 'quarter' | 'industry';
  basisKey: string;
  facts: AnalysisFact[];
  names: string[];
}

export interface DemandAnalysisFacts {
  version: 1;
  months: DemandMonths;
  rulesVersion: string;
  tech: AnalysisTechCandidate[];
  interpretations: AnalysisInterpCandidate[];
  /** 질적 구조만 (숫자 없음) */
  basis: { tech: { key: string; stance: DemandStanceId }[]; interp: { section: string; basisKey: string }[] };
}

/** 해석을 쓰려면 풀에 이 건수 이상의 사례가 있어야 한다 */
export const INTERP_MIN_POOL = 3;

function topNames(pool: readonly ReportSignal[], pick: (s: ReportSignal) => string | null, n: number): string[] {
  const counts = new Map<string, { count: number; label: string }>();
  for (const s of pool) {
    const label = pick(s);
    if (!label) continue;
    const key = label.toLowerCase();
    const e = counts.get(key) ?? { count: 0, label: clipName(label.replace(/\s+/g, ' '), 40) };
    e.count += 1;
    counts.set(key, e);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : 1)).slice(0, n).map((e) => e.label);
}

export function buildAnalysisFacts(report: DemandReport, structure: ReportStructure, rulesVersion: string): DemandAnalysisFacts {
  const tech: AnalysisTechCandidate[] = structure.techPicks.slice(0, ANALYSIS_TECH_MAX).map((p, i) => {
    const vendors = topNames(p.cases, vendorLabelOf, 3);
    const customers = topNames(p.cases, (s) => s.customerName?.trim() || null, 3);
    const n = i + 1;
    const facts: AnalysisFact[] = [
      { id: `t${n}f1`, text: techProbeFact(p.theme.factTarget, p.probe.known, p.theme.factClause, p.probe.hits) },
      { id: `t${n}f2`, text: techStageFact(p.formFactor, p.fieldCases, p.pilotCases) },
    ];
    if (vendors.length > 0) facts.push({ id: `t${n}f3`, text: `${FORM_FACTORS[p.formFactor].labelKo} 사례에 자주 나오는 공급사는 ${vendors.join(', ')}입니다.` });
    return {
      key: p.key,
      themeLabel: p.theme.label,
      formFactorLabel: FORM_FACTORS[p.formFactor].labelKo,
      stance: p.stance,
      requiredEnding: p.stance,
      facts,
      names: [...vendors, ...customers],
    };
  });

  const interpretations: AnalysisInterpCandidate[] = [];
  const q = structure.quarter;
  if (q.pool.length >= INTERP_MIN_POOL) {
    const qFacts: AnalysisFact[] = [
      { id: 'i1f1', text: `${QUARTER_TITLE[q.basisKey as QuarterBasisKey]}.` },
      { id: 'i1f2', text: `현장 사용 단계 사례는 최근 두 분기에 ${q.fieldRecent}건, 그 앞 두 분기에 ${q.fieldPrevious}건입니다.` },
      { id: 'i1f3', text: `실증과 현장 사용을 합친 사례는 최근 두 분기에 ${q.baseRecent}건, 그 앞 두 분기에 ${q.basePrevious}건입니다.` },
    ];
    const vendors = topNames(q.pool, vendorLabelOf, 3);
    if (vendors.length > 0) qFacts.push({ id: 'i1f4', text: `이 기간의 주요 공급사는 ${vendors.join(', ')}입니다.` });
    interpretations.push({ section: 'quarter', basisKey: q.basisKey, facts: qFacts, names: vendors });
  }
  const ind = structure.industry;
  if (ind.pool.length >= INTERP_MIN_POOL && ind.rank.length > 0) {
    const labels = ind.rank.slice(0, 2).map((r) => INDUSTRIES[r.id].labelKo);
    const iFacts: AnalysisFact[] = [
      { id: 'i2f1', text: `${report.sections.industry.title}.` },
      { id: 'i2f2', text: `사례가 많은 산업은 ${labels.join(', ')} 순입니다.` },
    ];
    const vendors = topNames(ind.pool, vendorLabelOf, 3);
    if (vendors.length > 0) iFacts.push({ id: 'i2f3', text: `이 산업들의 주요 공급사는 ${vendors.join(', ')}입니다.` });
    interpretations.push({ section: 'industry', basisKey: ind.basisKey, facts: iFacts, names: vendors });
  }

  return {
    version: 1,
    months: report.months,
    rulesVersion,
    tech,
    interpretations,
    basis: {
      tech: tech.map((t) => ({ key: t.key, stance: t.stance })),
      interp: interpretations.map((i) => ({ section: i.section, basisKey: i.basisKey })),
    },
  };
}

/** 키를 정렬한 JSON — 해시 입력용 */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** 질적 구조(숫자 없음)로만 만든다 — 사례 수가 바뀌어도 같다 */
export function factsHashOf(f: DemandAnalysisFacts): string {
  return createHash('sha256').update(canonicalJson({ v: f.version, months: f.months, rulesVersion: f.rulesVersion, basis: f.basis })).digest('hex');
}

/** 쓸 것이 있는가 */
export const hasAnythingToWrite = (f: DemandAnalysisFacts): boolean => f.tech.length > 0 || f.interpretations.length > 0;
