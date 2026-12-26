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
const between = (flight: Telemetry[], from: number, to: number) =>
  flight.filter((t) => t.time >= from && t.time <= to);
const peakTilt = (flight: Telemetry[], from = 0, to = 45) =>
  Math.max(...between(flight, from, to).map((t) => Math.max(degrees(t.roll), degrees(t.pitch))));

function expectLevel(t: Telemetry) {
  expect(degrees(t.roll)).toBeLessThan(1);
  expect(degrees(t.pitch)).toBeLessThan(1);
  expect(t.altitude).toBeCloseTo(1.15, 1);
}

function expectNoFaultEstimate(flight: Telemetry[]) {
  expect(flight.every((t) => t.estimatedLoss.every((loss) => loss === 0))).toBe(true);
  expect(flight.every((t) => t.isolatedRotor === null)).toBe(true);
  expect(flight.every((t) => t.latched.every((flag) => flag === false))).toBe(true);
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

  // §4.2 Case 1: wind on [3, 30] s, no fault; ε̂_i stays at zero and attitude recovers.
  expect(at(flight, 2.5).windActive).toBe(false);
  expect(at(flight, 10).diagnosis).toBe("wind");
  expect(at(flight, 10).detectionFlag).toBe(true);
  expect(isolatedAt(flight)).toBeUndefined();
  expectNoFaultEstimate(flight);
  expect(peakTilt(flight, 3, 31)).toBeGreaterThan(1);
  expect(peakTilt(flight, 3, 31)).toBeLessThan(8);
  expect(at(flight, 45).diagnosis).toBe("nominal");
  expect(at(flight, 45).allocationReconfigured).toBe(false);
  expectLevel(at(flight, 45));
});

it("case 2: the failure is found and the vehicle levels out", () => {
  const flight = fly(2);
  const recovered = at(flight, 8);

  // §4.2 Case 2: M1 stops at 3 s. Isolation, the 150-sample latch, and
  // the reconfigured mix restore hover. Healthy thrusts sit between 1.47 N and 4.41 N.
  expect(at(flight, 2.9).rotorEfficiency[0]).toBe(1);
  expect(at(flight, 3.1).rotorEfficiency[0]).toBe(0);
  expect(isolatedAt(flight)).toBeGreaterThan(3);
  expect(isolatedAt(flight)).toBeLessThan(4);
  expect(at(flight, 8).latched[0]).toBe(true);
  expect(recovered.estimatedLoss[0]).toBeGreaterThan(0.9);
  expect(recovered.estimatedLoss.slice(1).every((loss) => loss === 0)).toBe(true);
  expect(recovered.allocationReconfigured).toBe(true);
  expect(recovered.rotorCommand[0]).toBe(0);
  expect(recovered.rotorThrust[0]).toBe(0);
  const healthy = recovered.rotorThrust.slice(1);
  expect(Math.min(...healthy)).toBeGreaterThan(1.4);
  expect(Math.max(...healthy)).toBeLessThan(4.5);
  expect(at(flight, 45).isolatedRotor).toBe(0);
  expect(at(flight, 45).windActive).toBe(false);
  expect(flight.some((t) => t.crashed)).toBe(false);
  expectLevel(at(flight, 45));
});

it("case 3: the latch holds the failed rotor through the wind", () => {
  const flight = fly(3);
  const afterLatch = flight.filter((t) => t.time >= 14);
  const duringWind = between(flight, 15, 30);

  // §4.2 Case 3: after the latch, later wind must not lower ε̂_1 or name a healthy rotor.
  expect(at(flight, 14).latched[0]).toBe(true);
  expect(at(flight, 20).windActive).toBe(true);
  expect(flight.filter((t) => t.time > 4).every((t) => t.isolatedRotor === 0)).toBe(true);
  expect(duringWind.every((t) => t.isolatedRotor === 0)).toBe(true);
  expect(duringWind.every((t) => t.estimatedLoss.slice(1).every((loss) => loss === 0))).toBe(true);
  expect(duringWind.every((t) => t.latched[0] === true)).toBe(true);
  let previous = afterLatch[0]!.estimatedLoss[0]!;
  for (const sample of afterLatch) {
    expect(sample.estimatedLoss[0]).toBeGreaterThanOrEqual(previous);
    previous = sample.estimatedLoss[0]!;
  }
  expect(peakTilt(flight, 15, 31)).toBeLessThan(8);
  expect(flight.some((t) => t.crashed)).toBe(false);
  expect(at(flight, 45).allocationReconfigured).toBe(true);
  expectLevel(at(flight, 45));
});

it("case 4: the wind hides the failure until it stops", () => {
  const flight = fly(4);
  const beforeFault = flight.filter((t) => t.time < 15);
  const overlap = between(flight, 15, 29.9);

  // §4.2 Case 4: initial wind is not a fault. Overlapping wind hides the
  // residual, the base controller holds attitude, and isolation waits until the wind ends.
  expect(beforeFault.every((t) => t.isolatedRotor === null)).toBe(true);
  expect(beforeFault.every((t) => t.estimatedLoss.every((loss) => loss === 0))).toBe(true);
  expect(at(flight, 14.9).rotorEfficiency[0]).toBe(1);
  expect(at(flight, 15.1).rotorEfficiency[0]).toBe(0);
  expect(overlap.every((t) => t.isolatedRotor === null)).toBe(true);
  expect(overlap.every((t) => t.allocationReconfigured === false)).toBe(true);
  expect(overlap.some((t) => t.crashed || t.unstable)).toBe(false);
  expect(peakTilt(flight, 15, 30)).toBeGreaterThan(10);
  expect(peakTilt(flight, 15, 30)).toBeLessThan(27);
  expect(isolatedAt(flight)).toBeGreaterThan(30);
  expect(isolatedAt(flight)).toBeLessThan(32);
  expect(at(flight, 32).isolatedRotor).toBe(0);
  expect(at(flight, 32).allocationReconfigured).toBe(true);
  expect(at(flight, 32).latched[0]).toBe(true);
  expect(at(flight, 45).isolatedRotor).toBe(0);
  expect(flight.some((t) => t.crashed)).toBe(false);
  expectLevel(at(flight, 45));
});

it("case 2 without fault-tolerant control names M1 and does not reallocate", () => {
  const sim = new HexacopterSim();
  sim.startPaperCase(2);
  sim.setFtcEnabled(false);
  let named = false;
  let peak = 0;
  for (let i = 0; i < 20 / DT; i += 1) {
    sim.step();
    const t = sim.getTelemetry();
    expect(t.allocationReconfigured).toBe(false);
    if (t.isolatedRotor === 0) named = true;
    peak = Math.max(peak, degrees(t.roll), degrees(t.pitch));
  }
  const end = sim.getTelemetry();

  expect(named).toBe(true);
  expect(end.diagnosisText).toBe("Fault Isolated: Rotor M1 — FTC is OFF, allocation unchanged");
  expect(end.altitude).toBeLessThan(1.0);
  expect(peak).toBeGreaterThan(15);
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

it("paper wind is off for a case that has no disturbance", () => {
  expect(paperWindLevel(PAPER_SCENARIOS[2], 10)).toBe(0);
});
