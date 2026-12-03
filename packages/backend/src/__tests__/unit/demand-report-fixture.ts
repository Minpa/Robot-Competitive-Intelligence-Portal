/**
 * 수요 리포트 테스트용 사례 묶음 (테스트 파일이 아니라 도우미). 시각은 NOW 기준이다.
 */
import type { DemandSignalRow } from '../../services/demand-signal-store.js';
import type { FormFactorId, IndustryId, SignalTypeId } from '../../types/demand-taxonomy.js';

export const REPORT_NOW = new Date('2026-12-03T03:00:00Z');

let seq = 0;
export const fixtureId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export interface RowSpec {
  type: SignalTypeId;
  ff: FormFactorId;
  ind: IndustryId;
  date: string;
  vendor?: string | null;
  robot?: string | null;
  customer?: string | null;
  units?: number | null;
  unitsKind?: 'deployed' | 'ordered' | 'planned' | 'capacity_per_year' | null;
  grade?: 'A' | 'B' | 'C';
  video?: boolean;
  created?: string;
  extra?: number;
  region?: string;
}

export function makeRow(o: RowSpec): DemandSignalRow {
  seq += 1;
  const id = fixtureId(seq);
  const vendor = o.vendor === undefined ? 'Agility Robotics' : o.vendor;
  return {
    id, signalType: o.type, formFactor: o.ff, formFactorBasis: 'catalog', robotId: null, robotName: o.robot ?? null, vendorCompanyId: null, vendorName: vendor,
    customerName: o.customer ?? null, industry: o.ind, task: 'other', region: o.region ?? 'us', units: o.units ?? null, unitsKind: o.unitsKind ?? null,
    eventDate: o.date, eventDateBasis: seq % 3 === 0 ? 'published' : 'stated', summaryKo: `${vendor ?? o.robot}의 사례 ${seq}번이 확인되었습니다.`,
    evidenceGrade: o.grade ?? 'B', sourceArticleId: null,
    sourceUrl: o.video === false ? `https://news.example.com/a/${seq}` : `https://www.youtube.com/watch?v=abcdefghi${String(seq % 10)}${String(seq % 7)}`,
    sourceTitle: `title ${seq}`, sourcePublishedAt: null,
    extraSources: Array.from({ length: o.extra ?? 0 }, (_, i) => ({ url: `https://news.example.com/x/${seq}/${i}`, title: 'x', publishedAt: null, articleId: null })),
    reviewState: 'auto_accepted', reviewReasons: [], reviewedBy: null, reviewedAt: null, origin: 'ai',
    dedupeKey: `k${seq}`, createdAt: new Date(o.created ?? '2026-06-01T00:00:00Z'), updatedAt: new Date('2026-06-01T00:00:00Z'),
  } as DemandSignalRow;
}

/** 여러 형태·산업·단계·분기·공급사에 걸친 사례 묶음 (오늘 2026-12-03) */
export function sampleRows(): DemandSignalRow[] {
  const rows: DemandSignalRow[] = [];
  const add = (o: RowSpec, n = 1) => { for (let i = 0; i < n; i++) rows.push(makeRow({ ...o, date: o.date })); };
  // 이족 휴머노이드 × 자동차: 최근 2개 분기에 증가 (실증 → 현장 배치 흐름 포함)
  add({ type: 'pilot', ff: 'biped_humanoid', ind: 'automotive', date: '2026-01-20', vendor: 'Figure AI', customer: 'BMW', grade: 'A' });
  add({ type: 'deployment', ff: 'biped_humanoid', ind: 'automotive', date: '2026-05-12', vendor: 'Figure AI', customer: 'BMW', grade: 'A' });
  add({ type: 'deployment', ff: 'biped_humanoid', ind: 'automotive', date: '2026-08-02', vendor: 'Apptronik', customer: 'Mercedes', grade: 'B' });
  add({ type: 'pilot', ff: 'biped_humanoid', ind: 'automotive', date: '2026-09-10', vendor: 'Tesla', customer: 'Tesla', grade: 'B' });
  add({ type: 'deployment', ff: 'biped_humanoid', ind: 'automotive', date: '2026-10-05', vendor: 'Apptronik', customer: 'Audi' });
  add({ type: 'order', ff: 'biped_humanoid', ind: 'automotive', date: '2026-11-11', vendor: 'Figure AI', customer: 'Hyundai', units: 120, unitsKind: 'ordered', grade: 'A', extra: 2 });
  // 이족 × 물류
  add({ type: 'pilot', ff: 'biped_humanoid', ind: 'logistics', date: '2026-02-03', vendor: 'Agility Robotics', customer: 'GXO' });
  add({ type: 'deployment', ff: 'biped_humanoid', ind: 'logistics', date: '2026-04-15', vendor: 'Agility Robotics', customer: 'GXO', units: 30, unitsKind: 'deployed' });
  add({ type: 'deployment', ff: 'biped_humanoid', ind: 'logistics', date: '2026-07-21', vendor: 'Agility Robotics', customer: 'Schaeffler', video: false });
  // 바퀴형 × 물류 (공급사 1곳, 현장 사용 적음 → 선점 가능)
  add({ type: 'pilot', ff: 'wheeled_humanoid', ind: 'logistics', date: '2026-08-14', vendor: 'Dexterity', customer: 'UPS' });
  add({ type: 'pilot', ff: 'wheeled_humanoid', ind: 'logistics', date: '2026-10-01', vendor: 'Dexterity', customer: 'FedEx' });
  add({ type: 'deployment', ff: 'wheeled_humanoid', ind: 'logistics', date: '2026-11-20', vendor: 'Dexterity', customer: 'DHL', created: '2026-11-25T00:00:00Z' });
  add({ type: 'pilot', ff: 'wheeled_humanoid', ind: 'retail', date: '2026-09-01', vendor: 'Diligent Robotics', customer: 'Walmart' });
  // 사족 × 에너지·시설
  add({ type: 'deployment', ff: 'quadruped', ind: 'energy_facility', date: '2026-06-18', vendor: 'Boston Dynamics', customer: 'Equinor', grade: 'A' });
  add({ type: 'pilot', ff: 'quadruped', ind: 'energy_facility', date: '2026-09-30', vendor: 'ANYbotics', customer: 'Shell' });
  add({ type: 'deployment', ff: 'quadruped', ind: 'energy_facility', date: '2026-11-02', vendor: 'ANYbotics', customer: 'BP', created: '2026-11-20T00:00:00Z' });
  // 모바일 매니퓰레이터 × 반도체
  add({ type: 'pilot', ff: 'mobile_manipulator', ind: 'semiconductor', date: '2026-07-07', vendor: 'Mobile Industrial', customer: 'SK hynix' });
  add({ type: 'deployment', ff: 'mobile_manipulator', ind: 'semiconductor', date: '2026-10-19', vendor: 'Mobile Industrial', customer: 'Samsung' });
  add({ type: 'deployment', ff: 'mobile_manipulator', ind: 'electronics', date: '2026-11-30', vendor: 'Neura', customer: 'Foxconn', created: '2026-12-01T00:00:00Z' });
  // 협동로봇·산업용·AMR·기타
  add({ type: 'deployment', ff: 'cobot_arm', ind: 'electronics', date: '2026-03-01', vendor: 'Universal Robots', customer: 'LG', units: 500, unitsKind: 'planned' });
  add({ type: 'announcement', ff: 'industrial_arm', ind: 'automotive', date: '2026-05-05', vendor: 'Fanuc', customer: 'Ford' });
  add({ type: 'production_rampup', ff: 'amr', ind: 'logistics', date: '2026-06-06', vendor: 'Locus', customer: null });
  add({ type: 'deployment', ff: 'other', ind: 'other', date: '2026-08-08', vendor: 'Unknown Co', robot: 'X1' });
  add({ type: 'pilot', ff: 'biped_humanoid', ind: 'other', date: '2026-12-01', vendor: 'figure ai', created: '2026-12-02T00:00:00Z' });
  // 중단·축소
  add({ type: 'discontinued', ff: 'biped_humanoid', ind: 'logistics', date: '2026-10-25', vendor: 'Agility Robotics', customer: 'Amazon' });
  // 기간 밖(오래된) 사례와 미래 날짜
  add({ type: 'pilot', ff: 'biped_humanoid', ind: 'automotive', date: '2024-02-02', vendor: 'Figure AI', customer: 'BMW' });
  add({ type: 'deployment', ff: 'biped_humanoid', ind: 'logistics', date: '2025-06-02', vendor: 'Agility Robotics', customer: 'GXO' });
  add({ type: 'pilot', ff: 'biped_humanoid', ind: 'logistics', date: '2026-12-07', vendor: 'Agility Robotics', customer: 'Future' });
  // 가장 이른 수집 시각을 30일 밖으로 (초기 수집 보정이 걸리지 않게)
  rows[0] = { ...rows[0]!, createdAt: new Date('2026-03-01T00:00:00Z') };
  return rows;
}
