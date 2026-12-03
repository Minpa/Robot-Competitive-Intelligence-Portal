/**
 * 눈에 띄는 흐름 — 규칙으로 찾고 문장은 템플릿으로 만든다 (AI 가 쓰지 않는다). 순수 계산.
 *
 * 종류 (기준값은 DEMAND_RULES)
 *  - growth        : 폼팩터×산업에서 최근 2개 분기 건수가 기준 이상이고 그 앞 2개 분기보다 기준 비율 이상 늘었다
 *                    (앞 2개 분기가 0건이면 여기서 다루지 않고 new_cell 이 맡는다)
 *  - conversion    : 같은 공급사(또는 로봇)와 같은 고객 사이에서 실증이 먼저 있고 그 뒤 현장 배치나 구매 계약이 기간 안에 있다
 *  - new_cell      : 폼팩터×산업의 첫 사례(전체 이력 기준)가 최근 기준 일수 안이고 건수가 기준 이상이다
 *  - scale         : 최근 기준 일수 안의 배치·계약 중 공개 대수가 기준 이상이다
 *  - concentration : 폼팩터 사례가 기준 건수 이상이고 한 산업이 기준 비중 이상이다
 *  - slowdown      : 최근 180일 안의 중단·축소 사례
 *
 * growth·new_cell·concentration 은 폼팩터나 산업이 "기타"인 묶음을 다루지 않는다 (묶음의 뜻이 없어 읽을 것이 없다).
 * 정렬: conversion, scale, growth, new_cell, concentration, slowdown 순. 같은 종류 안에서는 건수(또는 대수) 큰 순. 최대 12개.
 */

import {
  DEMAND_RULES,
  FORM_FACTORS,
  FORM_FACTOR_IDS,
  INDUSTRIES,
  INDUSTRY_IDS,
  UNITS_KIND_LABEL_KO,
  type FormFactorId,
  type IndustryId,
} from '../types/demand-taxonomy.js';
import type { DemandFinding, DemandFindingKind, DemandMonths } from '../types/demand-signals.js';
import { inPeriod, resolvePeriod, type AggSignal, type DemandPeriod } from './demand-aggregate.js';
import { addDaysYmd, clipName, formatCount, formatPercent, normName, quarterOfYmd, withParticle } from './demand-shared.js';

export const MAX_FINDINGS = 12;
export const MAX_EVIDENCE = 5;
/** 중단·축소 사례를 보는 기간(일) */
export const SLOWDOWN_DAYS = 180;

const KIND_ORDER: readonly DemandFindingKind[] = ['conversion', 'scale', 'growth', 'new_cell', 'concentration', 'slowdown'];

interface Scored {
  finding: DemandFinding;
  weight: number;
}

const pct = (r: number) => Math.round(r * 100);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** 최신순 → id 순 */
const newestFirst = (a: AggSignal, b: AggSignal) => cmp(b.eventDate, a.eventDate) || cmp(a.id, b.id);
const evidence = (signals: readonly AggSignal[]) => [...signals].sort(newestFirst).slice(0, MAX_EVIDENCE).map((s) => s.id);
const ffLabel = (id: FormFactorId) => FORM_FACTORS[id].labelKo;
const indLabel = (id: IndustryId) => INDUSTRIES[id].labelKo;
const subjectName = (s: AggSignal) => clipName(s.vendorName ?? s.robotName ?? '로봇');

function cellsOf(signals: readonly AggSignal[]): Map<string, AggSignal[]> {
  const cells = new Map<string, AggSignal[]>();
  for (const s of signals) {
    if (s.formFactor === 'other' || s.industry === 'other') continue;
    const key = `${s.formFactor}|${s.industry}`;
    const arr = cells.get(key);
    if (arr) arr.push(s);
    else cells.set(key, [s]);
  }
  return cells;
}

const splitCell = (key: string) => key.split('|') as [FormFactorId, IndustryId];

// ── growth ────────────────────────────────────────────────────────

export function findGrowth(all: readonly AggSignal[], period: DemandPeriod): Scored[] {
  const out: Scored[] = [];
  for (const [key, signals] of cellsOf(all)) {
    const upToNow = signals.filter((s) => s.eventDate <= period.periodEnd);
    const recent = upToNow.filter((s) => period.recentQuarters.includes(quarterOfYmd(s.eventDate)));
    const previous = upToNow.filter((s) => period.previousQuarters.includes(quarterOfYmd(s.eventDate)));
    if (recent.length < DEMAND_RULES.findingGrowthMinRecent || previous.length === 0) continue;
    if ((recent.length - previous.length) / previous.length + 1e-9 < DEMAND_RULES.findingGrowthRatio) continue;
    const [formFactor, industry] = splitCell(key);
    out.push({
      weight: recent.length,
      finding: {
        id: `growth:${formFactor}:${industry}`,
        kind: 'growth',
        formFactor,
        industry,
        headlineKo: `${indLabel(industry)}에서 ${ffLabel(formFactor)} 사례가 늘고 있습니다.`,
        explainKo: `최근 2개 분기에 ${recent.length}건으로, 그 앞 2개 분기의 ${previous.length}건보다 많습니다. 최근 2개 분기에 ${DEMAND_RULES.findingGrowthMinRecent}건 이상이고 ${pct(DEMAND_RULES.findingGrowthRatio)}% 이상 늘어난 조합을 골랐습니다.`,
        evidenceSignalIds: evidence(recent),
      },
    });
  }
  return out;
}

// ── conversion ────────────────────────────────────────────────────

export function findConversions(all: readonly AggSignal[], period: DemandPeriod): Scored[] {
  const pairs = new Map<string, AggSignal[]>();
  for (const s of all) {
    const subject = normName(s.vendorName) || normName(s.robotName);
    const customer = normName(s.customerName);
    if (!subject || !customer || customer === normName(s.vendorName) || s.eventDate > period.periodEnd) continue;
    const key = `${subject}|${customer}`;
    const arr = pairs.get(key);
    if (arr) arr.push(s);
    else pairs.set(key, [s]);
  }
  const out: Scored[] = [];
  for (const [key, signals] of pairs) {
    const pilots = signals.filter((s) => s.signalType === 'pilot').sort((a, b) => cmp(a.eventDate, b.eventDate) || cmp(a.id, b.id));
    const firstPilot = pilots[0];
    if (!firstPilot) continue;
    const later = signals
      .filter((s) => (s.signalType === 'deployment' || s.signalType === 'order') && s.eventDate > firstPilot.eventDate && inPeriod(s, period))
      .sort((a, b) => cmp(a.eventDate, b.eventDate) || cmp(a.id, b.id))[0];
    if (!later) continue;
    const next = later.signalType === 'order' ? '구매 계약' : '현장 배치';
    const vendor = subjectName(later);
    const customer = clipName(later.customerName ?? '');
    out.push({
      weight: signals.length,
      finding: {
        id: `conversion:${key}`,
        kind: 'conversion',
        formFactor: later.formFactor,
        industry: later.industry === 'other' ? null : later.industry,
        headlineKo: `${withParticle(vendor, '과/와')} ${customer}의 실증이 ${withParticle(next, '으로/로')} 이어졌습니다.`,
        explainKo: `실증은 ${firstPilot.eventDate} 자료에서, ${withParticle(next, '은/는')} ${later.eventDate} 자료에서 확인했습니다. 같은 공급사와 같은 고객 사이에서 실증 뒤에 배치나 계약이 나온 경우를 골랐습니다.`,
        evidenceSignalIds: [firstPilot.id, later.id],
      },
    });
  }
  return out;
}

// ── new_cell ──────────────────────────────────────────────────────

export function findNewCells(all: readonly AggSignal[], period: DemandPeriod): Scored[] {
  const since = addDaysYmd(period.periodEnd, -DEMAND_RULES.findingNewCellDays);
  const out: Scored[] = [];
  for (const [key, signals] of cellsOf(all)) {
    const upToNow = signals.filter((s) => s.eventDate <= period.periodEnd);
    if (upToNow.length < DEMAND_RULES.findingNewCellMin) continue;
    const first = upToNow.reduce((min, s) => (s.eventDate < min ? s.eventDate : min), upToNow[0]!.eventDate);
    if (first < since) continue;
    const [formFactor, industry] = splitCell(key);
    out.push({
      weight: upToNow.length,
      finding: {
        id: `new_cell:${formFactor}:${industry}`,
        kind: 'new_cell',
        formFactor,
        industry,
        headlineKo: `${withParticle(ffLabel(formFactor), '이/가')} ${indLabel(industry)} 분야에 처음 나타났습니다.`,
        explainKo: `이 조합의 첫 사례는 ${first} 자료이고, 그 뒤 지금까지 ${upToNow.length}건이 모였습니다. 최근 ${DEMAND_RULES.findingNewCellDays}일 안에 처음 나타나 ${DEMAND_RULES.findingNewCellMin}건 이상 모인 조합을 골랐습니다.`,
        evidenceSignalIds: evidence(upToNow),
      },
    });
  }
  return out;
}

// ── scale ─────────────────────────────────────────────────────────

export function findScale(all: readonly AggSignal[], period: DemandPeriod): Scored[] {
  const since = addDaysYmd(period.periodEnd, -DEMAND_RULES.findingScaleDays);
  const out: Scored[] = [];
  for (const s of all) {
    if (s.signalType !== 'order' && s.signalType !== 'deployment') continue;
    if (s.eventDate < since || s.eventDate > period.periodEnd) continue;
    if (typeof s.units !== 'number' || s.units < DEMAND_RULES.findingScaleUnits || !s.unitsKind) continue;
    const what = s.signalType === 'order' ? '구매 계약' : '현장 배치';
    out.push({
      weight: s.units,
      finding: {
        id: `scale:${s.id}`,
        kind: 'scale',
        formFactor: s.formFactor,
        industry: s.industry === 'other' ? null : s.industry,
        headlineKo: `${withParticle(subjectName(s), '이/가')} ${formatCount(s.units)}대 규모의 ${withParticle(what, '을/를')} 공개했습니다.`,
        explainKo: `${s.eventDate} 자료에 공개된 ${withParticle(UNITS_KIND_LABEL_KO[s.unitsKind], '이/가')} ${formatCount(s.units)}대입니다. 최근 ${DEMAND_RULES.findingScaleDays}일 안의 배치나 계약 가운데 ${formatCount(DEMAND_RULES.findingScaleUnits)}대 이상인 것을 골랐습니다.`,
        evidenceSignalIds: [s.id],
      },
    });
  }
  return out;
}

// ── concentration ─────────────────────────────────────────────────

export function findConcentration(all: readonly AggSignal[], period: DemandPeriod): Scored[] {
  const out: Scored[] = [];
  for (const formFactor of FORM_FACTOR_IDS) {
    if (formFactor === 'other') continue;
    const mine = all.filter((s) => s.formFactor === formFactor && inPeriod(s, period));
    if (mine.length < DEMAND_RULES.findingConcentrationMinSignals) continue;
    const counts = new Map<IndustryId, number>();
    for (const s of mine) if (s.industry !== 'other') counts.set(s.industry, (counts.get(s.industry) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || INDUSTRY_IDS.indexOf(a[0]) - INDUSTRY_IDS.indexOf(b[0]))[0];
    if (!top) continue;
    const [industry, n] = top;
    const share = n / mine.length;
    if (share + 1e-9 < DEMAND_RULES.findingConcentrationShare) continue;
    out.push({
      weight: mine.length,
      finding: {
        id: `concentration:${formFactor}`,
        kind: 'concentration',
        formFactor,
        industry,
        headlineKo: `${ffLabel(formFactor)} 사례가 ${indLabel(industry)} 분야에 몰려 있습니다.`,
        explainKo: `최근 ${period.months}개월 사례 ${mine.length}건 중 ${n}건(${formatPercent(n, mine.length)})이 ${indLabel(industry)} 분야입니다. 사례가 ${DEMAND_RULES.findingConcentrationMinSignals}건 이상이고 한 산업이 ${pct(DEMAND_RULES.findingConcentrationShare)}% 이상인 경우를 골랐습니다.`,
        evidenceSignalIds: evidence(mine.filter((s) => s.industry === industry)),
      },
    });
  }
  return out;
}

// ── slowdown ──────────────────────────────────────────────────────

export function findSlowdowns(all: readonly AggSignal[], period: DemandPeriod): Scored[] {
  const since = addDaysYmd(period.periodEnd, -SLOWDOWN_DAYS);
  const out: Scored[] = [];
  for (const s of all) {
    if (s.signalType !== 'discontinued' || s.eventDate < since || s.eventDate > period.periodEnd) continue;
    const customer = s.customerName && normName(s.customerName) !== normName(s.vendorName) ? `${clipName(s.customerName)}에서 진행하던 ` : '';
    out.push({
      // 같은 종류 안에서 최신 사례가 먼저 오도록 날짜를 가중치로 쓴다
      weight: Number(s.eventDate.replace(/-/g, '')) || 0,
      finding: {
        id: `slowdown:${s.id}`,
        kind: 'slowdown',
        formFactor: s.formFactor,
        industry: s.industry === 'other' ? null : s.industry,
        headlineKo: `${customer}${subjectName(s)}의 실증 또는 운영이 중단되거나 축소되었습니다.`,
        explainKo: `${s.eventDate} 자료에서 확인했습니다. 최근 ${SLOWDOWN_DAYS}일 안에 중단되거나 축소된 사례를 모았습니다.`,
        evidenceSignalIds: [s.id],
      },
    });
  }
  return out;
}

// ── 종합 ──────────────────────────────────────────────────────────

/** 공개 대상 사례 전체 → 눈에 띄는 흐름 (최대 12개) */
export function buildFindings(all: readonly AggSignal[], opts: { months: DemandMonths; now: Date }): DemandFinding[] {
  const period = resolvePeriod(opts.months, opts.now);
  const scored: Scored[] = [
    ...findConversions(all, period),
    ...findScale(all, period),
    ...findGrowth(all, period),
    ...findNewCells(all, period),
    ...findConcentration(all, period),
    ...findSlowdowns(all, period),
  ];
  return scored
    .sort(
      (a, b) =>
        KIND_ORDER.indexOf(a.finding.kind) - KIND_ORDER.indexOf(b.finding.kind) || b.weight - a.weight || cmp(a.finding.id, b.finding.id),
    )
    .slice(0, MAX_FINDINGS)
    .map((s) => s.finding);
}
