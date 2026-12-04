/**
 * 제목 T1~T5, 구역 제목, 분기 판정, 요약 문장, 조사, 모든 템플릿이 마침표를 붙이면 wordingProblems 를 통과하고 금칙어가 없음
 */
import { describe, it, expect } from 'vitest';
import * as T from '../../services/demand-report-text.js';
import { DEMAND_BANNED_WORDS, wordingProblems } from '../../services/demand-shared.js';
import { FORM_FACTOR_IDS, INDUSTRY_IDS } from '../../types/demand-taxonomy.js';

const none: T.HeadTitleInput = { caseCount: 0, growth: null, conversion: null, ffRanking: [] };

describe('head title', () => {
  it('T5 none, T4 few, T1 growth, T2 conversion, T3 leader and T3b pair', () => {
    expect(T.headTitle(none)).toEqual({ title: '선택한 기간에는 확인된 사례가 없습니다', kind: 'none' });
    expect(T.headTitle({ ...none, caseCount: 2, ffRanking: [{ id: 'amr', count: 2 }] })).toEqual({ title: '확인된 사례가 2건에 그쳐 아직 결론을 내리기 어렵습니다', kind: 'few' });
    expect(T.headTitle({ ...none, caseCount: 1 }).title).toBe('확인된 사례가 1건에 그쳐 아직 결론을 내리기 어렵습니다');
    expect(T.headTitle({ ...none, caseCount: 9, growth: { formFactor: 'wheeled_humanoid', industry: 'logistics' }, conversion: { formFactor: 'biped_humanoid', industry: 'automotive', next: '현장 배치' } })).toEqual({
      title: '바퀴형 휴머노이드의 물류 분야 사례가 증가하는 것으로 나타났습니다',
      kind: 'growth',
    });
    expect(T.headTitle({ ...none, caseCount: 9, conversion: { formFactor: 'biped_humanoid', industry: 'automotive', next: '현장 배치' } })).toEqual({
      title: '이족 휴머노이드는 자동차 분야에서 실증 이후 현장 배치로 이어진 것으로 확인됩니다',
      kind: 'conversion',
    });
    expect(T.headTitle({ ...none, caseCount: 9, conversion: { formFactor: 'wheeled_humanoid', industry: 'logistics', next: '구매 계약' } }).title).toBe('바퀴형 휴머노이드는 물류 분야에서 실증 이후 구매 계약으로 이어진 것으로 확인됩니다');
    expect(T.headTitle({ ...none, caseCount: 6, ffRanking: [{ id: 'biped_humanoid', count: 3 }, { id: 'amr', count: 3 }] })).toEqual({ title: '사례는 이족 휴머노이드 위주로 파악되고 있습니다', kind: 'leader' });
    expect(T.headTitle({ ...none, caseCount: 10, ffRanking: [{ id: 'biped_humanoid', count: 4 }, { id: 'amr', count: 3 }, { id: 'quadruped', count: 3 }] }).title).toBe('사례는 이족 휴머노이드와 자율이동로봇 위주로 파악되고 있습니다');
    expect(T.headTitle({ ...none, caseCount: 10, ffRanking: [{ id: 'quadruped', count: 4 }, { id: 'biped_humanoid', count: 3 }] }).title).toBe('사례는 사족 보행 로봇과 이족 휴머노이드 위주로 파악되고 있습니다');
  });
  it('T3 needs at least half of the cases; exactly 50% is a leader', () => {
    expect(T.headTitle({ ...none, caseCount: 4, ffRanking: [{ id: 'amr', count: 2 }, { id: 'cobot_arm', count: 1 }] }).title).toBe('사례는 자율이동로봇 위주로 파악되고 있습니다');
    expect(T.headTitle({ ...none, caseCount: 4, ffRanking: [{ id: 'amr', count: 1 }, { id: 'cobot_arm', count: 1 }] }).title).toBe('사례는 자율이동로봇과 협동로봇 팔 위주로 파악되고 있습니다');
  });
});

describe('section titles', () => {
  it('form title: rising other than the top, share, or one form', () => {
    expect(T.formTitle({ top: 'biped_humanoid', topCount: 5, caseCount: 10, rowCount: 3, rising: 'wheeled_humanoid' })).toBe('사례는 이족 휴머노이드가 가장 많으며, 바퀴형 휴머노이드가 증가하는 추세입니다');
    expect(T.formTitle({ top: 'quadruped', topCount: 5, caseCount: 12, rowCount: 3, rising: null })).toBe('사례는 사족 보행 로봇이 가장 많으며, 전체의 41.6%를 차지합니다');
    expect(T.formTitle({ top: 'amr', topCount: 4, caseCount: 4, rowCount: 1, rising: null })).toBe('사례는 자율이동로봇에 집중되어 있으며 다른 형태는 아직 확인되지 않았습니다');
    expect(T.formTitle({ top: 'cobot_arm', topCount: 4, caseCount: 8, rowCount: 2, rising: null })).toBe('사례는 협동로봇 팔이 가장 많으며, 전체의 50%를 차지합니다');
    expect(T.formTitle({ top: null, topCount: 0, caseCount: 0, rowCount: 0, rising: null })).toBe('로봇 형태가 확인된 사례가 아직 없습니다');
  });
  it('quarter basis follows the documented order', () => {
    const base = { fieldCompleted: [0, 0, 0], fieldRecent: 0, fieldPrevious: 0, baseRecent: 0, basePrevious: 0 };
    expect(T.quarterBasisKey({ ...base, fieldCompleted: [1, 2, 3] })).toBe('field_steady_up');
    expect(T.quarterBasisKey({ ...base, fieldCompleted: [1, 1, 3] })).toBe('field_steady_up');
    expect(T.quarterBasisKey({ ...base, fieldCompleted: [1, 3, 2] })).toBe('flat');
    expect(T.quarterBasisKey({ ...base, fieldCompleted: [2, 2, 2] })).toBe('flat');
    expect(T.quarterBasisKey({ ...base, fieldCompleted: [1, 2] })).toBe('flat'); // 완료 분기 3개 미만
    expect(T.quarterBasisKey({ ...base, fieldRecent: 4, fieldPrevious: 2 })).toBe('field_recent_up');
    expect(T.quarterBasisKey({ ...base, fieldRecent: 3, fieldPrevious: 2 })).toBe('flat'); // 합 5 < 6
    expect(T.quarterBasisKey({ ...base, fieldRecent: 4, fieldPrevious: 2 })).toBe('field_recent_up');
    expect(T.quarterBasisKey({ ...base, fieldRecent: 3, fieldPrevious: 3 })).toBe('flat');
    expect(T.quarterBasisKey({ ...base, baseRecent: 5, basePrevious: 3 })).toBe('base_recent_up');
    expect(T.quarterBasisKey({ ...base, baseRecent: 2, basePrevious: 5 })).toBe('down');
    expect(T.quarterBasisKey({ ...base, fieldRecent: 1, fieldPrevious: 5 })).toBe('down');
    expect(T.quarterBasisKey({ ...base, baseRecent: 4, basePrevious: 4 })).toBe('flat');
  });
  it('industry title: top two, one industry, concentration and the spread case', () => {
    expect(T.industryTitle([{ id: 'logistics', count: 5 }, { id: 'automotive', count: 3 }, { id: 'food', count: 2 }])).toEqual({ title: '사례는 물류와 자동차 위주로 파악되고 있습니다', basisKey: 'top:logistics|automotive' });
    expect(T.industryTitle([{ id: 'automotive', count: 5 }])).toEqual({ title: '사례는 자동차 분야에 집중되어 있습니다', basisKey: 'top:automotive' });
    expect(T.industryTitle([{ id: 'battery', count: 3 }, { id: 'food', count: 3 }, { id: 'retail', count: 3 }, { id: 'home', count: 3 }, { id: 'pharma', count: 3 }])).toEqual({ title: '사례는 배터리 분야에 가장 많고 여러 산업에 나뉘어 있습니다', basisKey: 'top:battery|food' });
    expect(T.industryTitle([{ id: 'battery', count: 3 }, { id: 'food', count: 3 }, { id: 'retail', count: 2 }]).title).toBe('사례는 배터리와 식품 위주로 파악되고 있습니다'); // 6/8 = 75%
    expect(T.industryTitle([]).title).toBe('산업이 확인된 사례가 아직 없습니다');
  });
  it('scale title names the kind when there is only one, and stays neutral when mixed', () => {
    expect(T.scaleTitle({ units: 1240 }, ['ordered', 'ordered'])).toBe('공개된 계약 대수 가운데 가장 큰 규모는 1,240대로 확인됩니다');
    expect(T.scaleTitle({ units: 30 }, ['deployed'])).toBe('공개된 배치 대수 가운데 가장 큰 규모는 30대로 확인됩니다');
    expect(T.scaleTitle({ units: 1240 }, ['ordered', 'deployed', 'deployed'])).toBe('공개된 대수 가운데 가장 큰 규모는 1,240대이며, 배치와 계약이 섞여 있습니다');
    expect(T.scaleTitle(null, [])).toBe('대수를 밝힌 사례가 아직 확인되지 않았습니다');
  });
});

describe('takeaway and proposal sentences', () => {
  it('particles follow the final consonant', () => {
    expect(T.takeawayScale('Figure AI', 120, '구매 계약')).toBe('Figure AI가 120대 규모의 구매 계약을 공개했습니다.');
    expect(T.takeawayScale('Agility Robotics', 1200, '현장 배치')).toBe('Agility Robotics가 1,200대 규모의 현장 배치를 공개했습니다.');
    expect(T.takeawayScale('Apptronik', 5, '현장 배치')).toBe('Apptronik이 5대 규모의 현장 배치를 공개했습니다.');
    expect(T.takeawayNewCell('biped_humanoid', 'logistics')).toBe('이족 휴머노이드가 물류 분야에 처음 나타났습니다.');
    expect(T.takeawayNewCell('amr', 'food')).toBe('자율이동로봇이 식품 분야에 처음 나타났습니다.');
    expect(T.industryLeadText('wheeled_humanoid', 'logistics')).toContain('바퀴형 휴머노이드는');
    expect(T.industryLeadText('amr', 'food')).toContain('자율이동로봇은');
    expect(T.conversionSentenceBody('biped_humanoid', 'automotive', '현장 배치')).toBe('이족 휴머노이드는 자동차 분야에서 실증 이후 현장 배치로 이어진 것으로 확인됩니다');
    expect(T.conversionSentenceBody('amr', 'food', '구매 계약')).toContain('구매 계약으로 이어진');
    expect(T.takeawayGap(['quadruped', 'cobot_arm'])).toBe('사족 보행 로봇, 협동로봇 팔은 현재까지 수집된 사례가 없습니다.');
    expect(T.takeawayGap(['quadruped', 'cobot_arm', 'industrial_arm', 'amr'])).toBe('사족 보행 로봇, 협동로봇 팔, 산업용 로봇 팔 등은 현재까지 수집된 사례가 없습니다.');
    expect(T.takeawayGap(['amr'])).toBe('자율이동로봇은 현재까지 수집된 사례가 없습니다.');
  });
  it('industry reasons use the direction phrase', () => {
    expect(T.industryRespondWhy('biped_humanoid', 'logistics', 'rising', 3, 4)).toBe('물류 분야의 이족 휴머노이드 사례가 증가하고 있으며, 현장 사용 단계는 3건이며, 공급사는 4곳입니다.');
    expect(T.industryRespondWhy('biped_humanoid', 'logistics', 'steady', 3, 4)).toContain('꾸준히 확인되며,');
    expect(T.industryRespondWhy('biped_humanoid', 'logistics', 'falling', 3, 4)).toContain('줄어들고 있으며,');
    expect(T.industryRespondWhy('biped_humanoid', 'logistics', 'insufficient', 3, 4)).toContain('확인되며,');
    expect(T.industryLeadWhy(1, 2, true)).toBe('확인된 공급사가 1곳에 그치며, 현장 사용 단계의 사례는 2건입니다. 실증 이후 현장 사용으로 이어진 사례가 있습니다.');
    expect(T.industryLeadWhy(2, 0, false)).toBe('확인된 공급사가 2곳에 그치며, 현장 사용 단계의 사례는 0건입니다.');
  });
  it('stage fact compares field with pilot in three ways', () => {
    expect(T.techStageFact('biped_humanoid', 5, 3)).toBe('이족 휴머노이드의 현장 사용 사례는 5건으로, 실증 3건보다 많습니다.');
    expect(T.techStageFact('biped_humanoid', 3, 3)).toBe('이족 휴머노이드의 현장 사용 사례는 3건으로, 실증 3건과 같은 수준입니다.');
    expect(T.techStageFact('biped_humanoid', 1, 3)).toBe('이족 휴머노이드의 현장 사용 사례는 1건으로, 실증 3건보다 적습니다.');
  });
});

describe('every template is a clean 합니다체 sentence', () => {
  const sentences: string[] = [
    T.PROPOSALS_INFO, T.PROPOSALS_SUB, T.PROPOSALS_EMPTY, T.TECH_PENDING_NOTICE, T.INTERP_NOTICE, T.INTERP_PENDING, T.FORM_HOW, T.QUARTER_HOW, T.QUARTER_INFO, T.INDUSTRY_HOW, T.INDUSTRY_INFO,
    T.REQUIREMENT_INFO, T.REQUIREMENT_HOW, T.REQUIREMENT_EMPTY, T.SCALE_HOW, T.SCALE_INFO, T.scaleEmpty(23), T.COUNTER_HOW, T.counterNone(12), T.TAKEAWAY_EMPTY,
    T.KPI_CASES_INFO, T.kpiFieldShareInfo(true), T.kpiFieldShareInfo(false), T.KPI_CUSTOMERS_INFO, T.KPI_UNITS_INFO, T.formInfo(12, 3), T.formInfo(6, 0), ...T.methodItems('v1'),
    ...Object.values(T.QUARTER_TITLE).map((x) => `${x}.`), T.takeawayGrowth('amr', 'food'), T.takeawayConversion('amr', 'food', '현장 배치'), T.takeawayLeader('amr', 3, 7), T.takeawayConcentration('amr', 'food'),
    T.industryRespondText('amr', 'food'), T.industryLeadText('amr', 'food'),
  ];
  it.each(sentences.map((s) => [s]))('%s', (s) => {
    expect(wordingProblems(s)).toEqual([]);
  });
  it('titles pass once a period is added and never carry one themselves', () => {
    const titles: string[] = [
      T.headTitle(none).title, T.headTitle({ ...none, caseCount: 2 }).title, T.headTitle({ ...none, caseCount: 5, ffRanking: [{ id: 'amr', count: 5 }] }).title,
      T.industryTitle([]).title, T.industryTitle([{ id: 'food', count: 2 }]).title, T.scaleTitle(null).title ?? T.scaleTitle(null), T.REQUIREMENT_TITLE, T.formTitle({ top: 'amr', topCount: 1, caseCount: 2, rowCount: 2, rising: null }),
    ].filter(Boolean) as string[];
    for (const t of titles) {
      expect(t).not.toMatch(/\.$/);
      expect(wordingProblems(`${t}.`), t).toEqual([]);
    }
  });
  it('no template carries a banned word, a forbidden label or a question', () => {
    const all = [...sentences, ...T.TOC.map((t) => t.label), ...T.methodStages().flatMap((s) => [s.label, s.definition])];
    for (const s of all) {
      for (const w of DEMAND_BANNED_WORDS) expect(s, s).not.toContain(w);
      expect(s).not.toContain('우위 확보');
      expect(s).not.toContain('검토 필요');
      expect(s).not.toMatch(/\?|주세요|하십시오/);
    }
  });
  it('every form factor and industry label works in the title templates without leaving the sentence rules', () => {
    for (const ff of FORM_FACTOR_IDS) for (const ind of INDUSTRY_IDS) {
      expect(wordingProblems(`${T.conversionSentenceBody(ff, ind, '현장 배치')}.`), `${ff} ${ind}`).toEqual([]);
      expect(wordingProblems(T.industryLeadText(ff, ind)), `${ff} ${ind}`).toEqual([]);
    }
  });
  it('the method list is exactly twelve items built from the rule values', () => {
    const m = T.methodItems('v1');
    expect(m).toHaveLength(12);
    expect(m[4]).toContain('4건 이상');
    expect(m[5]).toContain('30% 이상');
    expect(m[6]).toContain('30일');
    expect(m[7]).toContain('3건 미만이면 근거 부족');
    expect(m[7]).toContain('6건 이상이고 당사자 공식 발표가 2건 이상');
  });
});
