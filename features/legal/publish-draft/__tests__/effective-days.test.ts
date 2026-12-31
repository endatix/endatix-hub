import { describe, expect, it } from "vitest";
import { dayStart, effectiveDays } from "../effective-days";

const now = new Date(2027, 0, 10, 15, 30);

describe("the days a version can take effect", () => {
  it("starts tomorrow, so the chosen day's midnight is still ahead", () => {
    // Act
    const days = effectiveDays({ now, needsNotice: false });

    // Assert
    expect(days).toEqual({ min: "2027-01-11", max: "2028-01-10" });
  });

  it("gives a material change to published Terms 30 full days", () => {
    // Act
    const { min } = effectiveDays({ now, needsNotice: true });

    // Assert
    expect(min).toBe("2027-02-10");
  });

  it("starts after a scheduled version takes effect", () => {
    // Act
    const { min } = effectiveDays({
      now,
      needsNotice: false,
      currentEffectiveAt: new Date(2027, 2, 1).toISOString(),
    });

    // Assert
    expect(min).toBe("2027-03-01");
  });

  it("means the start of the chosen day where the admin is", () => {
    // Act & Assert
    expect(dayStart("2027-02-10")).toEqual(new Date(2027, 1, 10));
  });
});
