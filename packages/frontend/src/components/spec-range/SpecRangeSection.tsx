'use client';

import { Component, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  SPEC_RANGE_QUERY_KEY,
  SPEC_RANGE_SECTION_ID,
  SPEC_RANGE_TEXT,
  activeMetric,
  groupHeading,
  isUsableSpecRange,
  methodLinesOf,
  type RowMetric,
  type SpecRangeTab,
} from '@/lib/spec-range-view';
import type { SpecRangeGroup, SpecRangeResponse } from '@/types/spec-range';
import { SpecRangeRow } from './SpecRangeRow';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info';
const TITLE_ID = `${SPEC_RANGE_SECTION_ID}-title`;

/** 분절 버튼 — 눌린 상태를 aria-pressed 로 알린다(색에만 기대지 않는다) */
function Segment({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'cursor-pointer rounded-lg px-3 py-1.5 text-sm transition-colors',
        FOCUS,
        active ? 'bg-ink-900 font-semibold text-[#fff]' : 'bg-ink-100 text-ink-700 hover:bg-ink-200',
      )}
    >
      {children}
    </button>
  );
}

/** 묶음 목록(그림 하나). 지표가 바뀌면 펼침 상태는 지표별로 따로 기억한다 */
function Rows({ metric, groups, heading, expandedKeys, toggle, noSourceText }: { metric: RowMetric; groups: SpecRangeGroup[]; heading: string; expandedKeys: Set<string>; toggle: (key: string) => void; noSourceText: string }) {
  return (
    <div className="min-w-0">
      <h4 className="m-0 mb-1 text-[12.5px] font-medium text-ink-600">{heading}</h4>
      <ul className="m-0 grid list-none p-0" aria-label={`${heading}별 ${metric.label}`}>
        {groups.map((g) => {
          const key = `${metric.id}:${g.id}`;
          return <SpecRangeRow key={key} metric={metric} group={g} expanded={expandedKeys.has(key)} onToggle={() => toggle(key)} noSourceText={noSourceText} />;
        })}
      </ul>
    </div>
  );
}

export function SpecRangeView({ data }: { data: SpecRangeResponse }) {
  const [tab, setTab] = useState<SpecRangeTab>('actuator');
  const [metricId, setMetricId] = useState<string>(data.actuator.metrics[0]?.id ?? 'peak_torque');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const metric = activeMetric(data, tab, metricId);
  const lines = methodLinesOf(data, tab);
  const panelId = `${SPEC_RANGE_SECTION_ID}-panel`;
  const noSource = data.text.noSourceUrl;
  return (
    <>
      <p className="m-0 text-xs font-medium text-ink-500">{SPEC_RANGE_TEXT.kicker}</p>
      <div role="group" aria-label={SPEC_RANGE_TEXT.tabsLabel} className="mt-2 flex flex-wrap gap-2" data-testid="spec-range-tabs">
        <Segment active={tab === 'actuator'} onClick={() => setTab('actuator')}>
          {SPEC_RANGE_TEXT.tabActuator}
        </Segment>
        <Segment active={tab === 'hand'} onClick={() => setTab('hand')}>
          {SPEC_RANGE_TEXT.tabHand}
        </Segment>
      </div>
      <div id={panelId} className="min-w-0">
        <h2 id={TITLE_ID} className="mb-0 mt-3 break-keep font-serif text-[19px] font-semibold leading-[1.45] tracking-tight text-ink-900" data-testid="spec-range-title">
          {metric.headline}
        </h2>
        {tab === 'actuator' ? (
          <div role="group" aria-label={SPEC_RANGE_TEXT.metricsLabel} className="mt-3 flex flex-wrap gap-2">
            {data.actuator.metrics.map((m) => (
              <Segment key={m.id} active={m.id === metric.id} onClick={() => setMetricId(m.id)}>
                {m.label}
              </Segment>
            ))}
          </div>
        ) : (
          <div className="mt-2 grid gap-1 text-[13.5px] text-ink-600">
            <p className="m-0 break-keep" data-testid="spec-range-hand-intro">
              {data.text.handIntro}
            </p>
            <p className="m-0 break-keep" data-testid="spec-range-hand-coverage">
              {data.hand.coverageText}
            </p>
          </div>
        )}
        <div className="mt-3 grid min-w-0 gap-4" aria-label={SPEC_RANGE_TEXT.figureLabel}>
          <Rows metric={metric} groups={metric.groups} heading={groupHeading(metric.groupBy)} expandedKeys={expandedKeys} toggle={toggle} noSourceText={noSource} />
          {tab === 'hand' && (
            <Rows
              metric={{ id: 'grip_force', label: data.hand.gripForce.label, groupBy: 'handType' }}
              groups={[data.hand.gripForce]}
              heading={SPEC_RANGE_TEXT.gripHeading}
              expandedKeys={expandedKeys}
              toggle={toggle}
              noSourceText={noSource}
            />
          )}
        </div>
        <p className="m-0 mt-3 break-keep text-[12.5px] text-ink-600" data-testid="spec-range-readhow">
          {data.text.readHow}
        </p>
        <details className="mt-3 min-w-0 border-t border-ink-200 pt-3 text-[13px] text-ink-600" data-testid="spec-range-method">
          <summary className={cn('w-fit cursor-pointer rounded-[3px] font-medium text-ink-700', FOCUS)}>{data.text.methodTitle}</summary>
          <ul className="m-0 mt-2 grid list-disc gap-1 pl-[18px]">
            {lines.map((l) => (
              <li key={l} className="break-keep">
                {l}
              </li>
            ))}
          </ul>
        </details>
      </div>
    </>
  );
}

/** 구역 안에서 그리다 예외가 나도 페이지 나머지는 유지한다 */
export class SpecRangeBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <SpecRangeErrorBody /> : this.props.children;
  }
}

function SpecRangeErrorBody() {
  return (
    <>
      <h2 id={TITLE_ID} className="m-0 text-lg font-semibold text-ink-900">
        {SPEC_RANGE_TEXT.kicker}
      </h2>
      <p className="m-0 mt-2 text-sm text-ink-600" role="status" data-testid="spec-range-error">
        {SPEC_RANGE_TEXT.error}
      </p>
    </>
  );
}

/**
 * 공개 사양 범위 구역(#spec-range) — 경쟁 제품이 액추에이터 사양(핸드는 참고)을 어디까지 공개했는지 범위 막대와 근거 목록으로 보여 준다.
 * 아래 부품 목록의 필터와 독립적으로 동작한다.
 */
export function SpecRangeSection() {
  const { data, isLoading, isError } = useQuery({ queryKey: SPEC_RANGE_QUERY_KEY, queryFn: () => api.getSpecRanges(), staleTime: 5 * 60_000 });
  return (
    <section id={SPEC_RANGE_SECTION_ID} data-testid="spec-range" aria-label={SPEC_RANGE_TEXT.kicker} className="mb-6 min-w-0 scroll-mt-4 rounded-xl border border-ink-100 bg-white p-5">
      {isLoading ? (
        <p className="m-0 text-sm text-ink-600" role="status">
          {SPEC_RANGE_TEXT.loading}
        </p>
      ) : isError || !isUsableSpecRange(data) ? (
        <SpecRangeErrorBody />
      ) : (
        <SpecRangeBoundary>
          <SpecRangeView data={data} />
        </SpecRangeBoundary>
      )}
    </section>
  );
}
