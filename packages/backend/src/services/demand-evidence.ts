/**
 * 근거의 무게 — 모든 근거 표시가 함께 쓰는 규칙 (순수).
 *
 *  3 근거 충분: 사례 evidenceStrongMin(6)건 이상이고 공식 발표 evidenceStrongOfficialMin(2)건 이상
 *  2 근거 보통: 사례 evidenceMediumMin(3)건 이상
 *  1 근거 부족: 그 밖
 */

import type { DemandEvidenceWeight, DemandJump, DemandWeightLevel } from '../types/demand-report.js';
import { DEMAND_RULES, DEMAND_WEIGHT_LABEL_KO } from '../types/demand-taxonomy.js';
import { isOfficial, type ReportSignal } from './demand-report-defs.js';

export function weightLevelOf(total: number, official: number): DemandWeightLevel {
  if (total >= DEMAND_RULES.evidenceStrongMin && official >= DEMAND_RULES.evidenceStrongOfficialMin) return 3;
  if (total >= DEMAND_RULES.evidenceMediumMin) return 2;
  return 1;
}

export function evidenceWeight(total: number, official: number, jump: DemandJump | null): DemandEvidenceWeight {
  const level = weightLevelOf(total, official);
  const levelLabel = DEMAND_WEIGHT_LABEL_KO[level];
  return {
    level,
    levelLabel,
    total,
    official,
    sentence: `${levelLabel} · ${total}건 가운데 공식 발표 ${official}건`,
    jump: total === 0 ? null : jump,
  };
}

/** 사례 배열에서 바로 만든다 */
export function evidenceWeightOf(signals: readonly ReportSignal[], jump: DemandJump | null): DemandEvidenceWeight {
  return evidenceWeight(signals.length, signals.filter(isOfficial).length, jump);
}
