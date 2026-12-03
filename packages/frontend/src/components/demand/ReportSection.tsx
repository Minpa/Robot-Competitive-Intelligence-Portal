'use client';

import type { ReactNode } from 'react';
import { DEMAND_TEXT } from '@/lib/demand-view';
import { titleIdOf } from '@/lib/demand-report-view';
import type { DemandSectionBase } from '@/types/demand-report';
import { DemandMediaGrid } from './DemandMediaGrid';
import { InfoTip } from './InfoTip';
import { InterpretationBox, VendorsLine } from './ReportParts';

/** 구역 제목 줄 — 결론형 제목(포커스를 받을 수 있다) + i 단추 */
export function SectionTitle({ id, children, info, infoLabel = DEMAND_TEXT.infoSectionLabel }: { id: string; children: ReactNode; info?: string; infoLabel?: string }) {
  return (
    <h3 id={titleIdOf(id)} tabIndex={-1} data-section-title="" className="flex items-start gap-2 font-serif text-[19px] font-semibold leading-[1.45] tracking-tight text-ink-900 focus:outline-none">
      <span className="min-w-0">{children}</span>
      {info && <InfoTip text={info} label={infoLabel} />}
    </h3>
  );
}

/**
 * 구역 틀 — 결론형 제목과 i, 그림을 읽는 법 한 줄, 그림(children), 주요 공급사, 해석 상자, 대표 자료 순서.
 * 제목·설명·공급사·해석·대표 자료는 모두 서버가 준 것을 그대로 쓴다.
 */
export function ReportSection({ section, children }: { section: DemandSectionBase; children: ReactNode }) {
  return (
    <section id={section.id} data-testid={section.id} aria-labelledby={titleIdOf(section.id)} className="min-w-0 scroll-mt-4">
      <SectionTitle id={section.id} info={section.info}>
        {section.title}
      </SectionTitle>
      <p className="mt-1 max-w-[70ch] text-[13px] leading-[1.6] text-ink-600">{section.how}</p>
      <div className="mt-3.5 min-w-0">{children}</div>
      {section.vendors && <VendorsLine vendors={section.vendors} />}
      {section.interpretation && <InterpretationBox interpretation={section.interpretation} />}
      {section.media && <DemandMediaGrid media={section.media} />}
    </section>
  );
}
