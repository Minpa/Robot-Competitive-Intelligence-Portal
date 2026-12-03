/**
 * 공개 사양 저장소 — components(액추에이터), robot_components, humanoid_robots, body_specs, companies 를 읽는다 (읽기 전용).
 * 순수 조립은 demand-spec-facts.ts.
 */

import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bodySpecs, companies, components, humanoidRobots, robotComponents } from '../db/schema.js';
import type { DemandSpecCoverage } from '../types/demand-report.js';
import { buildSpecFacts, type RawComponentRow, type RawRobotRow } from './demand-spec-facts.js';
import type { SpecFacts } from './demand-requirement.js';
import { loadRequirementRules, type RequirementRules } from './demand-requirement-rules.js';

export interface DemandSpecFactsStore {
  load(rules?: RequirementRules): Promise<{ facts: SpecFacts; coverage: DemandSpecCoverage }>;
}

export const demandSpecFactsStore: DemandSpecFactsStore = {
  async load(rules = loadRequirementRules()) {
    const compRows = await db
      .select({
        id: components.id,
        name: components.name,
        vendor: components.vendor,
        specifications: components.specifications,
        robotDataType: humanoidRobots.dataType,
        robotCompany: companies.name,
      })
      .from(components)
      .leftJoin(robotComponents, eq(robotComponents.componentId, components.id))
      .leftJoin(humanoidRobots, eq(humanoidRobots.id, robotComponents.robotId))
      .leftJoin(companies, eq(companies.id, humanoidRobots.companyId))
      .where(eq(components.type, 'actuator'));
    const byId = new Map<string, RawComponentRow>();
    for (const r of compRows) {
      const row = byId.get(r.id) ?? { id: r.id, name: r.name, vendor: r.vendor, specifications: (r.specifications ?? null) as Record<string, unknown> | null, robots: [] };
      if (r.robotDataType !== null) row.robots.push({ dataType: r.robotDataType, companyName: r.robotCompany });
      byId.set(r.id, row);
    }
    const robotRows: RawRobotRow[] = await db
      .select({
        id: humanoidRobots.id,
        name: humanoidRobots.name,
        companyName: companies.name,
        dataType: humanoidRobots.dataType,
        locomotionType: humanoidRobots.locomotionType,
        weightKg: bodySpecs.weightKg,
        payloadKg: bodySpecs.payloadKg,
        operationTimeHours: bodySpecs.operationTimeHours,
      })
      .from(humanoidRobots)
      .leftJoin(companies, eq(companies.id, humanoidRobots.companyId))
      .leftJoin(bodySpecs, eq(bodySpecs.robotId, humanoidRobots.id));
    return buildSpecFacts([...byId.values()], robotRows, rules);
  },
};
