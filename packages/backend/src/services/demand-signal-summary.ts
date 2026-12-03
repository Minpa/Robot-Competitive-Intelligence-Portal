/**
 * 수요 사례 요약 문장 — 규칙으로 조립한다 (AI 가 쓴 문장이 아니다). 순수 함수.
 *
 * 규칙
 *  - 합니다체 평서문. 질문·요청 없음. 분석 도구 말투(금칙어) 없음.
 *  - 산업·작업이 other 면 그 부분을 뺀다. 고객이 없으면 고객 언급 자체를 뺀다.
 *  - 고객이 공급사와 같은 회사면 "자사 현장"으로 쓴다.
 *  - 대수는 공개된 경우에만 쓰고, 무엇을 센 숫자인지(계약·배치·계획·연간 생산 능력) 함께 적는다.
 *  - 조사는 korean-josa 규칙(영어 받침 보정 포함)으로 고른다.
 */

import {
  INDUSTRIES,
  TASKS,
  UNITS_KIND_LABEL_KO,
  type IndustryId,
  type SignalTypeId,
  type TaskId,
  type UnitsKindId,
} from '../types/demand-taxonomy.js';
import { clipName, formatCount, normName, withParticle } from './demand-shared.js';

export interface SummaryInput {
  signalType: SignalTypeId;
  vendorName: string | null;
  robotName: string | null;
  customerName: string | null;
  industry: IndustryId;
  task: TaskId;
  units: number | null;
  unitsKind: UnitsKindId | null;
}

export const SUMMARY_MAX_CHARS = 300;

interface Parts {
  vendor: string | null;
  robot: string | null;
  /** 공급사와 다른 고객 */
  customer: string | null;
  self: boolean;
  industry: string | null;
  task: string | null;
  units: number | null;
  unitsKind: UnitsKindId | null;
}

const clean = (v: string | null, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t ? clipName(t, max) : null;
};

function toParts(s: SummaryInput, nameMax: number): Parts {
  const vendor = clean(s.vendorName, nameMax);
  const robot = clean(s.robotName, nameMax);
  const rawCustomer = clean(s.customerName, nameMax);
  const self = rawCustomer !== null && vendor !== null && normName(s.customerName) === normName(s.vendorName);
  const units = typeof s.units === 'number' && Number.isInteger(s.units) && s.units > 0 && s.unitsKind ? s.units : null;
  return {
    vendor,
    robot,
    customer: self ? null : rawCustomer,
    self,
    industry: s.industry === 'other' ? null : INDUSTRIES[s.industry].labelKo,
    task: s.task === 'other' ? null : TASKS[s.task].labelKo,
    units,
    unitsKind: units === null ? null : s.unitsKind,
  };
}

/** "Agility Robotics의 Digit" / "Agility Robotics" / "Digit" */
function subjectOf(p: Parts): string {
  if (p.vendor && p.robot) return `${p.vendor}의 ${p.robot}`;
  return p.vendor ?? p.robot ?? '로봇';
}

const join = (...chunks: Array<string | null | false | undefined>) => chunks.filter(Boolean).join(' ');

/** 대수를 문장 끝에 따로 적는 문장: "자료에 공개된 배치된 대수는 100대입니다." */
function unitsSentence(p: Parts): string | null {
  if (p.units === null || p.unitsKind === null) return null;
  return `자료에 공개된 ${withParticle(UNITS_KIND_LABEL_KO[p.unitsKind], '은/는')} ${formatCount(p.units)}대입니다.`;
}

function deployment(p: Parts): string {
  const where = p.self
    ? join('자사', p.industry, '현장에')
    : p.customer
      ? join(`${p.customer}의`, p.industry, '현장에')
      : join(p.industry, '현장에');
  const use = p.task ? `${p.task} 작업에 쓰이고 있습니다.` : '쓰이고 있습니다.';
  return join(withParticle(subjectOf(p), '이/가'), where, '배치되어', use);
}

function pilot(p: Parts): string {
  const who = withParticle(subjectOf(p), '이/가');
  const partner = p.self ? '자사 현장에서' : p.customer ? withParticle(p.customer, '과/와') : null;
  const what =
    p.industry && p.task ? `${p.industry} 분야에서 ${p.task} 작업 실증을`
    : p.industry ? `${p.industry} 분야 실증을`
    : p.task ? `${p.task} 작업 실증을`
    : partner ? '실증을' : '현장 실증을';
  return join(who, partner, what, '진행했습니다.');
}

function order(p: Parts): string {
  const inlineUnits = p.units !== null && p.unitsKind === 'ordered' ? `${formatCount(p.units)}대 규모의` : null;
  const field = p.industry ? `${p.industry} 분야에서` : null;
  if (p.vendor) {
    const partner = p.self ? null : p.customer ? withParticle(p.customer, '과/와') : null;
    return join(withParticle(p.vendor, '이/가'), partner, field, p.robot, inlineUnits, '구매 계약을 맺었습니다.');
  }
  if (p.customer) return join(withParticle(p.customer, '이/가'), field, p.robot, inlineUnits, '구매 계약을 맺었습니다.');
  return join(field, p.robot ?? '로봇', inlineUnits, '구매 계약이 공개되었습니다.');
}

function announcement(p: Parts): string {
  const scope = join(p.industry ? `${p.industry} 분야` : null, p.task ? `${p.task} 작업` : null);
  const partner = p.self ? '자사 현장' : p.customer ? withParticle(p.customer, '과/와') : null;
  if (p.vendor) {
    return join(withParticle(p.vendor, '이/가'), partner, scope || null, p.robot, '도입 계획을 발표했습니다.');
  }
  return join(`${p.robot ?? '로봇'}의`, p.customer ? `${p.customer}` : null, scope || null, '도입 계획이 발표되었습니다.');
}

function productionRampup(p: Parts): string {
  if (p.vendor) return join(withParticle(p.vendor, '이/가'), p.robot, '양산 또는 증설 계획을 밝혔습니다.');
  return join(`${p.robot ?? '로봇'}의`, '양산 또는 증설 계획이 공개되었습니다.');
}

function discontinued(p: Parts): string {
  const where = p.self ? '자사 현장에서 진행하던' : p.customer ? `${p.customer}에서 진행하던` : null;
  return join(where, `${subjectOf(p)}의`, p.industry ? `${p.industry} 분야` : null, '실증 또는 운영이 중단되거나 축소되었습니다.');
}

function compose(s: SummaryInput, nameMax: number): string {
  const p = toParts(s, nameMax);
  let main: string;
  switch (s.signalType) {
    case 'deployment': main = deployment(p); break;
    case 'pilot': main = pilot(p); break;
    case 'order': main = order(p); break;
    case 'announcement': main = announcement(p); break;
    case 'production_rampup': main = productionRampup(p); break;
    default: main = discontinued(p);
  }
  const inlined = s.signalType === 'order' && p.unitsKind === 'ordered';
  const tail = inlined ? null : unitsSentence(p);
  return tail ? `${main} ${tail}` : main;
}

/** 수요 사례 한 건의 요약 문장 (최대 300자) */
export function buildSummaryKo(s: SummaryInput): string {
  for (const nameMax of [40, 24, 12]) {
    const text = compose(s, nameMax);
    if (Array.from(text).length <= SUMMARY_MAX_CHARS) return text;
  }
  return compose({ ...s, units: null, unitsKind: null }, 12);
}
