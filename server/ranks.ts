// 부문별 순위 (2026-12-23 해이: "최대한 많은 크루가 '오? 나 이건 1등이네' 할 수 있게, 가능한 모든 항목에서")
export type CrewStat = {
  userId: number; name: string;
  itge: number; wake: number; meal: number; smoothie: number; water: number; exercise: number; total: number;
  waterMl: number; exerciseMin: number; days: number; streak: number; bestDay: number; sprint: number;
  wakeAvgMin: number | null; sleepAvgMin: number | null; weight: number | null;
  comeback: number; dawn: number; night: number; growth: number; weekend: number; monday: number; allround: number; threeDays: number; firstLast: boolean;
};
export type RankItem = { userId: number; name: string; rank: number; text: string };
export type RankBoard = { key: string; icon: string; title: string; line?: string; top: RankItem[] };

const hm = (m: number) => `${Math.floor(m / 60)}시간${Math.round(m % 60) ? ` ${Math.round(m % 60)}분` : ""}`;
const clock = (v: number) => { const m = Math.round(v); return `${Math.floor(m / 60)}시 ${String(m % 60).padStart(2, "0")}분`; };

type Def = { key: string; icon: string; title: string; value: (s: CrewStat) => number | null; text: (v: number) => string; low?: boolean };
const pos = (v: number) => (v > 0 ? v : null);
export const RANK_DEFS: Def[] = [
  { key: "itge", icon: "💜", title: "이게돼", value: s => pos(s.itge), text: v => `${v}개` },
  { key: "total", icon: "🏆", title: "전체 인증", value: s => pos(s.total), text: v => `${v}회` },
  { key: "streak", icon: "🔥", title: "연속 기록", value: s => (s.streak >= 2 ? s.streak : null), text: v => `${v}일` },
  { key: "days", icon: "📅", title: "기록한 날", value: s => pos(s.days), text: v => `${v}일` },
  { key: "sprint", icon: "🏃", title: "막판 스퍼트", value: s => pos(s.sprint), text: v => `${v}회` },
  { key: "bestDay", icon: "⚡", title: "하루 최다 인증", value: s => pos(s.bestDay), text: v => `${v}회` },
  { key: "wake", icon: "☀️", title: "기상", value: s => pos(s.wake), text: v => `${v}회` },
  { key: "early", icon: "🐓", title: "일찍 일어난", value: s => s.wakeAvgMin, text: clock, low: true },
  { key: "sleep", icon: "😴", title: "푹 잔", value: s => s.sleepAvgMin, text: hm },
  { key: "meal", icon: "🥗", title: "식단", value: s => pos(s.meal), text: v => `${v}회` },
  { key: "smoothie", icon: "🥤", title: "스무디", value: s => pos(s.smoothie), text: v => `${v}회` },
  { key: "water", icon: "💧", title: "물 인증", value: s => pos(s.water), text: v => `${v}회` },
  { key: "waterMl", icon: "🌊", title: "마신 물", value: s => (s.waterMl >= 100 ? Math.round(s.waterMl / 100) / 10 : null), text: v => `${v}L` },
  { key: "exercise", icon: "💪", title: "운동 횟수", value: s => pos(s.exercise), text: v => `${v}회` },
  { key: "exerciseMin", icon: "⏱️", title: "운동 시간", value: s => pos(s.exerciseMin), text: hm },
  { key: "weight", icon: "🌿", title: "체중 변화", value: s => (s.weight != null && s.weight < 0 ? s.weight : null), text: v => `−${Math.abs(v).toFixed(1)}kg`, low: true },
];

// 마음이 담긴 상 (2026-12-23 해이: 유쾌하고 재밌고 감동적으로). 1등만 발표한다
const FUN_DEFS: Array<Def & { line: string }> = [
  { key: "dawn", icon: "🧚", title: "새벽 물 요정상", line: "남들이 이불 속에 있을 때, 물 한 잔으로 하루를 열었어요", value: s => pos(s.dawn), text: v => `새벽 물 ${v}잔` },
  { key: "night", icon: "🦉", title: "하루 끝 올빼미상", line: "눈이 감겨도 오늘의 나를 챙기고 잤어요", value: s => pos(s.night), text: v => `밤 10시 넘어 ${v}회` },
  { key: "comeback", icon: "🦸", title: "돌아온 용사상", line: "멈춘 것보다, 다시 돌아온 게 더 대단해요", value: s => pos(s.comeback), text: v => `돌아와서 ${v}일 더` },
  { key: "growth", icon: "📈", title: "어제의 나를 이긴 상", line: "첫 주의 나보다 마지막 주의 내가 더 멋졌어요", value: s => pos(s.growth), text: v => `첫 주보다 +${v}회` },
  { key: "monday", icon: "😎", title: "월요병이 뭐예요상", line: "월요일도 이 사람은 못 말려요", value: s => pos(s.monday), text: v => `월요일 ${v}회` },
  { key: "weekend", icon: "🛋️", title: "소파를 이긴 상", line: "주말의 소파가 불렀지만, 일어났어요", value: s => pos(s.weekend), text: v => `주말 ${v}회` },
  { key: "allround", icon: "🍱", title: "골고루 종합세트상", line: "기상·먹기·물·운동을 하루에 다 해낸 날이 제일 많아요", value: s => pos(s.allround), text: v => `${v}일` },
  { key: "threeDays", icon: "🌱", title: "작심삼일 부자상", line: "작심삼일도 여러 번 하면 습관이 돼요", value: s => pos(s.threeDays), text: v => `작심삼일 ${v}번 성공` },
  { key: "firstLast", icon: "🤝", title: "처음과 끝을 함께한 상", line: "설레던 첫날에도, 마지막 날에도 여기 있었어요", value: s => (s.firstLast ? 1 : null), text: () => "첫날 + 마지막 날" },
];

/** 같은 기록이면 같은 등수 (1, 1, 3) */
function ranked(def: Def, stats: CrewStat[]): RankItem[] {
  const list = stats.map(s => ({ s, v: def.value(s) })).filter((x): x is { s: CrewStat; v: number } => x.v != null)
    .map(x => ({ ...x, v: def.low && def.key === "early" ? Math.round(x.v) : x.v }))
    .sort((a, b) => (def.low ? a.v - b.v : b.v - a.v) || a.s.name.localeCompare(b.s.name));
  return list.map(x => ({ userId: x.s.userId, name: x.s.name, rank: list.findIndex(y => y.v === x.v) + 1, text: def.text(x.v) }));
}
/** 부문별 3등까지 + 크루마다 가장 잘한 부문(1등은 모두, 없으면 5등 안에서 가장 높은 것 하나) */
export function buildRanks(stats: CrewStat[]): { boards: RankBoard[]; fun: RankBoard[]; best: Record<number, string[]> } {
  const all = RANK_DEFS.map(d => ({ d, list: ranked(d, stats) })).filter(x => x.list.length > 0);
  const boards = all.map(({ d, list }) => ({ key: d.key, icon: d.icon, title: d.title, top: list.filter(r => r.rank <= 3) }));
  const best: Record<number, string[]> = {};
  for (const s of stats) {
    const mine = all.flatMap(({ d, list }) => list.filter(r => r.userId === s.userId).map(r => ({ t: `${d.icon} ${d.title} ${r.rank}등`, rank: r.rank })));
    const first = mine.filter(m => m.rank === 1);
    const pick = first.length ? first : mine.filter(m => m.rank <= 5).sort((a, b) => a.rank - b.rank).slice(0, 1);
    best[s.userId] = pick.map(m => m.t);
  }
  const fun: RankBoard[] = [];
  const add = (d: { key: string; icon: string; title: string; line: string }, top: RankItem[]) => {
    if (!top.length) return;
    fun.push({ key: d.key, icon: d.icon, title: d.title, line: d.line, top });
    for (const t of top) best[t.userId] = [...best[t.userId].filter(b => b.endsWith(" 1등") || b.endsWith("상")), `${d.icon} ${d.title}`];
  };
  for (const d of FUN_DEFS) add(d, ranked(d, stats).filter(r => r.rank === 1));
  // 아직 1등이 없는 크루 중 가장 여러 날 기록한 분
  const rest = stats.filter(s => s.days > 0 && !best[s.userId].some(b => b.endsWith(" 1등") || b.endsWith("상")));
  const most = Math.max(0, ...rest.map(s => s.days));
  add({ key: "quiet", icon: "🌙", title: "조용한 꾸준함상", line: "소리 없이, 묵묵히 자기 자리를 지켰어요" }, rest.filter(s => s.days === most).map(s => ({ userId: s.userId, name: s.name, rank: 1, text: `${s.days}일` })));
  if (stats.length) fun.push({ key: "together", icon: "💚", title: "함께라서 고마운 상", line: "나를 칭찬하는 순간, 우리 모두가 1등이에요", top: stats.map(s => ({ userId: s.userId, name: s.name, rank: 1, text: "우리 모두" })) });
  return { boards, fun, best };
}
const dayNo = (d: string) => Date.parse(d + "T00:00:00Z") / 86400000;
/** 날짜별 인증으로 재밌는 상에 쓸 숫자를 센다. perDay: 날짜 → 그날 인증 수, kinds: 날짜 → 그날 한 종류 */
export function dayStats(perDay: Map<string, number>, kinds: Map<string, Set<string>>, active: string[], since: string, until: string) {
  const t = Array.from(new Set(active)).sort().map(dayNo), a = dayNo(since), z = dayNo(until);
  let gap = 0, comeback = 0, run = 0, threeDays = 0;
  t.forEach((d, i) => {
    const g = i ? d - t[i - 1] - 1 : 0;
    if (g >= 3 && g > gap) { gap = g; comeback = t.length - i; } // 가장 길게 쉰 뒤 돌아와서 기록한 날
    run = i && g === 0 ? run + 1 : 1; if (run === 3) threeDays++;
  });
  let first = 0, last = 0, weekend = 0, monday = 0;
  for (const [d, n] of Array.from(perDay)) {
    const k = dayNo(d), w = new Date(d + "T00:00:00Z").getUTCDay();
    if (k < a + 7) first += n; if (k > z - 7) last += n;
    if (w === 0 || w === 6) weekend += n; if (w === 1) monday += n;
  }
  return { comeback, threeDays, weekend, monday, growth: first > 0 && z - a >= 13 ? last - first : 0,
    allround: Array.from(kinds.values()).filter(s => s.size === 4).length, firstLast: t.includes(a) && t.includes(z) };
}
/** 가장 길게 이어진 날 수 */
export function longestStreak(days: string[]): number {
  const t = Array.from(new Set(days)).sort().map(d => Date.parse(d + "T00:00:00Z") / 86400000);
  let max = 0, cur = 0;
  t.forEach((d, i) => { cur = i && d === t[i - 1] + 1 ? cur + 1 : 1; max = Math.max(max, cur); });
  return max;
}
