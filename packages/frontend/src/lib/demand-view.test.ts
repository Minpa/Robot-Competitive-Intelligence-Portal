import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_TEXT,
  ANALYSIS_TEXT,
  DEMAND_BANNED_WORDS,
  DEMAND_LIST_FIRST,
  DEMAND_LIST_STEP,
  DEMAND_MAX_IDS,
  DEMAND_TEXT,
  DISCLOSED_UNITS_LIMIT,
  DROPPED_REASONS_NOTE,
  ORIGIN_LABEL,
  REVIEW_REASON_TEXT,
  REVIEW_STATE_LABEL,
  SPEC_COVERAGE_ROWS,
  adminCaseMeta,
  adminLastRunSentences,
  adminStatusItems,
  allCasesLabel,
  analysisSkippedText,
  analysisStatusItems,
  analysisWarningText,
  buildSignalQueryParams,
  buildSignalQueryString,
  caseChipLabels,
  eventDateText,
  evidenceGradeText,
  extraSourcesLabel,
  filterToParams,
  formatCount,
  jumpAriaLabel,
  listAllSentence,
  listFilterSentence,
  moreLabel,
  quarterFullLabel,
  quarterShortLabel,
  reviewReasonText,
  reviewReasonTexts,
  rowFromCard,
  rowFromSignal,
  safeExternalHref,
  safeThumbnailSrc,
  sourceLabelOf,
  unitsText,
} from './demand-view';
import { DEMAND_RULES, DIRECTION_LABEL_KO, DEMAND_STANCE_LABEL_KO, EVIDENCE_GRADE_LABEL_KO, FORM_FACTORS, INDUSTRIES, MATURITY_LABEL_KO, REGION_LABEL_KO, SIGNAL_TYPES, TASKS, UNITS_KIND_LABEL_KO } from '@/types/demand-taxonomy';
import type { DemandAdminStatus, DemandSignalView } from '@/types/demand';
import type { DemandAnalysisStatus } from '@/types/demand-report';
import sample from '@/test/fixtures/demand-report.sample.json';
import emptySample from '@/test/fixtures/demand-report.empty.json';

function adminStatus(partial: Partial<DemandAdminStatus> = {}): DemandAdminStatus {
  return {
    enabled: true,
    apiKeyConfigured: true,
    autoAccept: true,
    lastRun: { ranAt: '2026-12-02T20:50:00.000Z', scanned: 300, extracted: 14, autoAccepted: 9, pending: 5, merged: 3, dropped: 2, appCasesSynced: 4, backlog: 120 },
    backlog: 120,
    counts: { auto_accepted: 30, approved: 6, pending: 5, rejected: 2 },
    ...partial,
  };
}

function analysisStatus(over: Partial<DemandAnalysisStatus> = {}): DemandAnalysisStatus {
  return {
    enabled: true,
    apiKeyConfigured: true,
    requireReview: true,
    rulesVersion: 'v1',
    rulesLabel: 'v1 · 연구소 검토 전 추정값',
    active: { draft: { id: 'a', months: 12, status: 'ok', publishState: 'draft', generatedAt: '2026-12-03T21:15:00.000Z', publishedAt: null, editRev: 1, editedCount: 2, itemCount: 4, model: null, costUsd: 0 }, published: null },
    lastRun: { ranAt: '2026-12-03T21:15:00.000Z', outcome: 'ok', analysisId: 'a' },
    running: false,
    specCoverage: { actuatorProducts: 44, withPeakTorque: 36, withRatedTorque: 30, withSpeed: 35, withWeight: 31, withDiameter: 17, withBackdrivable: 33, withSensors: 35, robots: 46, withRobotWeight: 42, withPayload: 32, withRuntime: 16, excludedLg: 6 },
    ...over,
  };
}

function signal(over: Partial<DemandSignalView> = {}): DemandSignalView {
  return {
    id: 's1', signalType: 'deployment', formFactor: 'wheeled_humanoid', formFactorBasis: 'catalog', robotId: null, robotName: null, vendorCompanyId: null, vendorName: '가사', customerName: '나사',
    industry: 'logistics', task: 'tote_transport', region: 'korea', units: 20, unitsKind: 'deployed', eventDate: '2026-10-02', eventDateBasis: 'published', summaryKo: '가사의 로봇이 배치되었습니다.',
    evidenceGrade: 'A', sourceUrl: 'https://www.youtube.com/watch?v=abc', sourceTitle: '영상', sourcePublishedAt: null, sourceIsVideo: true, thumbnailUrl: 'https://i.ytimg.com/vi/abc/hqdefault.jpg',
    extraSources: [], sourceCount: 1, reviewState: 'auto_accepted', isNew: true, ...over,
  };
}

// ── 조회 쿼리 ─────────────────────────────────────────────────────

describe('buildSignalQueryParams', () => {
  it('moves the server-given filter keys one to one, in taxonomy order', () => {
    expect(
      buildSignalQueryParams({
        filter: { formFactor: ['wheeled_humanoid', 'biped_humanoid'], industry: ['logistics'], signalType: ['order', 'deployment'], quarter: ['2026-Q4', '2026-Q3'], vendor: ' 한빛 ', isNew: true, unitsDisclosed: true },
        months: 12,
        page: 2,
        limit: 6,
      })
    ).toEqual({
      formFactor: 'biped_humanoid,wheeled_humanoid',
      industry: 'logistics',
      signalType: 'deployment,order',
      quarter: '2026-Q3,2026-Q4',
      vendor: '한빛',
      isNew: 'true',
      unitsDisclosed: 'true',
      months: '12',
      page: '2',
      limit: '6',
    });
  });
  it('sends only keys that have a value, and drops values the server would refuse', () => {
    expect(buildSignalQueryParams({ filter: { formFactor: [], vendor: '  ', quarter: ['2026-Q9'], signalType: ['nope' as never] }, months: 6 })).toEqual({ months: '6', page: '1', limit: String(DEMAND_LIST_STEP) });
    expect(filterToParams(null)).toEqual({});
    expect(filterToParams({ formFactor: Array.from({ length: 12 }, () => 'amr' as const) })).toEqual({ formFactor: 'amr' });
  });
  it('passes fullQuarters only together with a valid quarter and keeps the chosen months', () => {
    expect(filterToParams({ formFactor: ['cobot_arm'], quarter: ['2026-Q2', '2026-Q1'], fullQuarters: true })).toEqual({ formFactor: 'cobot_arm', quarter: '2026-Q1,2026-Q2', fullQuarters: 'true' });
    expect(filterToParams({ fullQuarters: true })).toEqual({});
    expect(filterToParams({ quarter: ['2026-Q9'], fullQuarters: true })).toEqual({});
    expect(buildSignalQueryParams({ filter: { quarter: ['2026-Q1', '2026-Q2'], fullQuarters: true }, months: 6 })).toMatchObject({ months: '6', fullQuarters: 'true' });
    expect(buildSignalQueryString({ filter: { quarter: ['2026-Q1'], fullQuarters: true }, months: 12, page: 1, limit: 6 })).toBe(buildSignalQueryString({ filter: { quarter: ['2026-Q1'], fullQuarters: true }, months: 12, page: 1, limit: 6 }));
  });
  it('widens the period to all when ids are given and caps them', () => {
    const ids = Array.from({ length: DEMAND_MAX_IDS + 5 }, (_, i) => `id${i}`);
    const q = buildSignalQueryParams({ filter: { ids }, months: 12 });
    expect(q.months).toBe('all');
    expect(q.ids.split(',')).toHaveLength(DEMAND_MAX_IDS);
  });
  it('clamps page and limit, and encodes the query string', () => {
    expect(buildSignalQueryParams({ page: 0, limit: 500 })).toMatchObject({ page: '1', limit: '100', months: '12' });
    expect(buildSignalQueryString({ filter: { vendor: 'A&B' }, months: 12, page: 1, limit: 6 })).toBe('vendor=A%26B&months=12&page=1&limit=6');
    expect(DEMAND_LIST_FIRST).toBe(6);
    expect(DEMAND_LIST_STEP).toBe(12);
  });
});

describe('every filter in the sample report converts to a query', () => {
  it('walks every jump and produces a non-empty, valid query', () => {
    let jumps = 0;
    const walk = (o: unknown) => {
      if (o && typeof o === 'object') {
        const j = o as { count?: number; filter?: object };
        if (typeof j.count === 'number' && j.filter) {
          jumps += 1;
          const params = filterToParams(j.filter);
          const keys = Object.keys(j.filter).filter((k) => !(Array.isArray((j.filter as never)[k]) && ((j.filter as never)[k] as unknown[]).length === 0));
          expect(Object.keys(params).length, JSON.stringify(j.filter)).toBe(keys.length);
        }
        for (const v of Object.values(o)) walk(v);
      }
    };
    walk(sample);
    expect(jumps).toBeGreaterThan(40);
  });
});

// ── 사례 줄 ───────────────────────────────────────────────────────

describe('case rows and text', () => {
  it('formats counts, quarters and labels', () => {
    expect(formatCount(1240)).toBe('1,240');
    expect(formatCount(null)).toBe('-');
    expect(quarterShortLabel('2026-Q3')).toBe('26년 3분기');
    expect(quarterFullLabel('2026-Q3')).toBe('2026년 3분기');
    expect(jumpAriaLabel('이족 휴머노이드', 16)).toBe('이족 휴머노이드 16건 목록으로 이동');
    expect(moreLabel(7)).toBe('더 보기 +7');
    expect(allCasesLabel(14)).toBe('관련 사례 14건을 모두 목록에서 보기 ↓');
    expect(listAllSentence(40)).toBe('전체 사례 40건을 최근 순으로 보여 줍니다.');
    expect(listFilterSentence('바퀴형 휴머노이드', 9)).toBe('바퀴형 휴머노이드에 해당하는 사례 9건');
  });
  it('marks dates that fall back to the publication date', () => {
    expect(eventDateText({ eventDate: '2026-09-14', eventDateBasis: 'stated' })).toBe('2026-09-14');
    expect(eventDateText({ eventDate: '2026-09-14', eventDateBasis: 'published' })).toBe('2026-09-14 (게시일 기준)');
  });
  it('builds a list row with the same shape the report cards use', () => {
    const row = rowFromSignal(signal({ extraSources: [{ url: 'https://x.example/a', title: '추가' }] }));
    expect(row.chips).toEqual([SIGNAL_TYPES.deployment.labelKo, FORM_FACTORS.wheeled_humanoid.labelKo, INDUSTRIES.logistics.labelKo]);
    expect(row.sourceLabel).toBe('공식 발표 · youtube.com');
    expect(row.dateText).toBe('2026-10-02 (게시일 기준)');
    expect(row.isNew).toBe(true);
    expect(row.extras).toHaveLength(1);
    expect(rowFromSignal(signal({ isNew: undefined })).isNew).toBe(false);
    expect(rowFromSignal(signal({ sourceIsVideo: false })).thumbnailUrl).toBeNull();
    const card = (sample as { sections: { form: { media: { reps: Parameters<typeof rowFromCard>[0][] } } } }).sections.form.media.reps[0]!;
    expect(rowFromCard(card).sourceLabel).toBe(card.sourceLabel);
  });
  it('leaves out the catch-all industry chip and labels sources by evidence grade', () => {
    expect(caseChipLabels({ signalType: 'pilot', formFactor: 'amr', industry: 'other' })).toHaveLength(2);
    expect(sourceLabelOf('B', 'https://www.example.com/x')).toBe('언론 보도 · example.com');
    expect(sourceLabelOf('C', 'not a url')).toBe('그 밖의 공개 자료');
  });
  it('writes disclosed units with their kind', () => {
    expect(unitsText(500, 'ordered')).toBe(`${UNITS_KIND_LABEL_KO.ordered} 500대`);
    expect(unitsText(40, null)).toBe('공개 대수 40대');
    expect(unitsText(0, 'deployed')).toBe('');
  });
  it('labels the evidence grade and extra sources', () => {
    expect(evidenceGradeText('A')).toBe(`근거: ${EVIDENCE_GRADE_LABEL_KO.A}`);
    expect(extraSourcesLabel(2)).toBe('같은 일을 다룬 다른 자료 2건');
  });
  it('lets only https links through, and thumbnails only from the YouTube image host', () => {
    expect(safeExternalHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeExternalHref('http://example.com/a')).toBe('');
    expect(safeExternalHref('javascript:alert(1)')).toBe('');
    expect(safeExternalHref('https://user:pw@example.com/')).toBe('');
    expect(safeExternalHref(null)).toBe('');
    expect(safeExternalHref(`https://example.com/${'a'.repeat(2100)}`)).toBe('');
    expect(safeThumbnailSrc('https://i.ytimg.com/vi/abc123/hqdefault.jpg')).toBe('https://i.ytimg.com/vi/abc123/hqdefault.jpg');
    expect(safeThumbnailSrc('https://evil.example.com/vi/abc/hqdefault.jpg')).toBe('');
    expect(safeThumbnailSrc('https://i.ytimg.com:8443/vi/abc/hqdefault.jpg')).toBe('');
    expect(safeThumbnailSrc(null)).toBe('');
  });
});

// ── 관리자 카드 ───────────────────────────────────────────────────

describe('admin card text', () => {
  it('explains every reason code a case can wait for', () => {
    for (const code of ['unmatched_vendor', 'abbreviated_vendor', 'auto_accept_off', 'ungrounded_robot', 'ungrounded_vendor', 'ungrounded_customer', 'ungrounded_units', 'type_not_corroborated', 'weak_source', 'input_flagged']) {
      expect(REVIEW_REASON_TEXT[code], code).toBeTruthy();
      expect(reviewReasonText(code).endsWith('니다.')).toBe(true);
    }
    expect(reviewReasonText('abbreviated_vendor')).toBe('공급사 이름이 줄인 형태로만 등록된 회사와 맞아, 같은 회사인지 확인이 필요합니다.');
    expect(reviewReasonTexts(['abbreviated_vendor'])).toEqual([REVIEW_REASON_TEXT.abbreviated_vendor]);
    expect(reviewReasonText('brand_new_code')).toBe('그 밖의 사유입니다 (코드 brand_new_code).');
    expect(reviewReasonTexts(['weak_source', 'weak_source', 'ungrounded_units'])).toEqual([REVIEW_REASON_TEXT.weak_source, REVIEW_REASON_TEXT.ungrounded_units]);
    expect(reviewReasonTexts([])).toEqual(['대기 사유가 기록되지 않았습니다.']);
    expect(reviewReasonTexts(null)).toHaveLength(1);
  });
  it('attaches a sentence to every status value', () => {
    const items = adminStatusItems(adminStatus());
    expect(items.map((i) => i.key)).toEqual(['enabled', 'apiKey', 'autoAccept', 'backlog', 'pending', 'published']);
    expect(items.map((i) => i.value)).toEqual(['켜짐', '설정됨', '켜짐', '120건', '5건', '36건']);
    for (const it of items) expect(it.help.endsWith('니다.')).toBe(true);
    expect(items.find((i) => i.key === 'published')!.help).toContain('자동으로 반영된 30건과 관리자가 승인한 6건');
    expect(items.find((i) => i.key === 'pending')!.tone).toBe('warn');
  });
  it('warns when extraction cannot run', () => {
    const items = adminStatusItems(adminStatus({ enabled: false, apiKeyConfigured: false, autoAccept: false, counts: { auto_accepted: 0, approved: 0, pending: 0, rejected: 0 } }));
    expect(items.slice(0, 3).map((i) => i.value)).toEqual(['꺼짐', '설정되지 않음', '꺼짐']);
    expect(items.slice(0, 2).map((i) => i.tone)).toEqual(['warn', 'warn']);
    expect(items.find((i) => i.key === 'pending')!.tone).toBe('none');
  });
  it('summarises the last run in sentences', () => {
    const lines = adminLastRunSentences(adminStatus().lastRun);
    expect(lines[0]).toBe('마지막 실행은 2026-12-03 05:50(한국 시간)입니다.');
    expect(lines[1]).toContain('자료 300건을 살펴 사례 14건');
    expect(lines[2]).toContain('합친 것이 3건');
    expect(lines[2]).toContain('옮긴 것이 4건');
    expect(lines[4]).toContain('남은 자료는 120건');
    expect(adminLastRunSentences(null)).toEqual(['아직 실행된 기록이 없습니다.']);
    const skipped = adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, skipped: 'no_api_key' });
    expect(skipped).toHaveLength(2);
    expect(skipped[1]).toContain('API 키가 없어');
  });
  it('does not pin the dropped count on a single cause', () => {
    const lines = adminLastRunSentences(adminStatus().lastRun);
    expect(lines[3]).toBe(`사례로 쓰지 않고 버린 것이 2건입니다. ${DROPPED_REASONS_NOTE}`);
    expect(DROPPED_REASONS_NOTE).toContain('출처 주소가 올바르지 않거나');
    expect(DROPPED_REASONS_NOTE).toContain('이미 반려된 일이 다시 나온 경우 등입니다.');
    const all = lines.join(' ');
    expect(all).not.toContain('모두 확인하지 못해 버린');
    expect(all).not.toMatch(/확인하지 못해 버린 것이 \d/);
    // 버린 건수가 오지 않으면 그 문장도 없다
    const noDropped = adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 1, extracted: 0, autoAccepted: 0, pending: 0 });
    expect(noDropped.join(' ')).not.toContain('버린 것');
  });
  it('says the kill switch stops manual runs too, and the card blocks the button', () => {
    const off = adminStatusItems(adminStatus({ enabled: false })).find((i) => i.key === 'enabled')!;
    expect(off.value).toBe('꺼짐');
    expect(off.help).toBe(ADMIN_TEXT.runDisabledNote);
    expect(off.help).toContain('매일 새벽 실행과 "지금 실행" 모두 자료를 처리하지 않습니다.');
    expect(off.help).toContain('서버 설정에서 다시 켜야 합니다.');
    expect(off.help).not.toContain('눌렀을 때만');
    const on = adminStatusItems(adminStatus()).find((i) => i.key === 'enabled')!;
    expect(on.help).not.toContain('눌렀을 때만');
    for (const s of collectStrings([ADMIN_TEXT, adminStatusItems(adminStatus({ enabled: false }))])) expect(s.includes('눌렀을 때만'), s).toBe(false);
    const skipped = adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, skipped: 'disabled' });
    expect(skipped[1]).toContain('자료를 처리하지 않고 기록만 남겼습니다.');
    const card = fs.readFileSync(path.join(SRC, 'components/admin/DemandSignalsCard.tsx'), 'utf-8');
    expect(card).toContain('disabled={x.running || extractionOff}');
    expect(card).toContain('{ADMIN_TEXT.runDisabledNote} {ADMIN_TEXT.runDisabledButton}');
  });
  it('writes a one-line meta for a case', () => {
    expect(adminCaseMeta({ eventDate: '2026-09-14', eventDateBasis: 'published', formFactor: 'biped_humanoid', signalType: 'pilot', evidenceGrade: 'B' })).toBe(
      `2026-09-14 (게시일 기준) · ${FORM_FACTORS.biped_humanoid.labelKo} · ${SIGNAL_TYPES.pilot.labelKo} · ${EVIDENCE_GRADE_LABEL_KO.B}`
    );
  });
});

describe('analysis card text', () => {
  it('maps every skipped reason and warning code to a sentence', () => {
    for (const code of ['unchanged', 'disabled', 'no_api_key', 'has_edits', 'daily_cap']) expect(analysisSkippedText(code).endsWith('니다.'), code).toBe(true);
    expect(analysisSkippedText('has_edits')).toBe('편집 중인 초안이 있어 건너뛰었습니다.');
    expect(analysisSkippedText('unchanged')).toContain('이미 최신입니다');
    expect(analysisSkippedText('weird')).toBe('만들지 않고 끝났습니다 (사유 코드 weird).');
    expect(analysisSkippedText(null)).toBe('');
    expect(analysisWarningText('number')).toBe('숫자가 들어 있습니다.');
    expect(analysisWarningText('zzz')).toContain('코드 zzz');
  });
  it('shows the rules version, last run, active draft and published item', () => {
    const items = analysisStatusItems(analysisStatus());
    expect(items.map((i) => i.key)).toEqual(['enabled', 'apiKey', 'review', 'rules', 'lastRun', 'draft', 'published']);
    expect(items.find((i) => i.key === 'rules')!.value).toBe('v1 · 연구소 검토 전 추정값');
    expect(items.find((i) => i.key === 'draft')!.value).toBe('4개 항목');
    expect(items.find((i) => i.key === 'published')!.value).toBe('없음');
    expect(items.find((i) => i.key === 'lastRun')!.value).toBe('2026-12-04 06:15');
    for (const it of items) expect(it.help.endsWith('니다.'), it.help).toBe(true);
    const none = analysisStatusItems(analysisStatus({ active: { draft: null, published: null }, lastRun: null }));
    expect(none.find((i) => i.key === 'lastRun')!.value).toBe('기록 없음');
  });
  it('covers every spec coverage field the API returns', () => {
    const keys = Object.keys(analysisStatus().specCoverage).sort();
    expect(SPEC_COVERAGE_ROWS.map((r) => r.key).sort()).toEqual(keys);
  });
  it('keeps the publish confirmation in the plain declarative style', () => {
    expect(ANALYSIS_TEXT.publishNote).toBe('발행하면 /demand 화면의 기술 제안과 해석에 노출되고, 같은 기간의 이전 발행본은 대체됩니다.');
    expect(ANALYSIS_TEXT.publishConfirm.endsWith('니다.')).toBe(true);
    expect(ANALYSIS_TEXT.unpublishConfirm.endsWith('니다.')).toBe(true);
  });
});


// ── 문구 규칙: 쓰지 않는 낱말, 묻는 문장·시키는 문장 ──────────────

/** 값 안의 모든 문자열을 모은다 */
function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) collectStrings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) collectStrings(v, out);
  return out;
}


function viewModelStrings(): string[] {
  return collectStrings([
    DEMAND_TEXT,
    ADMIN_TEXT,
    ANALYSIS_TEXT,
    DISCLOSED_UNITS_LIMIT,
    REVIEW_REASON_TEXT,
    REVIEW_STATE_LABEL,
    ORIGIN_LABEL,
    SPEC_COVERAGE_ROWS,
    listAllSentence(3),
    listFilterSentence('이름', 3),
    moreLabel(3),
    allCasesLabel(3),
    jumpAriaLabel('이름', 3),
    sourceLabelOf('A', 'https://youtube.com/x'),
    analysisStatusItems(analysisStatus()),
    analysisStatusItems(analysisStatus({ enabled: false, apiKeyConfigured: false, requireReview: false, active: { draft: null, published: null }, lastRun: null })),
    ['unchanged', 'disabled', 'no_api_key', 'has_edits', 'daily_cap', 'x'].map(analysisSkippedText),
    ['number', 'banned_word', 'request_form', 'question', 'tone', 'length', 'unknown_name', 'stance_mismatch', 'direction_conflict', 'duplicate', 'text_policy', 'x'].map(analysisWarningText),
    reviewReasonTexts(['weak_source', 'unknown_code']),
    reviewReasonTexts([]),
    adminStatusItems(adminStatus()),
    adminStatusItems(adminStatus({ enabled: false, apiKeyConfigured: false, autoAccept: false })),
    adminLastRunSentences(adminStatus().lastRun),
    adminLastRunSentences(null),
    adminLastRunSentences({ ranAt: '2026-12-02T20:50:00.000Z', scanned: 0, extracted: 0, autoAccepted: 0, pending: 0, skipped: 'no_api_key' }),
    adminCaseMeta({ eventDate: '2026-09-14', eventDateBasis: 'stated', formFactor: 'amr', signalType: 'order', evidenceGrade: 'C' }),
    // 서버가 주는 문장의 모양(샘플)도 같은 규칙을 따른다
    sample,
    emptySample,
    // 분류 체계에서 가져와 화면에 그대로 쓰는 문구
    FORM_FACTORS,
    SIGNAL_TYPES,
    INDUSTRIES,
    TASKS,
    REGION_LABEL_KO,
    UNITS_KIND_LABEL_KO,
    EVIDENCE_GRADE_LABEL_KO,
    MATURITY_LABEL_KO,
    DIRECTION_LABEL_KO,
    DEMAND_STANCE_LABEL_KO,
  ]);
}

const SRC = path.resolve(__dirname, '..');

/** 이 기능의 화면 소스 — 페이지, 화면 조각, 관리자 카드, 뷰모델, 타입 */
function screenSourceFiles(): string[] {
  const demandDir = path.join(SRC, 'components/demand');
  return [
    'app/demand/page.tsx',
    ...fs
      .readdirSync(demandDir)
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => `components/demand/${f}`),
    'components/admin/DemandSignalsCard.tsx',
    'components/admin/useDemandSignalsAdmin.ts',
    'components/admin/DemandAnalysisCard.tsx',
    'components/admin/useDemandAnalysisAdmin.ts',
    'lib/demand-view.ts',
    'lib/demand-report-view.ts',
    'types/demand.ts',
    'types/demand-report.ts',
  ];
}

/** 소스에서 한글이 든 문자열 리터럴과 JSX 글자를 뽑는다(주석 포함 — 주석에도 쓰지 않는다) */
function koreanFragments(source: string): string[] {
  const out: string[] = [];
  const quoted = /'([^'\n]*[가-힣][^'\n]*)'|"([^"\n]*[가-힣][^"\n]*)"|`([^`]*[가-힣][^`]*)`/g;
  for (const m of source.matchAll(quoted)) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  const jsxText = />([^<>{}]*[가-힣][^<>{}]*)</g;
  for (const m of source.matchAll(jsxText)) out.push(m[1] ?? '');
  return out;
}

/** 묻는 문장·시키는 문장의 꼬리 */
const REQUEST_OR_QUESTION = /(습니까|입니까|할까요|일까요|을까요|나요\b|하세요|주세요|마세요|보세요|십시오|바랍니다|해 주십|[가-힣]\?)/;

describe('wording rules', () => {
  it('bans exactly the six analysis-tool words', () => {
    expect(DEMAND_BANNED_WORDS).toHaveLength(6);
    for (const w of DEMAND_BANNED_WORDS) expect(w).toMatch(/^[가-힣]{2,3}$/);
    expect(DEMAND_BANNED_WORDS).toContain('\uCD94\uACA9');
  });

  it('view-model strings never use a banned word', () => {
    const strings = viewModelStrings();
    expect(strings.length).toBeGreaterThan(300);
    for (const s of strings) for (const w of DEMAND_BANNED_WORDS) expect(s.includes(w), `"${s}" 안에 쓰지 않는 낱말`).toBe(false);
  });

  it('view-model strings never ask or instruct the reader', () => {
    for (const s of viewModelStrings()) expect(REQUEST_OR_QUESTION.test(s), `"${s}"`).toBe(false);
  });

  it('shows only the two stance badges, never the old labels', () => {
    expect(Object.values(DEMAND_STANCE_LABEL_KO)).toEqual(['경쟁사 대응', '선점 가능']);
    const all = viewModelStrings();
    for (const bad of ['우위 확보', '검토 필요']) for (const s of all) expect(s.includes(bad), `"${s}" 안에 ${bad}`).toBe(false);
  });

  it('view-model sentences end in the formal declarative style', () => {
    const sentences = [
      DEMAND_TEXT.summaryHint,
      DEMAND_TEXT.summaryEmpty,
      DEMAND_TEXT.counterInfo,
      DEMAND_TEXT.listEmpty,
      DEMAND_TEXT.emptyTitle,
      DEMAND_TEXT.emptyBody,
      ...DEMAND_TEXT.emptySteps,
      DEMAND_TEXT.emptyPreview,
      DEMAND_TEXT.periodEmpty,
      DEMAND_TEXT.listPublishedBasisHelp,
      DEMAND_TEXT.heatScrollHint,
      ADMIN_TEXT.intro,
      ADMIN_TEXT.pendingIntro,
      ADMIN_TEXT.acceptedIntro,
      ANALYSIS_TEXT.intro,
      ANALYSIS_TEXT.coverageIntro,
      ANALYSIS_TEXT.draftIntro,
      ANALYSIS_TEXT.publishNote,
      ANALYSIS_TEXT.publishConfirm,
      ANALYSIS_TEXT.unpublishConfirm,
      ANALYSIS_TEXT.publishBlocked,
      ANALYSIS_TEXT.conflict,
      ANALYSIS_TEXT.draftEmpty,
    ];
    for (const s of sentences) expect(/니다\.$/.test(s), `"${s}"`).toBe(true);
  });

  it('the empty state sentences stay as agreed', () => {
    expect(DEMAND_TEXT.emptyTitle).toBe('아직 수집된 수요 사례가 없습니다.');
    expect(DEMAND_TEXT.emptyBody).toBe('매일 새벽 수집된 자료에서 자동으로 추출되며, 관리자 화면에서 바로 실행할 수도 있습니다.');
    expect(DEMAND_TEXT.summaryEmpty).toBe('요약할 만한 흐름이 아직 없습니다. 사례가 더 쌓이면 여기에 나타납니다.');
    expect(DEMAND_TEXT.periodEmpty).toBe('선택한 기간에는 확인된 사례가 없습니다. 집계 기간을 넓히면 이전 사례가 보입니다.');
  });

  it('the sample report sentences follow the same style', () => {
    const r = sample as unknown as { head: { title: string }; takeaways: { text: string }[]; proposals: { columns: { cards: { text: string | null; why: string | null }[] }[] } };
    expect(/니다$/.test(r.head.title)).toBe(true);
    for (const t of r.takeaways) expect(/니다\.$/.test(t.text), t.text).toBe(true);
    for (const c of r.proposals.columns) for (const k of c.cards) for (const s of [k.text, k.why]) if (s) expect(/니다\.$/.test(s), s).toBe(true);
  });

  it('screen sources never use a banned word, anywhere in the file', () => {
    const files = screenSourceFiles();
    expect(files.length).toBeGreaterThanOrEqual(25);
    for (const rel of files) {
      const src = fs.readFileSync(path.join(SRC, rel), 'utf-8');
      for (const w of DEMAND_BANNED_WORDS) expect(src.includes(w), `${rel} 안에 쓰지 않는 낱말`).toBe(false);
    }
  });

  it('Korean text in screen sources never asks or instructs the reader', () => {
    let fragments = 0;
    for (const rel of screenSourceFiles()) {
      const src = fs.readFileSync(path.join(SRC, rel), 'utf-8');
      for (const frag of koreanFragments(src)) {
        fragments += 1;
        expect(REQUEST_OR_QUESTION.test(frag), `${rel}: "${frag}"`).toBe(false);
        for (const bad of ['우위 확보', '검토 필요']) expect(frag.includes(bad), `${rel}: "${frag}"`).toBe(false);
      }
    }
    expect(fragments).toBeGreaterThan(150);
  });

  it('the changed lines in existing screens follow the same word rule', () => {
    const sidebar = fs.readFileSync(path.join(SRC, 'components/layout/Sidebar.tsx'), 'utf-8');
    expect(sidebar).toContain("{ name: '폼팩터별 수요', href: '/demand'");
    const group = sidebar.slice(sidebar.indexOf("subtitle: 'Production Watch'"));
    expect(group.indexOf("href: '/demand'")).toBeLessThan(group.indexOf("href: '/tech/production'"));
    const appCases = fs.readFileSync(path.join(SRC, 'app/application-cases/page.tsx'), 'utf-8');
    expect(appCases).toContain('href="/demand"');
    expect(appCases).toContain('폼팩터별 수요 보기');
    const admin = fs.readFileSync(path.join(SRC, 'app/admin/page.tsx'), 'utf-8');
    expect(admin).toContain('<DemandSignalsCard />');
    expect(admin).toContain('<DemandAnalysisCard />');
    expect(admin.indexOf('<DemandSignalsCard />')).toBeLessThan(admin.indexOf('<DemandAnalysisCard />'));
  });
});

// ── 안전 규칙: HTML 직접 삽입 금지, 외부 링크는 새 탭 + noopener noreferrer ──

describe('markup safety', () => {
  it('never injects raw HTML', () => {
    for (const rel of screenSourceFiles()) {
      const src = fs.readFileSync(path.join(SRC, rel), 'utf-8');
      expect(src.includes('dangerouslySetInnerHTML'), rel).toBe(false);
      expect(src.includes('innerHTML'), rel).toBe(false);
    }
  });
  it('opens every new-tab link with rel="noopener noreferrer"', () => {
    let links = 0;
    for (const rel of screenSourceFiles()) {
      const src = fs.readFileSync(path.join(SRC, rel), 'utf-8');
      for (const m of src.matchAll(/<a\b[^>]*>/g)) {
        const tag = m[0];
        if (!tag.includes('target="_blank"')) continue;
        links += 1;
        expect(tag.includes('rel="noopener noreferrer"'), `${rel}: ${tag}`).toBe(true);
      }
      expect(/href=\{[^}]*\.(sourceUrl|url)\}/.test(src), rel).toBe(false);
    }
    expect(links).toBeGreaterThanOrEqual(2);
  });
});
