import type { PaperCase, Vec3 } from "./types";

/**
 * Timed cases from article §4.2.
 * Otálora et al., Jornadas de Automática, No. 47, 2026.
 * DOI: 10.17979/ja-cea.2026.47.13880
 *
 * Case 1: wind on [3, 30] s, no fault; estimates stay at zero.
 * Case 2: motor 1 fails completely at t = 3 s, with no wind.
 * Case 3: motor 1 fails at t = 3 s, then wind on [15, 30) s; the latch holds.
 * Case 4: wind from t = 3 s, motor 1 fails at t = 15 s; isolation waits
 * until the wind ends at t = 30 s.
 */
export interface PaperScenario {
  title: string;
  /** Wind interval in seconds, matching the §4.2 case text. */
  wind: readonly [start: number, end: number] | null;
  /** Time motor 1 stops, in seconds. Null when the case has no fault. */
  failure: number | null;
  /** What the paper reports. */
  expected: string;
}

/** The four simulated cases in §4.2, with the article's event times. */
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
 * §4.2 gives no strength or direction for its wind. This torque lies halfway
 * between two rotor signatures of eq. (12), and is strong enough to hide a
 * failure of M1, as the article reports for Case 4.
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
