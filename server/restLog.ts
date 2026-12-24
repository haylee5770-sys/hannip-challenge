// 쉬어가는 시즌 기록 모으기 (2026-12-24 해이): 시즌에는 안 넣고, 누가 몇 번부터 몇 번까지 몇 개 했는지만 모아 둔다
const addDays = (d: string, n: number) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/** 쉬는 기간 = 시즌 인증이 끝난 다음 날 ~ 다음 시즌 시작 전날(아직 없으면 오늘). 쉬는 날이 없었으면 null */
export function restPeriod(certEnd: string, nextStart: string | null, today: string): { from: string; to: string } | null {
  const from = addDays(certEnd, 1);
  const last = nextStart ? addDays(nextStart, -1) : today;
  const to = last < today ? last : today;
  return from <= to ? { from, to } : null;
}
/** 시즌에서 before개까지 했고 쉬는 동안 n개를 더 했으면: before+1번부터 before+n번까지 */
export function numberSpan(before: number, n: number): { from: number; to: number; n: number } | null {
  return n > 0 ? { from: before + 1, to: before + n, n } : null;
}
