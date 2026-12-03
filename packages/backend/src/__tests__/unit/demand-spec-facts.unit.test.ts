import { describe, it, expect } from 'vitest';
import { buildSpecFacts, toSpecProduct, type RawComponentRow, type RawRobotRow } from '../../services/demand-spec-facts.js';
import { loadRequirementRules } from '../../services/demand-requirement-rules.js';

const rules = loadRequirementRules('v1');
const comp = (o: Partial<RawComponentRow> = {}): RawComponentRow => ({ id: Math.random().toString(36), name: 'c', vendor: 'Acme', specifications: { maxTorqueNm: 100, confidence: 'A' }, robots: [], ...o });
const rob = (o: Partial<RawRobotRow> = {}): RawRobotRow => ({ id: Math.random().toString(36), name: 'r', companyName: 'Acme', dataType: 'confirmed', locomotionType: 'bipedal', weightKg: '60.00', payloadKg: null, operationTimeHours: '2.50', ...o });

describe('spec facts assembly', () => {
  it('maps component specifications and coerces numbers', () => {
    const p = toSpecProduct(comp({ specifications: { maxTorqueNm: '120', ratedTorqueNm: 60, speedRpm: 100, weightKg: 1.5, backdrivable: true, builtInSensors: ['torque'], communication: ' CAN ', confidence: 'B', actuatorType: 'qdd', integrationLevel: 'gear_only', voltageV: 'x' } }));
    expect(p).toMatchObject({ maxTorqueNm: 120, ratedTorqueNm: 60, speedRpm: 100, weightKg: 1.5, backdrivable: true, builtInSensors: ['torque'], communication: 'CAN', confidence: 'B', actuatorType: 'qdd', integrationLevel: 'gear_only', voltageV: null });
  });
  it('excludes LG companies and forecast robots, and counts what was left out', () => {
    const { facts, coverage } = buildSpecFacts(
      [comp(), comp({ vendor: 'LG Electronics' }), comp({ vendor: '엘지이노텍' }), comp({ robots: [{ dataType: 'forecast', companyName: 'Acme' }] }), comp({ robots: [{ dataType: 'forecast', companyName: 'A' }, { dataType: 'confirmed', companyName: 'B' }] })],
      [rob(), rob({ companyName: 'LG Electronics' }), rob({ dataType: 'forecast' }), rob({ weightKg: null })],
      rules,
    );
    expect(facts.products).toHaveLength(2);
    expect(facts.robots).toHaveLength(2);
    expect(coverage).toMatchObject({ actuatorProducts: 2, withPeakTorque: 2, robots: 2, withRobotWeight: 1, withRuntime: 2, excludedLg: 3 });
  });
  it('coverage counts speed from either speed field and sensors only when listed', () => {
    const { coverage } = buildSpecFacts([comp({ specifications: { ratedSpeedRpm: 10, builtInSensors: [] } }), comp({ specifications: { speedRpm: 10, builtInSensors: ['temp'], weightKg: 1, diameterMm: 10, backdrivable: false, ratedTorqueNm: 2 } })], [], rules);
    expect(coverage).toMatchObject({ withSpeed: 2, withSensors: 1, withWeight: 1, withDiameter: 1, withBackdrivable: 1, withRatedTorque: 1 });
  });
});
