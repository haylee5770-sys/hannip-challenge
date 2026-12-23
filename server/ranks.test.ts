import { describe, expect, it } from "vitest";
import { buildRanks, dayStats, longestStreak, type CrewStat } from "./ranks";
const s = (userId: number, name: string, o: Partial<CrewStat>): CrewStat => ({ userId, name, itge: 0, wake: 0, meal: 0, smoothie: 0, water: 0, exercise: 0, total: 0, waterMl: 0, exerciseMin: 0, days: 0, streak: 0, bestDay: 0, sprint: 0, wakeAvgMin: null, sleepAvgMin: null, weight: null, comeback: 0, dawn: 0, night: 0, growth: 0, weekend: 0, monday: 0, allround: 0, threeDays: 0, firstLast: false, ...o });
describe("부문별 순위", () => {
  const { boards, best } = buildRanks([
    s(1, "가", { itge: 7, water: 10, wakeAvgMin: 400, weight: -1.2 }), s(2, "나", { itge: 1, water: 20, wakeAvgMin: 330, weight: 0.4 }),
    s(3, "다", { itge: 1, water: 5, weight: -2 }), s(4, "라", { itge: 1, water: 3 }),
  ]);
  const b = (k: string) => boards.find(x => x.key === k)!.top.map(t => `${t.rank}${t.name}`).join(" ");
  it("같은 기록은 같은 등수", () => expect(b("itge")).toBe("1가 2나 2다 2라"));
  it("많은 순, 이른 순, 줄어든 순", () => { expect(b("water")).toBe("1나 2가 3다"); expect(b("early")).toBe("1나 2가"); expect(b("weight")).toBe("1다 2가"); });
  it("기록이 없는 부문은 안 나온다", () => expect(boards.some(x => x.key === "meal")).toBe(false));
  it("1등이 있으면 1등만, 없으면 가장 높은 것 하나", () => { expect(best[3]).toEqual(["🌿 체중 변화 1등"]); expect(best[4]).toEqual(["💜 이게돼 2등"]); });
  it("재밌는 상: 1등 없는 분에게 조용한 꾸준함상, 마지막은 모두", () => {
    const r = buildRanks([s(1, "가", { itge: 3, days: 9, dawn: 4 }), s(2, "나", { itge: 1, days: 8 }), s(3, "다", { days: 5 })]);
    expect(r.fun.map(f => f.key)).toEqual(["dawn", "quiet", "together"]);
    expect(r.fun[1].top.map(t => t.name)).toEqual(["나"]); expect(r.fun[2].top).toHaveLength(3); expect(r.best[2]).toEqual(["🌙 조용한 꾸준함상"]);
  });
  it("날짜로 세는 상", () => {
    const ds = ["2026-11-24", "2026-11-25", "2026-11-26", "2026-12-05", "2026-12-07", "2026-12-23"];
    const r = dayStats(new Map(ds.map(d => [d, d === "2026-12-23" ? 9 : 2])), new Map([["2026-12-07", new Set(["eat", "water", "move", "wake"])]]), ds, "2026-11-24", "2026-12-23");
    expect(r).toEqual({ comeback: 1, threeDays: 1, weekend: 2, monday: 2, growth: 3, allround: 1, firstLast: true });
  });
  it("연속 기록", () => expect(longestStreak(["2026-11-30", "2026-12-01", "2026-12-01", "2026-12-02", "2026-12-05"])).toBe(3));
});
