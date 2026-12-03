'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { DEMAND_TEXT, REPORT_COLOR, formatCount, jumpAriaLabel } from '@/lib/demand-view';
import { clampChartWidth, quarterChartLayout } from '@/lib/demand-report-view';
import type { DemandQuarterSection } from '@/types/demand-report';
import { JumpButton, useJumpId } from './JumpButton';
import { useReportNav } from './ReportNav';
import { ReportSection } from './ReportSection';

/** 컨테이너 폭을 따라 그림 폭을 정한다(서버 렌더와 첫 그리기는 640) */
function useContainerWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(clampChartWidth(el.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

type Bar = ReturnType<typeof quarterChartLayout>['bars'][number];

function BarColumn({
  bar,
  section,
  height,
  onTip,
}: {
  bar: Bar;
  section: DemandQuarterSection;
  height: number;
  onTip: (i: number | null, e?: { x: number; y: number }) => void;
}) {
  const nav = useReportNav();
  const id = useJumpId();
  const src = section.bars[bar.index]!;
  const clickable = src.total.count > 0;
  const activate = () => nav.jumpTo(src.total, id);
  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate();
    }
  };
  return (
    <g
      data-jump-id={id}
      data-count={src.total.count}
      data-testid="demand-chart-bar"
      className={clickable ? 'cursor-pointer outline-offset-[-2px]' : undefined}
      tabIndex={clickable ? 0 : undefined}
      role={clickable ? 'button' : 'img'}
      aria-label={clickable ? jumpAriaLabel(bar.fullLabel, src.total.count) : `${bar.fullLabel} 0건`}
      onClick={clickable ? activate : undefined}
      onKeyDown={clickable ? onKey : undefined}
      onFocus={() => onTip(bar.index)}
      onBlur={() => onTip(null)}
    >
      {bar.pilot > 0 && (
        <rect x={bar.x0} y={bar.yPilot} width={bar.width} height={bar.y0 - bar.yPilot} fill={REPORT_COLOR.pilot} opacity={bar.opacity} rx={bar.pilotRounded ? 4 : undefined} />
      )}
      {bar.field > 0 && <path d={bar.fieldPath} fill={REPORT_COLOR.field} opacity={bar.opacity} />}
      <text className="fill-ink-900 text-[13.5px] font-bold" x={bar.cx} y={bar.yTop - 8} textAnchor="middle" textDecoration="underline">
        {bar.total}
      </text>
      <text className="fill-ink-600 text-[12px]" x={bar.cx} y={bar.labelY} textAnchor="middle">
        {bar.label}
      </text>
      {bar.isCurrent && (
        <text className="fill-ink-900 text-[12px] font-medium" x={bar.cx} y={bar.currentTickY} textAnchor="middle">
          {DEMAND_TEXT.chartCurrentTick}
        </text>
      )}
      <rect x={bar.cx - bar.step / 2} y={0} width={bar.step} height={height} fill="transparent" onPointerMove={(e) => onTip(bar.index, { x: e.clientX, y: e.clientY })} />
    </g>
  );
}

/**
 * 분기별 누적 막대 — 직접 그린 SVG. 실증(옅은 파랑)이 아래, 현장 사용(진한 파랑)이 위이며 사이에 2px 틈, 위쪽만 둥글다.
 * 막대 위에 합계를 직접 쓰고, 진행 중인 분기는 옅게 그리며 축 아래에 "진행 중"을 적는다.
 * 막대는 키보드로 고를 수 있고(Enter·Space), 같은 숫자를 표로도 볼 수 있다.
 */
export function QuarterChartFigure({ section }: { section: DemandQuarterSection }) {
  const [hostRef, width] = useContainerWidth();
  const layout = quarterChartLayout(section.bars, width);
  const [tip, setTip] = useState<{ i: number; left: number; top: number } | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);

  const onTip = (i: number | null, pos?: { x: number; y: number }) => {
    if (i === null) return setTip(null);
    const box = chartRef.current?.getBoundingClientRect();
    if (!box) return;
    const bar = layout.bars[i]!;
    const left = pos ? pos.x - box.left + 12 : (bar.cx / layout.width) * box.width;
    const top = pos ? pos.y - box.top - 48 : (bar.yTop / layout.height) * box.height - 48;
    setTip({ i, left: Math.max(0, left), top: Math.max(0, top) });
  };

  const tipBar = tip ? layout.bars[tip.i] : null;
  return (
    <ReportSection section={section}>
      <div ref={hostRef}>
        <div className="mb-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-ink-600">
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: REPORT_COLOR.pilot }} />
            {section.legend.pilot}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: REPORT_COLOR.field }} />
            {section.legend.field}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: REPORT_COLOR.field, opacity: 0.5 }} />
            {section.legend.current}
          </span>
        </div>
        <div ref={chartRef} className="relative" onPointerLeave={() => setTip(null)}>
          <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="group" aria-label={section.title} className="block h-auto w-full" data-testid="demand-chart-svg">
            {layout.ticks.map((t) => (
              <g key={t.value}>
                <line className="stroke-ink-200" strokeWidth={1} x1={layout.left} x2={layout.width - layout.right} y1={t.y} y2={t.y} />
                <text className="fill-ink-600 text-[12px]" x={layout.left - 8} y={t.y + 4} textAnchor="end">
                  {t.value}
                </text>
              </g>
            ))}
            {layout.bars.map((b) => (
              <BarColumn key={b.quarter} bar={b} section={section} height={layout.height - layout.bottom} onTip={onTip} />
            ))}
          </svg>
          {tip && tipBar && (
            <div className="pointer-events-none absolute z-[4] whitespace-nowrap rounded-[8px] bg-ink-900 px-[9px] py-1.5 text-[12.5px] leading-[1.5] text-[#fff]" style={{ left: tip.left, top: tip.top }} role="status" data-testid="demand-chart-tip">
              <b>{tipBar.fullLabel}</b> 모두 {formatCount(tipBar.total)}건
              <br />
              {section.legend.pilot} {tipBar.pilot} · {section.legend.field} {tipBar.field}
            </div>
          )}
        </div>
        <details className="mt-2 text-[13px]">
          <summary className="w-fit cursor-pointer text-ink-600">{section.tableSummary}</summary>
          <div className="overflow-x-auto">
            <table className="border-collapse text-[13px] tabular-nums" data-testid="demand-chart-table">
              <thead>
                <tr className="text-ink-600">
                  <th className="px-2.5 py-1.5 text-left font-medium">분기</th>
                  <th className="px-2.5 py-1.5 text-right font-medium">{section.legend.pilot}</th>
                  <th className="px-2.5 py-1.5 text-right font-medium">{section.legend.field}</th>
                  <th className="px-2.5 py-1.5 text-right font-medium">합계</th>
                </tr>
              </thead>
              <tbody>
                {section.bars.map((b) => (
                  <tr key={b.quarter} className="border-t border-ink-200">
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-left">
                      {b.fullLabel}
                      {b.isCurrent ? ` (${DEMAND_TEXT.chartCurrentTick})` : ''}
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      <JumpButton jump={b.pilot} label={b.pilot.label} />
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      <JumpButton jump={b.field} label={b.field.label} />
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      <JumpButton jump={b.total} label={b.total.label} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </ReportSection>
  );
}
