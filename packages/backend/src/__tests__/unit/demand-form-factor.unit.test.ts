/**
 * 폼팩터 결정 규칙과 카탈로그 이름 매칭 (순수 함수)
 */
import { describe, it, expect } from 'vitest';
import { catalogNameKeys, decideFormFactor, formFactorFromLocomotion, matchCatalog, matchCompany, matchCompanyDetailed, matchRobot, shortNameKey, type CatalogCompany, type CatalogRobot } from '../../services/demand-form-factor.js';
import { groundSignal, prepareGroundingText } from '../../services/demand-signal-grounding.js';
import { FORM_FACTOR_IDS } from '../../types/demand-taxonomy.js';
import { normName } from '../../services/demand-shared.js';

const companies: CatalogCompany[] = [
  { id: 'c-agility', name: 'Agility Robotics', homepageUrl: 'https://agilityrobotics.example' },
  { id: 'c-figure', name: 'Figure AI' },
  { id: 'c-unitree', name: 'Unitree' },
  { id: 'c-other', name: 'Other Bots' },
  { id: 'c-dup1', name: 'Twin Labs' },
  { id: 'c-dup2', name: 'twin-labs' },
];
const robots: CatalogRobot[] = [
  { id: 'r-digit', name: 'Digit', companyId: 'c-agility', locomotionType: 'bipedal' },
  { id: 'r-f02', name: 'Figure 02', companyId: 'c-figure', locomotionType: 'bipedal' },
  { id: 'r-g1', name: 'G1', companyId: 'c-unitree', locomotionType: 'bipedal' },
  { id: 'r-g1-other', name: 'G-1', companyId: 'c-other', locomotionType: 'wheeled' },
  { id: 'r-hyb', name: 'Centaur', companyId: 'c-other', locomotionType: 'hybrid' },
  { id: 'r-unknown', name: 'Mystery', companyId: 'c-other', locomotionType: null },
];

describe('decideFormFactor', () => {
  it('1) catalog robot: bipedal -> biped_humanoid, wheeled -> wheeled_humanoid (basis catalog), whatever the AI said', () => {
    expect(decideFormFactor({ robot: { locomotionType: 'bipedal' }, aiFormFactor: 'amr' })).toEqual({ formFactor: 'biped_humanoid', basis: 'catalog' });
    expect(decideFormFactor({ robot: { locomotionType: 'wheeled' }, aiFormFactor: 'biped_humanoid' })).toEqual({ formFactor: 'wheeled_humanoid', basis: 'catalog' });
    expect(decideFormFactor({ robot: { locomotionType: ' Bipedal ' }, aiFormFactor: null })).toEqual({ formFactor: 'biped_humanoid', basis: 'catalog' });
  });

  it('hybrid: the AI value if it is one of the two humanoid forms, otherwise wheeled_humanoid', () => {
    expect(decideFormFactor({ robot: { locomotionType: 'hybrid' }, aiFormFactor: 'biped_humanoid' })).toEqual({ formFactor: 'biped_humanoid', basis: 'catalog' });
    expect(decideFormFactor({ robot: { locomotionType: 'hybrid' }, aiFormFactor: 'wheeled_humanoid' })).toEqual({ formFactor: 'wheeled_humanoid', basis: 'catalog' });
    for (const ai of ['quadruped', 'other', undefined, null, 'nonsense', 3]) {
      expect(decideFormFactor({ robot: { locomotionType: 'hybrid' }, aiFormFactor: ai })).toEqual({ formFactor: 'wheeled_humanoid', basis: 'catalog' });
    }
  });

  it('2) no catalog match: the AI enum value when valid (basis ai)', () => {
    for (const id of FORM_FACTOR_IDS) expect(decideFormFactor({ robot: null, aiFormFactor: id })).toEqual({ formFactor: id, basis: 'ai' });
  });

  it('3) neither: other (basis ai)', () => {
    for (const ai of [undefined, null, '', 'drone', 'BIPED_HUMANOID', 42, {}]) expect(decideFormFactor({ robot: null, aiFormFactor: ai })).toEqual({ formFactor: 'other', basis: 'ai' });
  });

  it('a catalog robot with an unknown locomotion type falls through to the AI value', () => {
    expect(formFactorFromLocomotion(null, 'quadruped')).toBeNull();
    expect(formFactorFromLocomotion('tracked', null)).toBeNull();
    expect(decideFormFactor({ robot: { locomotionType: null }, aiFormFactor: 'quadruped' })).toEqual({ formFactor: 'quadruped', basis: 'ai' });
    expect(decideFormFactor({ robot: { locomotionType: 'tracked' }, aiFormFactor: 'x' })).toEqual({ formFactor: 'other', basis: 'ai' });
  });
});

describe('name normalization', () => {
  it('lower-cases and drops spaces, hyphens and punctuation; keeps Korean and digits', () => {
    expect(normName('Agility  Robotics')).toBe('agilityrobotics');
    expect(normName('Figure-02')).toBe('figure02');
    expect(normName('Ｆｉｇｕｒｅ　０２')).toBe('figure02'); // NFKC
    expect(normName('현대 자동차')).toBe('현대자동차');
    expect(normName('a|b%c_d')).toBe('abcd');
    expect(normName(null)).toBe('');
  });
});

describe('matchCompany', () => {
  it('matches exactly after normalization', () => {
    expect(matchCompany('agility robotics', companies)?.id).toBe('c-agility');
    expect(matchCompany('Agility-Robotics', companies)?.id).toBe('c-agility');
    expect(matchCompany('FIGURE AI', companies)?.id).toBe('c-figure');
  });
  it('does not match unrelated partial names, empty input or one-character names', () => {
    expect(matchCompany('Agil', companies)).toBeNull();
    expect(matchCompany('Robotics', companies)).toBeNull();
    expect(matchCompany('Agility Digital', companies)).toBeNull();
    expect(matchCompany('Figure', [{ id: 'x', name: 'Figure Skating Club' }])).toBeNull();
    expect(matchCompany('', companies)).toBeNull();
    expect(matchCompany(null, companies)).toBeNull();
    expect(matchCompany('A', companies)).toBeNull();
  });
  it('is a failed match when two different companies share the normalized name', () => {
    expect(matchCompany('Twin Labs', companies)).toBeNull();
  });
});

describe('abbreviated company names (generic suffix removed)', () => {
  const catalog: CatalogCompany[] = [
    { id: 'c-1x', name: '1X Technologies' },
    { id: 'c-agility', name: 'Agility Robotics' },
    { id: 'c-unitree', name: 'Unitree' },
    { id: 'c-hmg', name: 'Hyundai Motor Group' },
    { id: 'c-hr', name: 'Hyundai Robotics' },
    { id: 'c-air', name: 'AI Robotics' },
    { id: 'c-figure', name: 'Figure AI' },
  ];

  it('shortNameKey strips trailing generic suffixes; null when nothing is stripped or only a generic word is left', () => {
    expect(shortNameKey('1X Technologies')).toBe('1x');
    expect(shortNameKey('Agility Robotics')).toBe('agility');
    expect(shortNameKey('Agility Robotics, Inc.')).toBe('agility');
    expect(shortNameKey('Hyundai Motor Group')).toBe('hyundai');
    expect(shortNameKey('Boston Dynamics')).toBe('boston');
    expect(shortNameKey('Figure AI')).toBe('figure');
    expect(shortNameKey('레인보우 로보틱스')).toBe('레인보우');
    expect(shortNameKey('Unitree')).toBeNull(); // 뗄 접미어가 없다
    expect(shortNameKey('AI Robotics')).toBeNull(); // 남는 것이 일반 단어다
    expect(shortNameKey('Robot Inc')).toBeNull();
    expect(shortNameKey('Robotics')).toBeNull(); // 접미어뿐인 이름은 그대로 둔다
    expect(shortNameKey('X Corp')).toBeNull(); // 2자 미만
    expect(shortNameKey(null)).toBeNull();
  });

  it('matches a short name to the one company it abbreviates, and a longer form to the shorter catalog name', () => {
    expect(matchCompany('1X', catalog)?.id).toBe('c-1x');
    expect(matchCompany('1x', catalog)?.id).toBe('c-1x');
    expect(matchCompany('Agility', catalog)?.id).toBe('c-agility');
    expect(matchCompany('Agility Robotics Inc', catalog)?.id).toBe('c-agility');
    expect(matchCompany('Unitree Robotics', catalog)?.id).toBe('c-unitree');
    expect(matchCompany('Figure', catalog)?.id).toBe('c-figure');
  });

  it('fails when two companies share the abbreviated name; an exact name still wins', () => {
    expect(matchCompany('Hyundai', catalog)).toBeNull();
    expect(matchCompany('Hyundai Motors', catalog)).toBeNull();
    expect(matchCompany('Hyundai Robotics', catalog)?.id).toBe('c-hr');
    expect(matchCompany('Hyundai Motor Group', catalog)?.id).toBe('c-hmg');
  });

  it('never matches through a generic word', () => {
    expect(matchCompany('AI', catalog)).toBeNull();
    expect(matchCompany('Robotics', catalog)).toBeNull();
    expect(matchCompany('AI Robotics', catalog)?.id).toBe('c-air'); // 정확 일치는 된다
    expect(matchCompany('AI Robotics Inc', catalog)).toBeNull();
  });

  it('catalogNameKeys carries the full and the abbreviated names (not generic ones), so grounding accepts "1X" for "1X Technologies"', () => {
    const robots: CatalogRobot[] = [{ id: 'r-neo', name: 'NEO', companyId: 'c-1x', locomotionType: 'bipedal' }, { id: 'r-x', name: 'Stretch Robot', companyId: 'c-agility', locomotionType: 'wheeled' }];
    const keys = catalogNameKeys(robots, catalog);
    for (const k of ['1xtechnologies', '1x', 'agilityrobotics', 'agility', 'unitree', 'hyundai', 'figure', 'airobotics']) expect(keys.vendorKeys.has(k), k).toBe(true);
    expect(keys.vendorKeys.has('ai')).toBe(false);
    for (const k of ['neo', '1xtechnologiesneo', 'stretchrobot', 'stretch']) expect(keys.robotKeys.has(k), k).toBe(true);

    const text = prepareGroundingText(['1X deploys NEO robots in homes']);
    const ctx = { publishedYmd: '2026-04-02', todayYmd: '2026-04-05' };
    // 카탈로그 키가 없으면 2자 이름은 근거 없음, 있으면 인정된다
    expect(groundSignal({ signalType: 'deployment', vendorName: '1X' }, text, ctx)).toMatchObject({ vendorName: null, drop: true });
    const g = groundSignal({ signalType: 'deployment', vendorName: '1X', robotName: 'NEO' }, text, { ...ctx, knownVendorKeys: keys.vendorKeys, knownRobotKeys: keys.robotKeys });
    expect(g).toMatchObject({ vendorName: '1X', robotName: 'NEO', drop: false, reasons: [] });
    // 로봇 NEO 가 함께 매칭되면 그 회사로 연결되어 카탈로그 표기로 저장된다
    expect(matchCatalog({ robotName: g.robotName, vendorName: g.vendorName }, robots, catalog, text)).toMatchObject({ vendorName: '1X Technologies', vendorCompany: { id: 'c-1x' }, vendorMatch: 'robot', abbreviatedVendorUnconfirmed: false });
  });

  it('matchCompanyDetailed reports how the company matched', () => {
    expect(matchCompanyDetailed('1X Technologies', catalog)).toMatchObject({ company: { id: 'c-1x' }, mode: 'exact' });
    expect(matchCompanyDetailed('1x-technologies', catalog)?.mode).toBe('exact');
    expect(matchCompanyDetailed('1X', catalog)).toMatchObject({ company: { id: 'c-1x' }, mode: 'abbreviated' });
    expect(matchCompanyDetailed('Agility Robotics Inc', catalog)?.mode).toBe('abbreviated');
    expect(matchCompanyDetailed('Unitree Robotics', catalog)?.mode).toBe('abbreviated');
    expect(matchCompanyDetailed('Hyundai', catalog)).toBeNull();
    expect(matchCompanyDetailed('Nobody', catalog)).toBeNull();
  });
});

describe('a vendor matched only by its abbreviated name must be confirmed (robot match or full name in the text)', () => {
  const companies2: CatalogCompany[] = [
    { id: 'c-bd', name: 'Boston Dynamics' },
    { id: 'c-figure', name: 'Figure AI' },
    { id: 'c-agility', name: 'Agility Robotics' },
    { id: 'c-1x', name: '1X Technologies' },
  ];
  const robots2: CatalogRobot[] = [
    { id: 'r-digit', name: 'Digit', companyId: 'c-agility', locomotionType: 'bipedal' },
    { id: 'r-neo', name: 'NEO', companyId: 'c-1x', locomotionType: 'bipedal' },
    { id: 'r-orphan', name: 'Orphan', companyId: null, locomotionType: 'bipedal' },
  ];
  const T = (...parts: string[]) => prepareGroundingText(parts);
  const unconfirmed = (vendorName: string) => ({ robot: null, vendorCompany: null, robotName: null, vendorName, vendorMatch: null, abbreviatedVendorUnconfirmed: true });

  it('the reported cases: a city or an ordinary word that happens to abbreviate a catalog company is NOT linked and keeps its spelling', () => {
    expect(matchCatalog({ robotName: null, vendorName: 'Boston' }, robots2, companies2, T('Boston hospital deploys robots in wards'))).toEqual(unconfirmed('Boston'));
    expect(matchCatalog({ robotName: null, vendorName: 'Figure' }, robots2, companies2, T('Figure 2 shows robots deployed in lab'))).toEqual(unconfirmed('Figure'));
  });

  it('(a) confirmed by the robot: the robot of the same case is in the catalog, so the vendor is the robot\'s company', () => {
    const m = matchCatalog({ robotName: 'Digit', vendorName: 'Agility' }, robots2, companies2, T('Agility puts Digit to work'));
    expect(m).toMatchObject({ robot: { id: 'r-digit' }, vendorCompany: { id: 'c-agility' }, vendorName: 'Agility Robotics', vendorMatch: 'robot', abbreviatedVendorUnconfirmed: false });
    expect(matchCatalog({ robotName: 'NEO', vendorName: '1X' }, robots2, companies2, T('1X ships NEO'))).toMatchObject({ vendorCompany: { id: 'c-1x' }, vendorName: '1X Technologies', abbreviatedVendorUnconfirmed: false });
    // 로봇은 매칭됐지만 그 로봇에 회사가 없으면 (a) 로는 확인되지 않는다
    expect(matchCatalog({ robotName: 'Orphan', vendorName: 'Agility' }, robots2, companies2, T('Agility shows Orphan'))).toMatchObject({ robot: { id: 'r-orphan' }, vendorCompany: null, vendorName: 'Agility', abbreviatedVendorUnconfirmed: true });
  });

  it('(b) confirmed by the text: the catalog full name appears on token boundaries', () => {
    const m = matchCatalog({ robotName: null, vendorName: 'Agility' }, robots2, companies2, T('Agility Robotics said Agility will deploy robots'));
    expect(m).toMatchObject({ vendorCompany: { id: 'c-agility' }, vendorName: 'Agility Robotics', vendorMatch: 'abbreviated', abbreviatedVendorUnconfirmed: false });
    expect(matchCatalog({ robotName: null, vendorName: 'Boston' }, robots2, companies2, T('Boston Dynamics, based in Boston, deploys robots'))).toMatchObject({ vendorCompany: { id: 'c-bd' }, vendorName: 'Boston Dynamics', abbreviatedVendorUnconfirmed: false });
    // 전체 이름이 다른 단어의 일부이거나 소문자 일반 표현이면 확인되지 않는다
    expect(matchCatalog({ robotName: null, vendorName: 'Boston' }, robots2, companies2, T('Boston Dynamicsville and boston dynamics of crowds'))).toEqual(unconfirmed('Boston'));
  });

  it('1X alone stays unconfirmed; an exact name needs no confirmation; without the text an abbreviated name is never confirmed', () => {
    expect(matchCatalog({ robotName: null, vendorName: '1X' }, robots2, companies2, T('1X deploys robots at a warehouse'))).toEqual(unconfirmed('1X'));
    expect(matchCatalog({ robotName: null, vendorName: '1X Technologies' }, robots2, companies2, T('no names here'))).toMatchObject({ vendorCompany: { id: 'c-1x' }, vendorMatch: 'exact', abbreviatedVendorUnconfirmed: false });
    expect(matchCatalog({ robotName: null, vendorName: 'Agility' }, robots2, companies2)).toEqual(unconfirmed('Agility'));
    expect(matchCatalog({ robotName: null, vendorName: 'Nobody' }, robots2, companies2, T('Nobody deploys'))).toMatchObject({ vendorCompany: null, abbreviatedVendorUnconfirmed: false });
  });
});

describe('matchRobot', () => {
  it('exact match after normalization', () => {
    expect(matchRobot('digit', robots, companies)?.id).toBe('r-digit');
    expect(matchRobot('Figure-02', robots, companies)?.id).toBe('r-f02');
    expect(matchRobot('figure02', robots, companies)?.id).toBe('r-f02');
  });
  it('falls back to "company name + robot name"', () => {
    expect(matchRobot('Agility Robotics Digit', robots, companies)?.id).toBe('r-digit');
    expect(matchRobot('Other Bots Centaur', robots, companies)?.id).toBe('r-hyb');
    expect(matchRobot('Digit Agility Robotics', robots, companies)).toBeNull();
  });
  it('two robots with the same normalized name: failed match, unless the matched vendor owns exactly one of them', () => {
    expect(matchRobot('G1', robots, companies)).toBeNull();
    expect(matchRobot('G1', robots, companies, 'c-unitree')?.id).toBe('r-g1');
    expect(matchRobot('G1', robots, companies, 'c-other')?.id).toBe('r-g1-other');
    expect(matchRobot('G1', robots, companies, 'c-figure')).toBeNull();
  });
  it('no match for unknown, empty or one-character names', () => {
    expect(matchRobot('Optimus', robots, companies)).toBeNull();
    expect(matchRobot('', robots, companies)).toBeNull();
    expect(matchRobot('D', robots, companies)).toBeNull();
  });
});

describe('matchCatalog', () => {
  it('a matched robot decides the vendor company and both names take the catalog spelling', () => {
    const m = matchCatalog({ robotName: 'digit', vendorName: 'agility robotics' }, robots, companies);
    expect(m.robot?.id).toBe('r-digit');
    expect(m.vendorCompany?.id).toBe('c-agility');
    expect(m.robotName).toBe('Digit');
    expect(m.vendorName).toBe('Agility Robotics');
  });
  it('fills the vendor from the catalog when only the robot was named, and overrides a vendor that is not the maker', () => {
    expect(matchCatalog({ robotName: 'Digit', vendorName: null }, robots, companies)).toMatchObject({ vendorName: 'Agility Robotics', vendorCompany: { id: 'c-agility' } });
    expect(matchCatalog({ robotName: 'Digit', vendorName: 'Figure AI' }, robots, companies)).toMatchObject({ vendorName: 'Agility Robotics', vendorCompany: { id: 'c-agility' } });
  });
  it('vendor only: company id by name, robot left as given', () => {
    const m = matchCatalog({ robotName: 'Brand New Bot', vendorName: 'figure ai' }, robots, companies);
    expect(m.robot).toBeNull();
    expect(m.vendorCompany?.id).toBe('c-figure');
    expect(m.robotName).toBe('Brand New Bot');
    expect(m.vendorName).toBe('Figure AI');
  });
  it('nothing matches: names are kept as given and ids stay null', () => {
    const m = matchCatalog({ robotName: 'Nova', vendorName: 'Nobody Robotics' }, robots, companies);
    expect(m).toEqual({ robot: null, vendorCompany: null, robotName: 'Nova', vendorName: 'Nobody Robotics', vendorMatch: null, abbreviatedVendorUnconfirmed: false });
  });
});
