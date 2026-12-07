import { describe, expect, it } from "vitest";
import { addWeeks, challengeSimilarity, contentHash, isoWeekKey, weekStart } from "@dockerlab/curriculum";

describe("ISO weeks", () => {
  it.each([
    ["2026-12-05T12:00:00Z", "2026-W49"],
    ["2027-01-01T00:00:00Z", "2026-W53"],
    ["2024-12-30T00:00:00Z", "2025-W01"],
    ["2021-01-03T23:00:00Z", "2020-W53"],
  ])("%s → %s", (d, key) => expect(isoWeekKey(new Date(d))).toBe(key));
  it("weekStart is the Monday", () => expect(weekStart(new Date("2026-12-05T12:00:00Z")).toISOString()).toBe("2026-11-30T00:00:00.000Z"));
  it("addWeeks moves by 7 days", () => expect(isoWeekKey(addWeeks(new Date("2026-12-05T00:00:00Z"), 1))).toBe("2026-W50"));
});

describe("duplicate detection", () => {
  const a = { title: "Container restarts forever", promptMd: "A service shows Restarting over and over. Walk through how you investigate and what the restart policy hides." };
  it("identical content has similarity 1 and equal hashes", () => {
    expect(challengeSimilarity(a, { ...a })).toBe(1);
    expect(contentHash(a.title, a.promptMd)).toBe(contentHash(a.title.toUpperCase(), `${a.promptMd}  `));
  });
  it("light rewording is still similar", () => {
    expect(challengeSimilarity(a, { title: "Container restarts forever!", promptMd: "A service shows Restarting over and over again. Walk through how you investigate it and what the restart policy hides." })).toBeGreaterThan(0.55);
  });
  it("different topics are dissimilar", () => {
    expect(challengeSimilarity(a, { title: "Overlay networks", promptMd: "Explain VXLAN encapsulation and the swarm routing mesh." })).toBeLessThan(0.1);
  });
});
