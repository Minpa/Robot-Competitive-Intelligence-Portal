'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { DemandAdminListResponse, DemandAdminStatus } from '@/types/demand';

export const DEMAND_ADMIN_KEY = ['admin', 'demand-signals'] as const;

const POLL_MS = 5000;
/** 실행을 시작한 뒤 상태를 지켜보는 최대 시간 */
const WATCH_LIMIT_MS = 15 * 60 * 1000;
export const DEMAND_ADMIN_PENDING_LIMIT = 20;
export const DEMAND_ADMIN_ACCEPTED_LIMIT = 10;

export type DemandRunNotice = 'started' | 'already' | 'done' | 'timeout' | null;

interface RunWatch {
  /** 실행을 누른 시점의 마지막 실행 시각 — 이 값이 바뀌면 이번 실행이 끝난 것이다 */
  baselineRanAt: string | null;
  startedAtMs: number;
}

/**
 * 관리자 "수요 사례" 카드 데이터 — 상태, 검토 대기 목록, 최근 자동 반영 목록, 실행·승인·반려.
 * "지금 실행"은 서버가 바로 응답하고(202) 결과는 상태의 마지막 실행 요약으로만 알 수 있으므로,
 * 실행을 누른 뒤에는 마지막 실행 시각이 바뀔 때까지 5초마다 상태를 다시 읽는다(최대 15분). 이미 실행 중(409)이어도 같은 방식으로 지켜본다.
 * 상태에 실행 중 표시(running)가 함께 오면 그 값도 쓴다: 표시가 켜져 있는 동안 버튼을 막고, 켜졌다 꺼지면 끝난 것으로 본다.
 */
export function useDemandSignalsAdmin(enabled = true) {
  const qc = useQueryClient();
  const [watch, setWatch] = useState<RunWatch | null>(null);
  const [notice, setNotice] = useState<DemandRunNotice>(null);

  const status = useQuery<DemandAdminStatus>({
    queryKey: [...DEMAND_ADMIN_KEY, 'status'],
    queryFn: () => api.getDemandAdminStatus(),
    enabled,
    retry: false,
    refetchInterval: (query) => (watch || query.state.data?.running ? POLL_MS : false),
  });
  const pending = useQuery<DemandAdminListResponse>({
    queryKey: [...DEMAND_ADMIN_KEY, 'list', 'pending'],
    queryFn: () => api.getDemandAdminSignals('pending', 1, DEMAND_ADMIN_PENDING_LIMIT),
    enabled,
    retry: false,
  });
  const accepted = useQuery<DemandAdminListResponse>({
    queryKey: [...DEMAND_ADMIN_KEY, 'list', 'auto_accepted'],
    queryFn: () => api.getDemandAdminSignals('auto_accepted', 1, DEMAND_ADMIN_ACCEPTED_LIMIT),
    enabled,
    retry: false,
  });

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: DEMAND_ADMIN_KEY });
    // 공개 화면의 집계와 목록도 다시 읽게 한다
    void qc.invalidateQueries({ queryKey: ['demand'] });
  };

  const beginWatch = (kind: 'started' | 'already') => {
    setWatch({ baselineRanAt: status.data?.lastRun?.ranAt ?? null, startedAtMs: Date.now() });
    setNotice(kind);
  };

  const run = useMutation<{ started: boolean }, Error & { status?: number }, void>({
    mutationFn: () => api.runDemandSignals(),
    onSuccess: () => beginWatch('started'),
    onError: (err) => {
      if (err.status === 409) beginWatch('already');
    },
  });

  const ranAt = status.data?.lastRun?.ranAt ?? null;
  const serverRunning = status.data?.running === true;
  // 서버가 실행 중이라고 알려 준 적이 있으면, 그 표시가 꺼지는 것도 끝난 것으로 본다
  const sawRunning = useRef(false);
  useEffect(() => {
    if (!watch) {
      sawRunning.current = false;
      return;
    }
    if (serverRunning) sawRunning.current = true;
    if (ranAt !== watch.baselineRanAt || (sawRunning.current && !serverRunning)) {
      setWatch(null);
      setNotice('done');
      invalidateAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranAt, serverRunning, watch]);

  useEffect(() => {
    if (!watch) return;
    const id = setTimeout(() => {
      setWatch(null);
      setNotice('timeout');
    }, Math.max(0, WATCH_LIMIT_MS - (Date.now() - watch.startedAtMs)));
    return () => clearTimeout(id);
  }, [watch]);

  const approve = useMutation({ mutationFn: (id: string) => api.approveDemandSignal(id), onSuccess: invalidateAll });
  const reject = useMutation({ mutationFn: (id: string) => api.rejectDemandSignal(id), onSuccess: invalidateAll });

  const runError = run.error && run.error.status !== 409 ? run.error : null;

  return {
    status: status.data,
    pending: pending.data?.items ?? [],
    pendingTotal: pending.data?.total ?? 0,
    accepted: accepted.data?.items ?? [],
    acceptedTotal: accepted.data?.total ?? 0,
    isLoading: status.isLoading || pending.isLoading || accepted.isLoading,
    error: (status.error ?? pending.error ?? accepted.error) as Error | null,
    run: () => run.mutate(),
    running: run.isPending || watch !== null || serverRunning,
    notice,
    runError: runError as Error | null,
    approve: (id: string) => approve.mutate(id),
    reject: (id: string) => reject.mutate(id),
    busyId: approve.isPending ? approve.variables : reject.isPending ? reject.variables : undefined,
    actionError: (approve.error ?? reject.error) as Error | null,
    refetch: () => {
      void status.refetch();
      void pending.refetch();
      void accepted.refetch();
    },
  };
}
