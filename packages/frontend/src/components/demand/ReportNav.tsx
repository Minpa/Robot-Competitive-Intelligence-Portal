'use client';

/**
 * 숫자 클릭 → 사례 목록 이동을 맡는 작은 컨텍스트.
 *  - 현재 목록 필터(서버가 숫자와 함께 준 DemandFilter 그대로), 눌렀던 자리(원점), 선택한 사양서 id
 *  - 이동할 때: 필터를 설정 → 주소를 #demand-list 로(기록은 쌓지 않음) → 목록으로 스크롤(모션 줄이기 설정이면 즉시) → 목록 제목에 포커스 → 필터 막대를 잠깐 강조(모션 허용일 때만)
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LIST_SECTION_ID, titleIdOf } from '@/lib/demand-report-view';
import type { DemandFilter, DemandJump, DemandMonths } from '@/types/demand-report';
import { useDemandCaseList } from './useDemand';

export interface ActiveJump {
  label: string;
  count: number;
  filter: DemandFilter;
}

export type CaseListState = ReturnType<typeof useDemandCaseList>;

export interface ReportNav {
  active: ActiveJump | null;
  /** 눌렀던 숫자가 있으면 그 자리로 돌아갈 수 있다 */
  hasOrigin: boolean;
  list: CaseListState | null;
  sheetId: string | null;
  jumpTo: (jump: DemandJump, originId?: string) => void;
  clearFilter: () => void;
  goBack: () => void;
  selectSheet: (id: string) => void;
  showSheet: (id: string) => void;
  goToSection: (id: string) => void;
}

const noop = () => undefined;

export const ReportNavContext = createContext<ReportNav>({
  active: null,
  hasOrigin: false,
  list: null,
  sheetId: null,
  jumpTo: noop,
  clearFilter: noop,
  goBack: noop,
  selectSheet: noop,
  showSheet: noop,
  goToSection: noop,
});

export function useReportNav(): ReportNav {
  return useContext(ReportNavContext);
}

/** 모션 줄이기 설정 여부 */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollTo(el: Element, block: ScrollLogicalPosition) {
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block });
}

/**
 * 주소의 #조각을 바꾼다. 기록을 쌓지 않도록 replaceState 를 쓰고, 스크롤은 직접 처리하므로 브라우저가 따로 움직이지 않는다.
 * 목록으로 이동하면 `#demand-list`, "보던 곳으로" 돌아가면 조각을 지운다.
 */
export function setLocationHash(hash: string | null) {
  if (typeof window === 'undefined' || !window.history || typeof window.history.replaceState !== 'function') return;
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${search}${hash ? `#${hash}` : ''}`);
}

/** 주소의 조각이 사례 목록(#demand-list)인가 */
export function isListHash(hash: string): boolean {
  return hash.replace(/^#/, '') === LIST_SECTION_ID;
}

/** 목록 제목이 화면 위쪽에 오도록 맞춘다 (진입 시에는 부드러운 이동 없이) */
function scrollToListStart() {
  document.getElementById(LIST_SECTION_ID)?.scrollIntoView({ behavior: 'auto', block: 'start' });
}

function focusById(id: string) {
  const el = document.getElementById(id);
  if (el) el.focus({ preventScroll: true });
}

/** 필터 막대를 짧게 강조 — 모션 허용일 때만 */
function flash(el: HTMLElement | null) {
  if (!el || prefersReducedMotion() || typeof el.animate !== 'function') return;
  el.animate([{ backgroundColor: '#D4E0EE' }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: 1400, easing: 'ease-out' });
}

export function ReportNavProvider({ months, enabled, children }: { months: DemandMonths; enabled: boolean; children: ReactNode }) {
  const [active, setActive] = useState<ActiveJump | null>(null);
  const [originId, setOriginId] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const list = useDemandCaseList(months, active?.filter ?? null, enabled);

  // 기간을 바꾸면 숫자가 달라지므로 조건과 원점을 비운다
  useEffect(() => {
    setActive(null);
    setOriginId(null);
  }, [months]);

  // `/demand#demand-list` 로 바로 들어오거나 새로고침하면 목록 위치로 맞춘다 (필터는 걸지 않는다).
  // 리포트가 그려진 직후 한 번, 목록 데이터가 도착해 높이가 바뀐 뒤 한 번 더 맞추고, 그 사이 사용자가 직접 스크롤했다면 다시 끌어오지 않는다.
  const entry = useRef<{ phase: 'unknown' | 'pending' | 'done'; cleanup: (() => void) | null }>({ phase: 'unknown', cleanup: null });
  const listReady = list.hasData;
  useEffect(() => {
    const e = entry.current;
    if (!enabled || typeof window === 'undefined' || e.phase === 'done') return;
    if (e.phase === 'unknown') {
      e.phase = isListHash(window.location.hash) ? 'pending' : 'done';
      if (e.phase === 'done') return;
      const stop = () => {
        e.phase = 'done';
        e.cleanup?.();
        e.cleanup = null;
      };
      const events = ['wheel', 'touchmove', 'keydown', 'mousedown'] as const;
      events.forEach((ev) => window.addEventListener(ev, stop, { passive: true }));
      e.cleanup = () => events.forEach((ev) => window.removeEventListener(ev, stop));
      scrollToListStart();
    }
    if (e.phase === 'pending' && listReady) {
      scrollToListStart();
      e.phase = 'done';
      e.cleanup?.();
      e.cleanup = null;
    }
  }, [enabled, listReady]);
  useEffect(() => () => entry.current.cleanup?.(), []);

  const toList = useCallback(() => {
    const sec = document.getElementById(LIST_SECTION_ID);
    if (sec) scrollTo(sec, 'start');
    focusById(titleIdOf(LIST_SECTION_ID));
    flash(document.getElementById(`${LIST_SECTION_ID}-filterbar`));
  }, []);

  const value = useMemo<ReportNav>(
    () => ({
      active,
      hasOrigin: originId !== null,
      list,
      sheetId,
      jumpTo: (jump, origin) => {
        setActive({ label: jump.label, count: jump.count, filter: jump.filter });
        setOriginId(origin ?? null);
        setLocationHash(LIST_SECTION_ID);
        toList();
      },
      clearFilter: () => {
        setActive(null);
        focusById(titleIdOf(LIST_SECTION_ID));
      },
      goBack: () => {
        if (!originId) return;
        // 목록을 다시 그리면 노드가 바뀔 수 있으므로 id 로 다시 찾는다
        const el = document.querySelector<HTMLElement>(`[data-jump-id="${originId}"]`);
        if (!el) return;
        setLocationHash(null);
        scrollTo(el, 'center');
        el.focus({ preventScroll: true });
      },
      selectSheet: (id) => setSheetId(id),
      showSheet: (id) => {
        setSheetId(id);
        const sec = document.getElementById('demand-requirement');
        if (sec) scrollTo(sec, 'start');
        focusById(titleIdOf('demand-requirement'));
      },
      goToSection: (id) => {
        const sec = document.getElementById(id);
        if (!sec) return;
        scrollTo(sec, 'start');
        focusById(titleIdOf(id));
      },
    }),
    [active, originId, list, sheetId, toList]
  );

  return <ReportNavContext.Provider value={value}>{children}</ReportNavContext.Provider>;
}
