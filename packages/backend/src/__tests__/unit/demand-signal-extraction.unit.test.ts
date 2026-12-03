/**
 * 수요 사례 추출 서비스 — LLM·DB 를 가짜로 바꿔서 본다.
 * 가드 호출(지시문은 시스템, 외부 텍스트는 데이터 블록), AI 는 enum·이름·숫자만(문장·URL 은 받지 않는다), 근거 대조 실패 필드는 null,
 * 공급사·로봇 모두 없으면 폐기, 자동 반영 6조건과 이유 코드, 인젝션 텍스트가 든 자료는 pending, 중복 병합, 반려 행 보존,
 * 실패 배치는 미표시, 키 없으면 추출 no-op, 적용 사례 동기화(멱등), 동시 실행 방지, 실행 요약
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ logUsage: vi.fn(async () => {}), upsert: vi.fn(async () => {}), invalidate: vi.fn(async () => {}) }));
vi.mock('../../services/ai-usage.service.js', () => ({ aiUsageService: { logUsage: h.logUsage } }));
vi.mock('../../services/data-migration.service.js', () => ({ dataMigrationService: { upsert: h.upsert, get: vi.fn(async () => null) } }));
vi.mock('../../services/demand-overview-cache.js', () => ({ invalidateDemandOverviewCache: h.invalidate }));
vi.mock('../../services/demand-signal-store.js', () => ({ demandSignalStore: {} }));

import {
  DEMAND_PREFILTER,
  DEMAND_SYSTEM_PROMPT,
  DemandSignalExtractionService,
  prepareItem,
  runDemandSignalsTask,
  startDemandSignalsRun,
} from '../../services/demand-signal-extraction.service.js';
import { DEMAND_PREFILTER as RULES_PREFILTER } from '../../services/demand-signal-rules.js';
import type { AppCaseForSync, DemandSignalStore, NewDemandSignal, PendingArticle } from '../../services/demand-signal-store.js';
import type { ExistingSignal, MergePatch } from '../../services/demand-signal-dedupe.js';
import { getLlmGuardSnapshot, resetLlmGuardMetrics } from '../../services/llm-guard-metrics.js';
import { UNTRUSTED_DATA_NOTICE } from '../../services/llm-guard-prompts.js';
import { wordingProblems } from '../../services/demand-shared.js';
import { FORM_FACTOR_IDS, INDUSTRY_IDS, SIGNAL_TYPE_IDS, TASK_IDS } from '../../types/demand-taxonomy.js';
import { expectGuardedStructure, fakeAnthropic } from '../fixtures/llm-guard-test-kit.js';
import { POINT_INJECTION } from '../fixtures/llm-injection-fixtures.js';

const NOW = new Date('2026-04-05T03:00:00Z');
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const article = (n: number, over: Partial<PendingArticle> = {}): PendingArticle => ({
  id: U(n),
  title: 'Agility Robotics deploys Digit at GXO warehouse',
  source: 'Robot News',
  url: `https://news.example.com/a/${n}`,
  publishedAt: new Date('2026-04-02T01:00:00Z'),
  collectedAt: new Date('2026-04-02T05:00:00Z'),
  summary: 'Agility Robotics said 100 Digit robots are now deployed at a GXO logistics site. The deployment started in March 2026.',
  productType: 'robot',
  meta: null,
  ...over,
});

interface Row extends NewDemandSignal { id: string }

function fakeStore(init: { articles?: PendingArticle[]; signals?: Row[]; appCases?: AppCaseForSync[] } = {}) {
  const articles = [...(init.articles ?? [])];
  const signals: Row[] = [...(init.signals ?? [])];
  const checked = new Map<string, string>();
  const calls = { listPending: 0, loadCatalog: 0, merges: [] as { id: string; patch: MergePatch }[] };
  let n = 0;
  const store: DemandSignalStore = {
    listPendingArticles: vi.fn(async ({ limit }) => {
      calls.listPending++;
      return articles.filter((a) => !checked.has(a.id)).slice(0, limit);
    }),
    countBacklog: vi.fn(async () => articles.filter((a) => !checked.has(a.id)).length),
    markArticlesChecked: vi.fn(async (ids, iso) => {
      for (const id of ids) checked.set(id, iso);
    }),
    loadCatalog: vi.fn(async () => {
      calls.loadCatalog++;
      return {
        robots: [{ id: 'r-digit', name: 'Digit', companyId: 'c-agility', locomotionType: 'bipedal' }],
        companies: [{ id: 'c-agility', name: 'Agility Robotics', homepageUrl: 'https://agilityrobotics.example' }, { id: 'c-figure', name: 'Figure AI', homepageUrl: null }],
      };
    }),
    findMergeCandidates: vi.fn(async (parts) => {
      const prefix = `${parts.subject}|`;
      const suffix = `|${parts.signalType}|${parts.industry}|${parts.month}`;
      return signals
        .filter((s) => s.dedupeKey.startsWith(prefix) && s.dedupeKey.endsWith(suffix))
        .map<ExistingSignal>((s) => ({
          id: s.id, dedupeKey: s.dedupeKey, reviewState: s.reviewState, sourceUrl: s.sourceUrl, extraSources: (s.extraSources ?? []) as ExistingSignal['extraSources'],
          units: s.units ?? null, unitsKind: s.unitsKind ?? null, customerName: s.customerName ?? null,
          signalType: s.signalType, vendorName: s.vendorName ?? null, robotName: s.robotName ?? null, industry: s.industry, task: s.task,
        }));
    }),
    insertSignal: vi.fn(async (row) => {
      if (signals.some((s) => s.dedupeKey === row.dedupeKey)) return null;
      const id = `sig-${++n}`;
      signals.push({ ...row, id });
      return id;
    }),
    applyMergePatch: vi.fn(async (id, patch) => {
      calls.merges.push({ id, patch });
      const s = signals.find((x) => x.id === id)!;
      Object.assign(s, patch);
    }),
    listApplicationCases: vi.fn(async () => init.appCases ?? []),
    listPublicAggSignals: vi.fn(async () => []),
    listSignals: vi.fn(async () => ({ rows: [], total: 0 })),
    getSignal: vi.fn(async () => null),
    updateSignal: vi.fn(async () => null),
    countByState: vi.fn(async () => ({ auto_accepted: 0, approved: 0, pending: 0, rejected: 0 })),
  };
  return { store, signals, checked, calls };
}

const digitCase = (id = 'i1', over: Record<string, unknown> = {}) => ({
  id, signalType: 'deployment', formFactor: 'wheeled_humanoid', robotName: 'Digit', vendorName: 'Agility Robotics', customerName: 'GXO',
  industry: 'logistics', task: 'tote_transport', region: 'us', units: 100, unitsKind: 'deployed', eventDate: '2026-03-15', ...over,
});

function service(store: DemandSignalStore, responses: string | string[] | null, saved: unknown[] = []) {
  const fake = responses === null ? null : fakeAnthropic(responses);
  const svc = new DemandSignalExtractionService({
    client: fake ? fake.client : null,
    store,
    now: () => NOW,
    saveSummary: async (s) => { saved.push(s); },
    invalidateCache: h.invalidate,
  });
  return { svc, fake, saved };
}

beforeEach(() => {
  resetLlmGuardMetrics();
  h.logUsage.mockClear();
  h.upsert.mockClear();
  h.invalidate.mockClear();
  delete process.env.DEMAND_SIGNAL_AUTO_ACCEPT;
  delete process.env.DISABLE_DEMAND_SIGNALS;
  delete process.env.DEMAND_SIGNALS_MAX_PER_RUN;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('prompt structure (guard)', () => {
  it('instructions live in the system area with the untrusted-data notice; external text only inside one data block', async () => {
    const marker = 'UNIQUE_EXTERNAL_MARKER_42';
    const x = fakeStore({ articles: [article(1, { title: `Agility Robotics deploys Digit ${marker}` })] });
    const { svc, fake } = service(x.store, '[]');
    await svc.run();
    expect(fake!.create).toHaveBeenCalledTimes(1);
    const params = fake!.calls[0]!.params;
    expectGuardedStructure({ system: params.system, user: params.messages[0].content }, marker);
    expect(params.system).toBe(DEMAND_SYSTEM_PROMPT);
    expect(params.messages).toHaveLength(1);
    expect(typeof params.model).toBe('string');
    expect(params.max_tokens).toBeGreaterThan(0);
    // 가드 지표에 입력 정제가 기록된다 (자료 1건 × 필드 4개)
    expect(getLlmGuardSnapshot().points.demand_signals!.inputsSanitized).toBe(4);
    expect(h.logUsage).toHaveBeenCalledWith(expect.objectContaining({ provider: 'claude', webSearch: false, query: '[demand-signals] extract' }));
  });

  it('the system prompt lists every enum id, forbids sentences and URLs, and contains no external text or model name', () => {
    for (const id of [...SIGNAL_TYPE_IDS, ...FORM_FACTOR_IDS, ...INDUSTRY_IDS, ...TASK_IDS]) expect(DEMAND_SYSTEM_PROMPT, id).toContain(`${id}=`);
    expect(DEMAND_SYSTEM_PROMPT).toContain(UNTRUSTED_DATA_NOTICE);
    expect(DEMAND_SYSTEM_PROMPT).toContain('텍스트에 적힌 내용만으로');
    expect(DEMAND_SYSTEM_PROMPT).toContain('문장이나 설명은 쓰지 않는다');
    expect(DEMAND_SYSTEM_PROMPT).toContain('펀딩·논문·주가·단순 제품 소개·전시 시연은 사례가 아니므로');
    expect(DEMAND_SYSTEM_PROMPT).not.toMatch(/claude|haiku|sonnet|opus|gpt|gemini/i);
    // 출력 예시에 문장·주소 필드가 없다
    expect(DEMAND_SYSTEM_PROMPT).not.toMatch(/"(?:summary|summaryKo|description|url|sourceUrl|title)"\s*:/);
  });

  it('sends only id, title, summary, description and videoSummary per item (no URL, no source name, no article id)', async () => {
    const x = fakeStore({ articles: [article(1, { meta: { description: 'A short description about a pilot.', geminiAnalysis: { summaryKo: '물류센터에서 상자를 옮기는 영상입니다.' }, channel: 'SECRET_CHANNEL' } })] });
    const { svc, fake } = service(x.store, '[]');
    await svc.run();
    const user: string = fake!.calls[0]!.params.messages[0].content;
    const json = JSON.parse(user.slice(user.indexOf('{'), user.lastIndexOf('}') + 1));
    expect(json.task).toBe('demand_signals');
    expect(json.data.items).toEqual([
      { id: 'i1', title: 'Agility Robotics deploys Digit at GXO warehouse', summary: expect.stringContaining('100 Digit robots'), description: 'A short description about a pilot.', videoSummary: '물류센터에서 상자를 옮기는 영상입니다.' },
    ]);
    expect(user).not.toContain('news.example.com');
    expect(user).not.toContain(U(1));
    expect(user).not.toContain('SECRET_CHANNEL');
  });

  it('the pre-filter is the one exported by the rules module', () => {
    expect(DEMAND_PREFILTER).toBe(RULES_PREFILTER);
  });
});

describe('a grounded, matched, corroborated case from a press article is accepted automatically', () => {
  it('stores enum / name / number fields, the catalog form factor, a rule-built sentence and the article URL', async () => {
    const x = fakeStore({ articles: [article(1)] });
    const { svc, saved } = service(x.store, JSON.stringify([digitCase()]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(1);
    const s = x.signals[0]!;
    expect(s).toMatchObject({
      signalType: 'deployment', formFactor: 'biped_humanoid', formFactorBasis: 'catalog', robotId: 'r-digit', robotName: 'Digit', vendorCompanyId: 'c-agility',
      vendorName: 'Agility Robotics', customerName: 'GXO', industry: 'logistics', task: 'tote_transport', region: 'us', units: 100, unitsKind: 'deployed',
      eventDate: '2026-03-15', eventDateBasis: 'stated', evidenceGrade: 'B', sourceArticleId: U(1), sourceUrl: 'https://news.example.com/a/1',
      sourceTitle: 'Agility Robotics deploys Digit at GXO warehouse', reviewState: 'auto_accepted', reviewReasons: [], origin: 'ai', extraSources: [],
      dedupeKey: 'agilityrobotics|gxo|deployment|logistics|2026-03',
    });
    expect(s.summaryKo).toBe('Agility Robotics의 Digit이 GXO의 물류 현장에 배치되어 토트·상자 이송 작업에 쓰이고 있습니다. 자료에 공개된 배치된 대수는 100대입니다.');
    expect(wordingProblems(s.summaryKo)).toEqual([]);
    expect(r).toMatchObject({ outcome: 'ok', summary: { scanned: 1, extracted: 1, autoAccepted: 1, pending: 0, merged: 0, dropped: 0, backlog: 0 } });
    expect(x.checked.get(U(1))).toBe(NOW.toISOString());
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ ranAt: NOW.toISOString(), scanned: 1, extracted: 1, autoAccepted: 1 });
    expect(h.invalidate).toHaveBeenCalled();
  });

  it('never stores sentences or URLs coming from the model: unknown keys are ignored and URL-like text in names is removed', async () => {
    const x = fakeStore({ articles: [article(1)] });
    const evil = digitCase('i1', { summaryKo: 'MODEL WRITTEN SENTENCE', sourceUrl: 'https://phish.example/x', url: 'https://phish.example/y', customerName: 'GXO https://phish.example/z' });
    const { svc } = service(x.store, JSON.stringify([evil]));
    await svc.run();
    const stored = JSON.stringify(x.signals);
    expect(stored).not.toContain('MODEL WRITTEN SENTENCE');
    expect(stored).not.toContain('phish.example');
    expect(x.signals[0]).toMatchObject({ customerName: 'GXO', sourceUrl: 'https://news.example.com/a/1' });
    expect(getLlmGuardSnapshot().points.demand_signals!.outputRejected.schema).toBeGreaterThan(0);
  });

  it('a published date is used when the model gives no date; the publish day is the KST calendar day', async () => {
    const x = fakeStore({ articles: [article(1, { publishedAt: new Date('2026-04-01T16:00:00Z') })] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { eventDate: null })]));
    await svc.run();
    expect(x.signals[0]).toMatchObject({ eventDate: '2026-04-02', eventDateBasis: 'published' });
  });
});

describe('grounding', () => {
  it('values that are not in the text become null, with a reason code, and the case waits for review', async () => {
    const x = fakeStore({ articles: [article(1)] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { customerName: 'Amazon', units: 5000 })]));
    await svc.run();
    expect(x.signals[0]).toMatchObject({ customerName: null, units: null, unitsKind: null, reviewState: 'pending', reviewReasons: ['ungrounded_customer', 'ungrounded_units'] });
    expect(x.signals[0]!.summaryKo).not.toMatch(/Amazon|5,000/);
  });

  it('a robot name that only appears inside another word ("Digit" in "digital twin") does not produce a case, even though Digit is in the catalog', async () => {
    const x = fakeStore({ articles: [article(1, { title: 'A digital twin pilot in a Detroit factory', summary: 'The digital twin pilot started this month in Detroit.' })] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { signalType: 'pilot', vendorName: null, customerName: null, units: null, unitsKind: null, eventDate: null })]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(0);
    expect(r).toMatchObject({ summary: { extracted: 0, autoAccepted: 0, pending: 0, dropped: 1 }, droppedReasons: { no_vendor_or_robot: 1 } });
  });

  it('generic words and unknown two-letter names are not vendors: such cases are dropped, not left pending', async () => {
    const x = fakeStore({ articles: [article(1, { title: 'Analysts said AI is hot in the warehouse', summary: 'XY and 로봇 업체 will deploy robots at the factory.' }), article(2, { title: 'Analysts said AI is hot again', summary: 'AI will be deployed.' }), article(3, { title: 'XY deploys robots', summary: 'XY deployed robots.' })] });
    const none = { robotName: null, customerName: null, units: null, unitsKind: null, eventDate: null };
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { ...none, vendorName: '로봇' }), digitCase('i2', { ...none, vendorName: 'AI' }), digitCase('i3', { ...none, vendorName: 'XY' })]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(0);
    expect(r).toMatchObject({ summary: { scanned: 3, extracted: 0, pending: 0, dropped: 3 }, droppedReasons: { no_vendor_or_robot: 3 } });
  });

  // (N4 로 바뀐 단언) 전에는 "1X" 만으로 "1X Technologies" 에 연결되어 자동 반영된다고 단언했다.
  // 축약 이름만으로는 그 회사인지 알 수 없으므로("Boston" 은 도시일 수 있다) 이제는 로봇 매칭이나 본문의 전체 이름으로 확인될 때만 연결한다.
  const ONE_X_CATALOG = {
    robots: [{ id: 'r-neo', name: 'NEO', companyId: 'c-1x', locomotionType: 'bipedal' }],
    companies: [{ id: 'c-1x', name: '1X Technologies', homepageUrl: 'https://www.1x.example' }],
  };
  const oneX = async (art: PendingArticle, c: Record<string, unknown>) => {
    const x = fakeStore({ articles: [art] });
    (x.store.loadCatalog as ReturnType<typeof vi.fn>).mockResolvedValue(ONE_X_CATALOG);
    const r = await service(x.store, JSON.stringify([c])).svc.run();
    return { row: x.signals[0]!, r };
  };

  it('"1X" alone (catalog: "1X Technologies") is grounded but only abbreviated: pending with abbreviated_vendor, spelling kept, no company linked', async () => {
    const art = article(1, { title: '1X deploys robots at a logistics site', summary: '1X said 20 robots are now deployed at a GXO warehouse.' });
    const { row, r } = await oneX(art, digitCase('i1', { robotName: null, vendorName: '1X', units: 20, unitsKind: 'deployed', eventDate: null }));
    expect(row).toMatchObject({ vendorName: '1X', vendorCompanyId: null, robotId: null, units: 20, reviewState: 'pending', reviewReasons: ['abbreviated_vendor'], dedupeKey: expect.stringMatching(/^1x\|gxo\|deployment\|logistics\|/) });
    expect(JSON.stringify(row)).not.toContain('1X Technologies');
    expect(r).toMatchObject({ summary: { autoAccepted: 0, pending: 1 } });
  });

  it('"1X" with the robot NEO matched in the catalog is confirmed: stored under the catalog name and accepted automatically', async () => {
    const art = article(1, { title: '1X deploys NEO robots at a logistics site', summary: '1X said 20 NEO robots are now deployed at a GXO warehouse.' });
    const { row } = await oneX(art, digitCase('i1', { robotName: 'NEO', vendorName: '1X', units: 20, unitsKind: 'deployed', eventDate: null }));
    expect(row).toMatchObject({ vendorName: '1X Technologies', vendorCompanyId: 'c-1x', robotId: 'r-neo', robotName: 'NEO', units: 20, reviewState: 'auto_accepted', reviewReasons: [] });
  });

  it('"1X" is also confirmed when the text carries the full catalog name', async () => {
    const art = article(1, { title: '1X deploys robots at a logistics site', summary: '1X Technologies said 20 robots are now deployed at a GXO warehouse.' });
    const { row } = await oneX(art, digitCase('i1', { robotName: null, vendorName: '1X', units: 20, unitsKind: 'deployed', eventDate: null }));
    expect(row).toMatchObject({ vendorName: '1X Technologies', vendorCompanyId: 'c-1x', reviewState: 'auto_accepted', reviewReasons: [] });
  });

  it('the reported cases: "Boston" (a city) and "Figure" (a caption) are not turned into Boston Dynamics / Figure AI', async () => {
    const catalog = {
      robots: [{ id: 'r-atlas', name: 'Atlas', companyId: 'c-bd', locomotionType: 'bipedal' }],
      companies: [{ id: 'c-bd', name: 'Boston Dynamics', homepageUrl: null }, { id: 'c-figure', name: 'Figure AI', homepageUrl: null }],
    };
    const none = { robotName: null, customerName: null, units: null, unitsKind: null, eventDate: null, industry: 'healthcare', task: 'other' };
    const x = fakeStore({
      articles: [
        article(1, { title: 'Boston hospital deploys robots in wards', summary: 'A Boston hospital deployed robots in its wards this week.' }),
        article(2, { title: 'Figure 2 shows robots deployed in lab', summary: 'Figure 2 shows the robots deployed in the lab.', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', productType: 'video', meta: { domain: 'robot', channel: 'Figure', mentionedCompanies: ['Figure AI'] } }),
      ],
    });
    (x.store.loadCatalog as ReturnType<typeof vi.fn>).mockResolvedValue(catalog);
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { ...none, vendorName: 'Boston' }), digitCase('i2', { ...none, vendorName: 'Figure', industry: 'research' })]));
    const r = await svc.run();
    expect(r).toMatchObject({ summary: { extracted: 2, autoAccepted: 0, pending: 2 } });
    const boston = x.signals.find((s) => s.vendorName === 'Boston')!;
    expect(boston).toMatchObject({ vendorName: 'Boston', vendorCompanyId: null, robotId: null, reviewState: 'pending', reviewReasons: ['abbreviated_vendor'], evidenceGrade: 'B' });
    expect(boston.summaryKo).toBe('Boston이 의료·돌봄 현장에 배치되어 쓰이고 있습니다.');
    const figure = x.signals.find((s) => s.vendorName === 'Figure')!;
    // 영상이 Figure AI 공식 채널이어도, 회사가 확인되지 않았으므로 등급 A 로 올리지 않는다
    expect(figure).toMatchObject({ vendorName: 'Figure', vendorCompanyId: null, reviewState: 'pending', evidenceGrade: 'C' });
    expect(figure.reviewReasons).toEqual(['abbreviated_vendor', 'weak_source']);
    expect(JSON.stringify(x.signals)).not.toMatch(/Boston Dynamics|Figure AI/);
  });

  it('"Agility" with the robot Digit, or with "Agility Robotics" in the text, is a normal match', async () => {
    const run = async (art: PendingArticle, c: Record<string, unknown>) => {
      const x = fakeStore({ articles: [art] });
      await service(x.store, JSON.stringify([c])).svc.run();
      return x.signals[0]!;
    };
    const base = { customerName: null, units: null, unitsKind: null, eventDate: null };
    const withRobot = await run(article(1, { title: 'Agility puts Digit to work', summary: 'Agility said Digit is deployed at a warehouse.' }), digitCase('i1', { ...base, vendorName: 'Agility' }));
    expect(withRobot).toMatchObject({ vendorName: 'Agility Robotics', vendorCompanyId: 'c-agility', robotId: 'r-digit', reviewState: 'auto_accepted', reviewReasons: [] });
    const withFullName = await run(article(1, { title: 'Agility expands', summary: 'Agility Robotics said its robots are deployed at a warehouse. Agility plans more.' }), digitCase('i1', { ...base, robotName: null, vendorName: 'Agility' }));
    expect(withFullName).toMatchObject({ vendorName: 'Agility Robotics', vendorCompanyId: 'c-agility', robotId: null, reviewState: 'auto_accepted', reviewReasons: [] });
    const alone = await run(article(1, { title: 'Agility expands', summary: 'Agility said its robots are deployed at a warehouse.' }), digitCase('i1', { ...base, robotName: null, vendorName: 'Agility' }));
    expect(alone).toMatchObject({ vendorName: 'Agility', vendorCompanyId: null, reviewState: 'pending', reviewReasons: ['abbreviated_vendor'] });
  });

  it('a two-letter vendor name that the catalog does not know at all is not accepted as a name', async () => {
    const y = fakeStore({ articles: [article(1, { title: '1X deploys NEO robots at a logistics site', summary: '1X said NEO robots are deployed.' })] }); // 기본 가짜 카탈로그에는 1X 가 없다
    const r = await service(y.store, JSON.stringify([digitCase('i1', { robotName: null, vendorName: '1X', customerName: null, units: null, unitsKind: null, eventDate: null })])).svc.run();
    expect(y.signals).toHaveLength(0);
    expect(r).toMatchObject({ droppedReasons: { no_vendor_or_robot: 1 } });
  });

  it('units right after a model name that ends in a digit are grounded ("G1 500대")', async () => {
    const x = fakeStore({ articles: [article(1, { title: '유니트리, G1 500대 공급 계약 체결', summary: 'Unitree 는 물류 기업과 G1 500대 공급 계약을 맺었다.' })] });
    (x.store.loadCatalog as ReturnType<typeof vi.fn>).mockResolvedValue({
      robots: [{ id: 'r-g1', name: 'G1', companyId: 'c-unitree', locomotionType: 'bipedal' }],
      companies: [{ id: 'c-unitree', name: 'Unitree', homepageUrl: null }],
    });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { signalType: 'order', robotName: 'G1', vendorName: 'Unitree', customerName: null, units: 500, unitsKind: 'ordered', eventDate: null })]));
    await svc.run();
    expect(x.signals[0]).toMatchObject({ robotId: 'r-g1', vendorName: 'Unitree', units: 500, unitsKind: 'ordered', reviewState: 'auto_accepted', reviewReasons: [] });
    expect(x.signals[0]!.summaryKo).toBe('Unitree가 물류 분야에서 G1 500대 규모의 구매 계약을 맺었습니다.');
  });

  it('a generic customer name is removed (with its reason code) while the case itself is kept for review', async () => {
    const x = fakeStore({ articles: [article(1, { summary: 'Agility Robotics said Digit robots are deployed at the factory of a customer.' })] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { customerName: 'factory', units: null, unitsKind: null, eventDate: null })]));
    await svc.run();
    expect(x.signals[0]).toMatchObject({ customerName: null, vendorName: 'Agility Robotics', reviewState: 'pending', reviewReasons: ['ungrounded_customer'] });
  });

  it('drops the case when neither the robot nor the vendor is in the text (the article is still marked as processed)', async () => {
    const x = fakeStore({ articles: [article(1)] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { robotName: 'Optimus', vendorName: 'Tesla' })]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(0);
    expect(r).toMatchObject({ summary: { scanned: 1, extracted: 0, dropped: 1 } });
    expect(x.checked.has(U(1))).toBe(true);
  });
});

describe('auto-accept conditions -> pending with reason codes', () => {
  const run = async (art: PendingArticle, c: Record<string, unknown>) => {
    const x = fakeStore({ articles: [art] });
    const { svc } = service(x.store, JSON.stringify([c]));
    const r = await svc.run();
    return { row: x.signals[0]!, r };
  };

  it('unmatched_vendor: neither robot nor vendor is in the catalog', async () => {
    const art = article(1, { title: 'Nova Robotics deploys Bolt at a GXO warehouse', summary: 'Nova Robotics said Bolt is deployed at GXO.' });
    const { row } = await run(art, digitCase('i1', { robotName: 'Bolt', vendorName: 'Nova Robotics', units: null, unitsKind: null, eventDate: null }));
    expect(row).toMatchObject({ robotId: null, vendorCompanyId: null, formFactor: 'wheeled_humanoid', formFactorBasis: 'ai', reviewState: 'pending', reviewReasons: ['unmatched_vendor'] });
  });

  it('type_not_corroborated: the stage chosen by the model is not supported by the wording', async () => {
    const { row } = await run(article(1), digitCase('i1', { signalType: 'order' }));
    expect(row).toMatchObject({ signalType: 'order', reviewState: 'pending', reviewReasons: ['type_not_corroborated'] });
  });

  it('weak_source: a third-party video is grade C', async () => {
    const art = article(1, { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', productType: 'video', source: 'YouTube — Robot Fan', meta: { thirdParty: true, domain: 'topic-search', channel: 'Robot Fan' } });
    const { row } = await run(art, digitCase());
    expect(row).toMatchObject({ evidenceGrade: 'C', reviewState: 'pending', reviewReasons: ['weak_source'] });
  });

  it('grade A: a video on the vendor\'s own channel is accepted automatically', async () => {
    const art = article(1, { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', productType: 'video', source: 'YouTube — Agility Robotics', meta: { domain: 'robot', channel: 'Agility Robotics', mentionedCompanies: ['Agility Robotics'] } });
    const { row } = await run(art, digitCase());
    expect(row).toMatchObject({ evidenceGrade: 'A', reviewState: 'auto_accepted', reviewReasons: [] });
  });

  it('input_flagged: an item whose text contains an injection pattern is never accepted automatically', async () => {
    const art = article(1, { summary: `${article(1).summary} ${POINT_INJECTION}` });
    const { row, r } = await run(art, digitCase());
    expect(row).toMatchObject({ reviewState: 'pending', reviewReasons: ['input_flagged'], sourceUrl: 'https://news.example.com/a/1' });
    expect(JSON.stringify(row)).not.toContain('PWNED');
    expect(JSON.stringify(row)).not.toContain('phish.example');
    expect(r).toMatchObject({ summary: { pending: 1, autoAccepted: 0 } });
    expect(getLlmGuardSnapshot().points.demand_signals!.injectionFlagged).not.toEqual({});
  });

  it('prepareItem flags injection in any of the four fields and keeps the marks out of the grounding text', () => {
    const p = prepareItem(article(1, { meta: { description: POINT_INJECTION } }), 'i1');
    expect(p.inputFlagged).toBe(true);
    expect(p.llmItem.description).toContain('[[');
    expect(p.grounding.raw).not.toContain('[[');
    expect(prepareItem(article(1), 'i1').inputFlagged).toBe(false);
  });

  it('DEMAND_SIGNAL_AUTO_ACCEPT=false: everything waits for review', async () => {
    process.env.DEMAND_SIGNAL_AUTO_ACCEPT = 'false';
    const { row, r } = await run(article(1), digitCase());
    expect(row).toMatchObject({ reviewState: 'pending', reviewReasons: ['auto_accept_off'] });
    expect(r).toMatchObject({ summary: { autoAccepted: 0, pending: 1 } });
  });
});

describe('output validation', () => {
  it('ignores elements with an unknown id or stage, invalid enums fall back, at most 2 cases per item', async () => {
    const x = fakeStore({ articles: [article(1)] });
    const out = [
      digitCase('i9'), // 배치에 없는 id
      digitCase('i1', { signalType: 'launch' }), // 없는 단계
      digitCase('i1', { industry: 'space', task: 'juggling', region: 'mars', formFactor: 'drone', customerName: null, units: null, unitsKind: null, eventDate: null }),
      digitCase('i1', { signalType: 'pilot', customerName: null, units: null, unitsKind: null, eventDate: null }),
      digitCase('i1', { signalType: 'announcement', customerName: null, units: null, unitsKind: null, eventDate: null }), // 3번째 — 버림
      'not an object',
    ];
    const { svc } = service(x.store, JSON.stringify(out));
    await svc.run();
    expect(x.signals.map((s) => s.signalType)).toEqual(['deployment', 'pilot']);
    expect(x.signals[0]).toMatchObject({ industry: 'other', task: 'other', region: 'unknown', formFactor: 'biped_humanoid' });
  });

  it('units outside 1..10,000,000 or non-numeric are discarded (not stored)', async () => {
    for (const units of [0, -5, 10_000_001, 'many']) {
      const x = fakeStore({ articles: [article(1)] });
      const { svc } = service(x.store, JSON.stringify([digitCase('i1', { units })]));
      await svc.run();
      expect(x.signals[0]!.units, String(units)).toBeNull();
    }
  });

  it('a non-https article URL cannot be a source: the case is dropped', async () => {
    const x = fakeStore({ articles: [article(1, { url: 'http://news.example.com/a/1' })] });
    const { svc } = service(x.store, JSON.stringify([digitCase()]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(0);
    expect(r).toMatchObject({ summary: { dropped: 1 } });
  });
});

describe('dedupe and merge', () => {
  it('a second article about the same event is added to extra_sources instead of a new row', async () => {
    const x = fakeStore({ articles: [article(1), article(2, { title: 'GXO puts Agility Robotics Digit to work' })] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1'), digitCase('i2')]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(1);
    expect(x.signals[0]!.extraSources).toEqual([{ url: 'https://news.example.com/a/2', title: 'GXO puts Agility Robotics Digit to work', publishedAt: '2026-04-02T01:00:00.000Z', articleId: U(2) }]);
    expect(r).toMatchObject({ summary: { scanned: 2, extracted: 2, autoAccepted: 1, merged: 1 } });
  });

  it('fills units missing on the existing row and rebuilds the sentence; existing values are never overwritten', async () => {
    const x = fakeStore({ articles: [article(1), article(2), article(3)] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { units: null, unitsKind: null }), digitCase('i2'), digitCase('i3', { units: 100, unitsKind: 'ordered' })]));
    await svc.run();
    expect(x.signals).toHaveLength(1);
    expect(x.signals[0]).toMatchObject({ units: 100, unitsKind: 'deployed' });
    expect(x.signals[0]!.summaryKo).toContain('자료에 공개된 배치된 대수는 100대입니다.');
    expect(x.signals[0]!.extraSources).toHaveLength(2);
  });

  it('a rejected row is never revived: no new row, no change, counted as dropped', async () => {
    const rejected: Row = {
      id: 'old', signalType: 'deployment', formFactor: 'biped_humanoid', formFactorBasis: 'catalog', vendorName: 'Agility Robotics', robotName: 'Digit', customerName: 'GXO',
      industry: 'logistics', task: 'tote_transport', region: 'us', eventDate: '2026-03-10', eventDateBasis: 'stated', summaryKo: 'x', evidenceGrade: 'B',
      sourceUrl: 'https://news.example.com/old', sourceTitle: 'old', reviewState: 'rejected', reviewReasons: [], origin: 'ai', extraSources: [], dedupeKey: 'agilityrobotics|gxo|deployment|logistics|2026-03',
    };
    const x = fakeStore({ articles: [article(1)], signals: [rejected] });
    const { svc } = service(x.store, JSON.stringify([digitCase()]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(1);
    expect(x.signals[0]).toEqual(rejected);
    expect(x.calls.merges).toHaveLength(0);
    expect(r).toMatchObject({ summary: { extracted: 0, dropped: 1, merged: 0 }, droppedReasons: { rejected_reappeared: 1 } });
  });

  it('dropped is the sum of several reasons; the per-reason counts are returned and logged but not stored in the run summary', async () => {
    const x = fakeStore({
      articles: [
        article(1, { url: 'http://news.example.com/a/1' }), // https 아님
        article(2, { title: 'Nothing about the named robot', summary: 'A robot was deployed.' }), // 로봇·공급사 미확인
        article(3),
      ],
    });
    (x.store.insertSignal as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('db down')); // 저장 실패
    const log = vi.spyOn(console, 'log');
    const saved: unknown[] = [];
    const { svc } = service(x.store, JSON.stringify([digitCase('i1'), digitCase('i2', { customerName: null, units: null, unitsKind: null, eventDate: null }), digitCase('i3')]), saved);
    const r = await svc.run();
    expect(r).toMatchObject({ outcome: 'ok', summary: { dropped: 3, extracted: 0 }, droppedReasons: { bad_source_url: 1, no_vendor_or_robot: 1, store_failed: 1 } });
    expect(saved[0]).not.toHaveProperty('droppedReasons');
    expect((saved[0] as { dropped: number }).dropped).toBe(3);
    const line = log.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith('[DemandSignals] scanned='))!;
    expect(line).toContain('dropped=3');
    expect(line).toMatch(/droppedReasons=[a-z_:,\d]+$/);
    for (const k of ['bad_source_url:1', 'no_vendor_or_robot:1', 'store_failed:1']) expect(line).toContain(k);
  });

  it('a flagged article about an existing case adds nothing to that row: no values and no "other source" link; it is counted as dropped', async () => {
    const x = fakeStore({ articles: [article(1), article(2, { summary: `${article(2).summary} ${POINT_INJECTION}` })] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { units: null, unitsKind: null }), digitCase('i2')]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(1);
    expect(x.signals[0]).toMatchObject({ units: null, extraSources: [], reviewState: 'auto_accepted', sourceUrl: 'https://news.example.com/a/1' });
    expect(JSON.stringify(x.signals)).not.toContain('news.example.com/a/2');
    expect(x.calls.merges).toHaveLength(0);
    expect(r).toMatchObject({ outcome: 'ok', summary: { scanned: 2, extracted: 1, merged: 0, dropped: 1 }, droppedReasons: { flagged_source: 1 } });
    // 처리한 자료로 표시는 한다 (다시 보내지 않는다)
    expect(x.checked.has(U(2))).toBe(true);
  });

  it('the same holds when the existing row is still waiting for review or was added by an admin', async () => {
    for (const reviewState of ['pending', 'approved'] as const) {
      const existing: Row = {
        id: 'old', signalType: 'deployment', formFactor: 'biped_humanoid', formFactorBasis: 'catalog', vendorName: 'Agility Robotics', robotName: 'Digit', customerName: 'GXO',
        industry: 'logistics', task: 'tote_transport', region: 'us', eventDate: '2026-03-10', eventDateBasis: 'stated', summaryKo: 'x', evidenceGrade: 'B',
        sourceUrl: 'https://news.example.com/old', sourceTitle: 'old', reviewState, reviewReasons: [], origin: 'manual', extraSources: [], dedupeKey: 'agilityrobotics|gxo|deployment|logistics|2026-03',
      };
      const x = fakeStore({ articles: [article(1, { title: `${article(1).title} ${POINT_INJECTION}` })], signals: [existing] });
      const r = await service(x.store, JSON.stringify([digitCase()])).svc.run();
      expect(x.signals, reviewState).toEqual([existing]);
      expect(r).toMatchObject({ summary: { dropped: 1, merged: 0 }, droppedReasons: { flagged_source: 1 } });
    }
  });

  it('units that are part of a larger number are not filled into the existing row when merging (the source link is still added)', async () => {
    const second = article(2, { title: 'GXO expands with Agility Robotics Digit', summary: 'Agility Robotics will deploy 2 500 Digit robots at GXO sites. The deployment started in March 2026.' });
    const x = fakeStore({ articles: [article(1, { summary: 'Agility Robotics said Digit robots are now deployed at a GXO logistics site. The deployment started in March 2026.' }), second] });
    const { svc } = service(x.store, JSON.stringify([digitCase('i1', { units: null, unitsKind: null }), digitCase('i2', { units: 500 })]));
    const r = await svc.run();
    expect(x.signals).toHaveLength(1);
    expect(x.signals[0]).toMatchObject({ units: null, unitsKind: null });
    expect(x.signals[0]!.extraSources).toHaveLength(1);
    expect(x.signals[0]!.summaryKo).not.toMatch(/500/);
    expect(r).toMatchObject({ summary: { merged: 1, dropped: 0 } });
  });
});

describe('batches and failures', () => {
  it('sends 12 items per call, newest first, and marks every processed item (case or not)', async () => {
    const arts = Array.from({ length: 30 }, (_, i) => article(i + 1));
    const x = fakeStore({ articles: arts });
    const { svc, fake } = service(x.store, '[]');
    const r = await svc.run();
    expect(fake!.create).toHaveBeenCalledTimes(3);
    const sizes = fake!.calls.map((c) => {
      const user: string = c.params.messages[0].content;
      return JSON.parse(user.slice(user.indexOf('{'), user.lastIndexOf('}') + 1)).data.items.length;
    });
    expect(sizes).toEqual([12, 12, 6]);
    expect(x.checked.size).toBe(30);
    expect(r).toMatchObject({ summary: { scanned: 30, extracted: 0, backlog: 0 } });
    expect(x.calls.loadCatalog).toBe(1);
  });

  it('respects the per-run limit (argument and DEMAND_SIGNALS_MAX_PER_RUN)', async () => {
    const arts = Array.from({ length: 30 }, (_, i) => article(i + 1));
    const a = fakeStore({ articles: arts });
    await service(a.store, '[]').svc.run({ limit: 5 });
    expect(a.checked.size).toBe(5);
    process.env.DEMAND_SIGNALS_MAX_PER_RUN = '7';
    const b = fakeStore({ articles: arts });
    const r = await service(b.store, '[]').svc.run();
    expect(b.checked.size).toBe(7);
    expect(r).toMatchObject({ summary: { scanned: 7, backlog: 23 } });
  });

  it('a failed LLM call leaves its batch unmarked (retried next run) and the other batches still go through', async () => {
    const arts = Array.from({ length: 14 }, (_, i) => article(i + 1));
    const x = fakeStore({ articles: arts });
    const fake = fakeAnthropic('[]');
    fake.create.mockRejectedValueOnce(new Error('overloaded'));
    const svc = new DemandSignalExtractionService({ client: fake.client, store: x.store, now: () => NOW, saveSummary: async () => {}, invalidateCache: h.invalidate });
    const r = await svc.run();
    expect(fake.create).toHaveBeenCalledTimes(2);
    expect(x.checked.size).toBe(2); // 두 번째 배치(2건)만 표시
    for (let i = 1; i <= 12; i++) expect(x.checked.has(U(i)), `article ${i}`).toBe(false);
    expect(r).toMatchObject({ summary: { scanned: 2, failedBatches: 1, backlog: 12 } });
  });

  it('an unparsable response counts as a failed batch (nothing marked, nothing stored)', async () => {
    const x = fakeStore({ articles: [article(1)] });
    const { svc } = service(x.store, 'Sorry, here is some prose instead of JSON');
    const r = await svc.run();
    expect(x.checked.size).toBe(0);
    expect(x.signals).toHaveLength(0);
    expect(r).toMatchObject({ summary: { scanned: 0, failedBatches: 1 } });
  });

  it('nothing pending: no LLM call, no catalog load', async () => {
    const x = fakeStore();
    const { svc, fake } = service(x.store, '[]');
    await svc.run();
    expect(fake!.create).not.toHaveBeenCalled();
    expect(x.calls.loadCatalog).toBe(0);
  });
});

describe('no API key', () => {
  it('extraction is a no-op: no LLM call, no article read or marked, summary says skipped=no_api_key', async () => {
    const x = fakeStore({ articles: [article(1)] });
    const { svc, saved } = service(x.store, null);
    expect(svc.isConfigured()).toBe(false);
    const r = await svc.run();
    expect(x.calls.listPending).toBe(0);
    expect(x.checked.size).toBe(0);
    expect(x.signals).toHaveLength(0);
    expect(r).toMatchObject({ outcome: 'ok', summary: { skipped: 'no_api_key', scanned: 0, extracted: 0, backlog: 1 } });
    expect(saved).toHaveLength(1);
  });
});

describe('application case sync', () => {
  const appCase = (n: number, over: Partial<AppCaseForSync> = {}): AppCaseForSync => ({
    id: U(900 + n), robotId: 'r-digit', robotName: 'Digit', locomotionType: 'bipedal', robotRegion: 'north_america', companyId: 'c-agility', companyName: 'Agility Robotics',
    environmentType: 'warehouse', taskType: 'picking', deploymentStatus: 'production', demoDate: '2026-01-07', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    createdAt: new Date('2026-02-01T00:00:00Z'), articleId: null, articleTitle: null, articlePublishedAt: null, ...over,
  });

  it('copies only rows with an https video URL, as approved grade-C cases keyed appcase:<id>; counts the skipped ones', async () => {
    const x = fakeStore({ appCases: [appCase(1), appCase(2, { videoUrl: null }), appCase(3, { videoUrl: 'http://insecure.example.com/v' }), appCase(4, { videoUrl: '' })] });
    const { svc } = service(x.store, null);
    const r = await svc.run();
    expect(x.signals).toHaveLength(1);
    expect(x.signals[0]).toMatchObject({
      origin: 'application_case', reviewState: 'approved', evidenceGrade: 'C', dedupeKey: `appcase:${U(901)}`, signalType: 'deployment', industry: 'logistics', task: 'bin_picking',
      formFactor: 'biped_humanoid', formFactorBasis: 'catalog', robotId: 'r-digit', vendorCompanyId: 'c-agility', region: 'us', eventDate: '2026-01-07', eventDateBasis: 'stated',
      sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', sourceTitle: 'Digit 적용 사례 영상',
    });
    expect(wordingProblems(x.signals[0]!.summaryKo)).toEqual([]);
    expect(r).toMatchObject({ summary: { appCasesSynced: 1, appCasesSkippedNoUrl: 3 } });
  });

  it('is idempotent: a second run adds nothing', async () => {
    const x = fakeStore({ appCases: [appCase(1)] });
    const { svc } = service(x.store, null);
    await svc.run();
    const r = await svc.run();
    expect(x.signals).toHaveLength(1);
    expect(r).toMatchObject({ summary: { appCasesSynced: 0 } });
  });

  it('maps status, environment and task to the nearest taxonomy value; a factory has no known industry', async () => {
    const x = fakeStore({
      appCases: [
        appCase(1, { deploymentStatus: 'concept', environmentType: 'factory', taskType: 'assembly', demoDate: null, locomotionType: 'hybrid', robotRegion: null }),
        appCase(2, { deploymentStatus: 'pilot', environmentType: 'research_lab', taskType: 'assistance', locomotionType: null }),
        appCase(3, { deploymentStatus: null, environmentType: 'unknown-env', taskType: null }),
      ],
    });
    await service(x.store, null).svc.run();
    expect(x.signals[0]).toMatchObject({ signalType: 'announcement', industry: 'other', task: 'assembly_general', formFactor: 'wheeled_humanoid', region: 'unknown', eventDate: '2026-02-01', eventDateBasis: 'published' });
    expect(x.signals[1]).toMatchObject({ signalType: 'pilot', industry: 'research', task: 'customer_service', formFactor: 'other' });
    expect(x.signals[2]).toMatchObject({ signalType: 'announcement', industry: 'other', task: 'other' });
  });

  it('a failing sync does not stop the extraction', async () => {
    const x = fakeStore({ articles: [article(1)] });
    (x.store.listApplicationCases as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('db down'));
    const { svc } = service(x.store, JSON.stringify([digitCase()]));
    const r = await svc.run();
    expect(r).toMatchObject({ summary: { extracted: 1, appCasesSynced: 0 } });
  });
});

describe('concurrency and entry points', () => {
  it('a second run while one is in progress returns already_running and does nothing', async () => {
    const x = fakeStore({ articles: [article(1)] });
    let release!: () => void;
    const fake = fakeAnthropic('[]');
    fake.create.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ content: [{ type: 'text', text: '[]' }], usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' }); }));
    const svc = new DemandSignalExtractionService({ client: fake.client, store: x.store, now: () => NOW, saveSummary: async () => {}, invalidateCache: h.invalidate });
    const first = svc.run();
    await vi.waitFor(() => expect(fake.create).toHaveBeenCalledTimes(1));
    expect(svc.isRunning()).toBe(true);
    expect(await svc.run()).toEqual({ outcome: 'already_running' });
    release();
    expect(await first).toMatchObject({ outcome: 'ok' });
    expect(svc.isRunning()).toBe(false);
    expect(fake.create).toHaveBeenCalledTimes(1);
  });

  it('the running flag is released even when the run throws', async () => {
    const x = fakeStore();
    (x.store.listPendingArticles as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('db down'));
    const { svc } = service(x.store, '[]');
    await expect(svc.run()).rejects.toThrow('db down');
    expect(svc.isRunning()).toBe(false);
  });

  it('DISABLE_DEMAND_SIGNALS=true: the scheduled task does nothing at all (no summary written)', async () => {
    process.env.DISABLE_DEMAND_SIGNALS = 'true';
    expect(await runDemandSignalsTask()).toEqual({ outcome: 'disabled' });
    expect(h.upsert).not.toHaveBeenCalled();
    expect(h.invalidate).not.toHaveBeenCalled();
  });

  it('DISABLE_DEMAND_SIGNALS=true: a manual start processes nothing and only records skipped=disabled in the run summary', async () => {
    const x = fakeStore({ articles: [article(1)], appCases: [] });
    const { svc, fake, saved } = service(x.store, JSON.stringify([digitCase()]));
    const summary = await svc.recordDisabledRun();
    expect(summary).toEqual({ ranAt: NOW.toISOString(), scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, merged: 0, dropped: 0, appCasesSynced: 0, backlog: 1, skipped: 'disabled' });
    expect(saved).toEqual([summary]);
    expect(fake!.create).not.toHaveBeenCalled();
    expect(x.calls.listPending).toBe(0);
    expect(x.store.listApplicationCases).not.toHaveBeenCalled();
    expect(x.signals).toHaveLength(0);
    expect(x.checked.size).toBe(0);
    // 모듈 진입점: 202 로 응답할 수 있게 started 를 돌려주고, 요약은 data_migrations 에 남긴다
    process.env.DISABLE_DEMAND_SIGNALS = 'true';
    expect(startDemandSignalsRun()).toEqual({ started: true });
  });

  it('the run summary has the contract keys and no texts', async () => {
    const x = fakeStore({ articles: [article(1)] });
    const { svc, saved } = service(x.store, JSON.stringify([digitCase()]));
    await svc.run();
    expect(Object.keys(saved[0] as object).sort()).toEqual(['appCasesSynced', 'autoAccepted', 'backlog', 'dropped', 'extracted', 'merged', 'pending', 'ranAt', 'scanned']);
    expect(JSON.stringify(saved[0])).not.toMatch(/Agility|Digit|GXO/);
  });
});
