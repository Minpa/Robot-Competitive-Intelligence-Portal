'use client';

import { useEffect, useRef, useState } from 'react';
import { clampChartWidth } from '@/lib/demand-report-view';

/** 컨테이너 폭을 따라 그림 폭을 정한다(서버 렌더와 첫 그리기는 640) */
export function useContainerWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(clampChartWidth(el.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
