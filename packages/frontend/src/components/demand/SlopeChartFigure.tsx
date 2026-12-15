'use client';

import { cn } from '@/lib/utils';
import { REPORT_COLOR } from '@/lib/demand-view';
import { SLOPE_MAX_WIDTH, slopeChartLayout, type SlopeInputRow } from '@/lib/demand-report-view';
import type { DemandRecentSection } from '@/types/demand-report';
import { JumpButton } from './JumpButton';
import { ReportSection } from './ReportSection';
import { useContainerWidth } from './useContainerWidth';

const pct = (v: number, total: number) => `${(v / total) * 100}%`;

/**
 * 이 그림 안의 숫자 단추만 터치 영역을 24px 이상으로 한다(보이는 모양은 그대로).
 * 칸 높이가 24px 인 곳(왼쪽 숫자, 한 줄 라벨)은 단추 자체를 24px 높이로 두고 가로로만 넓힌다 — 세로로 넘치지 않아 이웃 칸을 가로채지 않는다.
 * 두 줄 라벨의 오른쪽 숫자(줄 높이 16px)는 위아래 4px 씩 넓힌다. 블록 아래쪽 여백(6px)과 위쪽 글자 줄 안에 머물러 다른 단추와 겹치지 않는다(slopeTouchBoxes 로 계산·검증).
 */
const TOUCH_BOX = "relative inline-flex h-6 items-center before:absolute before:-inset-x-2 before:inset-y-0 before:content-['']";
const TOUCH_PAD = "relative before:absolute before:-inset-x-2 before:-inset-y-1 before:content-['']";

/** 두 줄 라벨 옆에 붙이는 선 모양 표식 길이 */
const MARKER_LEN = 12;

/** 그림을 글자로 옮긴 한 문장 — 제목과 형태별 앞·최근 건수, 방향 */
export function slopeAriaLabel(section: DemandRecentSection): string {
  const parts = section.rows.map((r) => `${r.label}: 앞 ${r.previous.count}건, 최근 ${r.recent.count}건, ${r.direction.label}`);
  return [section.title, ...parts].join('. ') + '.';
}

/**
 * 최근 변화 — 앞 2분기에서 최근 2분기로 가는 형태별 선(슬로프 차트).
 * 선과 점은 SVG, 숫자 단추와 형태 이름은 SVG 위에 겹친 HTML 이다(단추가 접근성 트리에서 사라지지 않게).
 * 선은 무채색이며 가장 많이 늘어난 형태 하나만 강조색, 줄어든 형태는 점선이다. 같은 숫자를 표로도 볼 수 있다.
 */
export function SlopeChartFigure({ section }: { section: DemandRecentSection }) {
  const [hostRef, width] = useContainerWidth(SLOPE_MAX_WIDTH);
  const inputs: SlopeInputRow[] = section.rows.map((r) => ({
    formFactor: r.formFactor,
    label: r.label,
    previous: r.previous.count,
    recent: r.recent.count,
    direction: r.direction.id,
    emphasis: r.emphasis,
    changeText: r.changeText,
  }));
  const L = slopeChartLayout(inputs, width, section.previousLabel, section.recentLabel, section.recentProgress.elapsedDays);
  const hasRows = section.rows.length > 0;
  const hasHold = section.holds.length > 0 || !!section.noCaseText;
  const drawOrder = [...L.rows].sort((a, b) => Number(a.emphasis) - Number(b.emphasis));

  return (
    <ReportSection section={section}>
      <div ref={hostRef}>
        {hasRows && (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[12.5px] text-ink-600" data-testid="demand-slope-legend">
              {section.rows.some((r) => r.emphasis) && (
                <span className="inline-flex items-center gap-1.5">
                  <i aria-hidden className="inline-block h-[3px] w-4 rounded-[2px]" style={{ backgroundColor: REPORT_COLOR.field }} />
                  {section.legend.emphasis}
                </span>
              )}
              {section.rows.some((r) => r.direction.id === 'falling') && (
                <span className="inline-flex items-center gap-1.5">
                  <svg aria-hidden width="18" height="4" className="block">
                    <line x1="0" x2="18" y1="2" y2="2" className="stroke-ink-500" strokeWidth={1.5} strokeDasharray="5 4" />
                  </svg>
                  {section.legend.falling}
                </span>
              )}
              {hasHold && <span>{section.legend.hold}</span>}
            </div>
            <div className="relative" style={{ maxWidth: L.width }} data-testid="demand-slope-chart">
              <svg viewBox={`0 0 ${L.width} ${L.height}`} role="img" aria-label={slopeAriaLabel(section)} className="block h-auto w-full" data-testid="demand-slope-svg">
                {L.headerLeft.map((t, i) => (
                  <text key={`l${i}`} className="fill-ink-600 text-[12px]" x={L.leftX} y={14 + i * 16} textAnchor="middle">
                    {t}
                  </text>
                ))}
                {L.headerRight.map((t, i) => (
                  <text key={`r${i}`} className={i === L.headerRight.length - 1 ? 'fill-ink-900 text-[12px] font-medium' : 'fill-ink-600 text-[12px]'} x={L.rightX + 8} y={14 + i * 16} textAnchor="start">
                    {t}
                  </text>
                ))}
                {drawOrder.map((r) => (
                  <g key={r.formFactor} data-testid="demand-slope-line" data-direction={r.direction} data-emphasis={r.emphasis ? 'true' : 'false'}>
                    {r.prevConnector && <line className="stroke-ink-300" strokeWidth={1.5} x1={L.leftX - 3} x2={L.leftX - 7} y1={r.yPrevPoint} y2={r.yPrevLabel} />}
                    {r.recentConnector && <line className="stroke-ink-300" strokeWidth={1.5} x1={L.rightX + 3} x2={L.rightX + (L.oneLine ? 7 : 8)} y1={r.yRecentPoint} y2={r.yRecentLabel} />}
                    {!L.oneLine && (
                      <line
                        data-testid="demand-slope-marker"
                        x1={L.rightX + 8}
                        x2={L.rightX + 8 + MARKER_LEN}
                        y1={r.yRecentLabel}
                        y2={r.yRecentLabel}
                        className={r.emphasis ? undefined : 'stroke-ink-500'}
                        stroke={r.emphasis ? REPORT_COLOR.field : undefined}
                        strokeWidth={r.emphasis ? 3 : 1.5}
                        strokeDasharray={r.direction === 'falling' ? '4 3' : undefined}
                        strokeLinecap="round"
                      />
                    )}
                    <line
                      x1={L.leftX}
                      y1={r.yPrevPoint}
                      x2={L.rightX}
                      y2={r.yRecentPoint}
                      className={r.emphasis ? undefined : 'stroke-ink-500'}
                      stroke={r.emphasis ? REPORT_COLOR.field : undefined}
                      strokeWidth={r.emphasis ? 3 : 1.5}
                      strokeDasharray={r.direction === 'falling' ? '5 4' : undefined}
                      strokeLinecap="round"
                    />
                    <circle cx={L.leftX} cy={r.yPrevPoint} r={r.emphasis ? 4 : 3} className={r.emphasis ? undefined : 'fill-ink-500'} fill={r.emphasis ? REPORT_COLOR.field : undefined} />
                    <circle cx={L.rightX} cy={r.yRecentPoint} r={r.emphasis ? 4 : 3} className={r.emphasis ? undefined : 'fill-ink-500'} fill={r.emphasis ? REPORT_COLOR.field : undefined} />
                  </g>
                ))}
              </svg>
              {L.rows.map((r) => {
                const src = section.rows[r.index]!;
                return (
                  <div key={src.formFactor} data-testid="demand-slope-row" data-form-factor={src.formFactor}>
                    <div
                      className="absolute text-right text-[13.5px] font-bold leading-[24px] text-ink-900"
                      style={{ left: 0, width: pct(L.leftX - 8, L.width), top: pct(r.yPrevLabel - L.leftBoxH / 2, L.height), height: L.leftBoxH }}
                    >
                      <JumpButton jump={src.previous} className={TOUCH_BOX} />
                    </div>
                    <div
                      className={`absolute text-[13px] leading-[16px] ${r.emphasis ? 'font-semibold' : 'text-ink-900'}`}
                      style={{ left: pct(L.rightX + 8 + L.labelOffset, L.width), width: pct(L.labelW - L.labelOffset, L.width), top: pct(r.yRecentLabel - r.blockH / 2, L.height), color: r.emphasis ? REPORT_COLOR.field : undefined }}
                    >
                      {L.oneLine ? (
                        <div className="whitespace-nowrap leading-[24px] tabular-nums" data-testid="demand-slope-oneline">
                          <span>{src.label}</span>{' '}
                          <JumpButton jump={src.recent} className={cn(TOUCH_BOX, r.emphasis ? 'font-bold' : 'font-bold text-ink-900')} />건 <span data-testid="demand-slope-change">{src.changeText}</span>
                        </div>
                      ) : (
                        <>
                          {r.nameLines.map((t, i) => (
                            <div key={i} className="whitespace-nowrap">
                              {t}
                            </div>
                          ))}
                          <div className="whitespace-nowrap tabular-nums">
                            <JumpButton jump={src.recent} className={cn(TOUCH_PAD, r.emphasis ? 'font-bold' : 'font-bold text-ink-900')} />건 <span data-testid="demand-slope-change">{src.changeText}</span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {(section.holds.length > 0 || section.noCaseText) && (
          <div className="mt-2 text-[13px] leading-[1.6] text-ink-700">
            {section.holds.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5" data-testid="demand-slope-holds">
                {section.holds.map((h) => (
                  <li key={h.formFactor}>{h.text}</li>
                ))}
              </ul>
            )}
            {section.noCaseText && <p className="mt-1" data-testid="demand-slope-nocase">{section.noCaseText}</p>}
          </div>
        )}
        {section.emptyText && (
          <p className="text-[13px] leading-[1.6] text-ink-700" data-testid="demand-slope-empty">
            {section.emptyText}
          </p>
        )}

        {(hasRows || section.holds.length > 0) && (
          <details className="mt-2 text-[13px]">
            <summary className="w-fit cursor-pointer text-ink-600">{section.tableSummary}</summary>
            <div className="overflow-x-auto">
              <table className="border-collapse text-[13px] tabular-nums" data-testid="demand-slope-table">
                <thead>
                  <tr className="text-ink-600">
                    <th className="px-2.5 py-1.5 text-left font-medium">로봇 형태</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">앞 2분기 ({section.previousLabel})</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">최근 2분기 ({section.recentLabel})</th>
                    <th className="px-2.5 py-1.5 text-left font-medium">변화</th>
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((r) => (
                    <tr key={r.formFactor} className="border-t border-ink-200">
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{r.label}</td>
                      <td className="px-2.5 py-1.5 text-right">
                        <JumpButton jump={r.previous} />
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        <JumpButton jump={r.recent} />
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{r.changeText}</td>
                    </tr>
                  ))}
                  {section.holds.map((h) => (
                    <tr key={h.formFactor} className="border-t border-ink-200">
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{h.label}</td>
                      <td className="px-2.5 py-1.5 text-right">
                        <JumpButton jump={h.previous} />
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        <JumpButton jump={h.recent} />
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-left">판단 보류</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
    </ReportSection>
  );
}

