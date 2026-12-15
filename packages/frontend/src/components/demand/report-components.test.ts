/**
 * 폼팩터별 수요 리포트 화면 조각 — 서버 렌더(renderToStaticMarkup)로 확인한다.
 *  - 핵심 숫자와 모든 구역 제목에 i 설명, 점프 버튼의 data-count·aria-label, 경쟁 상황 표시는 두 가지뿐
 *  - 기술 칸 발행 전 문구, 해석 자리, 사양서 영역, 대표 자료 더 보기, 방법은 접힘, 빈 상태
 */
import fs from 'node:fs';
import path from 'node:path';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DemandReport } from '@/types/demand-report';
import sample from '@/test/fixtures/demand-report.sample.json';
import emptySample from '@/test/fixtures/demand-report.empty.json';
import { CaseListSection } from './CaseListSection';
import { CaseRow } from './CaseRow';
import { isListHash, setLocationHash } from './ReportNav';
import { DEMAND_BANNED_WORDS, DEMAND_TEXT, REPORT_COLOR, listFilterSentence, rowFromCard } from '@/lib/demand-view';
import { CounterSection } from './CounterSection';
import { DemandEmptyState } from './DemandEmptyState';
import { FormCompareFigure } from './FormCompareFigure';
import { IndustryHeatFigure } from './IndustryHeatFigure';
import { InfoTip } from './InfoTip';
import { JumpButton } from './JumpButton';
import { KeyFigures } from './KeyFigures';
import { MethodDetails } from './MethodDetails';
import { ProposalSection } from './ProposalSection';
import { QuarterChartFigure } from './QuarterChartFigure';
import { ReportHead } from './ReportHead';
import { RangeBar } from './RangeBar';
import { RequirementSection } from './RequirementSection';
import { ScaleSection } from './ScaleSection';
import { SlopeChartFigure } from './SlopeChartFigure';
import { TakeawayList } from './TakeawayList';

const R = sample as unknown as DemandReport;
const REQ = R.sections.requirement!;
const E = emptySample as unknown as DemandReport;
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const count = (s: string, needle: string) => s.split(needle).length - 1;
const noop = () => undefined;

describe('i explanations', () => {
  it('every key figure and every section title has one, with a non-empty text', () => {
    const kpis = html(h(KeyFigures, { kpis: R.kpis }));
    expect(count(kpis, '<summary')).toBe(4);
    for (const k of R.kpis) expect(k.info.length).toBeGreaterThan(10);
    const secs = [
      html(h(FormCompareFigure, { section: R.sections.form })),
      html(h(SlopeChartFigure, { section: R.sections.recent })),
      html(h(QuarterChartFigure, { section: R.sections.quarter })),
      html(h(IndustryHeatFigure, { section: R.sections.industry })),
      html(h(RequirementSection, { section: REQ })),
      html(h(ScaleSection, { section: R.sections.scale })),
      html(h(CounterSection, { counter: R.counter })),
      html(h(ProposalSection, { proposals: R.proposals })),
    ];
    for (const s of secs) expect(count(s, '<summary aria-label="이 구역의 설명"'), s.slice(0, 80)).toBeGreaterThanOrEqual(1);
    for (const sec of Object.values(R.sections)) expect(sec!.info.length).toBeGreaterThan(10);
  });
  it('the summary button is labelled for screen readers', () => {
    expect(html(h(InfoTip, { text: '설명입니다.' }))).toContain('aria-label="이 숫자를 센 방법"');
  });
});

describe('key figure number and unit', () => {
  it('writes the number and its unit next to each other, with no gap class', () => {
    const m = html(h(KeyFigures, { kpis: R.kpis }));
    const withUnit = R.kpis.filter((k) => k.unit);
    expect(withUnit.length).toBeGreaterThan(0);
    expect(m).not.toContain('ml-[3px]');
    for (const k of withUnit) expect(m).toMatch(new RegExp(`${k.valueText}(</button>)?<small[^>]*>${k.unit}</small>`));
    const held = html(h(KeyFigures, { kpis: [{ ...R.kpis[0]!, valueText: '판단 보류', unit: '', jump: null }] }));
    expect(held).toContain('판단 보류');
    expect(held).not.toContain('<small');
  });
});

describe('jump buttons', () => {
  it('carry data-count and an aria-label, and zero counts are plain text', () => {
    const b = html(h(JumpButton, { jump: { count: 9, label: '바퀴형 휴머노이드', filter: { formFactor: ['wheeled_humanoid'] } } }));
    expect(b).toContain('data-count="9"');
    expect(b).toContain('aria-label="바퀴형 휴머노이드 9건 목록으로 이동"');
    expect(b).toContain('type="button"');
    const z = html(h(JumpButton, { jump: { count: 0, label: '없음', filter: {} } }));
    expect(z).not.toContain('<button');
  });
  it('the form comparison draws one button per non-zero number', () => {
    const m = html(h(FormCompareFigure, { section: R.sections.form }));
    const expected = R.sections.form.rows.flatMap((r) => [r.cases.count, r.pilot.count, r.field.count]).filter((n) => n > 0).length + (R.sections.form.vendors?.items.length ?? 0) + (R.sections.form.media?.allJump ? 1 : 0);
    expect(count(m, 'data-count=')).toBe(expected);
  });
  it('the chart bars are keyboard buttons with the count in the label', () => {
    const m = html(h(QuarterChartFigure, { section: R.sections.quarter }));
    expect(count(m, 'data-testid="demand-chart-bar"')).toBe(R.sections.quarter.bars.length);
    expect(count(m, 'tabindex="0"')).toBeGreaterThanOrEqual(R.sections.quarter.bars.filter((b) => b.total.count > 0).length);
    expect(m).toContain('같은 숫자를 표로 보기');
    expect(m).toContain('진행 중');
    expect(m).toContain('opacity="0.5"');
    expect(m).toContain('aria-label="2026년 3분기 9건 목록으로 이동"');
  });
  it('the heat map scrolls inside its own container', () => {
    const m = html(h(IndustryHeatFigure, { section: R.sections.industry }));
    expect(m).toContain('overflow-x-auto');
    expect(m).toContain('<table');
  });
});

describe('summary and proposals', () => {
  it('shows at most 3 takeaways, each with weight dots, the sentence and a "근거 보기" button', () => {
    const m = html(h(TakeawayList, { takeaways: R.takeaways }));
    expect(count(m, 'data-testid="demand-takeaway"')).toBe(R.takeaways.length);
    expect(R.takeaways.length).toBeLessThanOrEqual(3);
    for (const t of R.takeaways) {
      expect(m).toContain(t.weight!.sentence);
      expect(m).toContain('근거 보기');
    }
    expect(m).toContain('밑줄이 있는 숫자와 &quot;근거 보기&quot;를 누르면');
    expect(m).toContain('loading="lazy"');
    expect(m).toContain('rel="noopener noreferrer"');
  });
  it('a takeaway without weight (no cases) has no weight line, and an empty list shows the placeholder', () => {
    const gap = { ...R.takeaways[0]!, kind: 'gap' as const, weight: null, thumb: null };
    expect(html(h(TakeawayList, { takeaways: [gap] }))).not.toContain('demand-weight');
    expect(html(h(TakeawayList, { takeaways: [] }))).toContain('요약할 만한 흐름이 아직 없습니다. 사례가 더 쌓이면 여기에 나타납니다.');
  });
  it('shows three columns with only the two stance labels', () => {
    const m = html(h(ProposalSection, { proposals: R.proposals }));
    expect(count(m, 'data-testid="demand-proposal-column"')).toBe(3);
    const labels = [...m.matchAll(/data-stance="(\w+)"[^>]*>([^<]+)</g)].map((x) => x[2]!.replace('▲ ', ''));
    expect(labels.length).toBeGreaterThan(3);
    for (const l of labels) expect(['경쟁사 대응', '선점 가능']).toContain(l);
    expect(m).not.toContain('\uCD94\uACA9');
    expect(m).toContain('사양 자세히 보기 ↓');
    expect(m).toContain('>추정<');
  });
  it('before publication the tech column shows the topic, the fact line and the notice', () => {
    const pending = JSON.parse(JSON.stringify(R.proposals)) as DemandReport['proposals'];
    const col = pending.columns[1];
    col.notice = '기술 제안은 검토 후 게시됩니다.';
    col.cards = col.cards.map((c) => ({ ...c, text: null, why: null, textSource: 'none' as const, topicLabel: '역구동이 쉬운 저감속비 구동', factLine: '공개된 액추에이터 33종 가운데 역구동이 쉬운 제품은 25종입니다.' }));
    const m = html(h(ProposalSection, { proposals: pending }));
    expect(m).toContain('기술 제안은 검토 후 게시됩니다.');
    expect(m).toContain('역구동이 쉬운 저감속비 구동');
    expect(m).toContain('25종입니다.');
    expect(m).toContain('data-source="none"');
  });
});

describe('sections', () => {
  it('shows the interpretation box with its notice, or the pending notice', () => {
    const m = html(h(QuarterChartFigure, { section: R.sections.quarter }));
    expect(m).toContain('data-state="published"');
    expect(m).toContain('확인된 사실이 아니라 추정이 포함된 설명입니다.');
    expect(m).toContain('border-dashed');
    const pending = { ...R.sections.quarter, interpretation: { state: 'pending' as const, notice: '해석은 검토 후 게시됩니다.' as const } };
    const p = html(h(QuarterChartFigure, { section: pending }));
    expect(p).toContain('해석은 검토 후 게시됩니다.');
    expect(p).toContain('data-state="pending"');
  });
  it('shows 3 representative items, a collapsed "더 보기 +n" with aria-expanded, and thumbnails only from i.ytimg.com', () => {
    const m = html(h(FormCompareFigure, { section: R.sections.form }));
    const media = R.sections.form.media!;
    expect(m).toContain(media.label);
    expect(m).toContain(`더 보기 +${media.more.length}`);
    expect(m).toContain('aria-expanded="false"');
    expect(m).toContain('https://i.ytimg.com/');
    expect(m).toContain('rel="noopener noreferrer"');
    // 영상이 아닌 카드에는 썸네일 자리가 없다
    const news = { ...media.reps[0]!, isVideo: false, thumbnailUrl: null };
    const n = html(h(FormCompareFigure, { section: { ...R.sections.form, media: { ...media, reps: [news], more: [] } } }));
    expect(count(n, 'data-testid="demand-thumb-placeholder"')).toBe(0);
    expect(n).not.toContain('더 보기');
    // 안전하지 않은 썸네일 주소는 이미지로 쓰지 않는다
    const evil = { ...media.reps[0]!, thumbnailUrl: 'https://evil.example.com/a.jpg' };
    const ev = html(h(FormCompareFigure, { section: { ...R.sections.form, media: { ...media, reps: [evil], more: [] } } }));
    expect(ev).not.toContain('evil.example.com');
  });
  it('the requirement section has the rules label, a use button per sheet with aria-pressed, and the sheet region', () => {
    const m = html(h(RequirementSection, { section: REQ }));
    expect(m).toContain('환산 규칙 v1 · 연구소 검토 전 추정값');
    expect(count(m, 'aria-pressed=')).toBe(REQ.sheets.length);
    expect(REQ.sheets.length).toBeLessThanOrEqual(5);
    expect(m).toContain('role="region"');
    expect(m).toContain(`aria-label="${REQ.sheets[0]!.useLabel} 사양서"`);
    for (const t of ['공개', '가정', '작업 조건', '환산 근거', '핵심 검토 항목', '경쟁 제품보다 높은 수준', '공개 자료 부족']) expect(m).toContain(t);
    expect(m).toContain('role="img"');
    expect(m).toContain('aria-label="경쟁 제품 180~300 Nm, 요구 수준 240 Nm"');
  });
  it('an empty requirement section shows the server sentence', () => {
    const m = html(h(RequirementSection, { section: { ...REQ, sheets: [], uses: [], emptyText: '활용 사례별 요구 수준은 해당 사례가 확인되면 표시됩니다.' } }));
    expect(m).toContain('활용 사례별 요구 수준은 해당 사례가 확인되면 표시됩니다.');
    expect(m).not.toContain('aria-pressed');
  });
  it('the scale section shows up to 5 rows and a clickable disclosed count in the hint', () => {
    const m = html(h(ScaleSection, { section: R.sections.scale }));
    expect(count(m, 'data-testid="demand-scale-row"')).toBe(R.sections.scale.rows.length);
    expect(R.sections.scale.rows.length).toBeLessThanOrEqual(5);
    expect(m).toContain('data-count=');
    expect(m).toContain('건이며, 나머지');
  });
  it('the counter section lists the cases or says there are none', () => {
    expect(count(html(h(CounterSection, { counter: R.counter })), 'data-testid="demand-case"')).toBe(R.counter.rows.length);
    const none = html(h(CounterSection, { counter: { ...R.counter, title: [{ text: '반대되는 움직임' }], how: null, rows: [], noneText: '최근 12개월 동안 위의 흐름과 반대되는 움직임이 확인되지 않았습니다.' } }));
    expect(none).toContain('최근 12개월 동안 위의 흐름과 반대되는 움직임이 확인되지 않았습니다.');
  });
  it('the method is collapsed by default and lists the server items', () => {
    const m = html(h(MethodDetails, { method: R.method }));
    expect(m).toMatch(/<details[^>]*>/);
    expect(m).not.toMatch(/<details[^>]* open/);
    expect(m).toContain('집계 방법과 한계');
    for (const i of R.method.items) expect(m).toContain(i.replace(/"/g, '&quot;'));
  });
});

describe('head, list and empty states', () => {
  it('the head shows the meta, the new-cases button, the period toggle and the table of contents', () => {
    const m = html(h(ReportHead, { head: R.head, months: 12, onMonthsChange: noop }));
    for (const x of R.head.meta) expect(m).toContain(x);
    expect(m).toContain(R.head.newCases!.label);
    expect(m).toContain('data-count="3"');
    expect(count(m, 'data-go=')).toBe(R.head.toc.length);
    expect(m).toContain('최근 24개월');
  });
  it('hides the new-cases button when the server gives none, and also when it counts zero', () => {
    expect(html(h(ReportHead, { head: { ...R.head, newCases: null }, months: 12, onMonthsChange: noop }))).not.toContain('최근 30일 동안 새로');
    const zero = html(h(ReportHead, { head: { ...R.head, newCases: { ...R.head.newCases!, label: '최근 30일 동안 새로 확인된 사례 0건', jump: { ...R.head.newCases!.jump, count: 0 } } }, months: 12, onMonthsChange: noop }));
    expect(zero).not.toContain('최근 30일 동안 새로');
    expect(zero).not.toContain('demand-new-chip');
    expect(zero).not.toContain('data-count=');
  });
  it('the case list has no direct filter form, only the title, the filter bar and anchors', () => {
    const m = html(h(CaseListSection, {}));
    expect(m).toContain('id="demand-list"');
    expect(m).toContain('tabindex="-1"');
    expect(m).not.toContain('<select');
    expect(m).not.toContain('<input');
  });
  it('the empty state keeps its sentences and the sample empty report is flagged', () => {
    const m = html(h(DemandEmptyState, {}));
    expect(m).toContain('아직 수집된 수요 사례가 없습니다.');
    expect(m).toContain('매일 새벽 수집된 자료에서 자동으로 추출되며, 관리자 화면에서 바로 실행할 수도 있습니다.');
    expect(E.empty).toBe(true);
    expect(E.takeaways).toEqual([]);
  });
  it('the sample report has the pieces the spec asks for', () => {
    expect(R.kpis.map((k) => k.key)).toEqual(['cases', 'fieldShare', 'customers', 'units']);
    expect(R.proposals.columns.map((c) => c.title)).toEqual(['산업', '기술', '액추에이터 사양']);
    expect(R.head.toc.map((t) => t.id)).toEqual(['demand-summary', 'demand-proposals', 'demand-form', 'demand-recent', 'demand-quarter', 'demand-industry', 'demand-requirement', 'demand-scale', 'demand-counter', 'demand-list']);
    expect(REQ.sheets.length).toBeGreaterThanOrEqual(3);
  });
});

describe('address bar after a number is clicked', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const stub = () => {
    const replaceState = vi.fn();
    const pushState = vi.fn();
    vi.stubGlobal('window', { location: { pathname: '/demand', search: '?m=12' }, history: { state: { key: 1 }, replaceState, pushState } });
    return { replaceState, pushState };
  };
  it('sets #demand-list without adding a history entry, and clears it on "보던 곳으로"', () => {
    const { replaceState, pushState } = stub();
    setLocationHash('demand-list');
    setLocationHash('demand-list');
    expect(replaceState).toHaveBeenNthCalledWith(1, { key: 1 }, '', '/demand?m=12#demand-list');
    expect(replaceState).toHaveBeenCalledTimes(2);
    setLocationHash(null);
    expect(replaceState).toHaveBeenLastCalledWith({ key: 1 }, '', '/demand?m=12');
    expect(pushState).not.toHaveBeenCalled();
  });
  it('recognises a direct visit to #demand-list so the page can scroll to the list', () => {
    expect(isListHash('#demand-list')).toBe(true);
    expect(isListHash('demand-list')).toBe(true);
    expect(isListHash('#demand-form')).toBe(false);
    expect(isListHash('')).toBe(false);
    const src = fs.readFileSync(path.join(__dirname, 'ReportNav.tsx'), 'utf8');
    expect(src).toMatch(/isListHash\(window\.location\.hash\)/);
    // 목록 데이터가 도착한 뒤 한 번 더 맞추고, 사용자가 직접 스크롤하면(휠·터치·키·마우스) 그만둔다
    expect(src).toContain('list.hasData');
    expect(src).toMatch(/\[enabled, listReady\]/);
    for (const ev of ['wheel', 'touchmove', 'keydown', 'mousedown']) expect(src).toContain(`'${ev}'`);
    expect((src.match(/scrollToListStart\(\);/g) ?? []).length).toBe(2);
  });
  it('the jump handler uses it for the list and for going back, never pushState or location.hash', () => {
    const src = fs.readFileSync(path.join(__dirname, 'ReportNav.tsx'), 'utf8');
    expect(src).toMatch(/setLocationHash\(LIST_SECTION_ID\);\s*\n\s*toList\(\)/);
    expect(src).toContain('setLocationHash(null)');
    expect(src).not.toContain('pushState');
    expect(src).not.toMatch(/location\.hash\s*=/);
  });
});

describe('sentence above the case list never repeats 사례', () => {
  const cases: [string, string][] = [
    ['최근 30일 동안 새로 확인된 사례', '최근 30일 동안 새로 확인된 사례 17건'],
    ['전체 사례', '전체 사례 17건'],
    ['이족 휴머노이드', '이족 휴머노이드에 해당하는 사례 17건'],
    ['이족 휴머노이드 실증 사례', '이족 휴머노이드 실증 사례 17건'],
    ['이족 휴머노이드 현장 사용 사례', '이족 휴머노이드 현장 사용 사례 17건'],
    ['이족 휴머노이드의 자동차 분야 사례', '이족 휴머노이드의 자동차 분야 사례 17건'],
    ['2026년 3분기 실증과 현장 사용 사례', '2026년 3분기 실증과 현장 사용 사례 17건'],
    ['물류·자동차 분야 사례', '물류·자동차 분야 사례 17건'],
    ['형태별 비교의 사례', '형태별 비교의 사례 17건'],
    ['현장 사용 단계 사례', '현장 사용 단계 사례 17건'],
    ['물류 토트 이송 관련 사례', '물류 토트 이송 관련 사례 17건'],
    ['대수를 밝힌 사례', '대수를 밝힌 사례 17건'],
    ['중단·축소 사례', '중단·축소 사례 17건'],
    ['Figure AI', 'Figure AI에 해당하는 사례 17건'],
  ];
  for (const [label, want] of cases) it(label, () => expect(listFilterSentence(label, 17)).toBe(want));
  it('every label of the sample report reads cleanly', () => {
    const labels: string[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') {
        const o = v as Record<string, unknown>;
        if (typeof o.count === 'number' && typeof o.label === 'string' && o.filter) labels.push(o.label);
        Object.values(o).forEach(walk);
      }
    };
    walk(R);
    expect(labels.length).toBeGreaterThan(20);
    for (const l of labels) {
      const t = listFilterSentence(l, 5);
      expect(t, l).not.toMatch(/사례에 해당하는 사례/);
      expect(t, l).not.toContain(' · ');
      expect(t.match(/사례/g)!.length, t).toBe(1);
    }
  });
});

describe('scale section labels each bar with its kind of count', () => {
  it('shows the kind next to every bar and a title that matches the mix', () => {
    const m = html(h(ScaleSection, { section: R.sections.scale }));
    expect(count(m, 'data-testid="demand-scale-kind"')).toBe(R.sections.scale.rows.length);
    for (const row of R.sections.scale.rows) expect(m).toContain(row.kindLabel);
    expect(R.sections.scale.title).toContain('배치와 계약이 섞여 있습니다');
    expect(R.sections.scale.title).not.toContain('가운데 가장 큰 규모는 500대로 확인됩니다');
  });
});

describe('rows without a thumbnail keep the left column filled', () => {
  const card = { ...R.counter.rows[0]!, isVideo: false, thumbnailUrl: null };
  it('draws a neutral document tile of the thumbnail size, not an empty video box', () => {
    const m = html(h(CounterSection, { counter: { ...R.counter, rows: [card] } }));
    expect(count(m, 'data-testid="demand-doc-tile"')).toBe(1);
    expect(m).toContain('aspect-video');
    expect(m).not.toContain('bg-ink-800');
    expect(m).not.toContain('demand-thumb-placeholder');
    expect(m).not.toContain('lucide-play');
    expect(m).toContain('lucide-file-text');
  });
  it('a video row draws its own thumbnail instead', () => {
    const m = html(h(CaseRow, { row: rowFromCard({ ...card, isVideo: true, thumbnailUrl: 'https://i.ytimg.com/vi/abc/hqdefault.jpg' }) }));
    expect(m).toContain('i.ytimg.com');
  });
});

describe('the sample fixture mirrors the current server output', () => {
  it('calc lines use the new form and jump labels are the current ones', () => {
    for (const s of REQ.sheets) for (const c of s.calc) expect(c.text, c.text).not.toContain('≈');
    const all = JSON.stringify(R);
    expect(all).not.toContain('최근 30일 신규');
    expect(all).not.toContain('형태별 비교의 사례');
    expect(R.head.newCases!.jump.label).toBe('최근 30일 동안 새로 확인된 사례');
    expect(REQ.sheets.find((s) => s.id === 'biped_walking')!.calc[0]!.text).toContain('운반 10 kg');
  });
  it('torque density is the shown peak divided by the shown weight, and arrows appear only when the value changes', () => {
    for (const s of REQ.sheets) {
      const val = (id: string) => s.items.find((i) => i.id === id)!.value as number;
      expect(val('density'), s.id).toBe(Math.round(Number((val('peak') / val('weight')).toPrecision(4))));
      const last = s.calc[s.calc.length - 1]!;
      expect(last.label).toBe('토크 밀도');
      expect(last.text).toContain(`${val('peak')} Nm ÷ 무게 한도 ${val('weight')} kg`);
      expect(last.text.endsWith(`${val('density')} Nm/kg`) || last.text.includes(`→ ${val('density')} Nm/kg (1 단위 반올림)`)).toBe(true);
      for (const c of s.calc) {
        const m = /= ([\d.]+)[^=→]*→ ([\d.]+)/.exec(c.text);
        if (m) expect(Number(m[1]), c.text).not.toBe(Number(m[2]));
      }
    }
    expect(JSON.stringify(R)).toContain('× 9.81 (중력가속도)');
    expect(JSON.stringify(R)).toContain('÷ 3 (측정 오차를 허용폭의 삼분의 일 이내로 두는 계측 관례)');
  });
});

describe('when the rules file could not be read', () => {
  it('the page leaves the requirement section out and the contents list has no entry for it', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../app/demand/page.tsx'), 'utf8');
    expect(src).toContain('r.sections.requirement && <RequirementSection');
    const head = { ...R.head, toc: R.head.toc.filter((t) => t.id !== 'demand-requirement') };
    const m = html(h(ReportHead, { head, months: 12, onMonthsChange: noop }));
    expect(m).not.toContain('data-go="demand-requirement"');
    expect(count(m, 'data-go=')).toBe(R.head.toc.length - 1);
  });
});

/** 숫자와 단위 띄어쓰기 규칙(서버와 같다): 한글 단위·%·° 는 붙이고 Nm, kg, rpm, mm, m 같은 기호 단위는 한 칸 띄운다 */
function spacingProblems(s: string): string[] {
  const out: string[] = [];
  if (/\d (?:시간|대|건|종|곳|개월|분기|배|초|비트)(?![가-힣])/.test(s)) out.push(`한글 단위는 붙여 씁니다: ${s}`);
  if (/\d(?:Nm\/kg|Nm|kg|rpm|mm|W|V|kHz|Hz|arcmin|m\/s|rad\/s|rad|m)(?![A-Za-z0-9가-힣/])/.test(s)) out.push(`기호 단위는 띄웁니다: ${s}`);
  if (/\d [%°](?!C)/.test(s) || /\d°C/.test(s)) out.push(`%와 °는 붙여 씁니다: ${s}`);
  return out;
}

describe('number and unit spacing on the screen', () => {
  const strings = (v: unknown, out: string[] = []): string[] => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['sourceUrl', 'thumbnailUrl', 'url', 'id', 'sheetId', 'key'].includes(k)) strings(x, out);
    return out;
  };
  it('the sample report follows the rule', () => {
    expect([...new Set(strings(R).flatMap(spacingProblems))]).toEqual([]);
  });
  it('the fixed screen texts follow the rule', () => {
    expect([...new Set(strings(DEMAND_TEXT).flatMap(spacingProblems))]).toEqual([]);
  });
  it('the range bar writes one value when every competitor shows the same value, and draws a point', () => {
    const duty = REQ.sheets.find((s) => s.id === 'biped_walking')!.items.find((i) => i.id === 'duty')!;
    const same = { ...duty, competitor: { ...duty.competitor, status: 'ok' as const, n: 6, lo: 10, hi: 10, rangeText: '10시간' } };
    const m = html(h(RangeBar, { item: same }));
    expect(m).toContain('10시간');
    expect(m).not.toContain('10~10');
    expect(m).toContain('data-point="true"');
    expect(m).toContain('aria-label="경쟁 제품 10시간, 요구 수준 8시간"');
  });
});

describe('recent change section (slope chart)', () => {
  const S = R.sections.recent;
  const m = html(h(SlopeChartFigure, { section: S }));
  it('has the section id, an img role with a text label and one line per row', () => {
    expect(m).toContain('id="demand-recent"');
    expect(m).toContain('role="img"');
    expect(m).toContain('aria-label="최근 2분기에');
    expect(count(m, 'data-testid="demand-slope-line"')).toBe(S.rows.length);
    for (const r of S.rows) expect(m).toContain(`${r.label}: 앞 ${r.previous.count}건, 최근 ${r.recent.count}건, ${r.direction.label}`);
  });
  it('draws a button for every non-zero end number with its count, in both columns and in the table', () => {
    const ends = S.rows.flatMap((r) => [r.previous, r.recent]);
    const holds = S.holds.flatMap((x) => [x.previous, x.recent]);
    const nonZero = (list: typeof ends) => list.filter((j) => j.count > 0).length;
    expect(count(m, 'data-count=')).toBe(2 * nonZero(ends) + nonZero(holds));
    for (const j of ends) if (j.count > 0) expect(m).toContain(`aria-label="${j.label} ${j.count}건 목록으로 이동"`);
  });
  it('writes direction in text and uses a dashed line only for falling rows', () => {
    for (const r of S.rows) expect(m).toContain(r.changeText);
    expect(m).toMatch(/[▲▼]|비슷/);
    expect(count(m, 'data-direction="falling"')).toBe(S.rows.filter((r) => r.direction.id === 'falling').length);
  });
  it('the emphasis line is the only coloured one, and no new colour appears', () => {
    expect(count(m, 'data-emphasis="true"')).toBe(S.rows.filter((r) => r.emphasis).length);
    expect(S.rows.filter((r) => r.emphasis).length).toBeLessThanOrEqual(1);
    const colours = m.match(/#[0-9a-fA-F]{6}/g) ?? [];
    const allowed = new Set([REPORT_COLOR.field.toLowerCase()]);
    for (const c of colours) expect(allowed.has(c.toLowerCase()), c).toBe(true);
  });
  it('shows the hold list, the no-case sentence and the table', () => {
    expect(m).toContain('data-testid="demand-slope-holds"');
    for (const x of S.holds) expect(m).toContain(x.text);
    if (S.noCaseText) expect(m).toContain(S.noCaseText);
    expect(m).toContain('data-testid="demand-slope-table"');
    expect(m).toContain(S.tableSummary);
    expect(m).toContain('판단 보류');
  });
  it('an empty section shows only the sentence: no svg, no table', () => {
    const e = html(h(SlopeChartFigure, { section: E.sections.recent }));
    expect(e).toContain('data-testid="demand-slope-empty"');
    expect(e).not.toContain('<svg role="img"');
    expect(e).not.toContain('demand-slope-table');
    expect(E.sections.recent.rows).toEqual([]);
  });
  it('the right header shows the day count of the running quarter, and the number buttons carry the touch area class', () => {
    expect(S.recentProgress).toEqual({ elapsedDays: 64, totalDays: 92 });
    expect(m).toContain('진행 중 · 64일째');
    expect(m).toContain("before:-inset-x-2");
    expect(S.how).toContain('92일 가운데 64일이 지났습니다');
    expect(E.sections.recent.how).not.toContain('왼쪽');
  });
  it('a single row draws one line', () => {
    const one = { ...S, rows: S.rows.slice(0, 1), holds: [], noCaseText: null };
    const o = html(h(SlopeChartFigure, { section: one }));
    expect(count(o, 'data-testid="demand-slope-line"')).toBe(1);
  });
  it('contains no banned word', () => {
    const text = m.replace(/<[^>]+>/g, ' ');
    for (const w of DEMAND_BANNED_WORDS) expect(text).not.toContain(w);
  });
  it('the page puts it between the form and the quarter sections', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../app/demand/page.tsx'), 'utf8');
    const a = src.indexOf('<FormCompareFigure');
    const b = src.indexOf('<SlopeChartFigure');
    const c = src.indexOf('<QuarterChartFigure');
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    const ids = R.head.toc.map((t) => t.id);
    expect(ids.indexOf('demand-recent')).toBe(ids.indexOf('demand-form') + 1);
  });
});
