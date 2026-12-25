import type { PaperCase, Vec3 } from "./types";

export interface PaperScenario {
  title: string;
  /** When the wind blows, in seconds. */
  wind: readonly [start: number, end: number] | null;
  /** When M1 stops, in seconds. */
  failure: number | null;
  /** What the paper reports. */
  expected: string;
}

/** The four simulated cases in section 4 of the paper, with its times. */
export const PAPER_SCENARIOS: Record<PaperCase, PaperScenario> = {
  1: {
    title: "Wind, no failure",
    wind: [3, 30],
    failure: null,
    expected: "No rotor is blamed.",
  },
  2: {
    title: "Failure, no wind",
    wind: null,
    failure: 3,
    expected: "M1 is isolated and the vehicle levels out.",
  },
  3: {
    title: "Failure, then wind",
    wind: [15, 30],
    failure: 3,
    expected: "The latch holds M1 through the wind.",
  },
  4: {
    title: "Wind, then failure",
    wind: [3, 30],
    failure: 15,
    expected: "The wind hides the failure. M1 is isolated only once the wind stops.",
  },
};

export const PAPER_CASES: readonly PaperCase[] = [1, 2, 3, 4];

/**
 * The paper gives no strength or direction for its wind. This torque lies halfway between two
 * rotor directions, and is strong enough to hide a failure of M1, as the paper reports for case 4.
 */
export const PAPER_WIND_TORQUE: Vec3 = { x: 0.3, y: 0.52, z: 0 };
export const PAPER_WIND_FORCE: Vec3 = { x: 0, y: -1, z: 0 };
/** Seconds the wind takes to build up, and to die down. */
export const PAPER_WIND_RAMP = 1;

/** How hard the wind of a scenario blows at a time, from 0 to 1. */
export function paperWindLevel({ wind }: PaperScenario, time: number): number {
  if (!wind) return 0;
  const [start, end] = wind;
  const rising = (time - start) / PAPER_WIND_RAMP;
  const falling = 1 - (time - end) / PAPER_WIND_RAMP;
  return Math.min(1, Math.max(0, Math.min(rising, falling)));
}
