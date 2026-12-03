/**
 * 근거 대조 — 이름(부분 일치·짧은 이름의 경계), 대수 표기 변형, 날짜(연·월 확인, 미래·과거 경계), 폐기 규칙
 */
import { describe, it, expect } from 'vitest';
import {
  GENERIC_NAME_KEYS,
  MAX_FUTURE_DAYS,
  MIN_EVENT_YMD,
  defaultUnitsKind,
  groundSignal,
  isGenericName,
  isNameGrounded,
  isSpaceGroupedTail,
  isTooShortName,
  nameTokens,
  isUnitsGrounded,
  isYearMonthStated,
  prepareGroundingText,
  resolveEventDate,
  unitsPatterns,
} from '../../services/demand-signal-grounding.js';

const T = (...parts: string[]) => prepareGroundingText(parts);

describe('prepareGroundingText', () => {
  it('joins the non-empty parts and builds a spaced and a compact form', () => {
    const t = prepareGroundingText(['Agility-Robotics  Digit', null, undefined, '', 'GXO의 물류센터']);
    expect(t.raw).toContain('Agility-Robotics');
    expect(t.spaced).toBe(' agility robotics digit gxo의 물류센터 ');
    expect(t.compact).toBe('agilityroboticsdigitgxo의물류센터');
    expect(t.cased).toBe(' Agility Robotics Digit GXO의 물류센터 ');
  });
});

describe('isNameGrounded', () => {
  const text = T('Agility Robotics said Digit will work at GXO. Figure 02 joins BMW. 현대자동차는 Atlas를 투입한다. 1X NEO ships.');
  it('long names match ignoring case, spaces and hyphens', () => {
    expect(isNameGrounded('Agility Robotics', text)).toBe(true);
    expect(isNameGrounded('agility-robotics', text)).toBe(true);
    expect(isNameGrounded('AgilityRobotics', text)).toBe(true);
    expect(isNameGrounded('Figure-02', text)).toBe(true);
    expect(isNameGrounded('Boston Dynamics', text)).toBe(false);
  });
  it('Korean names match as substrings even with a particle attached', () => {
    expect(isNameGrounded('현대자동차', text)).toBe(true);
    expect(isNameGrounded('현대 자동차', text)).toBe(true);
    expect(isNameGrounded('기아', text)).toBe(false);
  });
  it('short ASCII names need non-alphanumeric neighbours', () => {
    expect(isNameGrounded('GXO', text)).toBe(true);
    expect(isNameGrounded('BMW', text)).toBe(true);
    expect(isNameGrounded('1X', text)).toBe(true);
    expect(isNameGrounded('NEO', text)).toBe(true);
    expect(isNameGrounded('Atlas', text)).toBe(true); // "Atlas를"
    // "said" 안의 "ai", "ships" 안의 "hip" 는 이름이 아니다
    expect(isNameGrounded('AI', text)).toBe(false);
    expect(isNameGrounded('hip', text)).toBe(false);
    expect(isNameGrounded('Dig', text)).toBe(false);
  });
  it('rejects empty, null and one-character names', () => {
    expect(isNameGrounded('', text)).toBe(false);
    expect(isNameGrounded(null, text)).toBe(false);
    expect(isNameGrounded('X', text)).toBe(false);
    expect(isNameGrounded('--', text)).toBe(false);
  });

  it('matches whole tokens only, whatever the length of the name (no substring hits)', () => {
    expect(isNameGrounded('Digit', T('A digital twin pilot in a Detroit factory'))).toBe(false);
    expect(isNameGrounded('Digit', T('digital twin pilot'))).toBe(false);
    expect(isNameGrounded('Digit', T('Digital twins and Digits everywhere'))).toBe(false);
    expect(isNameGrounded('Digit', T('the last digits of the serial number'))).toBe(false);
    expect(isNameGrounded('Stretch', T('Workers are stretching and Stretching exercises help'))).toBe(false);
    expect(isNameGrounded('Optimus', T('Suboptimus and optimusprime are not names'))).toBe(false);
    expect(isNameGrounded('Figure', T('Disfigured, figures and Figurehead'))).toBe(false);
    expect(isNameGrounded('Agility Robotics', T('Fragility Robotics Inc'))).toBe(false);
    expect(isNameGrounded('Agility Robotics', T('Agility Roboticsville'))).toBe(false);
  });

  it('a name written with a capital must be capitalised in the text too (proper noun vs ordinary word)', () => {
    expect(isNameGrounded('Optimus', T('an optimus prime toy pilot'))).toBe(false);
    expect(isNameGrounded('Stretch', T('a stretch goal for the pilot'))).toBe(false);
    expect(isNameGrounded('Digit', T('a single digit growth'))).toBe(false);
    expect(isNameGrounded('Atlas', T('hiking in the atlas mountains'))).toBe(false);
    // 대문자로 적힌 다른 고유명사와는 구별할 수 없다 (알려진 한계)
    expect(isNameGrounded('Atlas', T('hiking in the Atlas Mountains'))).toBe(true);
    expect(isNameGrounded('Optimus', T('Tesla says Optimus works in its factory'))).toBe(true);
    expect(isNameGrounded('Optimus', T('TESLA OPTIMUS DEPLOYED'))).toBe(true);
    // 소문자로 적힌 이름은 대소문자를 가리지 않는다
    expect(isNameGrounded('optimus', T('Tesla says Optimus works'))).toBe(true);
    // 첫 글자 뒤의 대소문자 차이는 같은 이름이다
    expect(isNameGrounded('AgiBot', T('Agibot ships robots'))).toBe(true);
    expect(isNameGrounded('AgiBot', T('AGIBOT ships robots'))).toBe(true);
    expect(isNameGrounded('AgiBot', T('agibot ships robots'))).toBe(false);
  });

  it('punctuation, possessives and Korean particles around the name are fine', () => {
    for (const t of ["Digit's first job", 'the robot (Digit) works', 'Digit, the robot', '"Digit" works', 'Digit은 물류센터에서 일한다', '로봇Digit이 일한다', 'Meet Digit.']) {
      expect(isNameGrounded('Digit', T(t)), t).toBe(true);
    }
  });

  it('spaces and hyphens inside the name may differ between the name and the text', () => {
    for (const name of ['Figure 02', 'Figure-02', 'Figure02']) {
      for (const t of ['Figure 02 joins BMW', 'Figure-02 joins BMW', 'Figure02 joins BMW']) expect(isNameGrounded(name, T(t)), `${name} / ${t}`).toBe(true);
      expect(isNameGrounded(name, T('Figure 020 and Figure 2')), name).toBe(false);
    }
    expect(isNameGrounded('Boston Dynamics', T('BostonDynamics said'))).toBe(true);
    expect(isNameGrounded('BostonDynamics', T('Boston Dynamics said'))).toBe(true);
    expect(isNameGrounded('1X', T('1X NEO ships'))).toBe(true);
    expect(isNameGrounded('1X', T('21X faster'))).toBe(false);
    expect(nameTokens('Figure02')).toEqual(['Figure', '02']);
    expect(nameTokens('AgiBot X1-Pro')).toEqual(['Agi', 'Bot', 'X', '1', 'Pro']);
    expect(nameTokens('LG전자')).toEqual(['LG', '전자']);
    expect(nameTokens('  ')).toEqual([]);
  });

  it('Korean names: the character before must not be Hangul; a particle may follow', () => {
    expect(isNameGrounded('현대', T('현대는 로봇을 투입한다'))).toBe(true);
    expect(isNameGrounded('현대', T('(현대) 로봇 투입'))).toBe(true);
    expect(isNameGrounded('현대', T('신현대 아파트'))).toBe(false);
    expect(isNameGrounded('쿠팡', T('물류기업쿠팡이'))).toBe(false);
    expect(isNameGrounded('쿠팡', T('물류기업 쿠팡이'))).toBe(true);
    expect(isNameGrounded('LG전자', T('LG 전자가 도입'))).toBe(true);
    expect(isNameGrounded('LG전자', T('LG전자는 도입'))).toBe(true);
  });
});

describe('generic words and too-short names', () => {
  it('generic words are not names (case, plural, leading article ignored)', () => {
    for (const n of ['AI', 'ai', 'Robot', 'robots', 'Robotics', 'Humanoid', 'humanoids', 'Humanoid Robots', 'company', 'The Company', 'a startup', 'factory', 'Warehouse', '로봇', '휴머노이드', '회사', '업체', '공장', '기업', '고객사']) {
      expect(isGenericName(n), n).toBe(true);
    }
    for (const n of ['Agility Robotics', 'Figure AI', 'AI Robotics Inc', 'Digit', '현대자동차', 'Robotis', null, '']) expect(isGenericName(n as string), String(n)).toBe(false);
    for (const k of ['ai', 'robot', 'robots', 'robotics', 'humanoid', 'humanoids', 'company', 'startup', 'factory', 'warehouse', '로봇', '휴머노이드', '회사', '업체', '공장', '기업']) expect(GENERIC_NAME_KEYS.has(k), k).toBe(true);
  });

  it('too short: fewer than 3 ASCII characters, or fewer than 2 when Hangul is involved', () => {
    for (const n of ['LG', 'GM', '1X', 'G1', 'X', '삼', '']) expect(isTooShortName(n), n).toBe(true);
    for (const n of ['BMW', 'GXO', 'NEO', 'G-1X', '기아', '쿠팡', 'LG전자']) expect(isTooShortName(n), n).toBe(false);
  });
});

describe('isUnitsGrounded', () => {
  it.each([
    [500, 'ordered 500 units'],
    [500, '500대 규모'],
    [5000, 'ordered 5,000 units'],
    [5000, 'ordered 5 000 units'],
    [5000, 'ordered 5000 units'],
    [5000, 'ordered 5k units'],
    [5000, '5K robots'],
    [5000, '5 thousand robots'],
    [5000, '로봇 5천 대'],
    [1500, '1.5k robots'],
    [10000, '1만 대'],
    [10000, '10,000 units'],
    [15000, '1만5천 대'],
    [15000, '1만 5천 대'],
    [15000, '1.5만 대'],
    [100000, '10만 대'],
    [1000000, '1 million robots'],
    [2500000, '2.5 million robots'],
    [500, '500 units'],
    [500, '500대'],
    [500, '500여 대를 도입'],
    [500, '로봇 500 대'],
    [300, '300 台'],
    [1000, '1,000 robots'],
    [1500, '1.5k units'],
    [10000, '1만 대'],
    [500, 'ordered 500 Walker S2 units'],
    [100, 'deployed 100 Figure 02 robots'],
    [500, 'about 500 of its general-purpose humanoids'],
    [20, 'a 20-robot fleet'],
    [40, '40 systems were installed'],
    [12, 'twelve sites and 12 machines'],
    [500, 'paid $2 million for 500 robots'],
    // 모델 이름 끝의 숫자 뒤에 오는 대수 (공백 천 단위가 아니다)
    [500, '유니트리, G1 500대 공급 계약 체결'],
    [500, 'G1 500대 공급'],
    [500, 'Walker S2 500 units'],
    [500, 'Figure 02 500 units ordered'],
    [500, '모델 3 500대'],
    [20, 'Optimus Gen 2 20 robots'],
    [500, 'Model 3 500 units'],
    [500, 'Gen-2 500 units'],
    [100, 'Unitree H1 100대 도입'],
    [2500, 'ordered 2 500 units'],
    [2500, '총 2 500대'],
  ])('%d is found in "%s"', (n, text) => {
    expect(isUnitsGrounded(n, T(text))).toBe(true);
  });

  it.each([
    [500, 'ordered 2,500 units'],
    [500, 'ordered 1500 units'],
    [500, 'ordered 5000 units'],
    [500, 'version 1.500 released'],
    [5, 'costs 1.5 million'],
    [5000, 'ordered 500 units'],
    [5000, '5 km away'],
    [5000, '5 kg payload'],
    [10000, '1만5천 대'],
    [10000, '1만 5천 대'],
    [1000000, '1 m tall'],
    [300, 'no numbers here'],
    // 더 큰 수의 일부 (공백 천 단위)
    [500, 'ordered 2 500 units'],
    [500, 'ordered 2\u00a0500 units'],
    [500, '총 2 500대'],
    [500, '약 2 500대'],
    [500, '2 500 units'],
    [500, 'Ordered 2 500 units'],
    [500, 'The plan: 2 500 robots'],
    [500, 'a fleet of 2 500 robots'],
    [500, '로봇을 2 500대 도입'],
    [500, '현대차는 12 500대를 주문'],
    [500, 'total 1 2 500 units'],
    [500, 'a $2 500 units deal'],
    // 금액·비율
    [500, 'a $500 million order for robots'],
    [500, 'worth 500 million dollars in robots'],
    [500, 'raised $500 for robots'],
    [500, 'USD 500 robots fund'],
    [500, '500만 원짜리 로봇'],
    [500, '500억 원 규모의 로봇 계약'],
    [500, '500만 대'],
    [100, 'a 100% increase in robots'],
    [100, 'robots output up 100 percent'],
    [5, '5 billion robots market'],
    // 대수를 뜻하는 단어가 없다
    [500, 'March 500'],
    [500, 'in room 500'],
    [20, 'A fleet of 20.'],
    [500, '500 employees and 20 robots'],
    [500, '500 employees, 20 robots'],
    [500, '500 engineers. The robots work'],
    [500, '포춘 500대 기업'],
    [2026, 'robots will arrive in 2026'],
  ])('%d is NOT found in "%s"', (n, text) => {
    expect(isUnitsGrounded(n, T(text))).toBe(false);
  });

  it('isSpaceGroupedTail: only a 3-digit number after a bare 1-3 digit number in a quantity context is the tail of a larger number', () => {
    // 더 큰 수의 일부
    for (const before of ['2 ', 'ordered 2 ', 'Ordered 2 ', '총 2 ', '약 12 ', 'of 2 ', 'for 2 ', 'robots. 2 ', '(2 ', '로봇을 2 ', '1 2 ', '2\u00a0']) {
      expect(isSpaceGroupedTail('500', before), JSON.stringify(before)).toBe(true);
    }
    // (a) 세 자리가 아니다
    expect(isSpaceGroupedTail('20', 'Gen 2 ')).toBe(false);
    expect(isSpaceGroupedTail('5000', 'ordered 2 ')).toBe(false);
    // (b) 앞 토큰에 글자가 붙어 있다 / 숫자가 아니다 / 네 자리 이상이다
    for (const before of ['G1 ', 'Walker S2 ', 'Gen-2 ', 'v2 ', 'ordered ', '', 'in 2026 ']) expect(isSpaceGroupedTail('500', before), JSON.stringify(before)).toBe(false);
    // (c) 0 으로 시작한다
    expect(isSpaceGroupedTail('500', 'Figure 02 ')).toBe(false);
    // (d) 앞이 모델 이름이다
    for (const before of ['Model 3 ', 'Optimus Gen 2 ', '모델 3 ', '아이오닉 5 ', 'Walker S 2 ']) expect(isSpaceGroupedTail('500', before), JSON.stringify(before)).toBe(false);
  });

  it('rejects non-integers, zero, negatives and null', () => {
    const t = T('0 robots, -5 robots, 1.5 robots');
    for (const n of [0, -5, 1.5, null, undefined, Number.NaN]) expect(isUnitsGrounded(n as number, t)).toBe(false);
  });

  it('unitsPatterns lists the digit string first and adds grouped / k / 천 / 만 forms only where they apply', () => {
    expect(unitsPatterns(42)).toEqual(['42']);
    expect(unitsPatterns(5000)).toEqual(expect.arrayContaining(['5000', '5,000', '5 ?k(?![a-z])', '5 ?thousand', '5 ?천']));
    expect(unitsPatterns(5200).some((p) => p.includes('천'))).toBe(false);
    expect(unitsPatterns(20000).some((p) => p.includes('만'))).toBe(true);
  });
});

describe('event date', () => {
  it('needs both the year and the month in the text', () => {
    expect(isYearMonthStated('2026-03-15', T('On March 15, 2026 the pilot began'))).toBe(true);
    expect(isYearMonthStated('2026-03-15', T('In Mar. 2026 the pilot began'))).toBe(true);
    expect(isYearMonthStated('2026-03-15', T('2026년 3월 15일 실증 시작'))).toBe(true);
    expect(isYearMonthStated('2026-03-15', T('2026-03-15 시작'))).toBe(true);
    expect(isYearMonthStated('2026-03-15', T('2026.3.15 시작'))).toBe(true);
    expect(isYearMonthStated('2026-03-15', T('started 03/15/2026'))).toBe(true);
    expect(isYearMonthStated('2026-03-15', T('The pilot began in March'))).toBe(false); // 연도 없음
    expect(isYearMonthStated('2026-03-15', T('In 2026 the pilot began'))).toBe(false); // 월 없음
    expect(isYearMonthStated('2026-03-15', T('In April 2026 the pilot began'))).toBe(false);
    expect(isYearMonthStated('2026-03-15', T('2026년 13월'))).toBe(false);
    expect(isYearMonthStated('2026-03-15', T('모델 20260 과 3월'))).toBe(false); // 2026 이 더 긴 숫자의 일부
  });

  it('"May" counts only in a date context (it is also an ordinary word)', () => {
    expect(isYearMonthStated('2026-05-10', T('Robots may be deployed in 2026'))).toBe(false);
    expect(isYearMonthStated('2026-05-10', T('Deployment started May 10, 2026'))).toBe(true);
    expect(isYearMonthStated('2026-05-10', T('Deployment started in May 2026'))).toBe(true);
    expect(isYearMonthStated('2026-05-10', T('2026년 5월'))).toBe(true);
  });

  it('rejects invalid dates', () => {
    expect(isYearMonthStated('2026-02-30', T('February 30, 2026'))).toBe(false);
    expect(isYearMonthStated('March 2026', T('March 2026'))).toBe(false);
  });

  it('resolveEventDate: stated when confirmed, otherwise the publish date', () => {
    const text = T('The pilot started in March 2026.');
    expect(resolveEventDate('2026-03-10', text, '2026-04-02', '2026-04-05')).toEqual({ eventDate: '2026-03-10', basis: 'stated' });
    expect(resolveEventDate('2026-02-10', text, '2026-04-02', '2026-04-05')).toEqual({ eventDate: '2026-04-02', basis: 'published' });
    expect(resolveEventDate(null, text, '2026-04-02', '2026-04-05')).toEqual({ eventDate: '2026-04-02', basis: 'published' });
    expect(resolveEventDate('not-a-date', text, '2026-04-02', '2026-04-05')).toEqual({ eventDate: '2026-04-02', basis: 'published' });
  });

  it('future boundary: today + 7 days is accepted, today + 8 days falls back to the publish date', () => {
    expect(MAX_FUTURE_DAYS).toBe(7);
    const text = T('Deployment is set for March 2026.');
    expect(resolveEventDate('2026-03-12', text, '2026-03-01', '2026-03-05').basis).toBe('stated'); // +7
    expect(resolveEventDate('2026-03-13', text, '2026-03-01', '2026-03-05')).toEqual({ eventDate: '2026-03-01', basis: 'published' }); // +8
  });

  it('past boundary: 2015-01-01 is accepted, 2014-12-31 falls back to the publish date', () => {
    expect(MIN_EVENT_YMD).toBe('2015-01-01');
    expect(resolveEventDate('2015-01-01', T('January 1, 2015'), '2026-03-01', '2026-03-05').basis).toBe('stated');
    expect(resolveEventDate('2014-12-31', T('December 31, 2014'), '2026-03-01', '2026-03-05')).toEqual({ eventDate: '2026-03-01', basis: 'published' });
  });
});

describe('groundSignal', () => {
  const ctx = { publishedYmd: '2026-04-02', todayYmd: '2026-04-05' };
  const text = T('Agility Robotics deploys 100 Digit robots at GXO', 'The deployment started in March 2026.');

  it('keeps grounded values and records nothing', () => {
    const g = groundSignal({ signalType: 'deployment', robotName: 'Digit', vendorName: 'Agility Robotics', customerName: 'GXO', units: 100, unitsKind: 'deployed', eventDate: '2026-03-20' }, text, ctx);
    expect(g).toEqual({
      robotName: 'Digit', vendorName: 'Agility Robotics', customerName: 'GXO', units: 100, unitsKind: 'deployed',
      eventDate: '2026-03-20', eventDateBasis: 'stated', reasons: [], drop: false, selfDeployment: false,
    });
  });

  it('nulls each ungrounded field and records its reason code', () => {
    const g = groundSignal({ signalType: 'deployment', robotName: 'Optimus', vendorName: 'Tesla', customerName: 'Amazon', units: 999, unitsKind: 'deployed' }, text, ctx);
    expect(g.robotName).toBeNull();
    expect(g.vendorName).toBeNull();
    expect(g.customerName).toBeNull();
    expect(g.units).toBeNull();
    expect(g.unitsKind).toBeNull();
    expect(g.reasons).toEqual(['ungrounded_robot', 'ungrounded_vendor', 'ungrounded_customer', 'ungrounded_units']);
  });

  it('drops the case only when both the robot and the vendor are gone', () => {
    expect(groundSignal({ signalType: 'pilot', robotName: 'Optimus', vendorName: 'Tesla', customerName: 'GXO' }, text, ctx).drop).toBe(true);
    expect(groundSignal({ signalType: 'pilot', robotName: 'Digit', vendorName: 'Tesla' }, text, ctx)).toMatchObject({ drop: false, robotName: 'Digit', vendorName: null, reasons: ['ungrounded_vendor'] });
    expect(groundSignal({ signalType: 'pilot', robotName: null, vendorName: 'Agility Robotics' }, text, ctx)).toMatchObject({ drop: false, reasons: [] });
    expect(groundSignal({ signalType: 'pilot' }, text, ctx)).toMatchObject({ drop: true, reasons: [] });
  });

  it('missing values are not "ungrounded" (nothing was claimed), and blank strings count as missing', () => {
    const g = groundSignal({ signalType: 'pilot', robotName: 'Digit', vendorName: '   ', customerName: '', units: null }, text, ctx);
    expect(g.reasons).toEqual([]);
    expect(g).toMatchObject({ vendorName: null, customerName: null, units: null, unitsKind: null });
  });

  it('uses the publish date when the AI date is not confirmed by the text', () => {
    expect(groundSignal({ signalType: 'pilot', robotName: 'Digit', eventDate: '2025-11-01' }, text, ctx)).toMatchObject({ eventDate: '2026-04-02', eventDateBasis: 'published', reasons: [] });
  });

  it('infers the units kind from the stage when the AI gave none, and drops units of unknown meaning', () => {
    expect(groundSignal({ signalType: 'order', robotName: 'Digit', units: 100 }, text, ctx)).toMatchObject({ units: 100, unitsKind: 'ordered' });
    expect(groundSignal({ signalType: 'deployment', robotName: 'Digit', units: 100, unitsKind: 'bogus' }, text, ctx)).toMatchObject({ units: 100, unitsKind: 'deployed' });
    expect(groundSignal({ signalType: 'discontinued', robotName: 'Digit', units: 100 }, text, ctx)).toMatchObject({ units: null, unitsKind: null, reasons: [] });
    expect(defaultUnitsKind('announcement')).toBe('planned');
    expect(defaultUnitsKind('production_rampup')).toBe('capacity_per_year');
    expect(defaultUnitsKind('pilot')).toBe('deployed');
  });

  it('generic words are never kept as a robot, vendor or customer name, even when the word is in the text', () => {
    const t = T('Tesla said AI is hot. The company will deploy the robot at the factory. 로봇 업체가 공장에 투입한다');
    const g = groundSignal({ signalType: 'deployment', robotName: 'robot', vendorName: 'AI', customerName: 'the company' }, t, ctx);
    expect(g).toMatchObject({ robotName: null, vendorName: null, customerName: null, drop: true });
    expect(g.reasons).toEqual(['ungrounded_robot', 'ungrounded_vendor', 'ungrounded_customer']);
    expect(groundSignal({ signalType: 'deployment', vendorName: '로봇', customerName: '공장' }, t, ctx)).toMatchObject({ vendorName: null, customerName: null, drop: true, reasons: ['ungrounded_vendor', 'ungrounded_customer'] });
    // 일반 단어 공급사만 있던 사례는 버려진다. 진짜 이름이 함께 있으면 그 이름은 남는다
    expect(groundSignal({ signalType: 'deployment', vendorName: 'Tesla', customerName: 'factory' }, t, ctx)).toMatchObject({ vendorName: 'Tesla', customerName: null, drop: false, reasons: ['ungrounded_customer'] });
  });

  it('robot and vendor names shorter than 3 ASCII characters are kept only when the catalog knows them', () => {
    const t = T('LG and 1X said the G1 robot from XY is deployed at GM');
    const unknown = groundSignal({ signalType: 'deployment', robotName: 'G1', vendorName: 'LG', customerName: 'GM' }, t, ctx);
    expect(unknown).toMatchObject({ robotName: null, vendorName: null, customerName: 'GM', drop: true, reasons: ['ungrounded_robot', 'ungrounded_vendor'] });
    const known = { ...ctx, knownRobotKeys: new Set(['g1']), knownVendorKeys: new Set(['lg', '1x']) };
    expect(groundSignal({ signalType: 'deployment', robotName: 'G1', vendorName: 'LG', customerName: 'GM' }, t, known)).toMatchObject({ robotName: 'G1', vendorName: 'LG', customerName: 'GM', drop: false, reasons: [] });
    expect(groundSignal({ signalType: 'deployment', vendorName: '1X' }, t, known)).toMatchObject({ vendorName: '1X', drop: false });
    // 카탈로그에 있어도 텍스트에 없으면 근거 없음이다
    expect(groundSignal({ signalType: 'deployment', vendorName: 'LG' }, T('Nothing relevant here'), known)).toMatchObject({ vendorName: null, drop: true, reasons: ['ungrounded_vendor'] });
    // 카탈로그에 없는 XY 는 2자라서 인정하지 않는다. 고객 이름에는 길이 규칙을 적용하지 않는다
    expect(groundSignal({ signalType: 'deployment', vendorName: 'XY', customerName: 'GM' }, t, known)).toMatchObject({ vendorName: null, customerName: 'GM', drop: true });
  });

  it('a model name ending in a digit does not hide the units that follow it', () => {
    const t = T('유니트리, G1 500대 공급 계약 체결', 'Unitree signed a contract for G1 500 units.');
    expect(groundSignal({ signalType: 'order', robotName: 'G1', vendorName: '유니트리', units: 500, unitsKind: 'ordered' }, t, { ...ctx, knownRobotKeys: new Set(['g1']) })).toMatchObject({
      robotName: 'G1', vendorName: '유니트리', units: 500, unitsKind: 'ordered', reasons: [],
    });
  });

  it('a catalog company whose name is a generic word is still accepted', () => {
    const t = T('Humanoid deploys HMND 01 at a logistics site');
    expect(groundSignal({ signalType: 'deployment', vendorName: 'Humanoid' }, t, ctx)).toMatchObject({ vendorName: null, drop: true });
    expect(groundSignal({ signalType: 'deployment', vendorName: 'Humanoid' }, t, { ...ctx, knownVendorKeys: new Set(['humanoid']) })).toMatchObject({ vendorName: 'Humanoid', drop: false, reasons: [] });
  });

  it('a robot name that only appears inside another word is ungrounded (the reported case)', () => {
    const t = T('A digital twin pilot in a Detroit factory', 'The pilot started this month.');
    expect(groundSignal({ signalType: 'pilot', robotName: 'Digit' }, t, { ...ctx, knownRobotKeys: new Set(['digit']) })).toMatchObject({ robotName: null, drop: true, reasons: ['ungrounded_robot'] });
  });

  it('units that are part of a larger number, money or a ratio are ungrounded', () => {
    for (const body of ['Agility Robotics deploys 2 500 Digit robots', 'Agility Robotics raised $500 million for Digit robots', 'Agility Robotics Digit robots output up 500%']) {
      expect(groundSignal({ signalType: 'deployment', robotName: 'Digit', units: 500, unitsKind: 'deployed' }, T(body), ctx), body).toMatchObject({ units: null, unitsKind: null, reasons: ['ungrounded_units'] });
    }
  });

  it('flags a self deployment when the customer is the vendor', () => {
    const t = T('Tesla uses Optimus in its own Tesla factory');
    expect(groundSignal({ signalType: 'deployment', robotName: 'Optimus', vendorName: 'Tesla', customerName: 'tesla' }, t, ctx)).toMatchObject({ selfDeployment: true, customerName: 'tesla' });
  });
});
