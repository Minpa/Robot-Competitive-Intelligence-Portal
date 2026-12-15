import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/lib/api', () => ({ api: { getRobotsByYearAndCategory: vi.fn() } }));
vi.mock('next/link', () => ({
  default: (props: { href: string; children?: unknown }) => createElement('a', { href: props.href }, props.children as never),
}));

import { TimelineTrendPanel } from './TimelineTrendPanel';
import type { TimelineEvent } from './timeline-trend-series';

function makeData(): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (let i = 0; i < 36; i++) {
    out.push({
      month: String((i % 12) + 1).padStart(2, '0'),
      year: 2023 + Math.floor(i / 12),
      eventCount: 1,
      newProducts: 1,
      investments: 0,
      pocs: 2,
      productions: 3,
    });
  }
  return out;
}

const render = (props: Partial<{ data: TimelineEvent[]; isLoading: boolean }>) =>
  renderToStaticMarkup(createElement(TimelineTrendPanel, { data: makeData(), ...props }));

const FORBIDDEN = ['신호', '관측', '판정', '격차', '시그널', '추격'];

describe('TimelineTrendPanel', () => {
  it('로딩 중에는 스켈레톤을 표시합니다', () => {
    const html = render({ isLoading: true });
    expect(html).toContain('animate-pulse');
    expect(html).not.toContain('role="img"');
  });

  it('데이터가 없으면 빈 상태를 표시합니다', () => {
    const html = render({ data: [] });
    expect(html).toContain('타임라인 데이터');
    expect(html).not.toContain('role="img"');
  });

  it('제목과 부제를 표시합니다', () => {
    const html = render({});
    expect(html).toContain('PoC·양산 건수와 신규 제품 수 추이');
    expect(html).toContain('위 그림은 PoC·양산 건수, 아래 그림은 신규 제품 수입니다.');
    expect(html).toContain('신규 제품은 발표 연도만 알려져 있습니다. 월·분기 단위 값은 연간 값을 분기 첫 달에 나눠 담은 값이며(연간 3개 이하는 1월에 모두 담습니다) 실제 발표 월과는 관계가 없습니다.');
    expect(html).not.toContain('연 단위 값은 실제 발표 수와 같습니다');
    expect(html).not.toContain('한 해 전체 값입니다');
  });

  it('두 그림에 role=img 와 aria-label 이 있습니다', () => {
    const html = render({});
    expect(html).toContain('aria-label="연도별 PoC·양산 건수 쌓은 막대 차트"');
    expect(html).toContain('aria-label="연도별 신규 제품 수 막대 차트"');
    expect((html.match(/role="img"/g) || []).length).toBe(2);
  });

  it('축 단위 글자와 범례 글자를 표시합니다', () => {
    const html = render({});
    expect(html).toContain('건수(건)');
    expect(html).toContain('제품 수(개)');
    expect(html).toContain('>PoC<');
    expect(html).toContain('>양산<');
    expect(html).toContain('>신규 제품<');
  });

  it('sr-only 표에 단위가 붙은 값을 담습니다', () => {
    const html = render({});
    expect(html).toContain('sr-only');
    expect(html).toContain('<td>24건</td>');
    expect(html).toContain('<td>36건</td>');
    expect(html).toContain('<td>12개</td>');
    expect(html).toContain('PoC(건)');
    expect(html).toContain('신규 제품(개)');
  });

  it('표의 행 머리글은 연도를 포함하고 key 가 겹치지 않습니다', () => {
    const html = render({});
    expect(html).toContain('<th scope="row">2023년</th>');
    expect(html).toContain('<th scope="row">2025년</th>');
  });

  it('서버가 연간 값을 준 응답에서는 연 단위 값이 실제 발표 수와 같다고 안내합니다', () => {
    const data = makeData().map((x) => ({ ...x, yearlyNewProducts: 7 }));
    const html = render({ data });
    expect(html).toContain('연 단위 값은 실제 발표 수와 같습니다.');
    expect(html).not.toContain('PoC·양산은 선택한 기간 안의 건수입니다');
  });

  it('연 단위에서 서버가 준 연간 값이 있으면 그 값을 표에 씁니다', () => {
    const data = makeData().map((x) => ({ ...x, yearlyNewProducts: 7 }));
    const html = render({ data });
    expect(html).toContain('<td>7개</td>');
    expect(html).not.toContain('<td>12개</td>');
  });

  it('이중 축과 옛 색을 쓰지 않습니다', () => {
    const html = render({});
    expect(html).not.toMatch(/#EAB308|#A855F7|#F97316|bg-yellow-500|bg-purple-500|bg-orange-500/i);
    expect(html).toContain('#9AA1AC');
    expect(html).toContain('#1F4A7A');
    expect(html).toContain('#5C636E');
  });

  it('금지어가 없습니다', () => {
    const html = render({});
    const text = html.replace(/<[^>]+>/g, ' ');
    for (const w of FORBIDDEN) expect(text).not.toContain(w);
  });
});
