import { describe, expect, it } from "vitest";

import { STREAK_COUNT, WindStreaks } from "@/components/simulator/windStreaks";
import type { Vec3 } from "@/sim/types";

const CAMERA: Vec3 = { x: 1.75, y: -2, z: 1.9 };
const STILL: Vec3 = { x: 0, y: 0, z: 0 };
const VERTICES = 28; // Two for each of the 14 points of a streak.

/** The same "random" numbers on every run. */
function sequence() {
  let seed = 1;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function blow(wind: Vec3, seconds = 1, turbulent = false, streaks = new WindStreaks(sequence())) {
  for (let i = 0; i < seconds * 60; i += 1) streaks.update(1 / 60, wind, turbulent, CAMERA);
  return streaks;
}

/** The middle of a streak's ribbon at one end, and how opaque it is there. */
function point(streaks: WindStreaks, streak: number, at: "head" | "tail") {
  const vertex = streak * VERTICES + (at === "head" ? 0 : VERTICES - 2);
  const middle = (axis: number) =>
    (streaks.positions[vertex * 3 + axis]! + streaks.positions[(vertex + 1) * 3 + axis]!) / 2;
  return { x: middle(0), y: middle(1), z: middle(2), alpha: streaks.colors[vertex * 4 + 3]! };
}

const all = Array.from({ length: STREAK_COUNT }, (_, index) => index);
const visible = (streaks: WindStreaks) =>
  all.filter((index) => point(streaks, index, "head").alpha > 0.02);

function meanFlight(streaks: WindStreaks): Vec3 {
  const sum = { x: 0, y: 0, z: 0 };
  const seen = visible(streaks);
  for (const index of seen) {
    const head = point(streaks, index, "head");
    const tail = point(streaks, index, "tail");
    sum.x += (head.x - tail.x) / seen.length;
    sum.y += (head.y - tail.y) / seen.length;
    sum.z += (head.z - tail.z) / seen.length;
  }
  return sum;
}

describe("the wind streaks", () => {
  it("are not drawn in still air", () => {
    const streaks = blow(STILL);
    expect(streaks.visible).toBe(false);
    expect(visible(streaks)).toHaveLength(0);
  });

  it.each([
    ["east", { x: 1.6, y: 0, z: 0 }],
    ["north", { x: 0, y: 1.6, z: 0 }],
    ["south-west", { x: -1, y: -1, z: 0 }],
  ])("fly the way the wind blows: %s", (_, wind) => {
    const flight = meanFlight(blow(wind));
    const cosine =
      (flight.x * wind.x + flight.y * wind.y) /
      (Math.hypot(flight.x, flight.y, flight.z) * Math.hypot(wind.x, wind.y));
    expect(cosine).toBeGreaterThan(0.97);
  });

  it("are more and longer in stronger wind", () => {
    const light = blow({ x: 0.3, y: 0, z: 0 });
    const strong = blow({ x: 1.8, y: 0, z: 0 });
    expect(visible(strong).length).toBeGreaterThan(visible(light).length * 1.3);
    expect(meanFlight(strong).x).toBeGreaterThan(meanFlight(light).x * 1.8);
  });

  it("weave in turbulence", () => {
    const wind = { x: 1, y: 0, z: 0 };
    const spread = (streaks: WindStreaks) =>
      Math.max(
        ...visible(streaks).map((index) =>
          Math.abs(point(streaks, index, "head").y - point(streaks, index, "tail").y),
        ),
      );
    expect(spread(blow(wind, 1, true))).toBeGreaterThan(spread(blow(wind)) * 3);
  });

  it("fade away once the wind stops", () => {
    const streaks = blow({ x: 1.6, y: 0, z: 0 });
    expect(streaks.visible).toBe(true);
    blow(STILL, 1.5, false, streaks);
    expect(streaks.visible).toBe(false);
  });

  it("stay around the vehicle and above the ground, however long the wind blows", () => {
    const streaks = blow({ x: 2, y: -1, z: -0.6 }, 20);
    for (const index of all) {
      const head = point(streaks, index, "head");
      expect(Math.hypot(head.x, head.y)).toBeLessThan(8);
      expect(head.z).toBeGreaterThan(0);
    }
    expect(streaks.positions.every(Number.isFinite)).toBe(true);
    expect(streaks.colors.every(Number.isFinite)).toBe(true);
  });
});
