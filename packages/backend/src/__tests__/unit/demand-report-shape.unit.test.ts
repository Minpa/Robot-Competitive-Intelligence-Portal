/**
 * 샘플 JSON(프론트가 타입으로 만든 것)과 실제 빌더 출력의 키 구조가 같다.
 * 비교 규칙: 객체는 키 집합이 같아야 한다. 배열은 실제 원소 하나하나가 샘플 원소 중 하나와 같은 구조여야 한다(샘플이 비면 건너뜀).
 * null 은 어느 쪽에서든 구조를 정하지 않는다(값이 있을 때와 없을 때가 모두 올바른 형태이므로).
 * 예외 둘: `filter`(DemandFilter 는 값이 있는 키만 담는 선택 키 묶음)와, `state` 값이 서로 다른 객체(해석의 published / pending 처럼 갈라지는 형태).
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

vi.mock('../../db/index.js', () => ({ db: {}, viewCache: {}, dataMigrations: {} }));
vi.mock('../../services/demand-signal-extraction.service.js', () => ({ demandSignalExtractionService: { isRunning: () => false, isConfigured: () => false } }));
vi.mock('../../services/demand-signal-store.js', () => ({ demandSignalStore: {} }));
vi.mock('../../services/demand-spec-facts.store.js', () => ({ demandSpecFactsStore: {} }));
vi.mock('../../services/demand-analysis-store.js', () => ({ demandAnalysisStore: {} }));

import { rowToReportSignal } from '../../services/demand-insight.service.js';
import { buildDemandReport } from '../../services/demand-report-build.js';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';
import type { SpecFacts, SpecProduct } from '../../services/demand-requirement.js';
import { REPORT_NOW, sampleRows } from './demand-report-fixture.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.resolve(here, '../../../../frontend/src/test/fixtures/demand-report.sample.json');
const EMPTY = path.resolve(here, '../../../../frontend/src/test/fixtures/demand-report.empty.json');

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** 구조 차이 목록 (경로: 사유). 비어 있으면 같은 구조 */
export function shapeDiff(actual: Json, sample: Json, at = '$'): string[] {
  if (actual === null || sample === null) return [];
  const ta = Array.isArray(actual) ? 'array' : typeof actual;
  const ts = Array.isArray(sample) ? 'array' : typeof sample;
  if (ta !== ts) return [`${at}: type ${ta} vs sample ${ts}`];
  if (Array.isArray(actual) && Array.isArray(sample)) {
    if (sample.length === 0 || actual.length === 0) return [];
    const out: string[] = [];
    actual.forEach((a, i) => {
      const options = sample.map((s) => shapeDiff(a, s, `${at}[${i}]`));
      if (!options.some((d) => d.length === 0)) out.push(...(options.sort((x, y) => x.length - y.length)[0] ?? []));
    });
    return out;
  }
  if (ta === 'object') {
    const a = actual as { [k: string]: Json };
    const s = sample as { [k: string]: Json };
    if (at.endsWith('.filter')) return [];
    if (typeof a.state === 'string' && typeof s.state === 'string' && a.state !== s.state) return [];
    const ka = Object.keys(a).sort();
    const ks = Object.keys(s).sort();
    const out: string[] = [];
    for (const k of ka) if (!ks.includes(k)) out.push(`${at}.${k}: not in sample`);
    for (const k of ks) if (!ka.includes(k)) out.push(`${at}.${k}: missing in output`);
    for (const k of ka) if (ks.includes(k)) out.push(...shapeDiff(a[k]!, s[k]!, `${at}.${k}`));
    return out;
  }
  return [];
}

function specFacts(): SpecFacts {
  const p = (o: Partial<SpecProduct>): SpecProduct => ({ id: Math.random().toString(36), name: 'p', vendor: 'Acme', maxTorqueNm: null, ratedTorqueNm: null, speedRpm: null, ratedSpeedRpm: null, weightKg: null, diameterMm: null, backdrivable: null, builtInSensors: null, voltageV: null, communication: null, actuatorType: null, integrationLevel: 'fully_integrated', confidence: 'A', ...o });
  return { products: Array.from({ length: 12 }, (_, i) => p({ maxTorqueNm: 60 + i * 20, ratedTorqueNm: 20 + i * 10, weightKg: 0.8 + i * 0.2, speedRpm: 100, ratedSpeedRpm: 40, backdrivable: i % 2 === 0, builtInSensors: i % 4 === 0 ? ['torque'] : ['encoder'], actuatorType: 'harmonic', voltageV: 48, communication: 'EtherCAT' })), robots: [] };
}

describe('shape helper', () => {
  it('finds missing and extra keys, type changes and bad array elements, and ignores null', () => {
    expect(shapeDiff({ a: 1, b: [{ c: 1 }] }, { a: 2, b: [{ c: 3 }] })).toEqual([]);
    expect(shapeDiff({ a: 1, x: 1 }, { a: 1, y: 1 })).toEqual(['$.x: not in sample', '$.y: missing in output']);
    expect(shapeDiff({ a: 'x' }, { a: 1 })).toEqual(['$.a: type string vs sample number']);
    expect(shapeDiff({ a: null }, { a: { b: 1 } })).toEqual([]);
    expect(shapeDiff([{ a: 1 }, { b: 1 }], [{ a: 1 }])).not.toEqual([]);
    expect(shapeDiff([{ a: 1 }, { b: 1 }], [{ a: 1 }, { b: 2 }])).toEqual([]);
    expect(shapeDiff([], [{ a: 1 }])).toEqual([]);
    expect(shapeDiff({ filter: { a: 1 } }, { filter: { b: 1 } })).toEqual([]);
    expect(shapeDiff({ i: { state: 'pending', n: 'x' } }, { i: { state: 'published', text: 'y', n: 'x' } })).toEqual([]);
  });
});

describe('the builder output has the same key structure as the front-end sample', () => {
  const have = fs.existsSync(SAMPLE);
  const build = (rows: ReturnType<typeof sampleRows>) => JSON.parse(JSON.stringify(buildDemandReport({ signals: rows.map(rowToReportSignal), now: REPORT_NOW, months: 12, specFacts: specFacts(), rules: loadRequirementRules(), analysis: null }))) as Json;
  (have ? it : it.skip)('populated report vs demand-report.sample.json', () => {
    const sample = JSON.parse(fs.readFileSync(SAMPLE, 'utf-8')) as Json;
    expect(shapeDiff(build(sampleRows()), sample)).toEqual([]);
  });
  (fs.existsSync(EMPTY) ? it : it.skip)('empty report vs demand-report.empty.json', () => {
    const sample = JSON.parse(fs.readFileSync(EMPTY, 'utf-8')) as Json;
    expect(shapeDiff(build([]), sample)).toEqual([]);
  });
});
