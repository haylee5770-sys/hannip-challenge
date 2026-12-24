// 회차(챌린지) 시작·종료, 항목별 인증 번호, 시상(이게돼·꾸준함), 이게돼 글 (2026-11-20)
import { sql } from "drizzle-orm";
import * as db from "./db";
import { invokeLLM } from "./_core/llm";
import { certUntil, settleRule, weightChange } from "./settle";
import { numberSpan, restPeriod } from "./restLog";
import { buildRanks, dayStats, longestStreak, type CrewStat } from "./ranks";

export const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

function rowsOf(res: any): any[] { return Array.isArray(res) && Array.isArray(res[0]) ? res[0] : []; }
async function q(query: any): Promise<any[]> { const conn = await db.getDb(); if (!conn) return []; return rowsOf(await conn.execute(query)); }

export const ROUND_SCHEMA: Array<[string, string]> = [
  [`CREATE TABLE IF NOT EXISTS roundAwards (
    id INT AUTO_INCREMENT PRIMARY KEY,
    seasonId INT NOT NULL,
    kind VARCHAR(32) NOT NULL,
    rankNo INT NOT NULL DEFAULT 1,
    userId INT NOT NULL,
    name VARCHAR(128) NOT NULL,
    count INT NOT NULL DEFAULT 0,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX roundAwards_s (seasonId)
  )`, "roundAwards"],
  [`CREATE TABLE IF NOT EXISTS itgeNotes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    userId INT NOT NULL,
    recordedDate DATE NOT NULL,
    content TEXT NOT NULL,
    summary VARCHAR(200) NOT NULL DEFAULT '',
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX itgeNotes_u (userId, recordedDate)
  )`, "itgeNotes"],
  ["ALTER TABLE seasons ADD COLUMN IF NOT EXISTS roundType VARCHAR(32) NOT NULL DEFAULT ''", "seasons.roundType"],
  ["ALTER TABLE sleeps ADD COLUMN IF NOT EXISTS morningPhotoUrl TEXT", "sleeps.morningPhotoUrl"],
];

export async function ensureRoundSchema() {
  const conn = await db.getDb(); if (!conn) return;
  for (const [stmt, label] of ROUND_SCHEMA) {
    try { await conn.execute(sql.raw(stmt)); console.log("[ensureSchema] ok", label); }
    catch (e: any) { console.warn("[ensureSchema] skip", label, (e?.cause?.message ?? e?.message ?? "").slice(0, 120)); }
  }
}

/* ---------- 회차 범위 ---------- */
export const APP_RESTART_DATE = "2026-11-20";
export async function activeRound() {
  const s = await db.getActiveSeason().catch(() => null);
  return s ?? null;
}
/** 쉬어가는 시즌 (2026-12-24 해이): 시즌이 끝나고 새 시즌이 시작되기 전에도 계속 인증하고, 번호는 방금 끝난 시즌에 이어서 센다. 끝난 시즌의 결과·상은 바뀌지 않는다 */
export const REST_NAME = "쉬어가는 시즌";
export async function restSince(): Promise<string | null> {
  const r = await q(sql`SELECT DATE_FORMAT(startDate,'%Y-%m-%d') s FROM seasons WHERE status='ended' AND startDate >= ${APP_RESTART_DATE} AND name NOT LIKE '테스트 시즌%' ORDER BY startDate DESC, id DESC LIMIT 1`);
  return r[0]?.s ?? null;
}
/** 번호를 셀 범위: 진행 중 시즌이 있으면 그 시작일부터, 쉬는 기간이면 방금 끝난 시즌의 시작일부터 */
export async function countRange(): Promise<{ since: string; until: string; seasonId: number | null; name: string | null; rest?: boolean }> {
  const s = await activeRound();
  const today = kstToday();
  if (s) return { since: String(s.startDate).slice(0, 10), until: today, seasonId: s.id, name: s.name };
  const rest = await restSince();
  if (rest) return { since: rest, until: today, seasonId: null, name: REST_NAME, rest: true };
  // 끝난 시즌도 없을 때: 새 앱을 다시 연 날(2026-11-20)부터 센다. (올해 상반기 예전 기록이 섞여 번호가 어긋났던 문제, 2026-11-21)
  return { since: APP_RESTART_DATE, until: today, seasonId: null, name: null };
}

/** 쉬어가는 시즌 모아 보기 (방장용): 시즌이 끝날 때마다 하나씩, 크루별로 항목마다 몇 번~몇 번, 몇 개 */
const REST_ITEMS = [["기상", "sleeps"], ["식단", "meals"], ["물", "waters"], ["운동", "exercises"], ["이게돼", "itgeNotes"]] as const;
export async function restLogs() {
  const seasons = await q(sql`SELECT id, name, status, DATE_FORMAT(startDate,'%Y-%m-%d') s, DATE_FORMAT(endDate,'%Y-%m-%d') e FROM seasons WHERE status IN ('ended','active') AND startDate >= ${APP_RESTART_DATE} AND name NOT LIKE '테스트 시즌%' ORDER BY startDate, id`);
  const names = new Map((await db.listApprovedUsers()).map(u => [Number(u.id), u.name ?? "멤버"]));
  const out = [];
  for (let i = 0; i < seasons.length; i++) {
    const s = seasons[i];
    if (s.status !== "ended") continue;
    const certEnd = certUntil({ startDate: s.s, name: s.name }, s.e);
    const p = restPeriod(certEnd, seasons[i + 1]?.s ?? null, kstToday());
    if (!p) continue;
    const crew = new Map<number, { name: string; total: number; items: Array<{ label: string; from: number; to: number; n: number }> }>();
    for (const [label, table] of REST_ITEMS) {
      const rows = await q(sql`SELECT userId, SUM(recordedDate <= ${certEnd}) b, SUM(recordedDate >= ${p.from}) n FROM ${sql.raw(table)} WHERE bragged=1 AND recordedDate BETWEEN ${s.s} AND ${p.to} GROUP BY userId`);
      for (const r of rows) {
        const id = Number(r.userId), name = names.get(id), span = numberSpan(Number(r.b ?? 0), Number(r.n ?? 0));
        if (!name || !span) continue;
        const c = crew.get(id) ?? { name, total: 0, items: [] };
        c.items.push({ label, ...span }); c.total += span.n; crew.set(id, c);
      }
    }
    out.push({ seasonId: Number(s.id), after: String(s.name), from: p.from, to: p.to, going: !seasons[i + 1], crew: Array.from(crew, ([userId, c]) => ({ userId, ...c })).sort((a, b) => b.total - a.total) });
  }
  return out.reverse();
}

/* ---------- 항목별 인증 번호 ---------- */
export type ItemCounts = { meal: number; smoothie: number; water: number; exercise: number; wake: number; itge: number; weight: number; total: number };
export async function itemCounts(userId: number, since: string, until: string): Promise<ItemCounts> {
  const one = async (query: any) => Number((await q(query))[0]?.c ?? 0);
  const weight = await one(sql`SELECT COUNT(*) c FROM weights WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until}`).catch(() => 0);
  const [meal, smoothie, water, exercise, wake, itge] = await Promise.all([
    one(sql`SELECT COUNT(*) c FROM meals WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until} AND category <> 'smoothie'`),
    one(sql`SELECT COUNT(*) c FROM meals WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until} AND category = 'smoothie'`),
    one(sql`SELECT COUNT(*) c FROM waters WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until}`),
    one(sql`SELECT COUNT(*) c FROM exercises WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until}`),
    one(sql`SELECT COUNT(*) c FROM sleeps WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until}`),
    one(sql`SELECT COUNT(*) c FROM itgeNotes WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until}`).catch(() => 0),
  ]);
  return { meal, smoothie, water, exercise, wake, itge, weight, total: meal + smoothie + water + exercise + wake };
}

/**
 * 기록 하나가 이번 회차에서 몇 번째 인증인지 (2026-11-23: 기록을 눌러 '카톡 글 다시 복사'할 때 누적 번호용)
 * 식단은 일반식·스무디를 합쳐서 센다 (자랑하기 카드와 같은 기준). 회차 시작 전 기록이면 null
 */
const SEQ_TABLE = { meal: "meals", water: "waters", exercise: "exercises", wake: "sleeps", weight: "weights" } as const;
export async function seqOf(userId: number, kind: keyof typeof SEQ_TABLE, id: number): Promise<number | null> {
  const t = sql.raw(SEQ_TABLE[kind]);
  const row = (await q(sql`SELECT DATE_FORMAT(recordedDate,'%Y-%m-%d') d FROM ${t} WHERE id=${id} AND userId=${userId}`))[0];
  if (!row) return null;
  const { since } = await countRange();
  if (String(row.d) < since) return null;
  const c = (await q(sql`SELECT COUNT(*) c FROM ${t} WHERE userId=${userId} AND bragged=1 AND recordedDate >= ${since}
    AND (recordedDate < ${row.d} OR (recordedDate = ${row.d} AND id <= ${id}))`))[0]?.c;
  return Number(c ?? 0) || null;
}

/**
 * 최종 체중 1회 (2026-12-24 해이): 어제까지의 인증에, 오늘 아침 9시 전에 잰 최종 체중만 딱 1회 더한다.
 * 오늘 한 기상·물·식단·운동은 넣지 않는다. 그날 여러 번 재도 1회
 */
export async function finalWeighers(s: { startDate: string; name: string }): Promise<Set<number>> {
  const r = settleRule(s);
  if (!r) return new Set();
  const rows = await q(sql`SELECT DISTINCT userId FROM weights WHERE recordedDate=${r.weighEnd} AND UNIX_TIMESTAMP(createdAt) < ${r.settleAt / 1000}`);
  return new Set(rows.map(v => Number(v.userId)));
}

/* ---------- 순위 (모든 멤버) ---------- */
async function rankAll(since: string, until: string, seasonId?: number, final: Set<number> = new Set()) {
  // 2026-11-22: 시즌에 참여 선택이 있으면 '슈퍼루틴' 참여자만 상 대상
  const only = seasonId ? await (await import("./seasonPlus")).routineUserIds(seasonId) : null;
  const users = (await db.listApprovedUsers()).filter(u => !only || only.has(u.id));
  const rows = await Promise.all(users.map(async u => ({ userId: u.id, name: u.name ?? "멤버", c: await itemCounts(u.id, since, until) })));
  for (const r of rows) if (final.has(r.userId)) r.c.total += 1; // 최종 체중 1회
  const byItge = rows.filter(r => r.c.itge > 0).sort((a, b) => b.c.itge - a.c.itge).slice(0, 3).map(r => ({ userId: r.userId, name: r.name, count: r.c.itge }));
  const byTotal = rows.filter(r => r.c.total > 0).sort((a, b) => b.c.total - a.c.total).slice(0, 3).map(r => ({ userId: r.userId, name: r.name, count: r.c.total }));
  return { byItge, byTotal, participants: rows.filter(r => r.c.total + r.c.itge > 0).length };
}

/* ---------- 시작 / 종료 ---------- */
const TYPE_LABEL: Record<string, string> = { detox: "3일 디톡스", mini: "미니 챌린지" };
export async function startRound(adminId: number, type: "detox" | "mini") {
  const cur = await activeRound();
  if (cur) await endRound();
  const all = await db.listSeasons();
  const n = all.reduce((m: number, s: any) => Math.max(m, s.seasonNumber ?? 0), 0) + 1;
  const today = kstToday();
  const id = await db.createSeason({ seasonNumber: n, totalDays: 365, name: `${n}회차 ${TYPE_LABEL[type]}`, startDate: today, endDate: addDays(today, 364), status: "active", createdByUserId: adminId } as any);
  await q(sql`UPDATE seasons SET roundType=${type} WHERE id=${id}`);
  return { id, seasonNumber: n };
}

export async function endRound() {
  const cur = await activeRound();
  if (!cur) return { ok: false, message: "진행 중인 챌린지가 없어요." };
  const today = kstToday();
  const since = String(cur.startDate).slice(0, 10);
  await q(sql`UPDATE seasons SET endDate=${today}, totalDays=${Math.max(1, Math.round((Date.parse(today) - Date.parse(since)) / 86400000) + 1)}, status='ended' WHERE id=${cur.id}`);
  const r = await rankAll(since, certUntil({ startDate: since, name: cur.name }, today), cur.id, await finalWeighers({ startDate: since, name: cur.name }));
  await q(sql`DELETE FROM roundAwards WHERE seasonId=${cur.id} AND kind <> 'mvp'`);
  for (const [kind, list] of [["itge", r.byItge], ["total", r.byTotal]] as const) {
    let i = 1;
    for (const w of list) { await q(sql`INSERT INTO roundAwards (seasonId, kind, rankNo, userId, name, count) VALUES (${cur.id}, ${kind}, ${i++}, ${w.userId}, ${w.name}, ${w.count})`); }
  }
  return { ok: true, seasonId: cur.id };
}

/* ---------- 시상식 / 역대 ---------- */
async function storedAwards(seasonId: number) {
  const rows = await q(sql`SELECT id, kind, rankNo, userId, name, count FROM roundAwards WHERE seasonId=${seasonId} ORDER BY kind, rankNo`);
  return {
    byItge: rows.filter(r => r.kind === "itge").map(r => ({ id: r.id, userId: r.userId, name: r.name, count: r.count, rankNo: r.rankNo })),
    byTotal: rows.filter(r => r.kind === "total").map(r => ({ id: r.id, userId: r.userId, name: r.name, count: r.count, rankNo: r.rankNo })),
    mvp: rows.filter(r => r.kind === "mvp").map(r => ({ id: r.id, userId: r.userId, name: r.name, count: r.count, rankNo: r.rankNo })),
  };
}

export async function ceremony() {
  const cur = await activeRound();
  if (cur) {
    const since = String(cur.startDate).slice(0, 10);
    const live = await rankAll(since, certUntil({ startDate: since, name: cur.name }, kstToday()), cur.id, await finalWeighers({ startDate: since, name: cur.name }));
    const planEnd = (await q(sql`SELECT DATE_FORMAT(planEnd,'%Y-%m-%d') p FROM seasons WHERE id=${cur.id}`).catch(() => []))[0]?.p ?? null;
    return { status: "live" as const, season: { id: cur.id, name: cur.name, startDate: since, endDate: planEnd as string | null }, ...live, mvp: [] as any[] };
  }
  const ended = await q(sql`SELECT id, name, DATE_FORMAT(startDate,'%Y-%m-%d') s, DATE_FORMAT(endDate,'%Y-%m-%d') e FROM seasons WHERE status='ended' ORDER BY endDate DESC, id DESC LIMIT 1`);
  if (!ended[0]) return { status: "none" as const, season: null, byItge: [], byTotal: [], mvp: [] as any[], participants: 0 };
  const a = await storedAwards(ended[0].id);
  return { status: "final" as const, season: { id: ended[0].id, name: ended[0].name, startDate: ended[0].s, endDate: certUntil({ startDate: ended[0].s, name: ended[0].name }, ended[0].e) }, ...a, participants: 0 };
}

/** 정해 둔 시각이 되면 저절로 결산 (2026-12-23 해이: 12/24 아침 9시) */
let settling = false;
export async function runDueSettle(now = Date.now()) {
  if (settling) return;
  settling = true;
  try {
    const cur = await activeRound();
    const rule = cur && settleRule({ startDate: String(cur.startDate), name: cur.name });
    if (!rule || now < rule.settleAt) return;
    await endRound();
    console.log("[season settle]", cur!.name, "결산 완료");
  } catch (e: any) { console.error("[season settle] failed", e?.message ?? e); }
  finally { settling = false; }
}
/** 9시 결산 때 최종 체중 1회가 빠진 채 저장된 '전체 인증' 횟수를 한 번만 고친다. 숫자가 결산 때 그대로일 때만 바꾸니 여러 번 켜져도 두 번 더해지지 않는다 */
export async function addFinalWeighToAwards() {
  try {
    const ended = await q(sql`SELECT id, name, DATE_FORMAT(startDate,'%Y-%m-%d') s FROM seasons WHERE status='ended' AND startDate='2026-11-24'`);
    for (const s of ended) {
      const rule = settleRule({ startDate: s.s, name: s.name }); if (!rule) continue;
      const final = await finalWeighers({ startDate: s.s, name: s.name });
      for (const a of await q(sql`SELECT id, userId, count FROM roundAwards WHERE seasonId=${s.id} AND kind='total'`)) {
        if (!final.has(Number(a.userId))) continue;
        const base = (await itemCounts(Number(a.userId), s.s, rule.certEnd)).total;
        if (Number(a.count) === base) await q(sql`UPDATE roundAwards SET count=${base + 1} WHERE id=${a.id} AND count=${base}`);
      }
    }
  } catch (e: any) { console.warn("[final weigh] skip", e?.message ?? e); }
}
export function startSettleTimer() {
  void addFinalWeighToAwards();
  void runDueSettle();
  setInterval(() => void runDueSettle(), 20_000);
}

/** 모두의 결과 (2026-12-23 해이): 상 받은 사람만이 아니라 모든 크루의 노력을 한눈에. 체중은 변화만 보내고 실제 몸무게는 보내지 않는다 */
// 2026-12-24 해이: 처음엔 방장만 보다가, "응, 열어 줘"로 크루 모두에게 공개
export const CREW_CAN_SEE_RESULTS = true;
/** 결과에 안 보이는 이름: 방을 나간 크루, 방장 (2026-12-24 해이). 계정과 기록은 지우지 않는다 */
const HIDDEN_IN_RESULTS: Record<string, string[]> = { "2026-11-24": ["김희선", "방장해이"] };
/** seasonId를 주면 이미 끝난 그 시즌의 결과 (역대 수상자의 [전체 확인]) */
export async function allResults(isAdmin: boolean, seasonId?: number) {
  const cur = seasonId ? null : await activeRound();
  if ((cur || !CREW_CAN_SEE_RESULTS) && !isAdmin) return { open: false as const, preview: false, season: null, rows: [], boards: [], fun: [] };
  const s = cur ? { id: cur.id, name: cur.name, since: String(cur.startDate).slice(0, 10), lastDay: kstToday() }
    : (await q(sql`SELECT id, name, DATE_FORMAT(startDate,'%Y-%m-%d') since, DATE_FORMAT(endDate,'%Y-%m-%d') lastDay FROM seasons WHERE status='ended' ${seasonId ? sql`AND id=${seasonId}` : sql``} ORDER BY endDate DESC, id DESC LIMIT 1`))[0];
  if (!s || s.since < "2026-11-24") return { open: false as const, preview: false, season: null, rows: [], boards: [], fun: [] };
  const rule = settleRule({ startDate: s.since, name: s.name });
  const until = certUntil({ startDate: s.since, name: s.name }, s.lastDay);
  const weighEnd = rule?.weighEnd ?? s.lastDay;
  type Day = { n: number; x: number };
  const byDay = async (table: string, sum = "0", extra = "") => {
    const r = await q(sql`SELECT userId, DATE_FORMAT(recordedDate,'%Y-%m-%d') d, COUNT(*) c, SUM(${sql.raw(sum)}) x FROM ${sql.raw(table)}
      WHERE bragged=1 AND recordedDate BETWEEN ${s.since} AND ${until} ${sql.raw(extra)} GROUP BY userId, recordedDate`);
    const m = new Map<number, Map<string, Day>>();
    for (const v of r) { const id = Number(v.userId); if (!m.has(id)) m.set(id, new Map()); m.get(id)!.set(v.d, { n: Number(v.c), x: Number(v.x ?? 0) }); }
    return m;
  };
  // 한국 시각으로 몇 시에 올렸는지 (재밌는 상에만 쓰니 실패해도 결과 화면은 그대로 뜬다)
  const hours = (table: string, from: number, to: number) => q(sql`SELECT userId, COUNT(*) c FROM ${sql.raw(table)}
      WHERE bragged=1 AND recordedDate BETWEEN ${s.since} AND ${until} AND FLOOR(MOD(UNIX_TIMESTAMP(createdAt) + 32400, 86400) / 3600) >= ${from}
      AND FLOOR(MOD(UNIX_TIMESTAMP(createdAt) + 32400, 86400) / 3600) < ${to} GROUP BY userId`).catch(() => [] as any[]);
  const [meal, smoothie, water, exercise, wake, itge, sleepRows, ws, users, dawnRows, nightRows] = await Promise.all([
    byDay("meals", "0", "AND category <> 'smoothie'"), byDay("meals", "0", "AND category = 'smoothie'"), byDay("waters", "volumeMl"), byDay("exercises", "durationMin"), byDay("sleeps"), byDay("itgeNotes"),
    q(sql`SELECT userId, COUNT(*) c, AVG(wakeHour * 60 + wakeMinute) w, AVG(durationMinutes) m FROM sleeps WHERE bragged=1 AND recordedDate BETWEEN ${s.since} AND ${until} GROUP BY userId`),
    q(sql`SELECT userId, DATE_FORMAT(recordedDate,'%Y-%m-%d') d, weightKg, UNIX_TIMESTAMP(createdAt) at FROM weights WHERE recordedDate BETWEEN ${addDays(s.since, -14)} AND ${weighEnd} ORDER BY recordedDate, id`),
    db.listApprovedUsers(),
    hours("waters", 4, 7), Promise.all([hours("meals", 22, 24), hours("waters", 22, 24), hours("exercises", 22, 24)]).then(r => r.flat()),
  ]);
  // 결산 시각(9시) 뒤에 적은 체중은 순위에서 빼고 '또 다른 1등'으로 따로 축하한다 (2026-12-24 해이)
  const wBy = new Map<number, Array<{ d: string; kg: number; late: boolean }>>();
  for (const w of ws) { const id = Number(w.userId); wBy.set(id, [...(wBy.get(id) ?? []), { d: w.d, kg: Number(w.weightKg), late: !!rule && Number(w.at) >= rule.settleAt / 1000 }]); }
  const lateWeight = new Map<number, number>();
  for (const [id, l] of Array.from(wBy)) { const v = l.some(w => w.late) ? weightChange(l, s.since) : null; if (v != null) lateWeight.set(id, v); }
  const final = await finalWeighers({ startDate: s.since, name: s.name });
  const sl = new Map(sleepRows.map(r => [Number(r.userId), r]));
  const lastWeek = addDays(until, -6);
  const stats: CrewStat[] = users.filter(u => !(HIDDEN_IN_RESULTS[s.since] ?? []).includes((u.name ?? "").trim())).map(u => {
    const days = (m: Map<number, Map<string, Day>>) => Array.from(m.get(u.id) ?? []);
    const n = (m: Map<number, Map<string, Day>>) => days(m).reduce((a, [, v]) => a + v.n, 0);
    const x = (m: Map<number, Map<string, Day>>) => days(m).reduce((a, [, v]) => a + v.x, 0);
    const perDay = new Map<string, number>();
    for (const m of [meal, smoothie, water, exercise, wake]) for (const [d, v] of days(m)) perDay.set(d, (perDay.get(d) ?? 0) + v.n);
    const kinds = new Map<string, Set<string>>();
    for (const [k, m] of [["eat", meal], ["eat", smoothie], ["water", water], ["move", exercise], ["wake", wake]] as const) for (const [d] of days(m)) kinds.set(d, (kinds.get(d) ?? new Set<string>()).add(k));
    const hit = (rows: any[]) => rows.reduce((a, r) => a + (Number(r.userId) === u.id ? Number(r.c) : 0), 0);
    const active = [...Array.from(perDay.keys()), ...days(itge).map(([d]) => d)];
    const c = { itge: n(itge), wake: n(wake), meal: n(meal), smoothie: n(smoothie), water: n(water), exercise: n(exercise) };
    const z = sl.get(u.id); const enough = Number(z?.c ?? 0) >= 5; // 평균은 5일 넘게 기록한 크루만
    return {
      userId: u.id, name: u.name ?? "멤버", ...c, total: c.wake + c.meal + c.smoothie + c.water + c.exercise + (final.has(u.id) ? 1 : 0),
      waterMl: x(water), exerciseMin: x(exercise), days: new Set(active).size, streak: longestStreak(active),
      bestDay: Math.max(0, ...Array.from(perDay.values())), sprint: Array.from(perDay).reduce((a, [d, v]) => a + (d >= lastWeek ? v : 0), 0),
      wakeAvgMin: enough ? Number(z.w) : null, sleepAvgMin: enough ? Math.round(Number(z.m)) : null,
      weight: weightChange((wBy.get(u.id) ?? []).filter(w => !w.late), s.since),
      dawn: hit(dawnRows), night: hit(nightRows), ...dayStats(perDay, kinds, active, s.since, until),
    };
  }).filter(r => r.total + r.itge > 0).sort((a, b) => b.total - a.total || b.itge - a.itge || a.name.localeCompare(b.name));
  const { boards, fun, best } = buildRanks(stats);
  const wi = boards.findIndex(b => b.key === "weight");
  const lead = Math.min(0, ...stats.map(x => x.weight ?? 0));
  const late = stats.filter(x => (lateWeight.get(x.userId) ?? 0) < lead);
  if (late.length) {
    const v = Math.min(...late.map(x => lateWeight.get(x.userId)!)), kg = `−${Math.abs(v).toFixed(1)}kg`;
    const top = late.filter(x => lateWeight.get(x.userId) === v).map(x => ({ userId: x.userId, name: x.name, rank: 1, text: kg }));
    boards.splice(wi < 0 ? boards.length : wi + 1, 0, { key: "lateWeight", icon: "🌟", title: "또 다른 체중 변화 1등", line: `9시 이후에 지각 인증하셨지만, ${kg}으로 엄청난 성과를 내셨어요. 정말 축하드려요!`, top });
    for (const t of top) best[t.userId] = ["🌟 또 다른 체중 변화 1등", ...(best[t.userId] ?? [])];
  }
  const rows = stats.map(r => ({ userId: r.userId, name: r.name, wake: r.wake, meal: r.meal, smoothie: r.smoothie, water: r.water, exercise: r.exercise, itge: r.itge, total: r.total, finalWeigh: final.has(r.userId), weight: lateWeight.get(r.userId) ?? r.weight, best: best[r.userId] ?? [] }));
  return { open: true as const, preview: !!cur || !CREW_CAN_SEE_RESULTS, season: { id: Number(s.id), name: String(s.name) }, rows, boards, fun };
}

export async function history() {
  const seasons = await q(sql`SELECT id, name, DATE_FORMAT(startDate,'%Y-%m-%d') s, DATE_FORMAT(endDate,'%Y-%m-%d') e FROM seasons WHERE status='ended' ORDER BY endDate DESC, id DESC`);
  return Promise.all(seasons.map(async s => ({ id: s.id, name: s.name, startDate: s.s, endDate: certUntil({ startDate: s.s, name: s.name }, s.e), ...(await storedAwards(s.id)) })));
}

export async function updateAward(id: number, patch: { name?: string; count?: number }) {
  if (patch.name != null) await q(sql`UPDATE roundAwards SET name=${patch.name} WHERE id=${id}`);
  if (patch.count != null) await q(sql`UPDATE roundAwards SET count=${patch.count} WHERE id=${id}`);
}
export async function renameRound(seasonId: number, name: string) { await q(sql`UPDATE seasons SET name=${name} WHERE id=${seasonId}`); }

/* ---------- 이게돼 ---------- */
/** 이게돼 한 줄평 (2026-11-21 고침): 글쓴이가 겪은 변화·작은 성공만 한 줄로. 공지·광고·안내 문장(예: "DM 부탁드리며")은 절대 쓰지 않음 */
async function itgeSummary(content: string): Promise<string> {
  let summary = content.replace(/\s+/g, " ").slice(0, 28);
  try {
    const r: any = await invokeLLM({ messages: [
      { role: "system", content: [
        "다이어트·건강 챌린지 크루가 쓴 '이게돼'(나의 변화·작은 성공 후기) 글을 한 줄평으로 만듭니다.",
        "글쓴이 몸·마음·습관에 생긴 변화나 성공만 25자 안팎 한국어 한 줄로 씁니다. 예: '스무디 3일 만에 아침 붓기가 쏙'.",
        "공지·광고·이벤트·안내·부탁·링크·해시태그 문장은 무시하고 절대 그대로 옮기지 않습니다.",
        "변화나 성공 내용이 없으면 '오늘의 작은 성공을 기록했어요'라고 씁니다. 따옴표·이모지 없이 한 줄만.",
      ].join("\n") },
      { role: "user", content },
    ] } as any);
    const c = r?.choices?.[0]?.message?.content;
    if (typeof c === "string" && c.trim()) summary = c.trim().replace(/^["'“”]|["'“”]$/g, "").split("\n")[0].slice(0, 60);
  } catch (e) { console.warn("[itge] summary failed", e); }
  return summary;
}
/** 예전 방식으로 만든 한 줄평을 한 번만 새로 만든다 */
export async function refreshOldItgeSummaries() {
  try {
    await q(sql`ALTER TABLE itgeNotes ADD COLUMN IF NOT EXISTS summaryV INT NOT NULL DEFAULT 0`);
    const rows = await q(sql`SELECT id, content FROM itgeNotes WHERE summaryV = 0 LIMIT 200`);
    for (const r of rows) {
      const s = await itgeSummary(String(r.content));
      await q(sql`UPDATE itgeNotes SET summary=${s}, summaryV=1 WHERE id=${r.id}`);
    }
    if (rows.length) console.log("[itge] refreshed summaries", rows.length);
  } catch (e: any) { console.warn("[itge] refresh skip", e?.message); }
}
export async function createItge(userId: number, date: string, content: string) {
  const summary = await itgeSummary(content);
  await q(sql`INSERT INTO itgeNotes (userId, recordedDate, content, summary) VALUES (${userId}, ${date}, ${content}, ${summary})`);
  await q(sql`UPDATE itgeNotes SET summaryV=1 WHERE userId=${userId} AND summaryV=0 AND content=${content}`).catch(() => {});
  const range = await countRange();
  const c = await itemCounts(userId, range.since, range.until);
  return { summary, count: c.itge + 1 }; // 방금 쓴 글은 아직 자랑 전 → 자랑하면 이 번호
}

export async function listItge(userId: number) {
  return q(sql`SELECT id, userId, DATE_FORMAT(recordedDate,'%Y-%m-%d') recordedDate, content, summary, DATE_FORMAT(CONVERT_TZ(createdAt,'+00:00','+09:00'),'%Y-%m-%d %H:%i') createdAt FROM itgeNotes WHERE userId=${userId} ORDER BY createdAt DESC`);
}

export async function itgeCrew() {
  const users = await db.listApprovedUsers();
  const counts = await q(sql`SELECT userId, COUNT(*) c FROM itgeNotes WHERE bragged=1 GROUP BY userId`);
  const m = new Map(counts.map(r => [Number(r.userId), Number(r.c)]));
  return users.map(u => ({ userId: u.id, name: u.name ?? "멤버", count: m.get(u.id) ?? 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/* ---------- 1년 미션 클리어: 날짜별 기상·식단 여부 ---------- */
export async function dayFlags(userId: number, since: string, until: string) {
  const wake = await q(sql`SELECT DISTINCT DATE_FORMAT(recordedDate,'%Y-%m-%d') d FROM sleeps WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until}`);
  const meal = await q(sql`SELECT DISTINCT DATE_FORMAT(recordedDate,'%Y-%m-%d') d FROM meals WHERE userId=${userId} AND bragged=1 AND recordedDate BETWEEN ${since} AND ${until}`);
  return { wake: wake.map(r => r.d as string), meal: meal.map(r => r.d as string) };
}

/* ---------- 활동명 중복 검사 ---------- */
const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
export async function checkNickname(name: string, selfId?: number) {
  const n = norm(name);
  if (n.length < 2) return { ok: false, reason: "두 글자 이상 써 주세요.", similar: [] as string[] };
  const users = await db.listApprovedUsersWithHidden();
  const taken = users.filter(u => u.id !== selfId && u.name)
    .filter(u => { const o = norm(u.name as string); return o === n || o.includes(n) || n.includes(o); });
  const similar = taken.filter(u => !db.isHiddenCrew(u.id)).map(u => u.name as string); // 숨긴 계정 이름은 알려 주지 않는다
  return { ok: taken.length === 0, reason: taken.length ? "이미 쓰는 이름이거나 너무 비슷해요." : "", similar };
}


/* ---------- 자랑(공개)하면 그때 정식 인증 (2026-11-25 해이) ---------- */
const BRAG_TABLE = { meal: "meals", water: "waters", exercise: "exercises", wake: "sleeps", weight: "weights", itge: "itgeNotes" } as const;
export type BragKind = keyof typeof BRAG_TABLE;
/** 그 날짜·그 항목에서, 자랑 창이 열린 시각 앞뒤(fromMs~toMs)에 저장된 '자랑 전' 기록을 '자랑함'으로. 수면·체중은 하루 1건이라 날짜만 본다 */
export async function markBragged(userId: number, kind: BragKind, date: string, n = 1) {
  // 2026-11-28 해이: '자랑 전' 인증은 그날 밤 12시(한국 시간)까지만 자랑할 수 있다. 날짜가 지나면 자랑해도 누적에 안 들어간다
  if (date !== kstToday()) return { ok: false, expired: true };
  // 2026-11-28 해이 규칙: 자랑하기를 누른 그 인증만 누적에 들어간다. 저장만 하고 자랑 안 한 건 절대 안 들어간다.
  // 예전엔 휴대폰 시계로 '방금 저장한 기록'을 찾았는데, 폰 시계가 조금만 틀려도 못 찾아 누적에서 빠졌다
  // → 폰 시각은 쓰지 않고, 그 날짜·그 항목의 '자랑 전' 기록 중 가장 최근에 저장된 n개(이번에 자랑한 것)만 '자랑함'으로
  const t = sql.raw(BRAG_TABLE[kind]);
  const cnt = Math.max(1, Math.min(10, Math.floor(n) || 1));
  if (kind === "wake" || kind === "weight") {
    await q(sql`UPDATE ${t} SET bragged=1 WHERE userId=${userId} AND recordedDate=${date}`); // 하루 1건
  } else {
    await q(sql`UPDATE ${t} SET bragged=1 WHERE userId=${userId} AND recordedDate=${date} AND bragged=0 ORDER BY id DESC LIMIT ${sql.raw(String(cnt))}`); // cnt는 1~10 정수(위에서 걸러 냄)
  }
  // 기상 인증 때 같이 저장된 아침 물 한 잔도 함께 인정 (기상 기록을 저장한 시각 앞뒤 10분 안에 서버에 들어온 물만)
  if (kind === "wake") {
    await q(sql`UPDATE waters w JOIN sleeps s ON s.userId=w.userId AND s.recordedDate=w.recordedDate
      SET w.bragged=1
      WHERE w.userId=${userId} AND w.recordedDate=${date} AND w.bragged=0
        AND w.createdAt BETWEEN s.updatedAt - INTERVAL 10 MINUTE AND s.updatedAt + INTERVAL 10 MINUTE`);
  }
  return { ok: true, expired: false };
}

/** 그 날짜에 '자랑함'인 기록 id (메달 색: 자랑한 건 색, 안 한 건 회색 — 2026-11-28 해이) */
export async function braggedOn(userId: number, date: string) {
  const out: Record<BragKind, number[]> = { meal: [], water: [], exercise: [], wake: [], weight: [], itge: [] };
  for (const k of Object.keys(BRAG_TABLE) as BragKind[]) out[k] = Array.from(await braggedIds(userId, k, date));
  return out;
}

/** 방장용 확인 (2026-11-28): 한 사람의 날짜별 '저장한 기록 / 자랑함' 개수 */
export async function bragAudit(userId: number, since: string) {
  const out: Record<string, Record<string, string>> = {};
  for (const [label, table] of Object.entries(BRAG_TABLE)) {
    const rows = await q(sql`SELECT DATE_FORMAT(recordedDate,'%Y-%m-%d') d, COUNT(*) total, SUM(bragged) b FROM ${sql.raw(table)}
      WHERE userId=${userId} AND recordedDate >= ${since} GROUP BY recordedDate ORDER BY recordedDate`).catch(() => [] as any[]);
    for (const r of rows) { (out[r.d] ??= {})[label] = `${Number(r.b ?? 0)}/${Number(r.total)}`; }
  }
  return out;
}
/** 그 날 '자랑함'인 기록 id */
export async function braggedIds(userId: number, kind: BragKind, date: string): Promise<Set<number>> {
  const t = sql.raw(BRAG_TABLE[kind]);
  const rows = await q(sql`SELECT id FROM ${t} WHERE userId=${userId} AND recordedDate=${date} AND bragged=1`).catch(() => [] as any[]);
  return new Set(rows.map((r: any) => Number(r.id)));
}
