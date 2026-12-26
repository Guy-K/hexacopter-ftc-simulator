import { expect, it } from "vitest";

import { DT } from "@/sim/constants";
import {
  PAPER_CASES,
  PAPER_SCENARIOS,
  PAPER_WIND_FORCE,
  PAPER_WIND_RAMP,
  PAPER_WIND_TORQUE,
  paperWindLevel,
} from "@/sim/paperScenarios";
import { HexacopterSim } from "@/sim/simulator";
import type { PaperCase, Telemetry } from "@/sim/types";

/** Flies a §4.2 case for the 45 s that the paper plots. */
function fly(paperCase: PaperCase): Telemetry[] {
  const sim = new HexacopterSim();
  sim.setFtcEnabled(false);
  sim.startPaperCase(paperCase);
  return Array.from({ length: 45 / DT }, () => {
    sim.step();
    return sim.getTelemetry();
  });
}

const at = (flight: Telemetry[], time: number) => flight[Math.round(time / DT) - 1]!;
const isolatedAt = (flight: Telemetry[]) => flight.find((t) => t.isolatedRotor !== null)?.time;
const degrees = (radians: number) => Math.abs((radians * 180) / Math.PI);

function expectLevel(t: Telemetry) {
  expect(degrees(t.roll)).toBeLessThan(1);
  expect(degrees(t.pitch)).toBeLessThan(1);
  expect(t.altitude).toBeCloseTo(1.15, 1);
}

it("uses the paper's times", () => {
  const times = Object.values(PAPER_SCENARIOS).map(({ wind, failure }) => ({ wind, failure }));

  expect(times).toEqual([
    { wind: [3, 30], failure: null },
    { wind: null, failure: 3 },
    { wind: [15, 30], failure: 3 },
    { wind: [3, 30], failure: 15 },
  ]);
  expect(Math.hypot(PAPER_WIND_TORQUE.x, PAPER_WIND_TORQUE.y)).toBeCloseTo(0.6, 2);
  expect(PAPER_CASES).toEqual([1, 2, 3, 4]);
  expect(PAPER_WIND_RAMP).toBe(1);
  expect(PAPER_WIND_FORCE).toEqual({ x: 0, y: -1, z: 0 });
  expect(
    Object.values(PAPER_SCENARIOS).map(({ title, expected }) => ({ title, expected })),
  ).toEqual([
    { title: "Wind, no failure", expected: "No rotor is blamed." },
    { title: "Failure, no wind", expected: "M1 is isolated and the vehicle levels out." },
    { title: "Failure, then wind", expected: "The latch holds M1 through the wind." },
    {
      title: "Wind, then failure",
      expected: "The wind hides the failure. M1 is isolated only once the wind stops.",
    },
  ]);
});

it.each([
  [2.9, 0],
  [3.5, 0.5],
  [4, 1],
  [30, 1],
  [30.25, 0.75],
  [31.1, 0],
])("at %d s the wind of case 1 is at %d", (time, level) => {
  expect(paperWindLevel(PAPER_SCENARIOS[1], time)).toBeCloseTo(level, 10);
});

it("case 1: wind alone is not blamed on a rotor", () => {
  const flight = fly(1);

  expect(at(flight, 2.5).windActive).toBe(false);
  expect(at(flight, 10).diagnosis).toBe("wind");
  expect(at(flight, 10).detectionFlag).toBe(true);
  expect(isolatedAt(flight)).toBeUndefined();
  expect(flight.every((t) => t.estimatedLoss.every((loss) => loss < 0.15))).toBe(true);
  expect(at(flight, 45).diagnosis).toBe("nominal");
  expectLevel(at(flight, 45));
});

it("case 2: the failure is found and the vehicle levels out", () => {
  const flight = fly(2);

  expect(at(flight, 2.9).rotorEfficiency[0]).toBe(1);
  expect(isolatedAt(flight)).toBeGreaterThan(3);
  expect(isolatedAt(flight)).toBeLessThan(4);
  expect(at(flight, 8).estimatedLoss[0]).toBeGreaterThan(0.9);
  expect(at(flight, 45).isolatedRotor).toBe(0);
  expect(at(flight, 45).windActive).toBe(false);
  expectLevel(at(flight, 45));
});

it("case 3: the latch holds the failed rotor through the wind", () => {
  const flight = fly(3);

  expect(at(flight, 14).latched[0]).toBe(true);
  expect(at(flight, 20).windActive).toBe(true);
  expect(flight.filter((t) => t.time > 4).every((t) => t.isolatedRotor === 0)).toBe(true);
  expectLevel(at(flight, 45));
});

it("case 4: the wind hides the failure until it stops", () => {
  const flight = fly(4);

  expect(at(flight, 14.9).rotorEfficiency[0]).toBe(1);
  expect(at(flight, 15.1).rotorEfficiency[0]).toBe(0);
  expect(isolatedAt(flight)).toBeGreaterThan(30);
  expect(isolatedAt(flight)).toBeLessThan(32);
  expect(at(flight, 45).isolatedRotor).toBe(0);
  expect(flight.some((t) => t.crashed)).toBe(false);
  expectLevel(at(flight, 45));
});

it("starts from hover with fault-tolerant control on, and a reset ends the case", () => {
  const sim = new HexacopterSim();
  sim.setFtcEnabled(false);
  sim.setRotorEfficiency(3, 0);
  sim.startPaperCase(1);
  for (let i = 0; i < 500; i += 1) sim.step();
  expect(sim.getTelemetry()).toMatchObject({ paperCase: 1, ftcEnabled: true, windActive: true });

  sim.reset();

  expect(sim.getTelemetry()).toMatchObject({ paperCase: null, windActive: false });
});

it("leaves a rotor alone that is repaired after its failure", () => {
  const sim = new HexacopterSim();
  sim.startPaperCase(2);
  for (let i = 0; i < 400; i += 1) sim.step();
  sim.setRotorEfficiency(0, 1);
  for (let i = 0; i < 400; i += 1) sim.step();

  expect(sim.getTelemetry().rotorEfficiency[0]).toBe(1);
});
