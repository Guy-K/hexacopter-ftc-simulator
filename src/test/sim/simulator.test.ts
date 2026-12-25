import { describe, expect, it } from "vitest";

import { HexacopterSim } from "@/sim/simulator";

// Ported from the original repository's scripts/selftest.ts: closed-loop scenario checks.
function run(sim: HexacopterSim, seconds: number): void {
  const steps = Math.round(seconds / 0.01);
  for (let i = 0; i < steps; i += 1) sim.step();
}

describe("hexacopter fault-tolerant control", () => {
  it("holds a level hover with no fault diagnosed", () => {
    const sim = new HexacopterSim();
    run(sim, 4);
    const t = sim.getTelemetry();
    expect(Math.abs(t.altitude - 1.15)).toBeLessThan(0.08);
    expect(Math.abs(t.roll)).toBeLessThan(0.05);
    expect(Math.abs(t.pitch)).toBeLessThan(0.05);
    expect(t.diagnosis).toBe("nominal");
  });

  it("does not isolate a rotor because of a wind gust", () => {
    const sim = new HexacopterSim();
    run(sim, 1);
    sim.triggerGust("lateral");
    let sawFalseIsolation = false;
    let peakResidual = 0;
    for (let i = 0; i < 220; i += 1) {
      sim.step();
      const sample = sim.getTelemetry();
      peakResidual = Math.max(peakResidual, sample.residualNorm);
      if (sample.isolatedRotor !== null) sawFalseIsolation = true;
    }
    const t = sim.getTelemetry();
    expect(sawFalseIsolation).toBe(false);
    expect(peakResidual).toBeGreaterThan(0.12);
    expect(t.estimatedLoss.every((value) => value < 0.12)).toBe(true);
    expect(Math.abs(t.roll)).toBeLessThan(0.25);
    expect(Math.abs(t.pitch)).toBeLessThan(0.25);
  });

  it("isolates a failed rotor and recovers with FTC on", () => {
    const sim = new HexacopterSim();
    sim.setFtcEnabled(true);
    run(sim, 1);
    sim.setRotorEfficiency(0, 0);
    run(sim, 3.5);
    const t = sim.getTelemetry();
    expect(t.isolatedRotor).toBe(0);
    expect(t.allocationReconfigured).toBe(true);
    expect(Math.abs(t.roll)).toBeLessThan(0.18);
    expect(Math.abs(t.pitch)).toBeLessThan(0.18);
    expect(t.altitude).toBeGreaterThan(0.9);
    expect(t.crashed).toBe(false);
  });

  it("destabilises after a rotor failure with FTC off", () => {
    const sim = new HexacopterSim();
    sim.setFtcEnabled(false);
    run(sim, 1);
    sim.setRotorEfficiency(0, 0);
    let peakTilt = 0;
    for (let i = 0; i < 220; i += 1) {
      sim.step();
      const sample = sim.getTelemetry();
      peakTilt = Math.max(peakTilt, Math.abs(sample.roll), Math.abs(sample.pitch));
    }
    expect(sim.getTelemetry().allocationReconfigured).toBe(false);
    expect(peakTilt).toBeGreaterThan(0.18);
  });

  it("keeps a rotor isolated when wind arrives after the failure", () => {
    const sim = new HexacopterSim();
    sim.setFtcEnabled(true);
    run(sim, 1);
    sim.setRotorEfficiency(2, 0);
    run(sim, 2.5);
    sim.triggerGust("east");
    sim.setTurbulence(true);
    run(sim, 2.5);
    const t = sim.getTelemetry();
    expect(t.isolatedRotor).toBe(2);
    expect(t.latched[2] === true || (t.estimatedLoss[2] ?? 0) > 0.4).toBe(true);
    expect(t.crashed).toBe(false);
  });
});
