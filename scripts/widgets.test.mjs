// node --test scripts/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { daysSince, DEVICES, drawDevices, drawProjects, drawSpeedup, shares, SPEEDUP } from "./widgets.mjs";

test("the first day on the job counts", () => {
  assert.equal(daysSince("2026-12-31", "2026-12-31"), 1);
  assert.equal(daysSince("2026-12-31", "2027-01-01"), 2);
  assert.match(drawDevices([{ ...DEVICES[0], hired: "2027-01-01" }], "2027-01-01", false, ""), /on the job for 1 day</);
});

test("the years stay readable as time goes on", () => {
  for (const today of ["2027-01-01", "2035-06-01", "2060-06-01"]) {
    const years = drawDevices(DEVICES, today, true, "").match(/>\d{4}</g);
    assert.ok(years.length >= 2 && years.length <= 6, `${today}: ${years.length}`);
  }
});

test("languages add up to the whole", () => {
  const result = shares({ A: 50, B: 20, C: 10, D: 10, E: 6, F: 4 });
  assert.deepEqual(result.map((l) => l.name), ["A", "B", "C", "D", "Other"]);
  assert.equal(Math.round(result.reduce((sum, l) => sum + l.share, 0) * 100), 100);
});

test("a language has one color in both charts", () => {
  const color = (bytes) => shares(bytes).find((l) => l.name === "Python").color;
  assert.equal(color({ Python: 9, Lua: 1 }), color({ TypeScript: 9, Python: 1 }));
});

test("pictures are complete and names are escaped", () => {
  for (const narrow of [false, true]) {
    const svgs = [drawDevices(DEVICES, "2027-01-01", narrow, ""), drawSpeedup(SPEEDUP, narrow, ""), drawProjects(shares({ "A & B": 1 }), shares({ C: 1 }), narrow, "")];
    for (const svg of svgs) {
      assert.match(svg, /^<svg [\s\S]+<\/svg>\n$/);
      assert.doesNotMatch(svg, /NaN|undefined|A & B/);
    }
  }
});
