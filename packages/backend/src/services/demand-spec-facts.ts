/**
 * 공개 사양 입력 조립 — DB 행(원시) → SpecFacts + 보유 현황 (순수).
 *
 *  - LG 계열(공급사·회사 이름이 규칙의 제외 패턴에 걸림)과 예측 자료(data_type 이 confirmed 가 아닌 로봇)는 집단에서 뺀다
 *  - 로봇에만 연결된 부품이 모두 예측 로봇이면 그 부품도 뺀다
 *  - 신뢰 등급과 감속기 단품 제외는 경쟁 제품 집단을 만들 때(demand-requirement.ts cohortProducts) 적용한다. 보유 현황은 그 앞 단계 기준이다
 */

import type { DemandSpecCoverage } from '../types/demand-report.js';
import { isExcludedVendor, type SpecFacts, type SpecProduct, type SpecRobot } from './demand-requirement.js';
import type { RequirementRules } from './demand-requirement-rules.js';

export interface RawComponentRow {
  id: string;
  name: string;
  vendor: string | null;
  specifications: Record<string, unknown> | null;
  /** 이 부품을 쓰는 로봇의 자료 구분과 회사 이름 */
  robots: { dataType: string | null; companyName: string | null }[];
}

export interface RawRobotRow {
  id: string;
  name: string;
  companyName: string | null;
  dataType: string | null;
  locomotionType: string | null;
  weightKg: unknown;
  payloadKg: unknown;
  operationTimeHours: unknown;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function toSpecProduct(row: RawComponentRow): SpecProduct {
  const s = row.specifications ?? {};
  const sensors = Array.isArray(s.builtInSensors) ? (s.builtInSensors as unknown[]).filter((x): x is string => typeof x === 'string') : null;
  return {
    id: row.id,
    name: row.name,
    vendor: row.vendor,
    maxTorqueNm: num(s.maxTorqueNm),
    ratedTorqueNm: num(s.ratedTorqueNm),
    speedRpm: num(s.speedRpm),
    ratedSpeedRpm: num(s.ratedSpeedRpm),
    weightKg: num(s.weightKg),
    diameterMm: num(s.diameterMm),
    backdrivable: typeof s.backdrivable === 'boolean' ? s.backdrivable : null,
    builtInSensors: sensors,
    voltageV: num(s.voltageV),
    communication: str(s.communication),
    actuatorType: str(s.actuatorType),
    integrationLevel: str(s.integrationLevel),
    confidence: str(s.confidence),
  };
}

export function toSpecRobot(row: RawRobotRow): SpecRobot {
  return {
    id: row.id,
    name: row.name,
    vendor: row.companyName,
    locomotion: row.locomotionType,
    weightKg: num(row.weightKg),
    payloadKg: num(row.payloadKg),
    runtimeH: num(row.operationTimeHours),
  };
}

export const EMPTY_SPEC_COVERAGE: DemandSpecCoverage = {
  actuatorProducts: 0, withPeakTorque: 0, withRatedTorque: 0, withSpeed: 0, withWeight: 0, withDiameter: 0, withBackdrivable: 0, withSensors: 0,
  robots: 0, withRobotWeight: 0, withPayload: 0, withRuntime: 0, excludedLg: 0,
};

export function buildSpecFacts(components: readonly RawComponentRow[], robots: readonly RawRobotRow[], rules: RequirementRules): { facts: SpecFacts; coverage: DemandSpecCoverage } {
  let excludedLg = 0;
  const products: SpecProduct[] = [];
  for (const c of components) {
    if (isExcludedVendor(c.vendor, rules)) {
      excludedLg += 1;
      continue;
    }
    if (c.robots.length > 0 && c.robots.every((r) => r.dataType !== 'confirmed')) continue;
    products.push(toSpecProduct(c));
  }
  const keptRobots: SpecRobot[] = [];
  for (const r of robots) {
    if (isExcludedVendor(r.companyName, rules)) {
      excludedLg += 1;
      continue;
    }
    if (r.dataType !== 'confirmed') continue;
    keptRobots.push(toSpecRobot(r));
  }
  const coverage: DemandSpecCoverage = {
    actuatorProducts: products.length,
    withPeakTorque: products.filter((p) => p.maxTorqueNm !== null).length,
    withRatedTorque: products.filter((p) => p.ratedTorqueNm !== null).length,
    withSpeed: products.filter((p) => (p.speedRpm ?? p.ratedSpeedRpm) !== null).length,
    withWeight: products.filter((p) => p.weightKg !== null).length,
    withDiameter: products.filter((p) => p.diameterMm !== null).length,
    withBackdrivable: products.filter((p) => p.backdrivable !== null).length,
    withSensors: products.filter((p) => p.builtInSensors !== null && p.builtInSensors.length > 0).length,
    robots: keptRobots.length,
    withRobotWeight: keptRobots.filter((r) => r.weightKg !== null).length,
    withPayload: keptRobots.filter((r) => r.payloadKg !== null).length,
    withRuntime: keptRobots.filter((r) => r.runtimeH !== null).length,
    excludedLg,
  };
  return { facts: { products, robots: keptRobots }, coverage };
}
