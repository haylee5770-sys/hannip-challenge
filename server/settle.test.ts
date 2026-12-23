import { describe, expect, it } from "vitest";
import { certUntil, settleRule, weightChange } from "./settle";
const s = { startDate: "2026-11-24", name: "2026 파이널 시즌" };
describe("마지막 정산", () => {
  it("인증은 23일까지만 센다", () => {
    expect(certUntil(s, "2026-12-24")).toBe("2026-12-23");
    expect(certUntil(s, "2026-12-10")).toBe("2026-12-10");
    expect(certUntil({ startDate: "2027-01-12", name: "슈퍼루틴 2027 시즌 1" }, "2027-02-19")).toBe("2027-02-19");
  });
  it("결산은 24일 아침 9시(한국)", () => expect(new Date(settleRule(s)!.settleAt).toISOString()).toBe("2026-12-24T00:00:00.000Z"));
  it("체중 변화", () => {
    expect(weightChange([{ d: "2026-11-22", kg: 60 }, { d: "2026-11-24", kg: 59.5 }, { d: "2026-12-24", kg: 58.2 }], "2026-11-24")).toBe(-1.3);
    expect(weightChange([{ d: "2026-11-25", kg: 60 }, { d: "2026-12-24", kg: 60.5 }], "2026-11-24")).toBe(0.5);
    expect(weightChange([{ d: "2026-11-24", kg: 60 }], "2026-11-24")).toBeNull();
    expect(weightChange([{ d: "2026-11-20", kg: 61 }, { d: "2026-11-24", kg: 60 }], "2026-11-24")).toBeNull();
  });
});
