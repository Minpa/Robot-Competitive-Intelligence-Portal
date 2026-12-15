'use client';

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from 'recharts';
import { EmptyChartPlaceholder } from '../shared/EmptyChartPlaceholder';
import { LegendChip } from '../share/timeline-shared';
import { CHART_HUE, CHART_HUE_MUTED } from '@/app/events/wrc2026/components/chartColors';
import { api } from '@/lib/api';
import { X, Bot, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import {
  buildTimelineSeries,
  activeEventLabel,
  partialYearNote,
  partialYearsOf,
  selectTicks,
  newProductNote,
  eventWindowNote,
  categoryPopupModel,
  POPUP_EVENT_HINT,
  POPUP_FOOTNOTE,
  type CategoryPopupModel,
  type TimelineChartItem,
  type TimelineEvent,
  type PeriodFilter,
  type GroupBy,
} from './timeline-trend-series';

interface TimelineTrendPanelProps {
  data: TimelineEvent[];
  isLoading?: boolean;
  onBarClick?: (month: string, year: number) => void;
}

interface DrillDownRobot {
  id: string;
  name: string;
  companyName?: string;
  purpose?: string;
  commercializationStage?: string;
  status?: string;
}

type CategoryKey = 'pocs' | 'productions' | 'newProducts';

const categoryLabels: Record<CategoryKey, string> = {
  pocs: 'PoC',
  productions: '양산',
  newProducts: '신규 제품',
};

// 색 배정: PoC = 연한 회색, 양산 = CHART_HUE, 신규 제품 = ink-600(#5C636E). 색에만 의존하지 않고 글자·단위를 함께 표시한다.
const INK_600 = '#5C636E';
const categoryColors: Record<CategoryKey, string> = {
  pocs: CHART_HUE_MUTED,
  productions: CHART_HUE,
  newProducts: INK_600,
};

const unitTitles: Record<GroupBy, string> = { year: '연도', quarter: '분기', month: '월' };
const unitNames: Record<GroupBy, string> = { year: '연도별', quarter: '분기별', month: '월별' };

const TICK_STYLE = { fontSize: 11, fill: INK_600 };
/** 밀려난 눈금의 짧은 선(px) — 축에 닿게 위로 올라가고 글자 높이만큼 내려온다 */
const TICK_MARK_UP = 6;
const TICK_MARK_DOWN = 9;
/** 선과 글자 사이(px) */
const TICK_MARK_GAP = 3;
const Y_AXIS_WIDTH = 36;
const CHART_MARGIN = { top: 4, right: 8, bottom: 4, left: 0 };
const TOOLTIP_STYLE = {
  backgroundColor: '#ffffff',
  border: '1px solid #cbd5e1',
  borderRadius: '8px',
  fontSize: '12px',
};
const TOOLTIP_LABEL_STYLE = { color: '#1e293b', fontWeight: 600, marginBottom: 4 };

/** 툴팁 제목은 항상 연도를 포함한 글자(2025년 1월) */
const tooltipLabel = (_: unknown, payload: ReadonlyArray<{ payload?: TimelineChartItem }> | undefined) =>
  payload?.[0]?.payload?.fullLabel ?? '';

export function TimelineTrendPanel({
  data,
  isLoading = false,
  onBarClick,
}: TimelineTrendPanelProps) {
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('36m');
  const [groupBy, setGroupBy] = useState<GroupBy>('year');
  const [eventTypes, setEventTypes] = useState({
    pocs: true,
    productions: true,
  });

  // Category selection popup state
  const [categoryPopup, setCategoryPopup] = useState<CategoryPopupModel | null>(null);

  // 아래 그림의 그리는 영역 폭(눈금 선택에 쓴다). 측정 전에는 카드 폭 약 390px 를 가정한다
  const [chartWidth, setChartWidth] = useState(0);
  const observerRef = useRef<ResizeObserver | null>(null);
  const measureRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!node) return;
    setChartWidth(node.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setChartWidth(node.clientWidth));
    ro.observe(node);
    observerRef.current = ro;
  }, []);
  useEffect(() => () => observerRef.current?.disconnect(), []);

  // Drill-down state
  const [drillDownYear, setDrillDownYear] = useState<number | null>(null);
  const [drillDownCategory, setDrillDownCategory] = useState<CategoryKey | null>(null);
  const [drillDownRobots, setDrillDownRobots] = useState<DrillDownRobot[]>([]);
  const [drillDownLoading, setDrillDownLoading] = useState(false);

  const handleChartClick = useCallback((state: any) => {
    if (!state?.activePayload?.length) return;
    const payload = state.activePayload[0].payload;
    const year = payload.year;
    if (!year) return;

    // 목록이 연도 단위로만 조회되므로 팝업은 막대가 아니라 그 연도 전체 기준으로 보여 준다
    setCategoryPopup(categoryPopupModel(payload, groupBy, data));
  }, [groupBy, data]);

  const handleCategorySelect = useCallback(async (year: number, category: CategoryKey) => {
    setCategoryPopup(null);
    setDrillDownYear(year);
    setDrillDownCategory(category);
    setDrillDownLoading(true);
    try {
      const robots = await api.getRobotsByYearAndCategory(year, category);
      setDrillDownRobots(robots);
    } catch (err) {
      console.error('Failed to fetch robots:', err);
      setDrillDownRobots([]);
    } finally {
      setDrillDownLoading(false);
    }
  }, []);

  const closeDrillDown = useCallback(() => {
    setDrillDownYear(null);
    setDrillDownCategory(null);
    setDrillDownRobots([]);
  }, []);

  const chartData = useMemo(
    () => buildTimelineSeries(data, periodFilter, groupBy),
    [data, periodFilter, groupBy],
  );
  const plotWidth = (chartWidth > 0 ? chartWidth : 390) - Y_AXIS_WIDTH - CHART_MARGIN.right - CHART_MARGIN.left;
  const ticks = useMemo(() => selectTicks(chartData, groupBy, plotWidth, { left: Y_AXIS_WIDTH + CHART_MARGIN.left, right: CHART_MARGIN.right }), [chartData, groupBy, plotWidth]);
  const tickKeys = useMemo(() => ticks.map((t) => t.key), [ticks]);
  const tickLabelByKey = useMemo(() => new Map(ticks.map((t) => [t.key, t.label])), [ticks]);
  const tickAlignByKey = useMemo(() => new Map(ticks.map((t) => [t.key, t.align])), [ticks]);
  const tickLabelOf = (key: string) => tickLabelByKey.get(key) ?? '';
  // 가장자리 눈금은 글자를 가장자리 쪽으로 붙여 그림 밖으로 나가지 않게 한다
  const renderTick = (props: { x?: number; y?: number; payload?: { value: string } }) => {
    const key = props.payload?.value ?? '';
    const align = tickAlignByKey.get(key) ?? 'middle';
    return (
      <g>
        {/* 가장자리 때문에 글자가 막대 옆으로 밀린 눈금은 막대 중심에서 내려오는 짧은 선으로 어느 막대의 눈금인지 알린다 */}
        {align !== 'middle' && props.x !== undefined && props.y !== undefined && (
          <line x1={props.x} x2={props.x} y1={props.y - TICK_MARK_UP} y2={props.y + TICK_MARK_DOWN} stroke={TICK_STYLE.fill} strokeWidth={1} data-testid="timeline-tick-mark" />
        )}
        <text x={(props.x ?? 0) + (align === 'start' ? TICK_MARK_GAP : align === 'end' ? -TICK_MARK_GAP : 0)} y={props.y} dy="0.71em" textAnchor={align} fontSize={TICK_STYLE.fontSize} fill={TICK_STYLE.fill}>
          {tickLabelOf(key)}
        </text>
      </g>
    );
  };
  const eventsLabel = activeEventLabel(eventTypes);
  const partialNote = groupBy === 'year' ? partialYearNote(partialYearsOf(chartData)) : null;
  const windowNote = groupBy === 'year' && eventsLabel ? eventWindowNote(chartData) : null;

  if (isLoading) {
    return (
      <div className="bg-paper rounded-xl p-6 h-full animate-pulse">
        <div className="h-6 bg-ink-100 rounded w-2/3 mb-4" />
        <div className="flex gap-2 mb-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-8 bg-white rounded w-16" />
          ))}
        </div>
        <div className="h-[200px] bg-white rounded mb-3" />
        <div className="h-[150px] bg-white rounded" />
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="bg-paper rounded-xl p-6 h-full">
        <EmptyChartPlaceholder
          title="타임라인 데이터 없음"
          message="타임라인 데이터가 없습니다"
          icon=""
          dataType="이벤트"
          minDataCount={1}
        />
      </div>
    );
  }

  const stageBadge = (stage?: string) => {
    const styles: Record<string, string> = {
      commercial: 'bg-green-500/20 text-green-400',
      pilot: 'bg-blue-500/20 text-blue-400',
      poc: 'bg-yellow-500/20 text-yellow-400',
      prototype: 'bg-purple-500/20 text-purple-400',
      concept: 'bg-slate-500/20 text-ink-500',
    };
    return (
      <span className={`px-2 py-0.5 text-[10px] font-medium rounded ${styles[stage || ''] || styles.concept}`}>
        {stage || '-'}
      </span>
    );
  };

  return (
    <div className="bg-paper rounded-xl p-6 h-full flex flex-col relative">
      {/* Header */}
      <div className="mb-4">
        <h3 className="text-lg font-semibold text-ink-900 flex items-center gap-2">
          PoC·양산 건수와 신규 제품 수 추이
        </h3>
        <p className="text-xs text-ink-500 mt-1">위 그림은 PoC·양산 건수, 아래 그림은 신규 제품 수입니다. 막대를 선택하면 해당 연도의 로봇 목록을 표시합니다.</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="flex flex-wrap max-w-full bg-ink-100 rounded-lg p-1">
          {(['3m', '6m', '12m', '24m', '36m'] as PeriodFilter[]).map((period) => (
            <button
              key={period}
              onClick={() => setPeriodFilter(period)}
              className={`px-3 py-1 text-xs whitespace-nowrap rounded-md transition-colors ${
                periodFilter === period ? 'bg-blue-600 text-white' : 'text-ink-500 hover:text-ink-900'
              }`}
            >
              {period === '3m' ? '3개월' : period === '6m' ? '6개월' : period === '12m' ? '1년' : period === '24m' ? '2년' : '3년'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap max-w-full bg-ink-100 rounded-lg p-1">
          {([
            { key: 'month' as GroupBy, label: '월별' },
            { key: 'quarter' as GroupBy, label: '분기별' },
            { key: 'year' as GroupBy, label: '연별' },
          ]).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setGroupBy(key)}
              className={`px-3 py-1 text-xs whitespace-nowrap rounded-md transition-colors ${
                groupBy === key ? 'bg-emerald-600 text-white' : 'text-ink-500 hover:text-ink-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex gap-1">
          {([
            { key: 'pocs' as const, label: 'PoC', color: categoryColors.pocs },
            { key: 'productions' as const, label: '양산', color: categoryColors.productions },
          ]).map(({ key, label, color }) => (
            <button
              key={key}
              onClick={() => setEventTypes(prev => ({ ...prev, [key]: !prev[key] }))}
              className={`flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors ${
                eventTypes[key] ? 'bg-ink-200 text-ink-900' : 'bg-ink-100 text-ink-500'
              }`}
            >
              <span aria-hidden className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 위: PoC·양산 건수 */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-1">
          <h4 className="text-sm font-semibold text-ink-900">PoC·양산 건수</h4>
          <div className="flex items-center gap-3">
            <LegendChip color={categoryColors.pocs} label="PoC" />
            <LegendChip color={categoryColors.productions} label="양산" />
          </div>
        </div>
        <div
          role={eventsLabel ? 'img' : undefined}
          aria-label={eventsLabel ? `${unitNames[groupBy]} ${eventsLabel} 건수 쌓은 막대 차트` : undefined}
          className="relative min-w-0"
          style={{ height: 200 }}
        >
          <div className="text-[11px] text-ink-600 absolute left-0 top-0">건수(건)</div>
          {!eventTypes.pocs && !eventTypes.productions ? (
            <div className="h-full flex items-center justify-center text-xs text-ink-500">
              PoC 또는 양산을 선택하면 건수를 표시합니다.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                syncId="timeline-trend"
                margin={{ ...CHART_MARGIN, top: 18 }}
                onClick={handleChartClick}
                style={{ cursor: 'pointer' }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="key"
                  tick={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={16}
                  height={8}
                />
                <YAxis
                  width={Y_AXIS_WIDTH}
                  tick={TICK_STYLE}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  labelFormatter={tooltipLabel}
                  formatter={(value: number, name: string) => [`${value}건`, categoryLabels[name as CategoryKey] || name]}
                />
                {eventTypes.pocs && (
                  <Bar dataKey="pocs" stackId="events" fill={categoryColors.pocs} maxBarSize={40} />
                )}
                {eventTypes.productions && (
                  <Bar dataKey="productions" stackId="events" fill={categoryColors.productions} radius={[4, 4, 0, 0]} maxBarSize={40} />
                )}
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
        {eventsLabel && (
          <table className="sr-only">
            <caption>{unitNames[groupBy]} {eventsLabel} 건수</caption>
            <thead>
              <tr>
                <th scope="col">{unitTitles[groupBy]}</th>
                {eventTypes.pocs && <th scope="col">PoC(건)</th>}
                {eventTypes.productions && <th scope="col">양산(건)</th>}
              </tr>
            </thead>
            <tbody>
              {chartData.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.fullLabel}</th>
                  {eventTypes.pocs && <td>{row.pocs}건</td>}
                  {eventTypes.productions && <td>{row.productions}건</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {windowNote && <p className="text-[11px] text-ink-500 mt-1">{windowNote}</p>}
      </div>

      {/* 아래: 신규 제품 수 */}
      <div className="min-w-0 mt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-1">
          <h4 className="text-sm font-semibold text-ink-900">신규 제품 수</h4>
          <LegendChip color={categoryColors.newProducts} label="신규 제품" />
        </div>
        <div
          role="img"
          aria-label={`${unitNames[groupBy]} 신규 제품 수 막대 차트`}
          ref={measureRef}
          className="relative min-w-0"
          style={{ height: 150 }}
        >
          <div className="text-[11px] text-ink-600 absolute left-0 top-0">제품 수(개)</div>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              syncId="timeline-trend"
              margin={{ ...CHART_MARGIN, top: 18 }}
              onClick={handleChartClick}
              style={{ cursor: 'pointer' }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="key"
                ticks={tickKeys}
                tickFormatter={tickLabelOf}
                tick={renderTick}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
                interval={0}
                minTickGap={16}
                label={{ value: unitTitles[groupBy], position: 'insideBottom', offset: -2, fontSize: 11, fill: INK_600 }}
                height={36}
              />
              <YAxis
                width={Y_AXIS_WIDTH}
                tick={TICK_STYLE}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelStyle={TOOLTIP_LABEL_STYLE}
                labelFormatter={tooltipLabel}
                formatter={(value: number, name: string) => [`${value}개`, categoryLabels[name as CategoryKey] || name]}
              />
              <Bar dataKey="newProducts" fill={categoryColors.newProducts} radius={[4, 4, 0, 0]} maxBarSize={40} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <table className="sr-only">
          <caption>{unitNames[groupBy]} 신규 제품 수</caption>
          <thead>
            <tr>
              <th scope="col">{unitTitles[groupBy]}</th>
              <th scope="col">신규 제품(개)</th>
            </tr>
          </thead>
          <tbody>
            {chartData.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.fullLabel}</th>
                <td>{row.newProducts}개</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11px] text-ink-500 mt-1">
          {newProductNote(data)}
          {partialNote ? ` ${partialNote}` : ''}
        </p>
      </div>

      {/* Category selection popup */}
      {categoryPopup && !drillDownYear && (
        <div className="absolute inset-0 z-10 bg-paper/80 rounded-xl flex items-center justify-center">
          <div className="bg-white border border-ink-200 rounded-xl p-5 shadow-2xl min-w-[240px]">
            <div className={`flex items-center justify-between ${categoryPopup.barNote ? 'mb-1' : 'mb-4'}`}>
              <h4 className="text-sm font-semibold text-ink-900">
                {categoryPopup.title}
              </h4>
              <button
                onClick={() => setCategoryPopup(null)}
                className="p-1 rounded-lg text-ink-500 hover:text-ink-900 hover:bg-ink-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {categoryPopup.barNote && <p className="text-[11px] text-ink-500 mb-3 max-w-[260px]">{categoryPopup.barNote}</p>}
            <div className="space-y-2">
              {(['pocs', 'productions', 'newProducts'] as CategoryKey[]).map((key) => (
                <button
                  key={key}
                  onClick={() => handleCategorySelect(categoryPopup.year, key)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-ink-100 hover:bg-ink-200 transition-colors text-left group"
                >
                  <div className="flex items-center gap-2">
                    <span aria-hidden className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: categoryColors[key] }} />
                    <span className="text-sm text-ink-900">{categoryLabels[key]}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ink-500">
                      {key === 'newProducts' && categoryPopup.newProducts !== null ? `${categoryPopup.newProducts}개` : POPUP_EVENT_HINT}
                    </span>
                    <ExternalLink className="w-3 h-3 text-ink-500 group-hover:text-blue-400" />
                  </div>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-ink-500 mt-3 max-w-[260px]">{POPUP_FOOTNOTE}</p>
          </div>
        </div>
      )}

      {/* Drill-down robot list */}
      {drillDownYear !== null && (
        <div className="absolute inset-0 z-10 bg-paper/95 rounded-xl p-6 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-lg font-semibold text-ink-900 flex items-center gap-2">
              <Bot className="w-5 h-5 text-ink-500" />
              {drillDownYear}년 {drillDownCategory ? categoryLabels[drillDownCategory] : ''} 로봇
              <span className="text-sm text-ink-500 font-normal">({drillDownRobots.length}개)</span>
            </h4>
            <button
              onClick={closeDrillDown}
              className="p-1.5 rounded-lg bg-white text-ink-500 hover:text-ink-900 hover:bg-ink-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {drillDownLoading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-ink-500" />
            </div>
          ) : drillDownRobots.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-ink-500">
              {drillDownYear}년 {drillDownCategory ? categoryLabels[drillDownCategory] : ''} 로봇이 없습니다.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto space-y-2">
              {drillDownRobots.map((robot) => (
                <Link
                  key={robot.id}
                  href={`/humanoid-robots/${robot.id}`}
                  className="flex items-center justify-between p-3 bg-white rounded-lg hover:bg-ink-100 transition-colors group"
                >
                  <div className="flex items-center gap-3">
                    <Bot className="w-5 h-5 text-blue-400" />
                    <div>
                      <div className="text-sm font-medium text-ink-900 group-hover:text-blue-400 transition-colors">
                        {robot.name}
                      </div>
                      <div className="text-xs text-ink-500">
                        {robot.companyName || '-'} · {robot.purpose || '-'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {stageBadge(robot.commercializationStage)}
                    <ExternalLink className="w-3.5 h-3.5 text-ink-500 group-hover:text-blue-400" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
