'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle, Loader2, Play, RefreshCw, Sparkles } from 'lucide-react';
import { ArgosCard } from '@/components/layout/PageHeader';
import { ANALYSIS_TEXT, SPEC_COVERAGE_ROWS, analysisSkippedText, analysisStatusItems, analysisWarningText, formatCount, type AdminTone } from '@/lib/demand-view';
import type { DemandAnalysisItem, DemandSpecCoverage } from '@/types/demand-report';
import { useDemandAnalysisAdmin, type AnalysisNotice } from './useDemandAnalysisAdmin';

const TONE_CLASS: Record<AdminTone, string> = { ok: 'text-pos', warn: 'text-warn', none: 'text-ink-900' };

const NOTICE_TEXT: Record<Exclude<AnalysisNotice, null>, string> = {
  started: ANALYSIS_TEXT.generateStarted,
  done: ANALYSIS_TEXT.generateDone,
  timeout: ANALYSIS_TEXT.generateTimeout,
  published: ANALYSIS_TEXT.published,
  unpublished: ANALYSIS_TEXT.unpublished,
  conflict: ANALYSIS_TEXT.conflict,
};

function CoverageTable({ c }: { c: DemandSpecCoverage }) {
  const values = c as unknown as Record<string, number>;
  return (
    <div data-testid="demand-spec-coverage">
      <h3 className="text-[13px] font-bold text-ink-900">{ANALYSIS_TEXT.coverageTitle}</h3>
      <p className="mt-1 max-w-[860px] text-[12px] leading-[1.6] text-ink-600">{ANALYSIS_TEXT.coverageIntro}</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[320px] border-collapse text-[12.5px] tabular-nums">
          <thead>
            <tr className="text-ink-500">
              <th className="py-1 pr-3 text-left font-medium">{ANALYSIS_TEXT.coverageItem}</th>
              <th className="py-1 text-right font-medium">{ANALYSIS_TEXT.coverageCount}</th>
            </tr>
          </thead>
          <tbody>
            {SPEC_COVERAGE_ROWS.map((r) => {
              const v = values[r.key] ?? 0;
              const base = r.base ? values[r.base] : null;
              return (
                <tr key={r.key} className="border-t border-ink-100">
                  <td className="py-1 pr-3 text-ink-800">{r.label}</td>
                  <td className="py-1 text-right font-semibold text-ink-900">
                    {formatCount(v)}
                    {base !== null && <span className="ml-1 font-normal text-ink-500">/ {formatCount(base)}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ItemRow({ item, editable, saving, onSave }: { item: DemandAnalysisItem; editable: boolean; saving: boolean; onSave: (edits: Record<string, string | null>) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const hidden = item.editedText === '' || (item.editedText === null && item.effectiveText === '');
  const edited = item.editedText !== null;
  const len = (draft ?? item.effectiveText).length;
  const over = len > item.maxChars;
  return (
    <li className="min-w-0 rounded-md border border-ink-200 p-3" data-testid="demand-analysis-item" data-path={item.path}>
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[12.5px] text-ink-900">{item.label}</b>
        {edited && !hidden && <span className="rounded-[4px] border border-info px-1.5 text-[11px] text-info">{ANALYSIS_TEXT.edited}</span>}
        {hidden && <span className="rounded-[4px] border border-ink-400 px-1.5 text-[11px] text-ink-600">{ANALYSIS_TEXT.hidden}</span>}
      </div>
      <dl className="mt-2 grid gap-2 text-[12.5px] leading-[1.6]">
        <div>
          <dt className="text-[11.5px] font-bold text-ink-500">{ANALYSIS_TEXT.aiText}</dt>
          <dd className="m-0 text-ink-700">{item.aiText}</dd>
        </div>
        <div>
          <dt className="text-[11.5px] font-bold text-ink-500">{ANALYSIS_TEXT.currentText}</dt>
          {draft !== null ? (
            <dd className="m-0">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                aria-label={`${item.label} ${ANALYSIS_TEXT.currentText}`}
                className="w-full rounded-md border border-ink-300 p-2 text-[12.5px] text-ink-900 focus:border-ink-600 focus:outline-none"
              />
            </dd>
          ) : (
            <dd className="m-0 text-ink-900">{hidden ? ANALYSIS_TEXT.hiddenNote : item.effectiveText}</dd>
          )}
          <dd className={`m-0 mt-0.5 text-[11.5px] tabular-nums ${over ? 'text-neg' : 'text-ink-500'}`} data-testid="demand-analysis-count">
            {len} / {item.maxChars}
          </dd>
        </div>
      </dl>
      {item.warnings.length > 0 && (
        <ul className="m-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0">
          {item.warnings.map((w) => (
            <li key={w} className="rounded-[4px] border border-warn bg-warn-soft px-1.5 py-px text-[11.5px] text-ink-900">
              {analysisWarningText(w)}
            </li>
          ))}
        </ul>
      )}
      {item.facts.length > 0 && (
        <details className="mt-2 text-[12px] text-ink-700">
          <summary className="w-fit cursor-pointer select-none font-semibold">{ANALYSIS_TEXT.facts}</summary>
          <ul className="m-0 mt-1 list-disc space-y-0.5 pl-5">
            {item.facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </details>
      )}
      {editable && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {draft !== null ? (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  onSave({ [item.path]: draft });
                  setDraft(null);
                }}
                className="rounded-lg bg-brand px-3 py-1.5 text-[12px] font-semibold text-[#fff] hover:bg-brand-soft disabled:opacity-50"
              >
                {ANALYSIS_TEXT.save}
              </button>
              <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-ink-200 px-3 py-1.5 text-[12px] font-semibold text-ink-700 hover:bg-ink-50">
                {ANALYSIS_TEXT.cancel}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setDraft(hidden ? item.aiText : item.effectiveText)} className="rounded-lg border border-ink-200 px-3 py-1.5 text-[12px] font-semibold text-ink-700 hover:bg-ink-50">
                {ANALYSIS_TEXT.edit}
              </button>
              {edited && (
                <button type="button" disabled={saving} onClick={() => onSave({ [item.path]: null })} className="rounded-lg border border-ink-200 px-3 py-1.5 text-[12px] font-semibold text-ink-700 hover:bg-ink-50 disabled:opacity-50">
                  {ANALYSIS_TEXT.revert}
                </button>
              )}
              {!hidden && (
                <button type="button" disabled={saving} onClick={() => onSave({ [item.path]: '' })} className="rounded-lg border border-ink-200 px-3 py-1.5 text-[12px] font-semibold text-ink-700 hover:bg-ink-50 disabled:opacity-50">
                  {ANALYSIS_TEXT.hide}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * 관리자 "수요 분석 문장" 카드 — 상태(규칙 버전·마지막 생성·활성 초안·발행본), 공개 사양 보유 현황,
 * 초안 항목 검토(편집·되돌리기·숨기기), 발행과 발행 취소, 지금 생성. 문장은 평문으로만 그린다.
 */
export default function DemandAnalysisCard() {
  const x = useDemandAnalysisAdmin(true);
  const s = x.status;
  const d = x.detail;
  const isDraft = d?.publishState === 'draft';
  const isPublished = d?.publishState === 'published';
  const blocked = Boolean(x.publishViolations && x.publishViolations.length > 0);
  const generateOff = s ? !s.enabled || !s.apiKeyConfigured : false;

  const confirmThen = (msg: string, run: () => void) => {
    if (typeof window !== 'undefined' && !window.confirm(msg)) return;
    run();
  };

  return (
    <div data-testid="demand-analysis-card" className="min-w-0">
      <ArgosCard>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 p-4 sm:p-6">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-info-soft">
              <Sparkles className="h-4 w-4 text-info" />
            </div>
            <h2 className="text-[15px] font-bold text-ink-900">
              {ANALYSIS_TEXT.title} <span className="font-semibold text-ink-400">/ {ANALYSIS_TEXT.titleEn}</span>
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => x.refetch()} className="flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-[12px] font-semibold text-ink-700 hover:bg-ink-50">
              <RefreshCw className="h-4 w-4" />
              {ANALYSIS_TEXT.refresh}
            </button>
            <button
              onClick={() => x.generate()}
              disabled={x.generating || generateOff}
              className="flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-[12px] font-semibold text-[#fff] hover:bg-brand-soft disabled:opacity-50"
              data-testid="demand-analysis-generate"
            >
              {x.generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {x.generating ? ANALYSIS_TEXT.generating : ANALYSIS_TEXT.generate}
            </button>
          </div>
        </div>

        <div className="space-y-6 p-4 sm:p-6">
          <p className="max-w-[860px] text-[12.5px] leading-[1.7] text-ink-600">{ANALYSIS_TEXT.intro}</p>

          {x.error && (
            <div className="text-[12px] text-neg">
              {ANALYSIS_TEXT.loadError}: {x.error.message}
            </div>
          )}
          {x.generateError && (
            <div className="text-[12px] text-neg">
              {ANALYSIS_TEXT.generateFailed}: {x.generateError.message}
            </div>
          )}
          {x.actionError && (
            <div className="text-[12px] text-neg">
              {ANALYSIS_TEXT.actionError}: {x.actionError.message}
            </div>
          )}
          {x.skipped && (
            <div className="flex items-start gap-2 rounded-md border border-warn bg-warn-soft p-3 text-[12.5px] leading-[1.6] text-ink-900" role="status" data-testid="demand-analysis-skipped">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
              <span>{analysisSkippedText(x.skipped)}</span>
            </div>
          )}
          {x.notice && (
            <div className="flex items-start gap-2 rounded-md border border-ink-200 bg-ink-50 p-3 text-[12.5px] text-ink-800" role="status" data-testid="demand-analysis-notice">
              {x.notice === 'started' ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /> : <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-pos" />}
              <span>{NOTICE_TEXT[x.notice]}</span>
            </div>
          )}
          {x.isLoading && !s && (
            <div className="text-[12.5px] text-ink-500">
              <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
              {ANALYSIS_TEXT.loading}
            </div>
          )}

          {s && (
            <>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
                {analysisStatusItems(s).map((it) => (
                  <div key={it.key} className="min-w-0" data-testid="demand-analysis-stat">
                    <dt className="text-[11.5px] font-bold text-ink-500">{it.label}</dt>
                    <dd className="m-0">
                      <span className={`mt-0.5 block text-[15px] font-bold ${TONE_CLASS[it.tone]}`}>{it.value}</span>
                      <span className="mt-0.5 block text-[12px] leading-[1.6] text-ink-600">{it.help}</span>
                    </dd>
                  </div>
                ))}
              </dl>

              <CoverageTable c={s.specCoverage} />

              <div>
                <h3 className="text-[13px] font-bold text-ink-900">{ANALYSIS_TEXT.draftTitle}</h3>
                {!d ? (
                  <p className="mt-1.5 text-[12.5px] text-ink-500">{ANALYSIS_TEXT.draftEmpty}</p>
                ) : (
                  <>
                    <p className="mt-1 max-w-[860px] text-[12px] leading-[1.6] text-ink-600">{ANALYSIS_TEXT.draftIntro}</p>
                    <ul className="m-0 mt-3 grid list-none gap-3 p-0">
                      {d.items.map((it) => (
                        <ItemRow key={it.path + d.editRev} item={it} editable={isDraft} saving={x.saving} onSave={x.saveEdits} />
                      ))}
                    </ul>
                    {blocked && (
                      <p className="mt-3 text-[12.5px] text-neg" role="alert" data-testid="demand-analysis-blocked">
                        {ANALYSIS_TEXT.publishBlocked}
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      {isDraft && (
                        <button
                          type="button"
                          disabled={x.busy || blocked}
                          onClick={() => confirmThen(ANALYSIS_TEXT.publishConfirm, x.publish)}
                          className="rounded-lg bg-brand px-4 py-2 text-[12px] font-semibold text-[#fff] hover:bg-brand-soft disabled:opacity-50"
                          data-testid="demand-analysis-publish"
                        >
                          {ANALYSIS_TEXT.publish}
                        </button>
                      )}
                      {isPublished && (
                        <button
                          type="button"
                          disabled={x.busy}
                          onClick={() => confirmThen(ANALYSIS_TEXT.unpublishConfirm, x.unpublish)}
                          className="rounded-lg border border-ink-300 px-4 py-2 text-[12px] font-semibold text-ink-800 hover:bg-ink-50 disabled:opacity-50"
                          data-testid="demand-analysis-unpublish"
                        >
                          {ANALYSIS_TEXT.unpublish}
                        </button>
                      )}
                      {isDraft && <span className="text-[12px] text-ink-600">{ANALYSIS_TEXT.publishNote}</span>}
                    </div>
                  </>
                )}
              </div>
              <p className="text-[11.5px] text-ink-500">{ANALYSIS_TEXT.footnote}</p>
            </>
          )}
        </div>
      </ArgosCard>
    </div>
  );
}
