/**
 * 수요 사례의 근거 등급과 자동 반영 판단 — 순수 함수 (DB·LLM 접근 없음).
 *
 * 근거 등급 (확실할 때만 A)
 *  - A: 자료가 당사자 공식 채널인 경우
 *       · 영상: 수집기가 로봇 회사 공식 채널로 분류한 영상(제3자 채널 표시가 없고 채널 축이 robot)이고,
 *         그 채널의 회사가 이 사례의 공급사(카탈로그 매칭)와 같은 회사
 *       · 기사: URL 호스트가 매칭된 공급사의 홈페이지(companies.homepage_url) 호스트와 같거나 그 하위 도메인
 *  - B: 영상이 아닌 기사 (뉴스 RSS·언론)
 *  - C: 그 밖 (제3자 영상, 공급사와 무관한 채널의 영상)
 *
 * 자동 반영: 아래를 모두 만족하면 auto_accepted, 하나라도 어기면 pending + 이유 코드
 *  1. 자동 반영이 켜져 있다                          → auto_accept_off
 *  2. 로봇 또는 공급사가 카탈로그에 매칭됐다          → unmatched_vendor
 *     (공급사가 카탈로그 회사의 축약 이름으로만 걸리고 확인되지 않았으면 → abbreviated_vendor, 이때 unmatched_vendor 는 붙이지 않는다)
 *  3. 근거 대조에서 null 로 바뀐 필드가 없다          → ungrounded_*
 *  4. AI 가 고른 단계가 본문 표현과 맞는다            → type_not_corroborated
 *  5. 근거 등급이 A 또는 B                            → weak_source
 *  6. 입력 가드가 지시문 패턴을 탐지한 자료가 아니다  → input_flagged
 */

import type { EvidenceGradeId } from '../types/demand-taxonomy.js';
import { normName } from './demand-shared.js';

// ── 근거 등급 ─────────────────────────────────────────────────────

export interface EvidenceSource {
  url: string;
  productType: string | null;
  /** extracted_metadata 중 등급 판단에 쓰는 값 */
  meta: {
    thirdParty?: unknown;
    domain?: unknown;
    channel?: unknown;
    mentionedCompanies?: unknown;
  } | null;
}

/** 여러 회사가 함께 쓰는 호스트 — 홈페이지 칸에 이런 주소가 있어도 공식 사이트로 보지 않는다 */
const SHARED_HOSTS: readonly string[] = [
  'youtube.com', 'youtu.be', 'linkedin.com', 'x.com', 'twitter.com', 'facebook.com', 'instagram.com', 'github.com', 'medium.com',
  'substack.com', 'weibo.com', 'bilibili.com', 'tiktok.com', 'naver.com', 'kakao.com', 'google.com', 'notion.site', 'wikipedia.org',
];

export function hostOf(url: string | null | undefined): string | null {
  if (typeof url !== 'string' || !url) return null;
  try {
    const u = new URL(url.includes('://') ? url : `https://${url}`);
    const h = u.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
    return h.includes('.') ? h : null;
  } catch {
    return null;
  }
}

const isSharedHost = (host: string) => SHARED_HOSTS.some((s) => host === s || host.endsWith(`.${s}`));

export function isYoutubeUrl(url: string | null | undefined): boolean {
  const h = hostOf(url);
  return h === 'youtube.com' || h === 'm.youtube.com' || h === 'youtu.be';
}

/** 자료가 공급사의 공식 사이트에 실린 것인지 */
export function isVendorOfficialSite(articleUrl: string, vendorHomepageUrl: string | null | undefined): boolean {
  const article = hostOf(articleUrl);
  const home = hostOf(vendorHomepageUrl);
  if (!article || !home || isSharedHost(home) || isSharedHost(article)) return false;
  return article === home || article.endsWith(`.${home}`);
}

/** 영상이 공급사의 공식 채널에 올라온 것인지 (수집기의 채널 분류를 그대로 믿는다) */
export function isVendorOfficialChannel(meta: EvidenceSource['meta'], vendorName: string | null | undefined): boolean {
  if (!meta || meta.thirdParty === true || meta.domain !== 'robot') return false;
  const vendor = normName(vendorName);
  if (vendor.length < 3) return false;
  const owners: string[] = [];
  if (Array.isArray(meta.mentionedCompanies) && typeof meta.mentionedCompanies[0] === 'string') owners.push(meta.mentionedCompanies[0]);
  if (typeof meta.channel === 'string') owners.push(meta.channel);
  return owners.some((o) => {
    const key = normName(o);
    return key.length >= 3 && (key === vendor || vendor.startsWith(key) || key.startsWith(vendor));
  });
}

export function decideEvidenceGrade(source: EvidenceSource, vendor: { name: string; homepageUrl?: string | null } | null): EvidenceGradeId {
  const isVideo = source.productType === 'video' || isYoutubeUrl(source.url);
  if (isVideo) return vendor && isVendorOfficialChannel(source.meta, vendor.name) ? 'A' : 'C';
  if (vendor && isVendorOfficialSite(source.url, vendor.homepageUrl)) return 'A';
  return 'B';
}

// ── 자동 반영 ─────────────────────────────────────────────────────

export type ReviewReason =
  | 'auto_accept_off'
  | 'unmatched_vendor'
  | 'abbreviated_vendor'
  | 'ungrounded_robot'
  | 'ungrounded_vendor'
  | 'ungrounded_customer'
  | 'ungrounded_units'
  | 'type_not_corroborated'
  | 'weak_source'
  | 'input_flagged';

export const REVIEW_REASONS: readonly ReviewReason[] = [
  'auto_accept_off', 'unmatched_vendor', 'abbreviated_vendor', 'ungrounded_robot', 'ungrounded_vendor', 'ungrounded_customer', 'ungrounded_units',
  'type_not_corroborated', 'weak_source', 'input_flagged',
];

export interface ReviewInput {
  autoAcceptEnabled: boolean;
  robotId: string | null;
  vendorCompanyId: string | null;
  /** 공급사가 카탈로그 회사의 축약 이름으로만 걸렸고 확인되지 않았다 (회사는 연결되지 않은 상태) */
  abbreviatedVendor?: boolean;
  /** 근거 대조에서 null 로 바뀐 필드의 이유 코드 */
  ungrounded: readonly string[];
  typeCorroborated: boolean;
  evidenceGrade: EvidenceGradeId;
  inputFlagged: boolean;
}

export interface ReviewDecision {
  state: 'auto_accepted' | 'pending';
  reasons: ReviewReason[];
}

export function decideReviewState(input: ReviewInput): ReviewDecision {
  const reasons: ReviewReason[] = [];
  if (!input.autoAcceptEnabled) reasons.push('auto_accept_off');
  if (!input.robotId && !input.vendorCompanyId) reasons.push(input.abbreviatedVendor ? 'abbreviated_vendor' : 'unmatched_vendor');
  for (const r of input.ungrounded) {
    if ((REVIEW_REASONS as readonly string[]).includes(r) && r.startsWith('ungrounded_') && !reasons.includes(r as ReviewReason)) reasons.push(r as ReviewReason);
  }
  if (!input.typeCorroborated) reasons.push('type_not_corroborated');
  if (input.evidenceGrade !== 'A' && input.evidenceGrade !== 'B') reasons.push('weak_source');
  if (input.inputFlagged) reasons.push('input_flagged');
  return { state: reasons.length === 0 ? 'auto_accepted' : 'pending', reasons };
}

/** `DEMAND_SIGNAL_AUTO_ACCEPT` 가 false 가 아니면 켜짐 (기본 켜짐) */
export function isAutoAcceptEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.DEMAND_SIGNAL_AUTO_ACCEPT ?? '').trim().toLowerCase() !== 'false';
}
