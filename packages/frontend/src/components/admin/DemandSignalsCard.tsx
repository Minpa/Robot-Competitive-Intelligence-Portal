'use client';

import { AlertTriangle, CheckCircle, ExternalLink, Loader2, Play, RefreshCw, Factory } from 'lucide-react';
import { ArgosCard } from '@/components/layout/PageHeader';
import {
  ADMIN_TEXT,
  ORIGIN_LABEL,
  adminCaseMeta,
  adminLastRunSentences,
  adminStatusItems,
  formatCount,
  reviewReasonTexts,
  safeExternalHref,
  type AdminTone,
} from '@/lib/demand-view';
import type { DemandAdminSignal } from '@/types/demand';
import { DEMAND_ADMIN_ACCEPTED_LIMIT, DEMAND_ADMIN_PENDING_LIMIT, useDemandSignalsAdmin, type DemandRunNotice } from './useDemandSignalsAdmin';

const TONE_CLASS: Record<AdminTone, string> = { ok: 'text-pos', warn: 'text-warn', none: 'text-ink-900' };

const NOTICE_TEXT: Record<Exclude<DemandRunNotice, null>, string> = {
  started: ADMIN_TEXT.runStarted,
  already: ADMIN_TEXT.runAlready,
  done: ADMIN_TEXT.runDone,
  timeout: ADMIN_TEXT.runTimeout,
};

/**
 * 관리자 "수요 사례" 카드 — 추출 상태(값마다 풀이 문장), "지금 실행", 검토 대기 목록(승인·반려), 최근 자동 반영 목록(반려).
 * 사례의 요약 문장과 출처 링크만 보여 주고, 요약은 평문으로만 그린다. 외부 링크는 새 탭으로 연다.
 */
export default function DemandSignalsCard() {
  const x = useDemandSignalsAdmin(true);
  const s = x.status;
  // 추출이 꺼져 있으면 수동 실행도 자료를 처리하지 않으므로 버튼을 막고 이유를 문장으로 보여 준다
  const extractionOff = s ? !s.enabled : false;

  const decide = (kind: 'approve' | 'reject', id: string) => {
    const msg = kind === 'approve' ? ADMIN_TEXT.approveConfirm : ADMIN_TEXT.rejectConfirm;
    if (typeof window !== 'undefined' && !window.confirm(msg)) return;
    if (kind === 'approve') x.approve(id);
    else x.reject(id);
  };

  return (
    <div data-testid="demand-signals-card" className="min-w-0">
      <ArgosCard>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 p-4 sm:p-6">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-info-soft">
              <Factory className="h-4 w-4 text-info" />
            </div>
            <h2 className="text-[15px] font-bold text-ink-900">
              {ADMIN_TEXT.title} <span className="font-semibold text-ink-400">/ {ADMIN_TEXT.titleEn}</span>
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => x.refetch()} className="flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-[12px] font-semibold text-ink-700 hover:bg-ink-50">
              <RefreshCw className="h-4 w-4" />
              {ADMIN_TEXT.refresh}
            </button>
            <button
              onClick={() => x.run()}
              disabled={x.running || extractionOff}
              aria-describedby={extractionOff ? 'demand-run-disabled-note' : undefined}
              className="flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-[12px] font-semibold text-white hover:bg-brand-soft disabled:opacity-50"
              data-testid="demand-run-button"
            >
              {x.running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {x.running ? ADMIN_TEXT.running : ADMIN_TEXT.run}
            </button>
          </div>
        </div>

        <div className="space-y-6 p-4 sm:p-6">
          <p className="max-w-[860px] text-[12.5px] leading-[1.7] text-ink-600">{ADMIN_TEXT.intro}</p>

          {extractionOff && (
            <div id="demand-run-disabled-note" className="flex items-start gap-2 rounded-md border border-warn bg-warn-soft p-3 text-[12.5px] leading-[1.6] text-ink-900" role="status" data-testid="demand-run-disabled-note">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
              <span>
                {ADMIN_TEXT.runDisabledNote} {ADMIN_TEXT.runDisabledButton}
              </span>
            </div>
          )}

          {x.error && (
            <div className="text-[12px] text-neg">
              {ADMIN_TEXT.loadError}: {x.error.message}
            </div>
          )}
          {x.runError && (
            <div className="text-[12px] text-neg">
              {ADMIN_TEXT.runFailed}: {x.runError.message}
            </div>
          )}
          {x.actionError && (
            <div className="text-[12px] text-neg">
              {ADMIN_TEXT.actionError}: {x.actionError.message}
            </div>
          )}
          {x.notice && (
            <div className="flex items-start gap-2 rounded-md border border-ink-200 bg-ink-50 p-3 text-[12.5px] text-ink-800" role="status" data-testid="demand-run-notice">
              {x.notice === 'done' ? <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-pos" /> : <Loader2 className={`mt-0.5 h-4 w-4 shrink-0 ${x.running ? 'animate-spin' : ''}`} />}
              <span>{NOTICE_TEXT[x.notice]}</span>
            </div>
          )}

          {x.isLoading && !s && (
            <div className="text-[12.5px] text-ink-500">
              <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
              {ADMIN_TEXT.loading}
            </div>
          )}

          {s && (
            <>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
                {adminStatusItems(s).map((it) => (
                  <div key={it.key} className="min-w-0" data-testid="demand-admin-stat">
                    <dt className="text-[11.5px] font-bold text-ink-500">{it.label}</dt>
                    <dd className="m-0">
                      <span className={`mt-0.5 block text-[15px] font-bold ${TONE_CLASS[it.tone]}`}>{it.value}</span>
                      <span className="mt-0.5 block text-[12px] leading-[1.6] text-ink-600">{it.help}</span>
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="rounded-md border border-ink-200 bg-ink-50 p-3 text-[12.5px] leading-[1.7] text-ink-700" data-testid="demand-admin-last-run">
                <div className="mb-0.5 font-bold text-ink-900">마지막 실행 요약</div>
                {adminLastRunSentences(s.lastRun).map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </>
          )}

          <CaseBlock
            title={ADMIN_TEXT.pendingTitle}
            intro={ADMIN_TEXT.pendingIntro}
            empty={ADMIN_TEXT.pendingEmpty}
            countLine={countLine(x.pendingTotal, x.pending.length, DEMAND_ADMIN_PENDING_LIMIT, '검토 대기')}
            items={x.pending}
            loading={x.isLoading}
            busyId={x.busyId}
            showReasons
            onApprove={(id) => decide('approve', id)}
            onReject={(id) => decide('reject', id)}
            testId="demand-admin-pending"
          />

          <CaseBlock
            title={ADMIN_TEXT.acceptedTitle}
            intro={ADMIN_TEXT.acceptedIntro}
            empty={ADMIN_TEXT.acceptedEmpty}
            countLine={countLine(x.acceptedTotal, x.accepted.length, DEMAND_ADMIN_ACCEPTED_LIMIT, '자동 반영')}
            items={x.accepted}
            loading={x.isLoading}
            busyId={x.busyId}
            onReject={(id) => decide('reject', id)}
            testId="demand-admin-accepted"
          />

          <div className="text-[11px] leading-relaxed text-ink-500">{ADMIN_TEXT.footnote}</div>
        </div>
      </ArgosCard>
    </div>
  );
}

/** 목록 위의 건수 줄 — 전체 건수와 지금 보이는 건수를 함께 적는다 */
function countLine(total: number, shown: number, limit: number, what: string): string {
  if (total <= 0) return '';
  if (total > shown) return `${what} 사례는 모두 ${formatCount(total)}건이며, 최근 날짜 순으로 ${formatCount(Math.min(shown, limit))}건까지 보여 줍니다.`;
  return `${what} 사례는 모두 ${formatCount(total)}건입니다.`;
}

function CaseBlock({
  title,
  intro,
  empty,
  countLine: line,
  items,
  loading,
  busyId,
  showReasons = false,
  onApprove,
  onReject,
  testId,
}: {
  title: string;
  intro: string;
  empty: string;
  countLine: string;
  items: readonly DemandAdminSignal[];
  loading: boolean;
  busyId: string | undefined;
  showReasons?: boolean;
  onApprove?: (id: string) => void;
  onReject: (id: string) => void;
  testId: string;
}) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <h3 className="text-[13.5px] font-bold text-ink-900">{title}</h3>
      <p className="mt-0.5 max-w-[860px] text-[12.5px] leading-[1.7] text-ink-600">{intro}</p>
      {line && <p className="mt-1 text-[12.5px] font-semibold text-ink-800">{line}</p>}
      {!loading && items.length === 0 && <p className="mt-2 text-[12.5px] text-ink-500">{empty}</p>}
      {items.length > 0 && (
        <ul className="m-0 mt-2 list-none divide-y divide-ink-100 rounded-md border border-ink-200 p-0">
          {items.map((it) => {
            const href = safeExternalHref(it.sourceUrl);
            return (
              <li key={it.id} className="flex min-w-0 flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 text-[12.5px] leading-[1.6]">
                  {/* 요약은 평문으로만 그린다 */}
                  <p className="whitespace-pre-wrap break-words text-[13px] font-semibold text-ink-900">{it.summaryKo}</p>
                  <p className="mt-0.5 text-ink-600">
                    {adminCaseMeta(it)}
                    {ORIGIN_LABEL[it.origin] ? ` · ${ORIGIN_LABEL[it.origin]}` : ''}
                  </p>
                  <p className="mt-0.5 flex min-w-0 items-start gap-1.5 text-ink-700">
                    <span className="shrink-0 text-ink-500">원문</span>
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="min-w-0 break-words underline decoration-ink-300 underline-offset-2 hover:decoration-ink-700">
                        {it.sourceTitle}
                        <ExternalLink className="ml-1 inline h-3 w-3 align-[-1px]" aria-label="새 탭에서 열림" />
                      </a>
                    ) : (
                      <span className="min-w-0 break-words">{it.sourceTitle}</span>
                    )}
                  </p>
                  {showReasons && (
                    <div className="mt-1.5">
                      <span className="font-semibold text-ink-800">{ADMIN_TEXT.reasonsLabel}</span>
                      <ul className="m-0 mt-0.5 list-disc space-y-0.5 pl-5 text-ink-700">
                        {reviewReasonTexts(it.reviewReasons).map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  {onApprove && (
                    <button onClick={() => onApprove(it.id)} disabled={busyId === it.id} className="rounded-md bg-pos px-2.5 py-1 text-[12px] font-semibold text-white disabled:opacity-50">
                      {ADMIN_TEXT.approve}
                    </button>
                  )}
                  <button onClick={() => onReject(it.id)} disabled={busyId === it.id} className="rounded-md border border-neg px-2.5 py-1 text-[12px] font-semibold text-neg disabled:opacity-50">
                    {ADMIN_TEXT.reject}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
