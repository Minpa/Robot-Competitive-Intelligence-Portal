import { describe, expect, it } from 'vitest';
import {
  barPercent,
  calcLineText,
  clampChartWidth,
  heatStyle,
  maxCount,
  niceAxisTop,
  quarterChartLayout,
  joinUnit,
  rangeBarAriaLabel,
  rangeBarLayout,
  slopeChartLayout,
  estimateTextWidth,
  slopeTouchBoxes,
  spreadLabels,
  splitSlopeName,
  type SlopeInputRow,
  requirementText,
  splitFlex,
  stanceText,
  weightDots,
} from './demand-report-view';
import { buildSignalQueryParams } from './demand-view';
import type { DemandFilter, DemandReport } from '@/types/demand-report';
import sample from '@/test/fixtures/demand-report.sample.json';

const report = sample as unknown as DemandReport;

describe('bars and dots', () => {
  it('scales bars to the longest one and keeps 1 case visible', () => {
    expect(barPercent(16, 16)).toBe(66);
    expect(barPercent(8, 16)).toBe(33);
    expect(barPercent(1, 1000)).toBe(1.5);
    expect(barPercent(0, 16)).toBe(0);
    expect(barPercent(5, 0)).toBe(0);
    expect(maxCount([3, 9, 1])).toBe(9);
    expect(splitFlex(0, 2)).toEqual([0.02, 2]);
  });
  it('lights as many dots as the level', () => {
    expect(weightDots(1)).toEqual([true, false, false]);
    expect(weightDots(2)).toEqual([true, true, false]);
    expect(weightDots(3)).toEqual([true, true, true]);
  });
  it('uses only the two stance labels', () => {
    expect(stanceText('respond')).toBe('경쟁사 대응');
    expect(stanceText('lead')).toBe('선점 가능');
  });
});

describe('heat levels', () => {
  it('gets darker with the level and switches to white text from level 4', () => {
    const l = [1, 2, 3, 4, 5].map((n) => heatStyle(n));
    expect(new Set(l.map((x) => x.background)).size).toBe(5);
    expect(l.slice(0, 3).every((x) => x.color === '#1F2328')).toBe(true);
    expect(l.slice(3).every((x) => x.color === '#FFFFFF')).toBe(true);
    expect(heatStyle(99)).toEqual(heatStyle(5));
    expect(heatStyle(0)).toEqual(heatStyle(1));
  });
  it('sample cell levels follow ceil(count / max * 5)', () => {
    const sec = report.sections.industry;
    const max = Math.max(...sec.rows.flatMap((r) => r.cells.map((c) => c?.jump.count ?? 0)));
    for (const r of sec.rows) for (const c of r.cells) if (c) expect(c.level).toBe(Math.max(1, Math.ceil((c.jump.count / max) * 5)));
  });
});

describe('quarter chart layout', () => {
  it('rounds the axis top up to a multiple of 4 and keeps 5 integer ticks', () => {
    expect(niceAxisTop(9)).toBe(12);
    expect(niceAxisTop(0)).toBe(4);
    expect(niceAxisTop(12)).toBe(12);
    const lay = quarterChartLayout(report.sections.quarter.bars, 640);
    expect(lay.ticks.map((t) => t.value)).toEqual([0, 3, 6, 9, 12]);
  });
  it('lays out every quarter, with the current one faded and field above pilot with a 2px gap', () => {
    const bars = report.sections.quarter.bars;
    const lay = quarterChartLayout(bars, 640);
    expect(lay.bars).toHaveLength(bars.length);
    expect(lay.bars.filter((b) => b.isCurrent).map((b) => b.opacity)).toEqual([0.5]);
    expect(lay.bars.filter((b) => !b.isCurrent).every((b) => b.opacity === 1)).toBe(true);
    for (const b of lay.bars) {
      expect(b.total).toBe(b.pilot + b.field);
      if (b.field > 0) {
        expect(b.yTop).toBeLessThan(b.yPilot);
        expect(b.fieldPath.startsWith(`M${b.x0},${b.yPilot - 2}`)).toBe(true);
      } else expect(b.fieldPath).toBe('');
      expect(b.pilotRounded).toBe(b.field === 0);
    }
  });
  it('clamps the width', () => {
    expect(clampChartWidth(100)).toBe(280);
    expect(clampChartWidth(2000)).toBe(640);
    expect(clampChartWidth(0)).toBe(640);
    expect(clampChartWidth(343.6)).toBe(343);
  });
  it('sample bar totals match their jump counts', () => {
    for (const b of report.sections.quarter.bars) expect(b.pilot.count + b.field.count).toBe(b.total.count);
  });
});

describe('range bar', () => {
  it('puts both the competitor band and the requirement inside the axis', () => {
    const g = rangeBarLayout(240, 180, 300);
    expect(g.bandLeft).toBeGreaterThan(0);
    expect(g.bandLeft + g.bandWidth).toBeLessThan(100);
    expect(g.markerLeft).toBeGreaterThan(g.bandLeft);
    expect(g.markerLeft).toBeLessThan(g.bandLeft + g.bandWidth);
    const out = rangeBarLayout(2.6, 2.7, 3.8);
    expect(out.markerLeft).toBeLessThan(out.bandLeft);
    expect(out.markerLeft).toBeGreaterThan(0);
    expect(Number.isFinite(rangeBarLayout(5, 5, 5).markerLeft)).toBe(true);
  });
  it('describes the bar for screen readers', () => {
    expect(rangeBarAriaLabel({ unit: 'Nm', value: 240, lo: 180, hi: 300 })).toBe('경쟁 제품 180~300 Nm, 요구 수준 240 Nm');
    expect(rangeBarAriaLabel({ unit: '시간', value: 8, lo: 2, hi: 6 })).toBe('경쟁 제품 2~6시간, 요구 수준 8시간');
    expect(rangeBarAriaLabel({ unit: '시간', value: 8, lo: 10, hi: 10 })).toBe('경쟁 제품 10시간, 요구 수준 8시간');
    expect(joinUnit('3', '%')).toBe('3%');
    expect(joinUnit('0.5', '°')).toBe('0.5°');
    expect(joinUnit('130', 'Nm')).toBe('130 Nm');
  });
  it('shows the requirement with its unit once', () => {
    expect(requirementText({ valueText: '125', unit: 'Nm' })).toBe('125 Nm');
    expect(requirementText({ valueText: '125 Nm', unit: 'Nm' })).toBe('125 Nm');
    expect(requirementText({ valueText: '8', unit: '' })).toBe('8');
  });
  it('writes calculation lines as "label = formula"', () => {
    expect(calcLineText('= (a) ≈ 64 Nm', '정적 토크')).toBe('= (a) ≈ 64 Nm');
    expect(calcLineText('≈ 정적 토크 65 Nm', '정격 토크')).toBe('≈ 정적 토크 65 Nm');
    expect(calcLineText('(a) ≈ 64 Nm', '정적 토크')).toBe('= (a) ≈ 64 Nm');
    expect(calcLineText('정적 토크 = (a)', '정적 토크')).toBe('= (a)');
  });
  it('sample verdicts follow the rule for min and max items', () => {
    for (const s of report.sections.requirement!.sheets)
      for (const it of s.items) {
        const c = it.competitor;
        if (c.status !== 'ok' || c.lo === null || c.hi === null) {
          expect(it.verdict.id).toBe('unknown');
          continue;
        }
        const harder = it.dir === 'min' ? it.value > c.hi : it.value < c.lo;
        expect(it.verdict.id === 'harder').toBe(harder);
        expect(c.n).toBeGreaterThanOrEqual(3);
      }
  });
});

describe('every jump in the sample converts to its own list query', () => {
  const all: { count: number; label: string; filter: DemandFilter }[] = [];
  const walk = (o: unknown) => {
    if (o && typeof o === 'object') {
      const j = o as { count?: number; filter?: DemandFilter };
      if (typeof j.count === 'number' && j.filter) all.push(j as never);
      for (const v of Object.values(o)) walk(v);
    }
  };
  walk(report);
  it('covers all the filter kinds the report uses', () => {
    const kinds = new Set(all.flatMap((j) => Object.keys(j.filter)));
    for (const k of ['formFactor', 'industry', 'signalType', 'quarter', 'vendor', 'isNew', 'unitsDisclosed', 'ids']) expect(kinds.has(k), k).toBe(true);
    expect(all.length).toBeGreaterThan(60);
  });
  it('sends the report months with the filter, and all months for ids', () => {
    for (const j of all) {
      const q = buildSignalQueryParams({ filter: j.filter, months: report.months, page: 1, limit: 6 });
      expect(q.months).toBe(j.filter.ids ? 'all' : String(report.months));
      expect(q.limit).toBe('6');
    }
  });
});

// ── 슬로프 차트 ───────────────────────────────────────────────────

describe('slopeChartLayout', () => {
  const IDS = ['biped_humanoid', 'wheeled_humanoid', 'mobile_manipulator', 'quadruped', 'cobot_arm', 'industrial_arm', 'amr'] as const;
  const mk = (vals: [number, number][], names?: string[]): SlopeInputRow[] =>
    vals.map(([p, r], i) => ({ formFactor: IDS[i]!, label: names?.[i] ?? `형태${i}`, previous: p, recent: r, direction: r > p ? 'rising' : r < p ? 'falling' : 'steady', emphasis: false, changeText: r > p ? '▲ +100%' : r < p ? '▼ −50%' : '비슷 0%' }));
  const gapsOk = (ys: number[], hs: number[], min: number, max: number) => {
    const order = ys.map((y, i) => i).sort((a, b) => ys[a]! - ys[b]!);
    for (let k = 1; k < order.length; k++) {
      const a = order[k - 1]!;
      const b = order[k]!;
      expect(ys[b]! - ys[a]! - (hs[a]! + hs[b]!) / 2).toBeGreaterThanOrEqual(2 - 1e-9);
    }
    for (const i of order) {
      expect(ys[i]! - hs[i]! / 2).toBeGreaterThanOrEqual(min - 1e-9);
      expect(ys[i]! + hs[i]! / 2).toBeLessThanOrEqual(max + 1e-9);
    }
  };
  const cases: Record<string, [number, number][]> = {
    seven: [[8, 12], [6, 6], [20, 4], [3, 9], [0, 7], [14, 14], [1, 2]],
    same: [[5, 5], [5, 5], [5, 5], [5, 5], [5, 5], [5, 5], [5, 5]],
    zeros: [[0, 0], [0, 0], [0, 6], [6, 0]],
    close: [[10, 11], [10, 12], [11, 11], [12, 10], [11, 10], [10, 10], [12, 12]],
    one: [[3, 9]],
  };
  for (const W of [280, 358, 460, 520, 640, 880, 1200]) {
    for (const [name, vals] of Object.entries(cases)) {
      it(`${name} stays apart and inside the area at W=${W}`, () => {
        const L = slopeChartLayout(mk(vals), W, '26년 1~2분기', '26년 3~4분기');
        expect(L.width).toBe(Math.min(W, 880));
        expect(L.rightX).toBe(L.width - L.labelW - 8);
        expect(L.rightX).toBeGreaterThan(L.leftX + 80);
        expect(L.height).toBeGreaterThanOrEqual(L.oneLine ? 260 : 220);
        gapsOk(L.rows.map((r) => r.yRecentLabel), L.rows.map((r) => r.blockH), L.plotTop, L.plotBottom);
        gapsOk(L.rows.map((r) => r.yPrevLabel), L.rows.map(() => L.leftBoxH), L.plotTop, L.plotBottom);
        for (const r of L.rows) {
          expect(r.yPrevPoint).toBeGreaterThanOrEqual(L.plotTop - 1e-9);
          expect(r.yPrevPoint).toBeLessThanOrEqual(L.plotBottom + 1e-9);
        }
      });
    }
  }
  it('keeps the value order of the points and of the labels', () => {
    const L = slopeChartLayout(mk(cases.seven!), 358, '26년 1~2분기', '26년 3~4분기');
    const byRecent = [...L.rows].sort((a, b) => a.yRecentPoint - b.yRecentPoint);
    for (let k = 1; k < byRecent.length; k++) expect(byRecent[k]!.yRecentLabel).toBeGreaterThanOrEqual(byRecent[k - 1]!.yRecentLabel);
  });
  it('ties put the larger recent value higher, then taxonomy order', () => {
    const L = slopeChartLayout(mk([[5, 5], [5, 5], [5, 7]]), 640, '26년 1~2분기', '26년 3~4분기');
    expect(L.rows[2]!.yPrevLabel).toBeLessThan(L.rows[0]!.yPrevLabel);
    expect(L.rows[0]!.yPrevLabel).toBeLessThan(L.rows[1]!.yPrevLabel);
  });
  it('uses one line labels when the widest label fits and still leaves a long line, two line blocks otherwise', () => {
    const names = ['이족 휴머노이드', '모바일 매니퓰레이터', '자율이동로봇'];
    const wide = slopeChartLayout(mk([[8, 14], [10, 6], [0, 7]], names), 880, '26년 1~2분기', '26년 3~4분기');
    expect(wide.oneLine).toBe(true);
    expect(wide.width).toBe(880);
    expect(wide.rightX - wide.leftX).toBeGreaterThanOrEqual(200);
    expect(wide.labelW).toBeGreaterThanOrEqual(estimateTextWidth('모바일 매니퓰레이터 6건 ▼ −50%'));
    for (const r of wide.rows) {
      expect(r.nameLines).toHaveLength(1);
      expect(r.blockH).toBe(24);
    }
    const phone = slopeChartLayout(mk([[8, 14], [10, 6], [0, 7]], names), 358, '26년 1~2분기', '26년 3~4분기');
    expect(phone.oneLine).toBe(false);
    expect(phone.rows[0]!.blockH).toBeGreaterThan(30);
    // 한 줄 라벨이 들어갈 폭이 모자라면(긴 이름) 두 줄 블록으로 되돌아간다
    expect(slopeChartLayout(mk([[8, 14]], ['아주 길고 긴 형태 이름 아주 길고 긴 형태 이름 아주 길고 긴 형태 이름']), 640, '26년 1~2분기', '26년 3~4분기').oneLine).toBe(false);
    // 그림 폭 상한
    expect(slopeChartLayout(mk([[1, 2]]), 1400, '26년 1~2분기', '26년 3~4분기').width).toBe(880);
    expect(slopeChartLayout([], 880, '26년 1~2분기', '26년 3~4분기').oneLine).toBe(false);
  });
  it('two line mode keeps the label text away from the points and leaves room for a line marker; the header shows the day count', () => {
    const phone = slopeChartLayout(mk([[8, 14], [10, 6]]), 358, '26년 1~2분기', '26년 3~4분기', 76);
    expect(phone.oneLine).toBe(false);
    expect(phone.labelOffset).toBe(16);
    expect(phone.headerRight[phone.headerRight.length - 1]).toBe('진행 중 · 76일째');
    expect(phone.rightX - phone.leftX).toBeGreaterThanOrEqual(120);
    const wide = slopeChartLayout(mk([[8, 14]], ['이족 휴머노이드']), 880, '26년 1~2분기', '26년 3~4분기', 76);
    expect(wide.oneLine).toBe(true);
    expect(wide.labelOffset).toBe(0);
    expect(slopeChartLayout(mk([[8, 14]]), 358, '26년 1~2분기', '26년 3~4분기').headerRight.slice(-1)).toEqual(['진행 중']);
  });
  it('touch boxes of the number buttons are 24px tall and never overlap each other (consecutive, all equal, varied, one line and two lines)', () => {
    const sets: Record<string, [number, number][]> = {
      consecutive: [[2, 12], [1, 10], [3, 8], [4, 7], [5, 6]],
      allEqual: cases.same!,
      varied: cases.seven!,
      close: cases.close!,
      zeros: cases.zeros!,
    };
    for (const W of [280, 320, 358, 640, 880]) {
      for (const [name, vals] of Object.entries(sets)) {
        const L = slopeChartLayout(mk(vals), W, '26년 1~2분기', '26년 3~4분기');
        const T = slopeTouchBoxes(L);
        for (const col of [T.prev, T.recent]) {
          const sorted = [...col].sort((a, b) => a[0] - b[0]);
          for (const [a, b] of sorted) expect(b - a, `${name} ${W}`).toBeGreaterThanOrEqual(24);
          for (let k = 1; k < sorted.length; k++) expect(sorted[k]![0] - sorted[k - 1]![1], `${name} ${W} 겹침`).toBeGreaterThanOrEqual(-1e-9);
        }
      }
    }
  });
  it('the left number rows are at least 24px tall so touch areas do not overlap', () => {
    const L = slopeChartLayout(mk(cases.seven!), 358, '26년 1~2분기', '26년 3~4분기');
    expect(L.leftBoxH).toBeGreaterThanOrEqual(24);
    const ys = L.rows.map((r) => r.yPrevLabel).sort((a, b) => a - b);
    for (let k = 1; k < ys.length; k++) expect(ys[k]! - ys[k - 1]!).toBeGreaterThanOrEqual(24);
    const W = slopeChartLayout(mk(cases.seven!), 880, '26년 1~2분기', '26년 3~4분기');
    const yr = W.rows.map((r) => r.yRecentLabel).sort((a, b) => a - b);
    for (let k = 1; k < yr.length; k++) expect(yr[k]! - yr[k - 1]!).toBeGreaterThanOrEqual(24);
  });
  it('draws a connector only when the label is more than 12px from its point', () => {
    for (const W of [358, 880]) {
      for (const vals of Object.values(cases)) {
        const L = slopeChartLayout(mk(vals), W, '26년 1~2분기', '26년 3~4분기');
        for (const r of L.rows) {
          expect(r.recentConnector).toBe(Math.abs(r.yRecentLabel - r.yRecentPoint) > 12);
          expect(r.prevConnector).toBe(Math.abs(r.yPrevLabel - r.yPrevPoint) > 12);
        }
      }
    }
  });
  it('draws a connector only when the label moved from its point', () => {
    const L = slopeChartLayout(mk([[10, 10]]), 640, '26년 1~2분기', '26년 3~4분기');
    expect(L.rows[0]!.recentConnector).toBe(Math.abs(L.rows[0]!.yRecentLabel - L.rows[0]!.yRecentPoint) > 12);
    const same = slopeChartLayout(mk(cases.same!), 640, '26년 1~2분기', '26년 3~4분기');
    expect(same.rows.some((r) => r.recentConnector)).toBe(true);
  });
  it('splits a long name at a space only when it exceeds the width, and long year labels into lines', () => {
    expect(splitSlopeName('모바일 매니퓰레이터', 9)).toEqual(['모바일', '매니퓰레이터']);
    expect(splitSlopeName('협동로봇 팔', 9)).toEqual(['협동로봇 팔']);
    const phone = slopeChartLayout(mk([[3, 9]], ['모바일 매니퓰레이터']), 358, '26년 1~2분기', '26년 3~4분기');
    expect(phone.rows[0]!.nameLines).toHaveLength(2);
    expect(phone.rows[0]!.blockH).toBe(16 * 3 + 6);
    const cross = slopeChartLayout(mk([[3, 9]]), 358, '25년 4분기~26년 1분기', '25년 4분기~26년 1분기');
    expect(cross.headerLeft).toEqual(['25년 4분기~', '26년 1분기']);
    expect(cross.top).toBe(56);
    expect(slopeChartLayout([], 358, '26년 1~2분기', '26년 3~4분기').height).toBe(220);
  });
  it('spreadLabels pushes down then back up from the bottom', () => {
    const y = spreadLabels([100, 100, 100], [20, 20, 20], 0, 110);
    expect(y[2]).toBe(100);
    expect(y[1]).toBe(78);
    expect(y[0]).toBe(56);
  });
});
