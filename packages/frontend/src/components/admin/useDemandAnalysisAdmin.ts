'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { DemandAnalysisDetail, DemandAnalysisStatus } from '@/types/demand-report';

export const DEMAND_ANALYSIS_KEY = ['admin', 'demand-analysis'] as const;
const POLL_MS = 5000;
const WATCH_LIMIT_MS = 10 * 60 * 1000;

export type AnalysisNotice = 'started' | 'done' | 'timeout' | 'published' | 'unpublished' | 'conflict' | null;
type ApiError = Error & { status?: number; payload?: { error?: string } };

/**
 * 관리자 "수요 분석 문장" 카드 데이터 — 상태, 활성 초안(없으면 발행본)의 항목, 편집·되돌리기·숨기기, 발행·발행 취소, 지금 생성.
 * 편집은 rev 로 낙관적 잠금을 하며, 409 가 오면 최신 내용을 다시 불러온다. 생성은 202 뒤 마지막 생성 시각이 바뀔 때까지 5초마다 상태를 다시 읽는다.
 */
export function useDemandAnalysisAdmin(enabled = true) {
  const qc = useQueryClient();
  const [watchFrom, setWatchFrom] = useState<{ ranAt: string | null; at: number } | null>(null);
  const [notice, setNotice] = useState<AnalysisNotice>(null);
  const [skipped, setSkipped] = useState<string | null>(null);

  const status = useQuery<DemandAnalysisStatus>({
    queryKey: [...DEMAND_ANALYSIS_KEY, 'status'],
    queryFn: () => api.getDemandAnalysisStatus(),
    enabled,
    retry: false,
    refetchInterval: (q) => (watchFrom || q.state.data?.running ? POLL_MS : false),
  });
  const target = status.data?.active.draft ?? status.data?.active.published ?? null;
  const detail = useQuery<DemandAnalysisDetail>({
    queryKey: [...DEMAND_ANALYSIS_KEY, 'detail', target?.id, target?.editRev, target?.publishState],
    queryFn: () => api.getDemandAnalysis(target!.id),
    enabled: enabled && Boolean(target),
    retry: false,
  });

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: DEMAND_ANALYSIS_KEY });
    // 공개 화면의 리포트도 다시 읽게 한다
    void qc.invalidateQueries({ queryKey: ['demand'] });
  };

  const ranAt = status.data?.lastRun?.ranAt ?? null;
  const running = status.data?.running === true;
  const saw = useRef(false);
  useEffect(() => {
    if (!watchFrom) {
      saw.current = false;
      return;
    }
    if (running) saw.current = true;
    if (ranAt !== watchFrom.ranAt || (saw.current && !running)) {
      setWatchFrom(null);
      setNotice('done');
      refreshAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranAt, running, watchFrom]);
  useEffect(() => {
    if (!watchFrom) return;
    const id = setTimeout(() => {
      setWatchFrom(null);
      setNotice('timeout');
    }, Math.max(0, WATCH_LIMIT_MS - (Date.now() - watchFrom.at)));
    return () => clearTimeout(id);
  }, [watchFrom]);

  const generate = useMutation<{ started: boolean; skipped?: string }, ApiError, { force?: boolean; discardEdits?: boolean } | undefined>({
    mutationFn: (body) => api.generateDemandAnalysis(body ?? {}),
    onSuccess: (r) => {
      if (r.started) {
        setSkipped(null);
        setNotice('started');
        setWatchFrom({ ranAt: status.data?.lastRun?.ranAt ?? null, at: Date.now() });
      } else {
        setSkipped(r.skipped ?? null);
        setNotice(null);
      }
    },
    onError: (e) => {
      if (e.status === 409) {
        setNotice('started');
        setWatchFrom({ ranAt: status.data?.lastRun?.ranAt ?? null, at: Date.now() });
      }
    },
  });

  const onConflict = (e: ApiError) => {
    if (e.status === 409) {
      setNotice('conflict');
      refreshAll();
    }
  };
  const edit = useMutation<unknown, ApiError, { rev: number; edits: Record<string, string | null> }>({
    mutationFn: (v) => api.editDemandAnalysis(target!.id, v),
    onSuccess: () => {
      setNotice(null);
      refreshAll();
    },
    onError: onConflict,
  });
  const publish = useMutation<unknown, ApiError, number>({
    mutationFn: (rev) => api.publishDemandAnalysis(target!.id, { rev }),
    onSuccess: () => {
      setNotice('published');
      refreshAll();
    },
    onError: onConflict,
  });
  const unpublish = useMutation<unknown, ApiError, void>({
    mutationFn: () => api.unpublishDemandAnalysis(target!.id),
    onSuccess: () => {
      setNotice('unpublished');
      refreshAll();
    },
  });

  const publishErr = publish.error as (ApiError & { payload?: { violations?: { path: string; code: string }[] } }) | null;
  return {
    status: status.data,
    detail: detail.data ?? null,
    isLoading: status.isLoading || (Boolean(target) && detail.isLoading),
    error: (status.error ?? detail.error) as Error | null,
    notice,
    skipped,
    generate: (body?: { force?: boolean; discardEdits?: boolean }) => generate.mutate(body),
    generating: generate.isPending || watchFrom !== null || running,
    generateError: generate.error && generate.error.status !== 409 ? (generate.error as Error) : null,
    saveEdits: (edits: Record<string, string | null>) => (detail.data ? edit.mutate({ rev: detail.data.editRev, edits }) : undefined),
    saving: edit.isPending,
    publish: () => (detail.data ? publish.mutate(detail.data.editRev) : undefined),
    unpublish: () => unpublish.mutate(),
    busy: publish.isPending || unpublish.isPending,
    publishViolations: publish.error?.status === 422 ? (publishErr?.payload?.violations ?? []) : null,
    actionError: ((edit.error?.status === 409 ? null : edit.error) ?? (publish.error?.status === 422 || publish.error?.status === 409 ? null : publish.error) ?? unpublish.error) as Error | null,
    refetch: () => {
      void status.refetch();
      void detail.refetch();
    },
  };
}
