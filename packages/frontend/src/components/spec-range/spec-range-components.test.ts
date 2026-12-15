/**
 * 공개 사양 범위 구역 화면 조각 — 서버 렌더(renderToStaticMarkup)로 확인한다.
 *  - 구역 id·탭·지표 단추, 막대의 role="img"·aria-label, 제품 수 단추의 aria-expanded·aria-controls
 *  - 표본 부족 묶음은 막대 없이 사유, 근거 항목의 출처 링크(새 창·rel)와 주소 없음 문구, 새 색 값 없음
 */
import fs from 'node:fs';
import path from 'node:path';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import sample from '@/test/fixtures/spec-range.sample.json';
import type { SpecRangeResponse } from '@/types/spec-range';
import { SpecRangeEvidence } from './SpecRangeEvidence';
import { SpecRangeRow } from './SpecRangeRow';
import { SpecRangeBoundary, SpecRangeView } from './SpecRangeSection';
import { isUsableSpecRange } from '@/lib/spec-range-view';

const R = sample as unknown as SpecRangeResponse;
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const count = (s: string, needle: string) => s.split(needle).length - 1;
const noop = () => undefined;
const NO_SRC = R.text.noSourceUrl;

describe('SpecRangeView first render (actuator, peak torque)', () => {
  const out = html(h(SpecRangeView, { data: R }));
  it('has two tab buttons and four metric buttons, one pressed each, and one figure', () => {
    expect(count(out, 'aria-pressed="true"')).toBe(2);
    expect(count(out, 'aria-pressed="false"')).toBe(4);
    for (const t of ['액추에이터', '핸드(참고)', '피크 토크', '정격 토크', '무게', '토크 밀도']) expect(out).toContain(`>${t}</button>`);
    expect(count(out, 'data-testid="spec-range-title"')).toBe(1);
    expect(out).toContain(R.actuator.metrics[0]!.headline);
  });
  it('draws one bar with role img and an aria-label per ok group, and a reason instead of a bar for the others', () => {
    const peak = R.actuator.metrics[0]!;
    const ok = peak.groups.filter((g) => g.status === 'ok');
    expect(count(out, 'role="img"')).toBe(ok.length);
    for (const g of ok) expect(out).toContain(`aria-label="${g.label} 피크 토크 ${g.rangeText}, 중앙값 ${g.medianText}"`);
    for (const g of peak.groups.filter((x) => x.status === 'insufficient')) expect(out).toContain(g.basisText);
    expect(count(out, 'data-testid="spec-range-missing"')).toBe(peak.groups.length - ok.length);
    expect(out).toContain(peak.groups[0]!.rangeText);
    expect(out).toContain(`중앙값 ${peak.groups[0]!.medianText}`);
  });
  it('shows N종 buttons collapsed with aria-controls pointing at a hidden region, and the reading guide and method details', () => {
    expect(count(out, 'aria-expanded="false"')).toBe(R.actuator.metrics[0]!.groups.filter((g) => g.n > 0).length);
    expect(out).not.toContain('data-testid="spec-range-evidence"');
    expect(out).toMatch(/id="spec-range-evidence-peak_torque-qdd" hidden=""/);
    expect(out).toContain('aria-controls="spec-range-evidence-peak_torque-qdd"');
    expect(out).toContain(R.text.readHow);
    expect(out).toContain(`<summary`);
    expect(out).toContain(R.text.methodTitle);
    expect(out).toContain('공급사 7곳');
  });
  it('the details block is closed by default', () => {
    expect(out).not.toMatch(/<details[^>]* open/);
  });
});

describe('SpecRangeView hand tab sentences', () => {
  it('the fixture carries the coverage sentence with the excluded count, and the section file renders it under the intro', () => {
    expect(R.hand.coverageText).toBe(`출처가 확인된 로봇 ${R.hand.metric.groups.reduce((a, g) => a + g.n, 0)}종만 담았습니다. 출처가 기록되지 않은 로봇 ${R.hand.excluded.noSource}종${R.hand.excluded.valueMismatch > 0 ? `과 출처 값이 달라 확인이 필요한 로봇 ${R.hand.excluded.valueMismatch}종` : ''}은 넣지 않았습니다. 3종 미만인 묶음은 범위 없이 사유만 적었습니다.`);
    const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'SpecRangeSection.tsx'), 'utf-8');
    expect(src).toContain('data.hand.coverageText');
    expect(src).toContain('data.text.handIntro');
  });
});

describe('SpecRangeRow', () => {
  const metric = { id: 'peak_torque', label: '피크 토크', groupBy: 'driveType' as const };
  const qdd = R.actuator.metrics[0]!.groups[0]!;
  it('expanded: aria-expanded true, evidence rendered inside the visible region', () => {
    const out = html(h('ul', null, h(SpecRangeRow, { metric, group: qdd, expanded: true, onToggle: noop, noSourceText: NO_SRC })));
    expect(out).toContain('aria-expanded="true"');
    expect(out).not.toMatch(/id="spec-range-evidence-peak_torque-qdd" hidden/);
    expect(count(out, 'data-testid="spec-range-evidence-item"')).toBe(Math.min(10, qdd.evidence.length));
  });
  it('a group with no products has no button', () => {
    const empty = { ...qdd, n: 0, vendorCount: 0, status: 'insufficient' as const, lo: null, hi: null, median: null, medianText: null, evidence: [], basisText: '공개 자료 부족: 피크 토크를 밝힌 제품이 0종이어서 범위를 보이지 않습니다. 3종 이상이어야 범위를 보입니다.' };
    const out = html(h('ul', null, h(SpecRangeRow, { metric, group: empty, expanded: false, onToggle: noop, noSourceText: NO_SRC })));
    expect(out).not.toContain('<button');
    expect(out).toContain('0종');
  });
});

describe('SpecRangeEvidence', () => {
  const item = { componentId: 'a', name: '제품 A', vendor: '공급사', value: 5, valueText: '5 Nm', confidence: 'A', sourceUrl: 'https://example.com/a', robots: [{ id: 'r', name: '로봇 R' }], detail: null, valueNote: null };
  it('links to the source in a new window with rel noopener noreferrer, and says so when there is no address', () => {
    const out = html(h(SpecRangeEvidence, { label: '그룹', items: [item, { ...item, componentId: 'b', name: '제품 B', sourceUrl: null, robots: [] }], noSourceText: NO_SRC }));
    expect(out).toContain('href="https://example.com/a"');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('원문 보기');
    expect(out).toContain('적용 로봇 로봇 R');
    expect(count(out, NO_SRC)).toBe(1);
    // 항목마다 제목 줄 하나와 둘째 줄(적용 로봇 또는 덧붙임, 원문 보기 또는 주소 없음 문구) 하나
    expect(count(out, 'data-testid="spec-range-evidence-meta"')).toBe(2);
    expect(out).toContain('5 Nm');
  });
  it('more than 10 items: 10 first and a more button with the rest count', () => {
    const items = Array.from({ length: 13 }, (_, i) => ({ ...item, componentId: `c${i}`, name: `제품 ${i}` }));
    const out = html(h(SpecRangeEvidence, { label: '그룹', items, noSourceText: NO_SRC }));
    expect(count(out, 'data-testid="spec-range-evidence-item"')).toBe(10);
    expect(out).toContain('나머지 3종 더 보기');
  });
});

describe('real fixture: every group of every metric renders without breaking, with all evidence labelled', () => {
  it('renders each row expanded', () => {
    for (const m of [...R.actuator.metrics, R.hand.metric]) {
      for (const g of m.groups) {
        const out = html(h('ul', null, h(SpecRangeRow, { metric: m, group: g, expanded: true, onToggle: noop, noSourceText: NO_SRC })));
        expect(out).not.toMatch(/undefined|NaN|null/);
        if (g.n > 0) expect(count(out, '원문 보기') + count(out, NO_SRC)).toBe(Math.min(10, g.evidence.length));
      }
    }
  });
});

describe('value note for products whose records disagree', () => {
  const peak = R.actuator.metrics.find((m) => m.id === 'peak_torque')!;
  const qdd = peak.groups.find((g) => g.id === 'qdd')!;
  it('shows one note line only on the evidence item that has one', () => {
    const noted = qdd.evidence.filter((e) => e.valueNote);
    expect(noted).toHaveLength(1);
    const out = html(h(SpecRangeEvidence, { label: qdd.label, items: qdd.evidence, noSourceText: NO_SRC }));
    expect(count(out, 'data-testid="spec-range-evidence-note"')).toBe(1);
    expect(out).toContain('자료에 따라 150~200 Nm 범위로 다르게 공개되어 있으며, 여기서는 200 Nm 값을 썼습니다.');
  });
  it('keeps the aggregate on the representative value and the method line says how many products', () => {
    expect(qdd.evidence.find((e) => e.valueNote)!.valueText).toBe('200 Nm');
    expect(R.actuator.methodLines.some((l) => /^자료마다 값이 다른 제품 \d+종은/.test(l))).toBe(true);
  });
  it('the read-how sentence explains a median near the band edge', () => {
    expect(R.text.readHow).toContain('세로선이 띠의 한쪽 끝에 가까우면 일부 제품이 범위를 넓힌 것입니다.');
  });
});

describe('colors and links', () => {
  const dir = path.dirname(new URL(import.meta.url).pathname);
  const files = ['SpecRangeSection.tsx', 'SpecRangeRow.tsx', 'SpecRangeEvidence.tsx', '../../lib/spec-range-view.ts'].map((f) => fs.readFileSync(path.join(dir, f), 'utf-8'));
  it('adds no new color values: no hex (white on the dark button only, as elsewhere in the report), rgb or hsl literals and no arbitrary color classes', () => {
    for (const src of files) {
      expect(src.replace(/text-\[#fff\]/g, '')).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
      expect(src.replace(/text-\[#fff\]/g, '')).not.toMatch(/(?:bg|text|border|outline)-\[#/);
    }
  });
  it('every external link has rel noopener noreferrer', () => {
    const src = files.join('\n');
    expect(src).toContain('target="_blank"');
    expect(src).toContain("EXTERNAL_LINK_REL = 'noopener noreferrer'");
  });
});

describe('a malformed response leaves only this section in the error state', () => {
  const clone = () => JSON.parse(JSON.stringify(R)) as SpecRangeResponse;
  it('accepts the real response shape', () => {
    expect(isUsableSpecRange(R)).toBe(true);
  });
  it.each([
    ['empty actuator metrics', (d: SpecRangeResponse) => { d.actuator.metrics = []; }],
    ['metrics not an array', (d: SpecRangeResponse) => { (d.actuator as unknown as Record<string, unknown>).metrics = null; }],
    ['a metric without groups', (d: SpecRangeResponse) => { delete (d.actuator.metrics[0] as unknown as Record<string, unknown>).groups; }],
    ['a group without evidence', (d: SpecRangeResponse) => { delete (d.actuator.metrics[1]!.groups[0] as unknown as Record<string, unknown>).evidence; }],
    ['no hand part', (d: SpecRangeResponse) => { delete (d as unknown as Record<string, unknown>).hand; }],
    ['no grip force', (d: SpecRangeResponse) => { delete (d.hand as unknown as Record<string, unknown>).gripForce; }],
    ['no method lines', (d: SpecRangeResponse) => { delete (d.actuator as unknown as Record<string, unknown>).methodLines; }],
  ])('rejects: %s', (_l, mutate) => {
    const d = clone();
    mutate(d);
    expect(isUsableSpecRange(d)).toBe(false);
  });
  const ev = (d: SpecRangeResponse) => d.actuator.metrics[0]!.groups[0]!.evidence;
  it.each([
    ['evidence item null', (d: SpecRangeResponse) => { (ev(d) as unknown[])[0] = null; }],
    ['evidence item a string', (d: SpecRangeResponse) => { (ev(d) as unknown[])[0] = 'x'; }],
    ['evidence item robots missing', (d: SpecRangeResponse) => { delete (ev(d)[0] as unknown as Record<string, unknown>).robots; }],
    ['evidence item robots null', (d: SpecRangeResponse) => { (ev(d)[0] as unknown as Record<string, unknown>).robots = null; }],
    ['evidence robot entry null', (d: SpecRangeResponse) => { (ev(d)[0] as unknown as { robots: unknown[] }).robots = [null]; }],
    ['evidence robot name number', (d: SpecRangeResponse) => { (ev(d)[0] as unknown as { robots: unknown[] }).robots = [{ id: 'r', name: 3 }]; }],
    ['evidence name number', (d: SpecRangeResponse) => { (ev(d)[0] as unknown as Record<string, unknown>).name = 5; }],
    ['evidence valueText number', (d: SpecRangeResponse) => { (ev(d)[0] as unknown as Record<string, unknown>).valueText = 200; }],
    ['evidence valueText missing', (d: SpecRangeResponse) => { delete (ev(d)[0] as unknown as Record<string, unknown>).valueText; }],
    ['evidence sourceUrl number', (d: SpecRangeResponse) => { (ev(d)[0] as unknown as Record<string, unknown>).sourceUrl = 7; }],
    ['evidence valueNote number', (d: SpecRangeResponse) => { (ev(d)[0] as unknown as Record<string, unknown>).valueNote = 7; }],
    ['evidence componentId missing', (d: SpecRangeResponse) => { delete (ev(d)[0] as unknown as Record<string, unknown>).componentId; }],
    ['grip force evidence item null', (d: SpecRangeResponse) => { (d.hand.gripForce.evidence as unknown[])[0] = null; }],
    ['hand evidence robots missing', (d: SpecRangeResponse) => { delete (d.hand.metric.groups[0]!.evidence[0] as unknown as Record<string, unknown>).robots; }],
    ['group rangeText number', (d: SpecRangeResponse) => { (d.actuator.metrics[0]!.groups[0] as unknown as Record<string, unknown>).rangeText = 1; }],
    ['group median string', (d: SpecRangeResponse) => { (d.actuator.metrics[0]!.groups[0] as unknown as Record<string, unknown>).median = '60'; }],
    ['unknown groupBy', (d: SpecRangeResponse) => { (d.actuator.metrics[0] as unknown as Record<string, unknown>).groupBy = 'x'; }],
    ['text readHow missing', (d: SpecRangeResponse) => { delete (d.text as unknown as Record<string, unknown>).readHow; }],
    ['method line not a string', (d: SpecRangeResponse) => { (d.actuator.methodLines as unknown[])[0] = null; }],
  ])('rejects at evidence level: %s', (_l, mutate) => {
    const d = clone();
    mutate(d);
    expect(isUsableSpecRange(d)).toBe(false);
  });
  it('accepts null vendor, null sourceUrl, null detail and a response from before valueNote existed', () => {
    const d = clone();
    const e = ev(d)[0] as unknown as Record<string, unknown>;
    e.vendor = null;
    e.sourceUrl = null;
    e.detail = null;
    delete e.valueNote;
    expect(isUsableSpecRange(d)).toBe(true);
  });
  it.each([[null], [undefined], [{}], ['x'], [[]]])('rejects a non-response value %j', (v) => {
    expect(isUsableSpecRange(v)).toBe(false);
  });
  it('the section checks the response before drawing and wraps the drawing in an error boundary that falls back to the same sentence', () => {
    const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'SpecRangeSection.tsx'), 'utf-8');
    expect(src).toContain('isUsableSpecRange(data)');
    expect(src).toContain('<SpecRangeBoundary>');
    expect(SpecRangeBoundary.getDerivedStateFromError()).toEqual({ failed: true });
    const failed = new SpecRangeBoundary({ children: null });
    failed.state = { failed: true };
    const html = renderToStaticMarkup(failed.render() as never);
    expect(html).toContain('공개 사양 범위를 불러오지 못했습니다.');
  });
});
