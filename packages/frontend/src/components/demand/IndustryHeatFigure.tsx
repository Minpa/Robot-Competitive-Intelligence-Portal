'use client';

import { heatStyle } from '@/lib/demand-report-view';
import type { DemandIndustrySection } from '@/types/demand-report';
import { JumpButton } from './JumpButton';
import { ReportSection } from './ReportSection';

/** 산업별 히트맵 — 칸의 숫자가 사례 수이고 색이 진할수록 많다. 빈칸은 "–". 표가 넓으면 표 안에서만 좌우로 민다 */
export function IndustryHeatFigure({ section }: { section: DemandIndustrySection }) {
  return (
    <ReportSection section={section}>
      <div className="overflow-x-auto" data-testid="demand-heat-scroll" role="region" aria-label="형태와 산업별 사례 수 표" tabIndex={0}>
        <table className="w-full min-w-[460px] border-separate border-spacing-[3px] text-[13px] tabular-nums" data-testid="demand-heat">
          <thead>
            <tr>
              <th scope="col" className="p-0">
                <span className="sr-only">로봇 형태</span>
              </th>
              {section.industries.map((i) => (
                <th key={i.id} scope="col" className="px-2.5 py-1.5 text-center font-medium text-ink-600">
                  {i.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {section.rows.map((r) => (
              <tr key={r.formFactor}>
                <th scope="row" className="whitespace-nowrap px-2.5 py-1.5 text-left font-medium text-ink-900">
                  {r.label}
                </th>
                {r.cells.map((c, idx) => {
                  const ind = section.industries[idx];
                  if (!c) {
                    return (
                      <td key={ind?.id ?? idx} className="h-[34px] min-w-[52px] rounded-[6px] bg-ink-50 text-center font-medium text-ink-500">
                        <span aria-label="사례 없음">–</span>
                      </td>
                    );
                  }
                  const st = heatStyle(c.level);
                  return (
                    <td key={ind?.id ?? idx} data-level={c.level} className="h-[34px] min-w-[52px] rounded-[6px] p-0 text-center font-medium" style={st}>
                      <JumpButton jump={c.jump} label={c.jump.label} className="block h-[34px] w-full rounded-[6px] leading-[34px] no-underline hover:text-inherit hover:underline" />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ReportSection>
  );
}
