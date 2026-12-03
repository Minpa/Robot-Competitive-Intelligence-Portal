'use client';

/**
 * 분기별 추이 — 한 분기 동안 확인된 사례 건수를 단계별로 쌓은 막대 그래프.
 *  - 세로축은 하나(사례 건수, 정수)이고, 단계마다 고정된 색을 쓴다(선택한 폼팩터가 바뀌어도 색은 그대로).
 *  - 쌓인 조각 사이는 바탕색 2px 틈으로 가르고, 맨 위 조각만 끝을 둥글린다. 막대 위 숫자는 그 분기의 합계다.
 *  - 진행 중인 분기는 옅은 색으로 그리고 축 아래에 "진행 중"이라고 적는다(색만으로 구분하지 않는다).
 *  - 그래프 아래에 같은 숫자의 표를 둔다(옅은 색 조각의 값을 색에 기대지 않고 읽을 수 있게).
 */

import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DEMAND_TEXT, STAGE_COLOR, chartScopeSentence, formatCount, type QuarterChartRow } from '@/lib/demand-view';
import { SIGNAL_TYPES, SIGNAL_TYPE_IDS, type FormFactorId, type SignalTypeId } from '@/types/demand-taxonomy';
import type { DemandMonths } from '@/types/demand';
import { LegendChip, YTick } from '@/components/share/timeline-shared';
import { DemandSection, StageDot } from './DemandShared';

const CURRENT_OPACITY = 0.45;
const SEGMENT_GAP = 2;
const CAP_RADIUS = 4;

/** 그 분기에서 맨 위에 놓이는(건수가 있는 마지막) 단계 */
function topStage(row: QuarterChartRow): SignalTypeId | null {
  for (let i = SIGNAL_TYPE_IDS.length - 1; i >= 0; i -= 1) {
    const id = SIGNAL_TYPE_IDS[i]!;
    if (row[id] > 0) return id;
  }
  return null;
}

interface SegmentProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: QuarterChartRow;
}

/** 쌓인 조각 하나 — 위에 다른 조각이 있으면 2px 틈을 두고, 맨 위 조각이면 위쪽 모서리를 둥글린다 */
function StageSegmentShape({ x = 0, y = 0, width = 0, height = 0, payload, type }: SegmentProps & { type: SignalTypeId }) {
  if (!payload || height <= 0 || width <= 0) return null;
  const isTop = topStage(payload) === type;
  const gap = isTop ? 0 : Math.min(SEGMENT_GAP, Math.max(0, height - 1));
  const top = y + gap;
  const h = height - gap;
  const r = isTop ? Math.min(CAP_RADIUS, h, width / 2) : 0;
  const d = `M${x},${top + h} L${x},${top + r} Q${x},${top} ${x + r},${top} L${x + width - r},${top} Q${x + width},${top} ${x + width},${top + r} L${x + width},${top + h} Z`;
  return <path d={d} fill={STAGE_COLOR[type]} fillOpacity={payload.isCurrent ? CURRENT_OPACITY : 1} />;
}

function QuarterTooltip({ active, payload }: { active?: boolean; payload?: { payload: QuarterChartRow }[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="rounded-[8px] border border-ink-200 bg-white px-3 py-2 text-[12px] shadow-report">
      <p className="font-semibold text-ink-900">
        {row.fullLabel} · 사례 {formatCount(row.total)}건
      </p>
      {row.isCurrent && <p className="mt-0.5 text-ink-600">아직 끝나지 않은 분기입니다.</p>}
      <ul className="m-0 mt-1.5 list-none space-y-0.5 p-0">
        {SIGNAL_TYPE_IDS.filter((id) => row[id] > 0).map((id) => (
          <li key={id} className="flex items-center gap-2 text-ink-700">
            <StageDot type={id} />
            <span className="font-semibold tabular-nums text-ink-900">{formatCount(row[id])}건</span>
            <span>{SIGNAL_TYPES[id].labelKo}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 가로축 눈금 — 1행 분기, 2행 연도(첫 눈금과 1분기에만), 진행 중인 분기에는 "진행 중" */
function QuarterTick({ x = 0, y = 0, payload, rows }: { x?: number; y?: number; payload?: { value: string; index?: number }; rows: readonly QuarterChartRow[] }) {
  const row = rows.find((r) => r.quarter === payload?.value);
  if (!row) return null;
  const m = /^(\d{4})-Q([1-4])$/.exec(row.quarter);
  const quarterText = m ? `${m[2]}분기` : row.label;
  const showYear = Boolean(m) && (rows[0]?.quarter === row.quarter || m![2] === '1');
  return (
    <g transform={`translate(${x},${y})`}>
      <text dy={12} textAnchor="middle" className="fill-ink-700" fontSize={11}>
        {quarterText}
      </text>
      {showYear && (
        <text dy={26} textAnchor="middle" className="fill-ink-500" fontSize={10.5}>
          {m![1]}년
        </text>
      )}
      {row.isCurrent && (
        <text dy={showYear ? 40 : 26} textAnchor="middle" className="fill-ink-900" fontSize={10.5} fontWeight={600}>
          {DEMAND_TEXT.chartCurrentTick}
        </text>
      )}
    </g>
  );
}

function TotalLabel({ x = 0, y = 0, width = 0, value }: { x?: number | string; y?: number | string; width?: number | string; value?: number | string }) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return (
    <text x={Number(x) + Number(width) / 2} y={Number(y) - 6} textAnchor="middle" className="fill-ink-900" fontSize={11} fontWeight={600}>
      {formatCount(n)}
    </text>
  );
}

export function DemandQuarterChart({ rows, formFactor, months }: { rows: readonly QuarterChartRow[]; formFactor: FormFactorId | null; months: DemandMonths }) {
  const data = rows as QuarterChartRow[];
  const hasData = data.some((r) => r.total > 0);
  const hasCurrent = data.some((r) => r.isCurrent);
  const lastStage = SIGNAL_TYPE_IDS[SIGNAL_TYPE_IDS.length - 1]!;
  return (
    <DemandSection id="demand-chart" title={DEMAND_TEXT.chartTitle} intro={DEMAND_TEXT.chartIntro}>
      <div className="min-w-0 rounded-[10px] border border-ink-200 bg-white p-4 sm:p-5">
        <p className="text-[13px] font-semibold text-ink-900" data-testid="demand-chart-scope">
          {chartScopeSentence(formFactor, months, data)}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="단계별 색 범례">
          {SIGNAL_TYPE_IDS.map((id) => (
            <LegendChip key={id} color={STAGE_COLOR[id]} label={SIGNAL_TYPES[id].labelKo} />
          ))}
          {hasCurrent && <LegendChip color={STAGE_COLOR.deployment} label={DEMAND_TEXT.chartCurrentLegend} muted />}
        </div>

        {hasData ? (
          <>
            <p className="mt-4 text-[11px] text-ink-500">{DEMAND_TEXT.chartYAxis} (세로축, 건)</p>
            <div style={{ height: 300 }} role="img" aria-label={`${chartScopeSentence(formFactor, months, data)} 자세한 숫자는 아래 표에 있습니다.`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 22, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} className="stroke-ink-100" />
                  <XAxis dataKey="quarter" tick={<QuarterTick rows={data} />} axisLine={{ className: 'stroke-ink-300' }} tickLine={false} interval={0} height={58} />
                  <YAxis allowDecimals={false} tick={<YTick />} axisLine={false} tickLine={false} width={32} />
                  <Tooltip content={<QuarterTooltip />} cursor={{ className: 'fill-ink-50' }} />
                  {SIGNAL_TYPE_IDS.map((id) => (
                    <Bar
                      key={id}
                      dataKey={id}
                      name={SIGNAL_TYPES[id].labelKo}
                      stackId="stage"
                      fill={STAGE_COLOR[id]}
                      maxBarSize={24}
                      isAnimationActive={false}
                      shape={(p: SegmentProps) => <StageSegmentShape {...p} type={id} />}
                    >
                      {id === lastStage && <LabelList dataKey="total" content={<TotalLabel />} />}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-center text-[11px] text-ink-500">{DEMAND_TEXT.chartXAxis}</p>
          </>
        ) : (
          <p className="mt-4 rounded-[8px] border border-dashed border-ink-300 px-4 py-6 text-center text-[13px] text-ink-600">{DEMAND_TEXT.chartEmpty}</p>
        )}

        <p className="mt-3 text-[13px] leading-[1.7] text-ink-700" data-testid="demand-chart-footnote">
          {DEMAND_TEXT.chartFootnote} 막대 위의 숫자는 그 분기의 사례를 모든 단계에 걸쳐 더한 합계입니다.
        </p>

        {hasData && (
          <details className="mt-3 text-[12.5px] text-ink-700">
            <summary className="cursor-pointer select-none font-semibold text-ink-800">{DEMAND_TEXT.chartTableSummary}</summary>
            <p className="mt-2 text-ink-500">{DEMAND_TEXT.chartTableHelp}</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-right tabular-nums">
                <thead>
                  <tr className="border-b border-ink-200 text-[11.5px] text-ink-600">
                    <th scope="col" className="py-1.5 pr-3 text-left font-semibold">
                      분기
                    </th>
                    {SIGNAL_TYPE_IDS.map((id) => (
                      <th key={id} scope="col" className="px-2 py-1.5 font-semibold">
                        {SIGNAL_TYPES[id].labelKo}
                      </th>
                    ))}
                    <th scope="col" className="py-1.5 pl-2 font-semibold text-ink-900">
                      합계
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((r) => (
                    <tr key={r.quarter} className="border-b border-ink-100">
                      <th scope="row" className="whitespace-nowrap py-1.5 pr-3 text-left font-normal text-ink-800">
                        {r.fullLabel}
                        {r.isCurrent ? ` (${DEMAND_TEXT.chartCurrentTick})` : ''}
                      </th>
                      {SIGNAL_TYPE_IDS.map((id) => (
                        <td key={id} className={`px-2 py-1.5 ${r[id] === 0 ? 'text-ink-300' : ''}`}>
                          {formatCount(r[id])}
                        </td>
                      ))}
                      <td className="py-1.5 pl-2 font-semibold text-ink-900">{formatCount(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
    </DemandSection>
  );
}
