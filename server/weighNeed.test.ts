import { describe, expect, it } from "vitest";
import { weighNeed } from "./seasonPlus";

const s = { startDate: "2027-01-23", planEnd: "2027-02-21" };
describe("몸무게 빨간 띠", () => {
  it("시작 띠는 일주일만", () => {
    expect(weighNeed(s, "2027-01-23", null)).toBe("start");
    expect(weighNeed(s, "2027-01-29", null)).toBe("start");
    expect(weighNeed(s, "2027-01-30", null)).toBeNull();
    expect(weighNeed(s, "2027-01-24", "2027-01-23")).toBeNull();
    expect(weighNeed(s, "2027-01-24", "2027-01-19")).toBe("start"); // 시즌 전 기록은 안 침
  });
  it("끝 띠는 마지막 3일, 마지막 일주일 안에 쟀으면 안 뜸", () => {
    expect(weighNeed(s, "2027-02-18", "2027-01-23")).toBeNull();
    expect(weighNeed(s, "2027-02-19", "2027-01-23")).toBe("end");
    expect(weighNeed(s, "2027-02-21", null)).toBe("end");
    expect(weighNeed(s, "2027-02-21", "2027-02-14")).toBe("end");
    expect(weighNeed(s, "2027-02-21", "2027-02-15")).toBeNull();
    expect(weighNeed(s, "2027-02-21", "2027-02-21")).toBeNull();
    expect(weighNeed(s, "2027-02-22", null)).toBeNull();
  });
  it("2026 파이널 시즌은 모두에게 안 뜸", () => {
    const f = { startDate: "2026-11-24", planEnd: "2026-12-23" };
    expect(weighNeed(f, "2026-12-23", null)).toBeNull();
    expect(weighNeed(f, "2026-11-24", null)).toBeNull();
  });
});
