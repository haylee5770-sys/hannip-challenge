import { describe, expect, it } from "vitest";
import { numberSpan, restPeriod } from "./restLog";
describe("쉬어가는 시즌 모으기", () => {
  it("새 시즌 전에는 오늘까지", () => expect(restPeriod("2026-12-23", null, "2026-12-28")).toEqual({ from: "2026-12-24", to: "2026-12-28" }));
  it("새 시즌이 시작되면 그 전날에서 멈춘다", () => expect(restPeriod("2026-12-23", "2027-01-12", "2027-02-01")).toEqual({ from: "2026-12-24", to: "2027-01-11" }));
  it("쉬는 날이 없으면 없음", () => expect(restPeriod("2026-12-23", "2026-12-24", "2027-01-01")).toBeNull());
  it("번호는 시즌 숫자에 이어진다", () => {
    expect(numberSpan(30, 5)).toEqual({ from: 31, to: 35, n: 5 });
    expect(numberSpan(0, 2)).toEqual({ from: 1, to: 2, n: 2 });
    expect(numberSpan(30, 0)).toBeNull();
  });
});
