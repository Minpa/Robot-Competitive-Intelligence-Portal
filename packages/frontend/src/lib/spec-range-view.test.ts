/**
 * 공개 사양 범위 화면 계산 — 문구, aria-label, 숫자 서식, 근거 자르기, 금칙어
 */
import { describe, expect, it } from 'vitest';
import sample from '@/test/fixtures/spec-range.sample.json';
import type { SpecRangeResponse } from '@/types/spec-range';
import {
  EVIDENCE_PAGE, SPEC_RANGE_TEXT, activeMetric, barAriaLabel, countText, evidenceButtonLabel, evidenceSubline, groupHeading, methodLinesOf, moreText, vendorText, visibleEvidence,
} from './spec-range-view';

const R = sample as unknown as SpecRangeResponse;
const BANNED = ['신호', '관측', '판정', '격차', '시그널', '추격'];

describe('number and unit text', () => {
  it('Korean units are attached, symbol units are spaced, percent and degree are attached', () => {
    expect(countText(26)).toBe('26종');
    expect(vendorText(7)).toBe('공급사 7곳');
    expect(moreText(4)).toBe('나머지 4종 더 보기');
    for (const m of R.actuator.metrics) for (const g of m.groups) if (g.status === 'ok') {
      expect(g.rangeText, g.rangeText).toMatch(/^[\d,.]+(~[\d,.]+)? (Nm|kg|Nm\/kg)$/);
      expect(g.medianText).toMatch(/^[\d,.]+ (Nm|kg|Nm\/kg)$/);
    }
    expect(R.hand.metric.groups.find((g) => g.status === 'ok')!.rangeText).toMatch(/^\d+~\d+개$/);
    for (const m of R.actuator.metrics) for (const g of m.groups) for (const e of g.evidence) expect(e.valueText).toMatch(/^[\d,.]+ (Nm|kg|Nm\/kg)$/);
  });
});

describe('aria-label has no repeated words', () => {
  it('hand type and grip force rows read each word once', () => {
    expect(barAriaLabel({ label: '핸드 자유도', groupBy: 'handType' }, { label: '다지형 핸드', rangeText: '11~25개', medianText: null })).toBe('다지형 핸드 자유도 11~25개');
    expect(barAriaLabel({ label: '파지력', groupBy: 'handType' }, { label: '파지력', rangeText: '80~200 N', medianText: '120 N' })).toBe('파지력 80~200 N, 중앙값 120 N');
  });
});

describe('aria-label of a bar', () => {
  it('names the group, the metric, the range and the median in text', () => {
    const peak = R.actuator.metrics[0]!;
    const g = peak.groups[0]!;
    expect(barAriaLabel(peak, g)).toBe(`${g.label} 피크 토크 ${g.rangeText}, 중앙값 ${g.medianText}`);
    const w = R.actuator.metrics.find((m) => m.id === 'weight')!;
    expect(barAriaLabel(w, w.groups[1]!)).toBe(`피크 토크 20~100 Nm 급 무게 ${w.groups[1]!.rangeText}, 중앙값 ${w.groups[1]!.medianText}`);
  });
  it('omits the median when there is none, and the button name starts with the visible count', () => {
    expect(barAriaLabel({ label: '피크 토크', groupBy: 'driveType' }, { label: '유성', rangeText: '공개 자료 부족', medianText: null })).toBe('유성 피크 토크 공개 자료 부족');
    expect(evidenceButtonLabel({ n: 26, label: '준직접 구동(QDD)' })).toBe('26종, 준직접 구동(QDD) 근거 제품 목록');
  });
});

describe('evidence trimming', () => {
  const list = Array.from({ length: 14 }, (_, i) => ({ componentId: `c${i}`, name: `n${i}`, vendor: null, value: 14 - i, valueText: '', confidence: 'A', sourceUrl: null, robots: [], detail: null, valueNote: null }));
  it('shows 10 first and the rest on demand', () => {
    expect(EVIDENCE_PAGE).toBe(10);
    expect(visibleEvidence(list, false)).toMatchObject({ rest: 4 });
    expect(visibleEvidence(list, false).shown).toHaveLength(10);
    expect(visibleEvidence(list, true)).toMatchObject({ rest: 0 });
    expect(visibleEvidence(list, true).shown).toHaveLength(14);
    expect(visibleEvidence(list.slice(0, 10), false).rest).toBe(0);
  });
  it('writes the robots and the extra detail on one line', () => {
    expect(evidenceSubline({ ...list[0]!, robots: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }], detail: null })).toBe('적용 로봇 Alpha, Beta');
    expect(evidenceSubline({ ...list[0]!, detail: '5지, 파지력 30 N' })).toBe('5지, 파지력 30 N');
    expect(evidenceSubline(list[0]!)).toBeNull();
  });
});

describe('metric selection', () => {
  it('actuator tab picks by id and falls back to the first metric; the hand tab always gives the hand metric', () => {
    expect(activeMetric(R, 'actuator', 'weight').id).toBe('weight');
    expect(activeMetric(R, 'actuator', 'nope').id).toBe('peak_torque');
    expect(activeMetric(R, 'hand', 'weight').id).toBe('hand_dof');
    expect(methodLinesOf(R, 'hand')).toBe(R.hand.methodLines);
    expect(groupHeading('driveType')).toBe('구동 방식');
  });
  it('has four actuator metric buttons and the hand tab label', () => {
    expect(R.actuator.metrics.map((m) => m.label)).toEqual(['피크 토크', '정격 토크', '무게', '토크 밀도']);
    expect(SPEC_RANGE_TEXT.tabHand).toBe('핸드(참고)');
  });
});

describe('wording', () => {
  const texts = (): string[] => {
    const out = [...Object.values(SPEC_RANGE_TEXT), ...Object.values(R.text), ...R.actuator.methodLines, ...R.hand.methodLines];
    for (const m of [...R.actuator.metrics, R.hand.metric]) {
      out.push(m.headline, m.label);
      for (const g of m.groups) out.push(g.label, g.basisText, g.rangeText);
    }
    out.push(R.hand.gripForce.basisText, R.hand.coverageText);
    return out;
  };
  it('has no banned word, question mark or request form in any text the section shows', () => {
    for (const t of texts()) {
      for (const w of BANNED) expect(t, t).not.toContain(w);
      expect(t, t).not.toMatch(/\?|주세요|하십시오|바랍니다|하세요/);
    }
  });
  it('titles are one declarative sentence without a period, all in the formal ending', () => {
    for (const m of [...R.actuator.metrics, R.hand.metric]) {
      expect(m.headline).not.toMatch(/[.?!]$/);
      expect(m.headline).toMatch(/(니다)$/);
    }
  });
});
