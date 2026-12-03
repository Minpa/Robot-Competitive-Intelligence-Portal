'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import { DEMAND_TEXT, methodBlocks } from '@/lib/demand-view';

/**
 * 집계 방법 안내 — 접을 수 있는 상자(기본 펼침).
 * 사례를 세는 방법, 단계 여섯 가지의 정의, 공개 대수의 한계, 성숙도·방향·흐름의 기준을 문장으로 적는다.
 * 기준값은 분류 체계의 값을 그대로 문장에 넣어 만든다(methodBlocks).
 */
export function DemandMethodBox({ defaultOpen = true }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const blocks = methodBlocks();
  return (
    <section aria-labelledby="demand-method-title" className="min-w-0 rounded-[10px] border border-ink-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="demand-method-body"
        className="flex w-full items-start gap-3 px-4 py-3.5 text-left sm:px-5"
      >
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-info-soft">
          <Info className="h-4 w-4 text-info" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span id="demand-method-title" className="block text-[15px] font-bold text-ink-900">
            {DEMAND_TEXT.methodTitle}
          </span>
          <span className="mt-0.5 block text-[13px] leading-[1.65] text-ink-600">{DEMAND_TEXT.methodIntro}</span>
        </span>
        <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-ink-600">
          {open ? DEMAND_TEXT.methodClose : DEMAND_TEXT.methodOpen}
          {open ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
        </span>
      </button>
      {open && (
        <div id="demand-method-body" className="gap-x-10 border-t border-ink-200 px-4 pb-1 pt-4 sm:px-5 lg:columns-2">
          {blocks.map((b) => (
            <div key={b.key} className="mb-5 min-w-0 break-inside-avoid">
              <h3 className="text-[13.5px] font-bold text-ink-900">{b.title}</h3>
              {b.sentences.map((s, i) => (
                <p key={i} className="mt-1.5 text-[13px] leading-[1.7] text-ink-700">
                  {s}
                </p>
              ))}
              {b.definitions && (
                <dl className="mt-2 space-y-1.5">
                  {b.definitions.map((d) => (
                    <div key={d.term} className="flex min-w-0 items-start gap-2 text-[13px] leading-[1.6]">
                      {d.color && <span aria-hidden className="mt-[6px] inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: d.color }} />}
                      <div className="min-w-0">
                        <dt className="inline font-semibold text-ink-900">{d.term}</dt>
                        <dd className="ml-1.5 inline text-ink-700">{d.text}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
