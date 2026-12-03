/**
 * 수요 사례 저장소의 순수 도우미 — LIKE 이스케이프, 하위 쿼리 timestamp 의 UTC 해석
 * (SQL 자체는 demand-static 테스트가 문장 단위로 확인한다)
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../db/index.js', () => ({ db: {} }));

import { escapeLike, utcTimestampToDate } from '../../services/demand-signal-store.js';

describe('escapeLike', () => {
  it('escapes the LIKE wildcards and the escape character itself', () => {
    expect(escapeLike('50%_off\\now')).toBe('50\\%\\_off\\\\now');
    expect(escapeLike('plain text')).toBe('plain text');
    expect(escapeLike('')).toBe('');
  });
});

describe('utcTimestampToDate', () => {
  it('reads an offset-less timestamp string as UTC regardless of the process time zone', () => {
    expect(utcTimestampToDate('2026-11-29 10:24:20.373244')!.toISOString()).toBe('2026-11-29T10:24:20.373Z');
    expect(utcTimestampToDate('2026-11-29T10:24:20')!.toISOString()).toBe('2026-11-29T10:24:20.000Z');
  });
  it('honours an explicit offset or Z', () => {
    expect(utcTimestampToDate('2026-11-29T10:24:20+09:00')!.toISOString()).toBe('2026-11-29T01:24:20.000Z');
    expect(utcTimestampToDate('2026-11-29T10:24:20Z')!.toISOString()).toBe('2026-11-29T10:24:20.000Z');
  });
  it('passes Date values through and returns null for empty or unparsable input', () => {
    const d = new Date('2026-01-01T00:00:00Z');
    expect(utcTimestampToDate(d)).toBe(d);
    expect(utcTimestampToDate(new Date('nope'))).toBeNull();
    for (const v of [null, undefined, '', 'garbage']) expect(utcTimestampToDate(v)).toBeNull();
  });
});
