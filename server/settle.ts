// 시즌 마지막 정산 규칙 (2026-12-23 해이)
// 인증(횟수·상)은 마지막 날 밤 12시까지, 체중은 다음 날 아침까지. 정한 시각이 되면 저절로 결산해서 시상식에 올린다
export type SettleRule = { certEnd: string; weighEnd: string; settleAt: number };

export function settleRule(s: { startDate: string; name: string }): SettleRule | null {
  if (String(s.startDate).slice(0, 10) === "2026-11-24" && s.name.includes("파이널")) {
    return { certEnd: "2026-12-23", weighEnd: "2026-12-24", settleAt: Date.parse("2026-12-24T09:00:00+09:00") };
  }
  return null;
}
/** 인증 횟수를 셀 마지막 날 */
export function certUntil(s: { startDate: string; name: string }, until: string): string {
  const r = settleRule(s);
  return r && r.certEnd < until ? r.certEnd : until;
}
/** 체중 변화(kg): 시작 = 시즌 첫날이나 그 직전에 잰 것(없으면 시즌 중 처음 잰 것), 끝 = 가장 마지막에 잰 것. 한 번만 쟀으면 null */
export function weightChange(list: Array<{ d: string; kg: number }>, since: string): number | null {
  if (list.length < 2) return null;
  const sorted = [...list].sort((a, b) => a.d.localeCompare(b.d));
  const before = sorted.filter(w => w.d <= since);
  const base = before.length ? before[before.length - 1] : sorted[0];
  const last = sorted[sorted.length - 1];
  if (last.d <= base.d) return null;
  return Math.round((last.kg - base.kg) * 10) / 10;
}
