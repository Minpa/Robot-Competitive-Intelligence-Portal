/**
 * 중복 키와 병합 — 키 조립, 병합 대상 고르기, extra_sources 추가(같은 URL 무시·최대 10개), 빈 값 채우기, 반려 행 보존
 */
import { describe, it, expect } from 'vitest';
import {
  DEDUPE_KEY_MAX,
  MAX_EXTRA_SOURCES,
  buildDedupeKey,
  buildMergePatch,
  chooseMergeTarget,
  dedupeKeyLikePattern,
  dedupeKeyParts,
  joinDedupeKey,
  type ExistingSignal,
  type ExtraSource,
} from '../../services/demand-signal-dedupe.js';

const base = { vendorName: 'Agility Robotics', robotName: 'Digit', customerName: 'GXO', signalType: 'deployment', industry: 'logistics', eventDate: '2026-03-20' } as const;
const src = (n: number): ExtraSource => ({ url: `https://news.example.com/${n}`, title: `t${n}`, publishedAt: null, articleId: null });
const existing = (over: Partial<ExistingSignal> = {}): ExistingSignal => ({
  id: 'e1', dedupeKey: buildDedupeKey(base), reviewState: 'auto_accepted', sourceUrl: 'https://news.example.com/0', extraSources: [], units: null, unitsKind: null, customerName: 'GXO', ...over,
});

describe('dedupe key', () => {
  it('is norm(vendor || robot) | norm(customer || -) | stage | industry | YYYY-MM', () => {
    expect(buildDedupeKey(base)).toBe('agilityrobotics|gxo|deployment|logistics|2026-03');
    expect(buildDedupeKey({ ...base, vendorName: null })).toBe('digit|gxo|deployment|logistics|2026-03');
    expect(buildDedupeKey({ ...base, customerName: null })).toBe('agilityrobotics|-|deployment|logistics|2026-03');
    expect(buildDedupeKey({ ...base, customerName: '  ' })).toBe('agilityrobotics|-|deployment|logistics|2026-03');
  });

  it('ignores spelling differences (case, spaces, hyphens) and the day of the month', () => {
    const a = buildDedupeKey(base);
    expect(buildDedupeKey({ ...base, vendorName: 'agility-robotics', customerName: 'G X O', eventDate: '2026-03-01' })).toBe(a);
    expect(buildDedupeKey({ ...base, eventDate: '2026-04-01' })).not.toBe(a);
    expect(buildDedupeKey({ ...base, signalType: 'pilot' })).not.toBe(a);
    expect(buildDedupeKey({ ...base, industry: 'automotive' })).not.toBe(a);
  });

  it('fits the column (300 chars) even with very long names, and name parts never carry separators', () => {
    const key = buildDedupeKey({ ...base, vendorName: 'V'.repeat(400), customerName: 'C|%_'.repeat(200) });
    expect(key.length).toBeLessThanOrEqual(DEDUPE_KEY_MAX);
    expect(key.split('|')).toHaveLength(5);
    expect(dedupeKeyParts({ ...base, customerName: 'a|b%c_d' }).customer).toBe('abcd');
  });

  it('the LIKE pattern wildcards only the customer part and escapes underscores in ids', () => {
    expect(dedupeKeyLikePattern(dedupeKeyParts({ ...base, signalType: 'production_rampup', industry: 'energy_facility' }))).toBe('agilityrobotics|%|production\\_rampup|energy\\_facility|2026-03');
  });
});

describe('chooseMergeTarget', () => {
  const parts = dedupeKeyParts(base);
  it('no candidates -> insert', () => {
    expect(chooseMergeTarget(parts, [])).toEqual({ action: 'insert' });
  });
  it('same key -> merge', () => {
    const e = existing();
    expect(chooseMergeTarget(parts, [e])).toEqual({ action: 'merge', existing: e, fillCustomer: false });
  });
  it('same key but rejected -> ignore (never revived, no new row)', () => {
    const e = existing({ reviewState: 'rejected' });
    expect(chooseMergeTarget(parts, [e])).toEqual({ action: 'ignore_rejected', existing: e });
  });
  it('new case names the customer, existing row has none -> merge and fill the customer', () => {
    const blank = existing({ dedupeKey: joinDedupeKey({ ...parts, customer: '-' }), customerName: null });
    expect(chooseMergeTarget(parts, [blank])).toEqual({ action: 'merge', existing: blank, fillCustomer: true });
    // 반려된 빈 행은 후보가 아니다
    expect(chooseMergeTarget(parts, [{ ...blank, reviewState: 'rejected' }])).toEqual({ action: 'insert' });
  });
  it('new case has no customer: merge only when exactly one row of the same event exists', () => {
    const noCustomer = dedupeKeyParts({ ...base, customerName: null });
    const withGxo = existing();
    const withDhl = existing({ id: 'e2', dedupeKey: buildDedupeKey({ ...base, customerName: 'DHL' }), customerName: 'DHL' });
    expect(chooseMergeTarget(noCustomer, [withGxo])).toEqual({ action: 'merge', existing: withGxo, fillCustomer: false });
    expect(chooseMergeTarget(noCustomer, [withGxo, withDhl])).toEqual({ action: 'insert' });
    expect(chooseMergeTarget(noCustomer, [{ ...withGxo, reviewState: 'rejected' }, withDhl])).toEqual({ action: 'merge', existing: withDhl, fillCustomer: false });
  });
  it('a different customer never merges', () => {
    const withDhl = existing({ dedupeKey: buildDedupeKey({ ...base, customerName: 'DHL' }), customerName: 'DHL' });
    expect(chooseMergeTarget(parts, [withDhl])).toEqual({ action: 'insert' });
  });
});

describe('buildMergePatch', () => {
  const incoming = (over: Partial<Parameters<typeof buildMergePatch>[1]> = {}) => ({ source: src(1), units: null, unitsKind: null, customerName: null, dedupeKey: 'k', ...over });

  it('adds the new source to extra_sources', () => {
    expect(buildMergePatch(existing(), incoming(), { fillCustomer: false })).toEqual({ extraSources: [src(1)] });
  });
  it('ignores a URL already known as the main source or an extra source (trailing slash ignored)', () => {
    expect(buildMergePatch(existing(), incoming({ source: { ...src(0), url: 'https://news.example.com/0/' } }), { fillCustomer: false })).toBeNull();
    expect(buildMergePatch(existing({ extraSources: [src(1)] }), incoming(), { fillCustomer: false })).toBeNull();
  });
  it('keeps at most 10 extra sources (the 10th is added, the 11th is not)', () => {
    expect(MAX_EXTRA_SOURCES).toBe(10);
    const nine = Array.from({ length: 9 }, (_, i) => src(100 + i));
    expect(buildMergePatch(existing({ extraSources: nine }), incoming(), { fillCustomer: false })!.extraSources).toHaveLength(10);
    const ten = Array.from({ length: 10 }, (_, i) => src(100 + i));
    expect(buildMergePatch(existing({ extraSources: ten }), incoming(), { fillCustomer: false })).toBeNull();
  });
  it('fills units only when the existing row has none (never overwrites)', () => {
    expect(buildMergePatch(existing(), incoming({ units: 100, unitsKind: 'deployed' }), { fillCustomer: false })).toEqual({ extraSources: [src(1)], units: 100, unitsKind: 'deployed' });
    const p = buildMergePatch(existing({ units: 50, unitsKind: 'deployed' }), incoming({ units: 100, unitsKind: 'deployed' }), { fillCustomer: false });
    expect(p).toEqual({ extraSources: [src(1)] });
  });
  it('fills the customer (and re-keys) only when asked and the existing row has none', () => {
    const blank = existing({ customerName: null });
    expect(buildMergePatch(blank, incoming({ customerName: 'GXO', dedupeKey: 'new-key' }), { fillCustomer: true })).toEqual({ extraSources: [src(1)], customerName: 'GXO', dedupeKey: 'new-key' });
    expect(buildMergePatch(blank, incoming({ customerName: 'GXO' }), { fillCustomer: false })).toEqual({ extraSources: [src(1)] });
    expect(buildMergePatch(existing({ customerName: 'DHL' }), incoming({ customerName: 'GXO' }), { fillCustomer: true })).toEqual({ extraSources: [src(1)] });
  });
  it('never touches a rejected row', () => {
    expect(buildMergePatch(existing({ reviewState: 'rejected' }), incoming({ units: 100, unitsKind: 'deployed', customerName: 'GXO' }), { fillCustomer: true })).toBeNull();
  });
});
