/**
 * 공개 사양 범위 저장소 — components(액추에이터), robot_components, humanoid_robots, hand_specs, companies, ci_values 를 읽는다 (읽기 전용).
 * 순수 조립은 spec-range.ts. 응답은 view-cache.service.ts 에 10분 보관한다.
 *
 * 핸드 출처: ci_values 의 '손 자유도' 항목. 로봇과 ci_competitors 는 이름이 같은 경우(matchCompetitors 의 name 전략)만 잇는다.
 * 제품군 이름만 비슷한 경우는 다른 로봇의 값일 수 있어 잇지 않는다.
 */

import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { ciCompetitors, ciItems, ciValues, companies, components, handSpecs, humanoidRobots, robotComponents } from '../db/schema.js';
import { CI_HAND_DOF_ITEM, matchCompetitors, type CompetitorRow } from '../db/actuator-update.util.js';
import { SPEC_RANGE_SCHEMA_VERSION, type SpecRangeAdminStatus, type SpecRangeResponse } from '../types/spec-range.js';
import { loadRequirementRules } from './demand-requirement-rules.js';
import { buildSpecRanges, type SpecRangeBuild, type SpecRangeComponentRow, type SpecRangeHandRow, type SpecRangeHandSource } from './spec-range.js';
import { loadSpecRangeRules, SPEC_RANGE_RULES_VERSION } from './spec-range-rules.js';
import { viewCacheService } from './view-cache.service.js';

/** 캐시 키 — 응답 스키마 버전과 규칙 버전을 포함한다. VIEW_CACHE_CONFIGS 의 키와 같아야 한다 */
export const specRangeCacheKey = (rulesVersion: string = SPEC_RANGE_RULES_VERSION): string => `spec-ranges:${SPEC_RANGE_SCHEMA_VERSION}:${rulesVersion}`;

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export async function loadComponentRows(): Promise<SpecRangeComponentRow[]> {
  const rows = await db
    .select({
      id: components.id,
      name: components.name,
      vendor: components.vendor,
      specifications: components.specifications,
      robotId: humanoidRobots.id,
      robotName: humanoidRobots.name,
      robotDataType: humanoidRobots.dataType,
      robotCompany: companies.name,
    })
    .from(components)
    .leftJoin(robotComponents, eq(robotComponents.componentId, components.id))
    .leftJoin(humanoidRobots, eq(humanoidRobots.id, robotComponents.robotId))
    .leftJoin(companies, eq(companies.id, humanoidRobots.companyId))
    .where(eq(components.type, 'actuator'));
  const byId = new Map<string, SpecRangeComponentRow>();
  for (const r of rows) {
    const row = byId.get(r.id) ?? { id: r.id, name: r.name, vendor: r.vendor, specifications: (r.specifications ?? null) as Record<string, unknown> | null, robots: [] };
    if (r.robotId !== null && r.robotName !== null && !row.robots.some((x) => x.id === r.robotId)) {
      row.robots.push({ id: r.robotId, name: r.robotName, dataType: r.robotDataType, companyName: r.robotCompany });
    }
    byId.set(r.id, row);
  }
  return [...byId.values()];
}

export async function loadHandRows(): Promise<SpecRangeHandRow[]> {
  const competitors = await db
    .select({ id: ciCompetitors.id, slug: ciCompetitors.slug, name: ciCompetitors.name, manufacturer: ciCompetitors.manufacturer })
    .from(ciCompetitors)
    .where(eq(ciCompetitors.isActive, true));
  const valueRows = await db
    .select({ competitorId: ciValues.competitorId, confidence: ciValues.confidence, sourceUrl: ciValues.sourceUrl, value: ciValues.value })
    .from(ciValues)
    .innerJoin(ciItems, eq(ciItems.id, ciValues.itemId))
    .where(eq(ciItems.name, CI_HAND_DOF_ITEM));
  // 값이 비어 있는 행은 출처 행으로 치지 않는다
  const sourceByCompetitor = new Map<string, SpecRangeHandSource>();
  for (const v of valueRows) {
    if (v.value === null || v.value.trim() === '') continue;
    sourceByCompetitor.set(v.competitorId, { confidence: v.confidence ? v.confidence.trim().toUpperCase() : null, sourceUrl: v.sourceUrl ? v.sourceUrl : null, value: v.value });
  }
  const robots = await db
    .select({
      id: humanoidRobots.id,
      name: humanoidRobots.name,
      companyName: companies.name,
      dataType: humanoidRobots.dataType,
      robotHandType: humanoidRobots.handType,
      handType: handSpecs.handType,
      fingerCount: handSpecs.fingerCount,
      handDof: handSpecs.handDof,
      gripForceN: handSpecs.gripForceN,
    })
    .from(humanoidRobots)
    .leftJoin(companies, eq(companies.id, humanoidRobots.companyId))
    .leftJoin(handSpecs, eq(handSpecs.robotId, humanoidRobots.id));
  const comps: CompetitorRow[] = competitors;
  return robots.map((r) => {
    const matches = matchCompetitors(comps, { name: r.name, company: r.companyName ?? '', aliases: [], companyAliases: [] }, r.companyName)
      .filter((m) => m.strategy === 'name')
      .sort((a, b) => (a.competitor.slug < b.competitor.slug ? -1 : 1));
    let source: SpecRangeHandSource | null = null;
    for (const m of matches) {
      const s = sourceByCompetitor.get(m.competitor.id);
      if (s) {
        source = s;
        break;
      }
    }
    return {
      robotId: r.id,
      robotName: r.name,
      companyName: r.companyName,
      dataType: r.dataType,
      handType: r.handType ?? r.robotHandType,
      fingerCount: numOrNull(r.fingerCount),
      handDof: numOrNull(r.handDof),
      gripForceN: numOrNull(r.gripForceN),
      source,
    };
  });
}

export interface SpecRangeStore {
  /** DB 를 읽어 새로 계산한다 (캐시를 거치지 않는다) */
  compute(now?: Date): Promise<SpecRangeBuild>;
  /** 캐시(10분)를 거쳐 응답을 돌려준다 */
  getResponse(): Promise<SpecRangeResponse>;
}

export const specRangeStore: SpecRangeStore = {
  async compute(now = new Date()) {
    const [componentRows, handRows] = await Promise.all([loadComponentRows(), loadHandRows()]);
    return buildSpecRanges(componentRows, handRows, loadSpecRangeRules(), loadRequirementRules(), now);
  },
  async getResponse() {
    const result = await viewCacheService.getOrCompute(specRangeCacheKey(), async () => (await specRangeStore.compute()).response);
    return result.data;
  },
};

/** 관리자 점검 응답 — 지표 × 묶음별 표본 수와 단계별 제외 건수 */
export function toAdminStatus(build: SpecRangeBuild, minSamples: number): SpecRangeAdminStatus {
  const r = build.response;
  const samples: SpecRangeAdminStatus['samples'] = [];
  for (const m of [...r.actuator.metrics, r.hand.metric]) {
    for (const g of m.groups) samples.push({ metric: m.id, group: g.id, label: g.label, n: g.n, vendorCount: g.vendorCount, status: g.status });
  }
  return {
    rulesVersion: r.rulesVersion,
    minSamples,
    generatedAt: r.generatedAt,
    samples,
    excluded: r.actuator.excluded,
    handExcluded: r.hand.excluded,
    handValueMismatches: build.handMismatches,
    handDofBelowFingers: build.handDofBelowFingers,
    mergedPairs: build.mergedPairs,
    mergedValueConflicts: build.mergeConflicts,
  };
}
