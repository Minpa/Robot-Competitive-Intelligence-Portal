/**
 * 근거 등급(A 는 확실할 때만)과 자동 반영 조건 6개 — 조건마다 이유 코드, DEMAND_SIGNAL_AUTO_ACCEPT=false 면 전부 대기
 */
import { describe, it, expect } from 'vitest';
import {
  REVIEW_REASONS,
  decideEvidenceGrade,
  decideReviewState,
  hostOf,
  isAutoAcceptEnabled,
  isVendorOfficialChannel,
  isVendorOfficialSite,
  isYoutubeUrl,
  type ReviewInput,
} from '../../services/demand-signal-review.js';

const vendor = { name: 'Agility Robotics', homepageUrl: 'https://www.agilityrobotics.example/' };
const officialMeta = { domain: 'robot', channel: 'Agility Robotics', mentionedCompanies: ['Agility Robotics'] };
const yt = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

describe('evidence grade', () => {
  it('A: a video on the robot-company channel axis whose company is the matched vendor', () => {
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: officialMeta }, vendor)).toBe('A');
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: { ...officialMeta, thirdParty: false } }, vendor)).toBe('A');
    // 수집기의 회사 이름이 카탈로그 표기의 앞부분이어도 같은 회사로 본다 (Unitree / Unitree Robotics)
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: { domain: 'robot', mentionedCompanies: ['Unitree'] } }, { name: 'Unitree Robotics' })).toBe('A');
  });

  it('C: third-party videos, other channel axes, a channel of another company, or no matched vendor', () => {
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: { ...officialMeta, thirdParty: true } }, vendor)).toBe('C');
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: { ...officialMeta, domain: 'topic-search' } }, vendor)).toBe('C');
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: { ...officialMeta, domain: 'hand' } }, vendor)).toBe('C');
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: { domain: 'robot', channel: 'Figure', mentionedCompanies: ['Figure AI'] } }, vendor)).toBe('C');
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: officialMeta }, null)).toBe('C');
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: null }, vendor)).toBe('C');
    // product_type 이 비어 있어도 YouTube 주소면 영상으로 본다
    expect(decideEvidenceGrade({ url: yt, productType: null, meta: null }, vendor)).toBe('C');
  });

  it('A: an article on the matched vendor\'s own site (same host or a subdomain)', () => {
    expect(decideEvidenceGrade({ url: 'https://agilityrobotics.example/news/digit', productType: 'robot', meta: null }, vendor)).toBe('A');
    expect(decideEvidenceGrade({ url: 'https://press.agilityrobotics.example/x', productType: 'none', meta: null }, vendor)).toBe('A');
  });

  it('B: any other article (press); a look-alike host or a shared platform is not the vendor site', () => {
    expect(decideEvidenceGrade({ url: 'https://news.example.com/a', productType: 'robot', meta: null }, vendor)).toBe('B');
    expect(decideEvidenceGrade({ url: 'https://news.example.com/a', productType: 'none', meta: null }, null)).toBe('B');
    expect(decideEvidenceGrade({ url: 'https://notagilityrobotics.example/a', productType: 'none', meta: null }, vendor)).toBe('B');
    expect(decideEvidenceGrade({ url: 'https://www.linkedin.com/posts/x', productType: 'none', meta: null }, { name: 'X', homepageUrl: 'https://www.linkedin.com/company/x' })).toBe('B');
    expect(decideEvidenceGrade({ url: 'https://news.example.com/a', productType: 'none', meta: null }, { name: 'X', homepageUrl: null })).toBe('B');
  });

  it('helpers', () => {
    expect(hostOf('https://WWW.Example.com./path')).toBe('example.com');
    expect(hostOf('example.com/path')).toBe('example.com');
    expect(hostOf('not a url')).toBeNull();
    expect(hostOf(null)).toBeNull();
    expect(isYoutubeUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(true);
    expect(isYoutubeUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    expect(isYoutubeUrl('https://notyoutube.com/watch?v=dQw4w9WgXcQ')).toBe(false);
    expect(isVendorOfficialSite('https://a.example.com/x', 'https://b.example.com')).toBe(false);
    expect(isVendorOfficialChannel({ domain: 'robot', channel: 'AB' }, 'AB')).toBe(false); // 너무 짧은 이름은 믿지 않는다
    expect(isVendorOfficialChannel(officialMeta, null)).toBe(false);
  });
});

describe('auto-accept decision', () => {
  const ok: ReviewInput = { autoAcceptEnabled: true, robotId: 'r1', vendorCompanyId: 'c1', ungrounded: [], typeCorroborated: true, evidenceGrade: 'B', inputFlagged: false };

  it('all six conditions met -> auto_accepted with no reasons (grade A or B, robot or vendor matched)', () => {
    expect(decideReviewState(ok)).toEqual({ state: 'auto_accepted', reasons: [] });
    expect(decideReviewState({ ...ok, evidenceGrade: 'A' })).toEqual({ state: 'auto_accepted', reasons: [] });
    expect(decideReviewState({ ...ok, robotId: null })).toEqual({ state: 'auto_accepted', reasons: [] });
    expect(decideReviewState({ ...ok, vendorCompanyId: null })).toEqual({ state: 'auto_accepted', reasons: [] });
  });

  it.each([
    ['1 auto accept switched off', { autoAcceptEnabled: false }, ['auto_accept_off']],
    ['2 neither robot nor vendor in the catalog', { robotId: null, vendorCompanyId: null }, ['unmatched_vendor']],
    ['3 a field was nulled by grounding (robot)', { ungrounded: ['ungrounded_robot'] }, ['ungrounded_robot']],
    ['3 a field was nulled by grounding (vendor)', { ungrounded: ['ungrounded_vendor'] }, ['ungrounded_vendor']],
    ['3 a field was nulled by grounding (customer)', { ungrounded: ['ungrounded_customer'] }, ['ungrounded_customer']],
    ['3 a field was nulled by grounding (units)', { ungrounded: ['ungrounded_units'] }, ['ungrounded_units']],
    ['4 stage not corroborated by the text', { typeCorroborated: false }, ['type_not_corroborated']],
    ['5 weak source (grade C)', { evidenceGrade: 'C' as const }, ['weak_source']],
    ['6 input guard flagged the item', { inputFlagged: true }, ['input_flagged']],
  ])('%s -> pending with its reason code', (_name, over, reasons) => {
    expect(decideReviewState({ ...ok, ...over })).toEqual({ state: 'pending', reasons });
  });

  it('a vendor matched only by an abbreviated catalog name (unconfirmed, so not linked) -> pending with abbreviated_vendor instead of unmatched_vendor', () => {
    expect(decideReviewState({ ...ok, robotId: null, vendorCompanyId: null, abbreviatedVendor: true })).toEqual({ state: 'pending', reasons: ['abbreviated_vendor'] });
    expect(decideReviewState({ ...ok, robotId: null, vendorCompanyId: null, abbreviatedVendor: false })).toEqual({ state: 'pending', reasons: ['unmatched_vendor'] });
    // 로봇이 카탈로그에 매칭돼 있으면 조건 2 는 충족이다
    expect(decideReviewState({ ...ok, robotId: 'r1', vendorCompanyId: null, abbreviatedVendor: true })).toEqual({ state: 'auto_accepted', reasons: [] });
    expect(REVIEW_REASONS).toContain('abbreviated_vendor');
  });

  it('an unconfirmed abbreviated vendor never earns grade A (no company is linked, so the channel / site cannot be compared)', () => {
    expect(decideEvidenceGrade({ url: yt, productType: 'video', meta: { domain: 'robot', channel: 'Boston Dynamics', mentionedCompanies: ['Boston Dynamics'] } }, null)).toBe('C');
    expect(decideEvidenceGrade({ url: 'https://bostondynamics.example/news', productType: 'none', meta: null }, null)).toBe('B');
  });

  it('collects every failing reason in a fixed order, without duplicates or unknown codes', () => {
    const d = decideReviewState({
      autoAcceptEnabled: false, robotId: null, vendorCompanyId: null, ungrounded: ['ungrounded_units', 'ungrounded_units', 'something_else'],
      typeCorroborated: false, evidenceGrade: 'C', inputFlagged: true,
    });
    expect(d.state).toBe('pending');
    expect(d.reasons).toEqual(['auto_accept_off', 'unmatched_vendor', 'ungrounded_units', 'type_not_corroborated', 'weak_source', 'input_flagged']);
    for (const r of d.reasons) expect(REVIEW_REASONS).toContain(r);
  });

  it('DEMAND_SIGNAL_AUTO_ACCEPT: on by default, off only for "false" (any case, trimmed)', () => {
    expect(isAutoAcceptEnabled({})).toBe(true);
    expect(isAutoAcceptEnabled({ DEMAND_SIGNAL_AUTO_ACCEPT: '' })).toBe(true);
    expect(isAutoAcceptEnabled({ DEMAND_SIGNAL_AUTO_ACCEPT: 'true' })).toBe(true);
    expect(isAutoAcceptEnabled({ DEMAND_SIGNAL_AUTO_ACCEPT: '0' })).toBe(true);
    expect(isAutoAcceptEnabled({ DEMAND_SIGNAL_AUTO_ACCEPT: 'false' })).toBe(false);
    expect(isAutoAcceptEnabled({ DEMAND_SIGNAL_AUTO_ACCEPT: ' FALSE ' })).toBe(false);
    // 꺼져 있으면 다른 조건을 모두 만족해도 전부 대기
    expect(decideReviewState({ ...ok, autoAcceptEnabled: isAutoAcceptEnabled({ DEMAND_SIGNAL_AUTO_ACCEPT: 'false' }) }).state).toBe('pending');
  });
});
