'use client';

/**
 * 폼팩터별 수요 — 공개 자료에서 모은 수요 사례를 한 편의 리포트로 보여 주는 화면.
 *
 * 구성(위→아래): 결론 제목과 머리(메타·새 사례·목차) → 핵심 숫자 → 요약 → 검토 제안 → 형태별 → 분기별 → 산업별
 * → 요구 수준 → 규모 → 반대되는 움직임 → 사례 목록 → 접힌 방법. 화면의 문장과 숫자는 /api/demand/report 가 준 것을 그대로 쓰고,
 * 숫자를 누르면 서버가 함께 준 조건으로 사례 목록만 바뀐다. 반영된 사례가 0건이면 빈 상태 화면을 보여 준다.
 */

import { useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { PageHeader } from '@/components/layout/PageHeader';
import { DEMAND_DEFAULT_MONTHS, DEMAND_TEXT } from '@/lib/demand-view';
import type { DemandMonths } from '@/types/demand-report';
import { CaseListSection } from '@/components/demand/CaseListSection';
import { CounterSection } from '@/components/demand/CounterSection';
import { DemandEmptyState } from '@/components/demand/DemandEmptyState';
import { FormCompareFigure } from '@/components/demand/FormCompareFigure';
import { IndustryHeatFigure } from '@/components/demand/IndustryHeatFigure';
import { KeyFigures } from '@/components/demand/KeyFigures';
import { MethodDetails } from '@/components/demand/MethodDetails';
import { ProposalSection } from '@/components/demand/ProposalSection';
import { QuarterChartFigure } from '@/components/demand/QuarterChartFigure';
import { PeriodToggle, ReportHead } from '@/components/demand/ReportHead';
import { ReportNavProvider } from '@/components/demand/ReportNav';
import { RequirementSection } from '@/components/demand/RequirementSection';
import { SlopeChartFigure } from '@/components/demand/SlopeChartFigure';
import { ScaleSection } from '@/components/demand/ScaleSection';
import { TakeawayList } from '@/components/demand/TakeawayList';
import { useDemandReport } from '@/components/demand/useDemand';

export default function DemandPage() {
  const [months, setMonths] = useState<DemandMonths>(DEMAND_DEFAULT_MONTHS);
  const query = useDemandReport(months);
  const r = query.data;
  const showReport = Boolean(r) && !r!.empty && !r!.periodEmpty;

  return (
    <AuthGuard>
      <div className="mx-auto min-w-0 max-w-[940px] break-keep [overflow-wrap:break-word]" data-testid="demand-page">
        {/* 결론 문장이 곧 페이지 제목이다. 데이터가 오기 전에는 화면 이름을 보여 준다 */}
        <div className="[word-break:keep-all] [&_h1]:text-[28px] [&_h1]:leading-[1.3] max-[520px]:[&_h1]:text-[23px]">
          <PageHeader module={`PRODUCTION WATCH · ${DEMAND_TEXT.pageTitle}`} titleKo={r && !r.empty ? r.head.title : DEMAND_TEXT.pageTitle} />
        </div>

        <ReportNavProvider months={months} enabled={showReport}>
          <div className="-mt-3 min-w-0 space-y-8">
            {query.isLoading && (
              <div className="flex items-center gap-2 rounded-[10px] border border-ink-200 bg-white px-4 py-8 text-[13.5px] text-ink-600" role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                {DEMAND_TEXT.loading}
              </div>
            )}

            {query.error && !r && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-neg bg-neg-soft px-4 py-4 text-[13.5px] text-ink-900" role="alert">
                <span className="flex min-w-0 items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-neg" aria-hidden />
                  <span className="min-w-0">
                    {DEMAND_TEXT.error} ({(query.error as Error).message})
                  </span>
                </span>
                <button type="button" onClick={() => query.refetch()} className="inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-ink-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-ink-900 hover:bg-ink-50">
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                  {DEMAND_TEXT.retry}
                </button>
              </div>
            )}

            {r && r.empty && (
              <>
                <PeriodToggle months={months} onChange={setMonths} busy={query.isFetching} />
                <DemandEmptyState />
                <MethodDetails method={r.method} />
              </>
            )}

            {r && !r.empty && r.periodEmpty && (
              <>
                <ReportHead head={r.head} months={months} onMonthsChange={setMonths} busy={query.isFetching} showToc={false} />
                <p className="rounded-[10px] border border-dashed border-ink-300 bg-white px-4 py-6 text-[13.5px] leading-[1.7] text-ink-700" data-testid="demand-period-empty">
                  {DEMAND_TEXT.periodEmpty}
                </p>
                <MethodDetails method={r.method} />
              </>
            )}

            {r && showReport && (
              <article
                className={`flex min-w-0 flex-col gap-9 rounded-[14px] border border-ink-200 bg-white p-[clamp(18px,4vw,36px)] transition-opacity ${query.isPlaceholderData ? 'opacity-60' : ''}`}
                data-testid="demand-report"
                aria-busy={query.isPlaceholderData}
              >
                <ReportHead head={r.head} months={months} onMonthsChange={setMonths} busy={query.isFetching} />
                <KeyFigures kpis={r.kpis} />
                <TakeawayList takeaways={r.takeaways} />
                <ProposalSection proposals={r.proposals} />
                <FormCompareFigure section={r.sections.form} />
                <SlopeChartFigure section={r.sections.recent} />
                <QuarterChartFigure section={r.sections.quarter} />
                <IndustryHeatFigure section={r.sections.industry} />
                {r.sections.requirement && <RequirementSection section={r.sections.requirement} />}
                <ScaleSection section={r.sections.scale} />
                <CounterSection counter={r.counter} />
                <CaseListSection />
                <MethodDetails method={r.method} />
              </article>
            )}
          </div>
        </ReportNavProvider>
      </div>
    </AuthGuard>
  );
}
