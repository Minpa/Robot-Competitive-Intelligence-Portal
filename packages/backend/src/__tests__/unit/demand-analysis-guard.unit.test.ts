/**
 * 수요 분석 문장 가드 — 항목별 양성과 음성: 숫자, 한글 수, 이름, 질문과 요청, 금칙어, 표시와 말끝 불일치, 방향 모순, 길이, 중복, factRefs 오류
 */
import { describe, it, expect } from 'vitest';
import { guardAnalysisOutput, sentenceProblems, statusOf, type SentenceContext } from '../../services/demand-analysis-guard.js';
import { canonicalJson, factsHashOf, type DemandAnalysisFacts } from '../../services/demand-analysis-facts.js';

const facts = (over: Partial<DemandAnalysisFacts> = {}): DemandAnalysisFacts => ({
  version: 1,
  months: 12,
  rulesVersion: 'v1',
  tech: [
    { key: 'backdrivable_direct:biped_humanoid', themeLabel: '역구동이 쉬운 저감속비 구동', formFactorLabel: '이족 휴머노이드', stance: 'respond', requiredEnding: 'respond', facts: [{ id: 't1f1', text: '공개된 액추에이터 12종 가운데 역구동이 쉬운 제품은 6종입니다.' }, { id: 't1f2', text: '이족 휴머노이드의 현장 사용 사례는 5건으로, 실증 3건보다 많습니다.' }], names: ['Figure AI', 'BMW'] },
    { key: 'torque_sensing:biped_humanoid', themeLabel: '관절 토크 센서 내장', formFactorLabel: '이족 휴머노이드', stance: 'lead', requiredEnding: 'lead', facts: [{ id: 't2f1', text: '공개된 액추에이터 12종 가운데 토크 센서를 내장한 제품은 1종입니다.' }], names: ['Apptronik'] },
  ],
  interpretations: [
    { section: 'quarter', basisKey: 'field_steady_up', facts: [{ id: 'i1f1', text: '현장 사용 단계의 사례가 분기마다 늘어나는 것으로 나타났습니다.' }], names: ['Figure AI'] },
    { section: 'industry', basisKey: 'top:logistics|automotive', facts: [{ id: 'i2f1', text: '사례는 물류와 자동차 위주로 파악되고 있습니다.' }], names: [] },
  ],
  basis: { tech: [], interp: [] },
  ...over,
});
const F = facts();
const techCtx = (stance: 'respond' | 'lead', kind: 'tech_text' | 'tech_why' = 'tech_text', over: Partial<SentenceContext> = {}): SentenceContext => ({
  kind, stance, names: ['Figure AI', 'BMW'], factTexts: F.tech[0]!.facts.map((f) => f.text), knownNames: ['Figure AI', 'BMW', '삼성전자', '현대자동차', 'Apptronik'], ...over,
});
const interpCtx = (over: Partial<SentenceContext> = {}): SentenceContext => ({ kind: 'interpretation', names: ['Figure AI'], factTexts: F.interpretations[0]!.facts.map((f) => f.text), knownNames: ['Figure AI', '삼성전자'], ...over });

describe('sentenceProblems: tech text', () => {
  const OK_RESPOND = '공개된 제품 수준에 맞춘 구동부 설계를 우선 검토할 필요가 있습니다.';
  const OK_LEAD = '아직 비어 있는 영역이어서 먼저 차지할 여지가 있는 것으로 판단됩니다.';
  it('passes a clean sentence for each stance', () => {
    expect(sentenceProblems(OK_RESPOND, techCtx('respond'))).toEqual([]);
    expect(sentenceProblems(OK_LEAD, techCtx('lead'))).toEqual([]);
    expect(sentenceProblems('센서 내장 구동부는 아직 드문 영역으로 판단됩니다.', techCtx('lead'))).toEqual([]);
    expect(sentenceProblems('센서 설계에서 먼저 앞설 여지가 있습니다.', techCtx('lead'))).toEqual([]);
  });
  it.each([
    ['arabic digit', '3곳의 회사가 갖춘 구동부 설계를 검토할 필요가 있습니다.', 'number'],
    ['digit inside a word', '2세대 구동부 설계를 검토할 필요가 있습니다.', 'number'],
    ['percent sign', '비중이 높아 검토할 필요가 있습니다%.', 'number'],
    ['korean count: 곳', '여러 회사 중 두 곳이 갖춘 구동부를 검토할 필요가 있습니다.', 'number'],
    ['korean count: 종', '세 종의 구동부를 검토할 필요가 있습니다.', 'number'],
    ['korean count: 건', '다섯 건의 사례를 검토할 필요가 있습니다.', 'number'],
    ['korean count: 분기', '두 분기 연속인 흐름을 검토할 필요가 있습니다.', 'number'],
    ['times: 배', '두 배 높은 수준을 검토할 필요가 있습니다.', 'number'],
    ['times: bare 배', '출력을 몇 배 키우는 설계를 검토할 필요가 있습니다.', 'number'],
    ['unknown english name', 'Boston Dynamics 수준의 구동부를 검토할 필요가 있습니다.', 'entity'],
    ['unknown korean company', '삼성전자 수준의 구동부를 검토할 필요가 있습니다.', 'entity'],
    ['question', '구동부를 검토해야 할까요?', 'request'],
    ['request form', '구동부 검토를 요청드립니다.', 'request'],
    ['please', '구동부를 검토해 주세요.', 'request'],
    ['banned word', '관측되는 구동부 설계를 검토할 필요가 있습니다.', 'banned'],
    ['banned word 추격', '경쟁사를 추격하는 구동부 설계를 검토할 필요가 있습니다.', 'banned'],
    ['label phrase', '우위 확보를 위한 구동부 설계를 검토할 필요가 있습니다.', 'banned'],
    ['overclaim', '반드시 구동부 설계를 검토할 필요가 있습니다.', 'banned'],
    ['not formal', '구동부 설계를 검토할 필요가 있다.', 'not_formal'],
    ['two sentences', '구동부 설계를 살펴봅니다. 검토할 필요가 있습니다.', 'multi_sentence'],
    ['markdown', '**구동부** 설계를 검토할 필요가 있습니다.', 'policy'],
    ['url', 'www.example.com 설계를 검토할 필요가 있습니다.', 'policy'],
    ['too long', `${'가'.repeat(90)}을 검토할 필요가 있습니다.`, 'too_long'],
    ['empty', '   ', 'empty'],
  ])('%s -> %s', (_name, text, code) => {
    expect(sentenceProblems(text, techCtx('respond')), text).toContain(code);
  });
  it('boundary: 90 characters pass, 91 fail', () => {
    const ending = ' 구동부를 검토할 필요가 있습니다.';
    const at = (len: number) => `${'가'.repeat(len - ending.length)}${ending}`;
    expect(sentenceProblems(at(90), techCtx('respond'))).toEqual([]);
    expect(sentenceProblems(at(91), techCtx('respond'))).toContain('too_long');
  });
  it('the ending must match the stance and the opposite wording is a contradiction', () => {
    expect(sentenceProblems(OK_LEAD, techCtx('respond'))).toContain('ending');
    expect(sentenceProblems(OK_RESPOND, techCtx('lead'))).toContain('ending');
    expect(sentenceProblems('경쟁 제품 수준에 맞춘 설계를 먼저 선점할 필요가 있습니다.', techCtx('respond'))).toContain('contradiction');
    expect(sentenceProblems('구동부 설계에서 앞설 필요가 있습니다.', techCtx('respond'))).toContain('contradiction');
    expect(sentenceProblems('경쟁 제품에 대응할 여지가 있는 것으로 판단됩니다.', techCtx('lead'))).toContain('contradiction');
    expect(sentenceProblems('기존 방식을 따라 만들 여지가 있는 것으로 판단됩니다.', techCtx('lead'))).toContain('contradiction');
  });
  it('allowed names pass in english and korean', () => {
    expect(sentenceProblems('Figure AI 수준의 구동부를 검토할 필요가 있습니다.', techCtx('respond'))).toEqual([]);
    expect(sentenceProblems('BMW 현장의 구동부를 검토할 필요가 있습니다.', techCtx('respond'))).toEqual([]);
    expect(sentenceProblems('현대자동차 현장의 구동부를 검토할 필요가 있습니다.', techCtx('respond', 'tech_text', { names: ['현대자동차'] }))).toEqual([]);
    expect(sentenceProblems('현대자동차 현장의 구동부를 검토할 필요가 있습니다.', techCtx('respond'))).toContain('entity');
  });
  it('english tokens that appear in the facts are allowed', () => {
    const ctx = techCtx('respond', 'tech_text', { factTexts: ['공개된 액추에이터 가운데 QDD 방식은 많습니다.'] });
    expect(sentenceProblems('QDD 방식 구동부를 검토할 필요가 있습니다.', ctx)).toEqual([]);
  });
  it('direction contradiction: facts say rising and the sentence says falling, and the reverse', () => {
    const up = techCtx('respond', 'tech_text', { factTexts: ['사례가 증가하고 있습니다.'] });
    expect(sentenceProblems('줄어드는 수요에 맞춰 구동부를 검토할 필요가 있습니다.', up)).toContain('direction');
    expect(sentenceProblems('늘어나는 수요에 맞춰 구동부를 검토할 필요가 있습니다.', up)).toEqual([]);
    const down = techCtx('respond', 'tech_text', { factTexts: ['사례가 감소하고 있습니다.'] });
    expect(sentenceProblems('늘어나는 수요에 맞춰 구동부를 검토할 필요가 있습니다.', down)).toContain('direction');
    const both = techCtx('respond', 'tech_text', { factTexts: ['증가한 곳도 감소한 곳도 있습니다.'] });
    expect(sentenceProblems('줄어든 곳에 맞춰 구동부를 검토할 필요가 있습니다.', both)).toEqual([]);
  });
});

describe('sentenceProblems: tech why and interpretation', () => {
  it('why: a sentence, <= 100 chars, not the same as the text, no opposite wording', () => {
    expect(sentenceProblems('공개된 사양 자료의 보유 비중이 이 판단을 뒷받침합니다.', techCtx('respond', 'tech_why'))).toEqual([]);
    expect(sentenceProblems('같은 문장입니다.', techCtx('respond', 'tech_why', { siblingText: '같은 문장입니다.' }))).toContain('same_as_text');
    expect(sentenceProblems(`${'가'.repeat(100)}입니다.`, techCtx('respond', 'tech_why'))).toContain('too_long');
    expect(sentenceProblems('선점 여지가 큽니다.', techCtx('respond', 'tech_why'))).toContain('contradiction');
  });
  it('interpretation: one or two sentences ending with 해석됩니다, 판단됩니다 or 추정됩니다, <= 160 chars', () => {
    expect(sentenceProblems('현장 사용 단계로 옮겨 가는 흐름이 이어지는 것으로 해석됩니다.', interpCtx())).toEqual([]);
    expect(sentenceProblems('늘어나는 흐름입니다. 이는 현장 확대로 해석됩니다.', interpCtx())).toEqual([]);
    expect(sentenceProblems('이는 현장 확대로 해석됩니다. 늘어나는 흐름입니다.', interpCtx())).toContain('ending');
    expect(sentenceProblems('시장이 커지는 것으로 추정됩니다.', interpCtx())).toEqual([]);
    expect(sentenceProblems('시장이 커지는 흐름으로 판단됩니다.', interpCtx())).toEqual([]);
    expect(sentenceProblems('첫째 문장입니다. 둘째 문장은 해석됩니다.', interpCtx())).toEqual([]);
    expect(sentenceProblems('첫째 문장입니다. 둘째 문장입니다. 셋째 문장은 해석됩니다.', interpCtx())).toContain('multi_sentence');
    expect(sentenceProblems('시장이 커지고 있습니다.', interpCtx())).toContain('ending');
    expect(sentenceProblems(`${'가'.repeat(161)} 해석됩니다.`, interpCtx())).toContain('too_long');
    expect(sentenceProblems('삼성전자가 이끄는 것으로 해석됩니다.', interpCtx())).toContain('entity');
    expect(sentenceProblems('사례가 12건으로 해석됩니다.', interpCtx())).toContain('number');
  });
  it('a word that merely contains 배 is not a count (배치, 배터리)', () => {
    expect(sentenceProblems('현장 배치가 이어지는 것으로 해석됩니다.', interpCtx())).toEqual([]);
    expect(sentenceProblems('배터리 분야로 번지는 것으로 해석됩니다.', interpCtx())).toEqual([]);
  });
});

describe('guardAnalysisOutput', () => {
  const good = {
    tech: [
      { key: 'backdrivable_direct:biped_humanoid', text: '공개된 제품 수준에 맞춘 구동부 설계를 우선 검토할 필요가 있습니다.', why: '공개된 사양 자료의 보유 비중이 이 판단을 뒷받침합니다.', factRefs: ['t1f1'] },
      { key: 'torque_sensing:biped_humanoid', text: '아직 비어 있는 영역이어서 먼저 차지할 여지가 있는 것으로 판단됩니다.', why: '토크 센서를 내장한 제품이 드뭅니다.', factRefs: ['t2f1'] },
    ],
    interpretations: [
      { section: 'quarter', text: '현장 사용 단계로 옮겨 가는 흐름이 이어지는 것으로 해석됩니다.', factRefs: ['i1f1'] },
      { section: 'industry', text: '물류와 자동차 현장이 함께 이끄는 것으로 해석됩니다.', factRefs: ['i2f1'] },
    ],
  };
  it('keeps everything that passes and reports ok', () => {
    const r = guardAnalysisOutput(good, F, ['삼성전자']);
    expect(r.kept).toBe(6);
    expect(r.expected).toBe(6);
    expect(r.dropped).toEqual([]);
    expect(statusOf(r)).toBe('ok');
    expect(r.payload.tech.map((t) => t.index)).toEqual([0, 1]);
    expect(r.payload.interp.map((i) => i.basisKey)).toEqual(['field_steady_up', 'top:logistics|automotive']);
  });
  it('drops a card whose text fails (and its why), keeps the others, reports partial', () => {
    const bad = JSON.parse(JSON.stringify(good));
    bad.tech[0].text = '3곳의 회사가 갖춘 구동부를 검토할 필요가 있습니다.';
    const r = guardAnalysisOutput(bad, F, []);
    expect(r.payload.tech.map((t) => t.key)).toEqual(['torque_sensing:biped_humanoid']);
    expect(r.dropped.map((d) => d.path)).toEqual(['tech.0.text', 'tech.0.why']);
    expect(r.dropped[0]!.code).toBe('number');
    expect(statusOf(r)).toBe('partial');
  });
  it('keeps the text but nulls a failing why', () => {
    const bad = JSON.parse(JSON.stringify(good));
    bad.tech[0].why = '공개된 제품은 12종입니다.';
    const r = guardAnalysisOutput(bad, F, []);
    expect(r.payload.tech[0]).toMatchObject({ key: 'backdrivable_direct:biped_humanoid', why: null });
    expect(r.dropped).toEqual([{ path: 'tech.0.why', code: 'number' }]);
  });
  it('structure: unknown keys, duplicate keys, missing or wrong factRefs, extra properties, non-objects', () => {
    const cases: [string, (o: any) => void][] = [
      ['unknown key', (o) => { o.tech[0].key = 'nope'; }],
      ['duplicate key', (o) => { o.tech[1].key = o.tech[0].key; }],
      ['no factRefs', (o) => { o.tech[0].factRefs = []; }],
      ['factRefs of another candidate', (o) => { o.tech[0].factRefs = ['t2f1']; }],
      ['factRefs not an array', (o) => { o.tech[0].factRefs = 't1f1'; }],
      ['extra property', (o) => { o.tech[0].url = 'https://x.example.com'; }],
      ['not an object', (o) => { o.tech[0] = 'text'; }],
    ];
    for (const [name, mutate] of cases) {
      const o = JSON.parse(JSON.stringify(good));
      mutate(o);
      const r = guardAnalysisOutput(o, F, []);
      expect(r.payload.tech.length, name).toBeLessThan(2);
      expect(r.dropped.length, name).toBeGreaterThan(0);
    }
    const o = JSON.parse(JSON.stringify(good));
    o.interpretations[0].section = 'other';
    expect(guardAnalysisOutput(o, F, []).payload.interp.map((i) => i.section)).toEqual(['industry']);
    const o2 = JSON.parse(JSON.stringify(good));
    o2.interpretations[1].factRefs = ['i1f1'];
    expect(guardAnalysisOutput(o2, F, []).payload.interp.map((i) => i.section)).toEqual(['quarter']);
  });
  it('a missing candidate counts as dropped and everything missing is failed', () => {
    expect(guardAnalysisOutput({ tech: [], interpretations: [] }, F, [])).toMatchObject({ kept: 0, expected: 6 });
    expect(statusOf(guardAnalysisOutput({}, F, []))).toBe('failed');
    expect(statusOf(guardAnalysisOutput(null, F, []))).toBe('failed');
    expect(statusOf(guardAnalysisOutput('x', F, []))).toBe('failed');
  });
});

describe('facts hash', () => {
  it('ignores numbers and fact order of keys but changes with the structure', () => {
    const a = factsHashOf(F);
    const withOtherNumbers = facts({ tech: F.tech.map((t) => ({ ...t, facts: t.facts.map((f) => ({ ...f, text: f.text.replace(/\d+/g, '99') })) })) });
    expect(factsHashOf(withOtherNumbers)).toBe(a);
    const changed = facts({ basis: { tech: [{ key: 'x', stance: 'lead' }], interp: [] } });
    expect(factsHashOf(changed)).not.toBe(factsHashOf(facts({ basis: { tech: [{ key: 'x', stance: 'respond' }], interp: [] } })));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
  });
});
