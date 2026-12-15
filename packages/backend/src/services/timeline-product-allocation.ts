/**
 * 신규 제품(발표 연도만 알려진 로봇)의 연간 값을 월별로 나눠 담는 순수 함수.
 * 배분한 값을 다시 더하면 항상 연간 값과 같다(최대 잔여 방식).
 */

/** 분기별 가중치 — 분기 첫 달(1·4·7·10월)에 담는다 */
export const QUARTER_WEIGHT_PERCENT = [35, 25, 15, 25] as const;
/** 이 값 이하이면 1월에 모두 담는다 */
export const SMALL_YEARLY_MAX = 3;

/** 길이 12(1~12월)의 배열. 합계 == yearly */
export function allocateYearlyProducts(yearly: number): number[] {
  const out = new Array<number>(12).fill(0);
  const total = Number.isFinite(yearly) ? Math.max(0, Math.floor(yearly)) : 0;
  if (total === 0) return out;
  if (total <= SMALL_YEARLY_MAX) {
    out[0] = total;
    return out;
  }
  // 정수 연산: 몫(내림)은 먼저 담고, 남은 개수는 나머지가 큰 분기부터 하나씩 더한다(나머지가 같으면 앞 분기)
  const base = QUARTER_WEIGHT_PERCENT.map((w) => Math.floor((total * w) / 100));
  const rem = QUARTER_WEIGHT_PERCENT.map((w) => (total * w) % 100);
  let left = total - base.reduce((a, b) => a + b, 0);
  const order = [0, 1, 2, 3].sort((a, b) => rem[b]! - rem[a]! || a - b);
  for (const q of order) {
    if (left <= 0) break;
    base[q]! += 1;
    left -= 1;
  }
  base.forEach((v, q) => {
    out[q * 3] = v;
  });
  return out;
}
