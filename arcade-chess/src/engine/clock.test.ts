import { describe, expect, it } from "vitest";
import { formatTime } from "./clock";

describe("the time shown on a clock", () => {
  it("counts a started second while there are minutes left", () => {
    expect(formatTime(300_000)).toBe("5:00");
    expect(formatTime(299_400)).toBe("5:00");
  });

  it("never shows more than is left once tenths are on", () => {
    expect(formatTime(19_900)).toBe("0:19.9");
    expect(formatTime(5_200)).toBe("0:05.2");
    expect(formatTime(0)).toBe("0:00");
  });
});
