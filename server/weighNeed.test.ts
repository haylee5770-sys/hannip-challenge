import { describe, expect, it } from "vitest";
import { weighNeed } from "./seasonPlus";

const s = { startDate: "2026-11-24", planEnd: "2026-12-23" };
describe("몸무게 빨간 띠", () => {
  it("시작 띠는 일주일만", () => {
    expect(weighNeed(s, "2026-11-24", null)).toBe("start");
    expect(weighNeed(s, "2026-11-30", null)).toBe("start");
    expect(weighNeed(s, "2026-12-01", null)).toBeNull();
    expect(weighNeed(s, "2026-11-25", "2026-11-24")).toBeNull();
    expect(weighNeed(s, "2026-11-25", "2026-11-20")).toBe("start"); // 시즌 전 기록은 안 침
  });
  it("끝 띠는 마지막 3일, 마지막 일주일 안에 쟀으면 안 뜸", () => {
    expect(weighNeed(s, "2026-12-20", "2026-11-24")).toBeNull();
    expect(weighNeed(s, "2026-12-21", "2026-11-24")).toBe("end");
    expect(weighNeed(s, "2026-12-23", null)).toBe("end");
    expect(weighNeed(s, "2026-12-23", "2026-12-16")).toBe("end");
    expect(weighNeed(s, "2026-12-23", "2026-12-17")).toBeNull();
    expect(weighNeed(s, "2026-12-23", "2026-12-23")).toBeNull();
    expect(weighNeed(s, "2026-12-24", null)).toBeNull();
  });
});
