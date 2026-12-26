import { beforeEach, describe, expect, it } from "vitest";

import { DT, HOVER_ALTITUDE, LATCH_SAMPLES } from "@/sim/constants";
import { HexacopterSim } from "@/sim/simulator";
import type { GustDirection, Telemetry } from "@/sim/types";

const ROTORS = [0, 1, 2, 3, 4, 5];
const GUSTS: GustDirection[] = ["north", "east", "lateral"];

let sim: HexacopterSim;

beforeEach(() => {
  sim = new HexacopterSim();
});

function run(seconds: number, check?: (t: Telemetry) => void) {
  for (let i = 0; i < Math.round(seconds / DT); i += 1) {
    sim.step();
    check?.(sim.getTelemetry());
  }
  return sim.getTelemetry();
}

/** The time until a condition holds, or null when it does not within the limit. */
function timeUntil(condition: (t: Telemetry) => boolean, limit: number): number | null {
  const start = sim.getTelemetry().time;
  for (let i = 0; i < Math.round(limit / DT); i += 1) {
    sim.step();
    const t = sim.getTelemetry();
    if (condition(t)) return t.time - start;
  }
  return null;
}

describe("a rotor that stops", () => {
  it.each(ROTORS)("is found and survived, whichever it is (index %i)", (rotor) => {
    run(1);
    sim.setRotorEfficiency(rotor, 0);

    expect(timeUntil((t) => t.isolatedRotor !== null, 1)).toBeLessThan(0.5);
    const t = run(10);

    expect(t.isolatedRotor).toBe(rotor);
    expect(t.diagnosis).toBe("isolated");
    expect(t.diagnosisText).toBe(`Fault Isolated: Rotor M${rotor + 1} — Allocation Reconfigured`);
    expect(t.estimatedLoss[rotor]).toBeGreaterThan(0.85);
    expect(t.rotorThrust[rotor]).toBe(0);
    expect(t.rotorCommand[rotor]).toBe(0);
    expect(t.altitude).toBeCloseTo(HOVER_ALTITUDE, 1);
    expect(Math.abs(t.roll)).toBeLessThan(0.02);
    expect(Math.abs(t.pitch)).toBeLessThan(0.02);
  });

  it("waits for the aligned hold and a large loss before isolating a stopped rotor", () => {
    run(1);
    sim.setRotorEfficiency(0, 0);

    // A total stop isolates on sample 29: the hold reaches ALIGN_SAMPLES and
    // the filtered loss then rises above ISOLATION_LOSS.
    for (let i = 0; i < 28; i += 1) sim.step();
    expect(sim.getTelemetry().isolatedRotor).toBeNull();
    expect(sim.getTelemetry().diagnosis).toBe("isolating");
    expect(sim.getTelemetry().diagnosisText).toBe(
      "Residual rising — checking directional alignment",
    );
    sim.step();
    const isolated = sim.getTelemetry();
    expect(isolated.isolatedRotor).toBe(0);
    expect(isolated.estimatedLoss[0]).toBeGreaterThan(0.62);
  });

  it("waits for the longer hold when a partial loss stays below the isolation loss", () => {
    run(1);
    sim.setRotorEfficiency(0, 0.5);

    for (let i = 0; i < 69; i += 1) sim.step();
    expect(sim.getTelemetry().isolatedRotor).toBeNull();
    expect(sim.getTelemetry().estimatedLoss[0]).toBeLessThan(0.62);
    sim.step();
    expect(sim.getTelemetry().isolatedRotor).toBe(0);
  });

  it("is latched once it has been the suspect for the published number of samples", () => {
    // §4.1: N_bloq = 150 consecutive samples with ε̂ above ε_min bloq.
    run(1);
    sim.setRotorEfficiency(0, 0);

    expect(timeUntil((t) => t.persistence[0]! > 0, 1)).toBeLessThan(0.2);
    const samples = timeUntil((t) => t.latched[0] === true, 3)! / DT;

    // The sample that first counted is one of them.
    expect(Math.round(samples)).toBe(LATCH_SAMPLES - 1);
    expect(sim.getTelemetry().persistence[0]).toBe(1);
  });

  it.each(ROTORS)("is not commanded again once it is cancelled: rotor index %i", (rotor) => {
    run(1);
    sim.setRotorEfficiency(rotor, 0);
    // The estimate then has to survive the 1.5 s before the latch on its own.
    expect(timeUntil((t) => t.rotorCommand[rotor] === 0, 1)).not.toBeNull();

    run(4, (t) => {
      expect(t.rotorCommand[rotor]).toBe(0);
      expect(t.isolatedRotor).toBe(rotor);
    });
  });

  it("does not pass the blame to a healthy rotor in strong turbulence", () => {
    sim.setWindIntensity(1.3);
    sim.setTurbulence(true);
    // A moment at which M2 looked like the failed rotor, and the vehicle crashed.
    run(2.15);
    sim.setRotorEfficiency(0, 0);

    const t = run(6, ({ isolatedRotor }) => {
      expect([null, 0]).toContain(isolatedRotor);
    });

    expect(t.isolatedRotor).toBe(0);
    expect(t.crashed).toBe(false);
  });

  it("never has its estimated loss lowered after the latch", () => {
    run(1);
    sim.setRotorEfficiency(0, 0);
    // Article eq. (15): the anti-reduction barrier starts once the latch is set.
    timeUntil((t) => t.latched[0] === true, 3);
    let previous = 0;

    run(5, (t) => {
      expect(t.estimatedLoss[0]).toBeGreaterThanOrEqual(previous);
      previous = t.estimatedLoss[0]!;
    });
  });

  it("is named, but nothing is reallocated, with fault-tolerant control off", () => {
    sim.setFtcEnabled(false);
    run(1);
    sim.setRotorEfficiency(0, 0);
    let named = false;
    run(1.5, (t) => {
      expect(t.allocationReconfigured).toBe(false);
      if (t.isolatedRotor === 0) named = true;
    });

    expect(named).toBe(true);
    expect(sim.getTelemetry().ftcEnabled).toBe(false);
  });

  it("makes the vehicle crash with fault-tolerant control off, and it stays down", () => {
    sim.setFtcEnabled(false);
    run(1);
    sim.setRotorEfficiency(4, 0);

    expect(timeUntil((t) => t.crashed, 3)).not.toBeNull();
    const down = sim.getTelemetry();
    const later = run(1);

    expect(down.diagnosis).toBe("crash");
    expect(down.diagnosisText).toBe("Crash — press Reset All to recover the hover");
    expect(later.altitude).toBe(down.altitude);
    expect(later.time).toBeCloseTo(down.time + 1, 6);
  });

  it("flies again after a crash once every rotor is repaired", () => {
    sim.setFtcEnabled(false);
    sim.setRotorEfficiency(4, 0);
    sim.setRotorEfficiency(3, 0.5);
    expect(timeUntil((t) => t.crashed, 5)).not.toBeNull();

    sim.setRotorEfficiency(4, 1);
    expect(sim.getTelemetry().crashed).toBe(true);
    sim.setRotorEfficiency(3, 1);
    const repaired = sim.getTelemetry();

    expect(repaired.crashed).toBe(false);
    expect(repaired.roll).toBeCloseTo(0, 10);
    expect(repaired.pitch).toBeCloseTo(0, 10);
    expect(repaired.altitude).toBeGreaterThanOrEqual(0.35);
    expect(run(15).altitude).toBeCloseTo(HOVER_ALTITUDE, 1);
  });
});

describe("the comparison with fault-tolerant control off", () => {
  it("does not weaken the controller: the first moments are the same either way", () => {
    const fly = (enabled: boolean) => {
      sim = new HexacopterSim();
      sim.setFtcEnabled(enabled);
      run(1);
      sim.setRotorEfficiency(0, 0);
      const { roll, pitch, altitude, rotorCommand, isolatedRotor } = run(0.15);
      return { roll, pitch, altitude, rotorCommand, isolatedRotor };
    };

    // Until the rotor is isolated there is nothing to reallocate.
    // Isolation waits for ALIGN_SAMPLES, so 0.15 s is still before that.
    expect(fly(false).isolatedRotor).toBeNull();
    expect(fly(false)).toEqual(fly(true));
  });

  it.each([0, 1, 2, 3])("stays in the air but sinks without rotor index %i", (rotor) => {
    sim.setFtcEnabled(false);
    run(1);
    sim.setRotorEfficiency(rotor, 0);

    const t = run(15);

    expect(t.crashed).toBe(false);
    expect(t.altitude).toBeLessThan(HOVER_ALTITUDE - 0.2);
  });
});

it.each([{ rates: { x: 0, y: 0, z: 1 } }, { rates: { x: 0, y: 1, z: 2 } }])(
  "a turn the observer expects leaves almost no residual: $rates",
  ({ rates }) => {
    Object.assign(sim, { rates: { ...rates }, observerRates: { ...rates } });

    sim.step();

    expect(sim.getTelemetry().residualNorm).toBeLessThan(0.1);
  },
);

describe("a rotor that loses part of its thrust", () => {
  it("is missed at 20% loss and found at 30%", () => {
    run(1);
    sim.setRotorEfficiency(0, 0.8);
    expect(run(10).isolatedRotor).toBeNull();

    sim.setRotorEfficiency(0, 0.7);
    const t = run(2);

    expect(t.isolatedRotor).toBe(0);
    expect(t.estimatedLoss[0]).toBeGreaterThan(0.2);
    expect(t.estimatedLoss[0]).toBeLessThan(0.45);
    expect(Math.max(...t.rotorCommand.slice(1))).toBeGreaterThan(2.9);
    expect(t.rotorCommand[0]).toBeGreaterThan(2);
  });

  it("goes back to nominal when it is repaired", () => {
    run(1);
    sim.setRotorEfficiency(0, 0.5);
    expect(run(3).latched[0]).toBe(true);

    sim.setRotorEfficiency(0, 1);
    const repaired = sim.getTelemetry();

    expect(repaired.latched[0]).toBe(false);
    expect(repaired.isolatedRotor).toBeNull();
    expect(repaired.estimatedLoss[0]).toBe(0);
    expect(run(5).diagnosis).toBe("nominal");
  });

  it.each(ROTORS)("a 30% loss is isolated on rotor index %i", (rotor) => {
    run(1);
    sim.setRotorEfficiency(rotor, 0.7);
    const t = run(4);

    expect(t.isolatedRotor).toBe(rotor);
    expect(t.estimatedLoss[rotor]).toBeGreaterThan(0.2);
    expect(t.estimatedLoss[rotor]).toBeLessThan(0.45);
    expect(t.crashed).toBe(false);
    expect(t.altitude).toBeCloseTo(HOVER_ALTITUDE, 1);
  });
});

describe("a gradual rotor fault", () => {
  it("is isolated while the remaining efficiency is still falling", () => {
    // Article eq. (7): ε_i(t) = min(ε̄, m_e (t − t_e)). The sliders have no
    // built-in ramp, so the test applies that loss on each sample.
    run(1);
    let isolatedAt: number | null = null;
    for (let i = 0; i < 800; i += 1) {
      const elapsed = Math.max(0, sim.getTelemetry().time - 1);
      sim.setRotorEfficiency(0, Math.max(0, 1 - 0.25 * elapsed));
      sim.step();
      const t = sim.getTelemetry();
      if (isolatedAt === null && t.isolatedRotor !== null) {
        isolatedAt = t.time;
        expect(t.isolatedRotor).toBe(0);
        expect(t.rotorEfficiency[0]).toBeGreaterThan(0.4);
        expect(t.estimatedLoss[0]).toBeGreaterThan(0.2);
      }
    }
    const end = sim.getTelemetry();

    expect(isolatedAt).not.toBeNull();
    expect(end.isolatedRotor).toBe(0);
    expect(end.latched[0]).toBe(true);
    expect(end.allocationReconfigured).toBe(true);
    expect(end.crashed).toBe(false);
    expect(end.altitude).toBeCloseTo(HOVER_ALTITUDE, 1);
  });
});

describe("wind", () => {
  it("releases a false fault before it can blame another rotor", () => {
    sim.setWindIntensity(1);
    sim.setTurbulence(true);
    run(3.74);
    const blamed: (number | null)[] = [null];

    for (let gust = 0; gust < 13; gust += 1) {
      sim.triggerGust(GUSTS[(gust + 1) % GUSTS.length]!);
      run(1.2, ({ isolatedRotor }) => {
        if (isolatedRotor !== blamed.at(-1)) blamed.push(isolatedRotor);
      });
    }

    // These gusts do cause a false fault, and it clears each time.
    expect(blamed.some((rotor) => rotor !== null)).toBe(true);
    expect(blamed.every((rotor, i) => (i % 2 === 0) === (rotor === null))).toBe(true);
  });

  it.each(GUSTS.flatMap((gust) => [0.15, 0.7, 1.6].map((intensity) => ({ gust, intensity }))))(
    "a $gust gust at intensity $intensity is not taken for a fault",
    ({ gust, intensity }) => {
      sim.setWindIntensity(intensity);
      sim.triggerGust(gust);
      expect(sim.getTelemetry().windActive).toBe(true);
      expect(sim.getTelemetry().diagnosis).toBe("wind");
      expect(sim.getTelemetry().diagnosisText).toBe("External Wind Disturbance — No False Trigger");

      const t = run(8, (sample) => expect(sample.isolatedRotor).toBeNull());

      expect(t.windActive).toBe(false);
      expect(t.diagnosis).toBe("nominal");
      expect(t.diagnosisText).toBe("Nominal");
      expect(t.altitude).toBeCloseTo(HOVER_ALTITUDE, 1);
    },
  );

  it.each([0.75, 0.85, 1, 1.3, 1.6])(
    "turbulence at intensity %d is not taken for a fault",
    (intensity) => {
      sim.setWindIntensity(intensity);
      sim.setTurbulence(true);

      run(40, (t) => expect(t.isolatedRotor).toBeNull());
    },
  );

  it.each(ROTORS)("a stopped rotor is still found in strong turbulence (index %i)", (rotor) => {
    sim.setWindIntensity(1.6);
    sim.setTurbulence(true);
    run(1);
    sim.setRotorEfficiency(rotor, 0);

    const t = run(6);

    expect(t.isolatedRotor).toBe(rotor);
    expect(t.crashed).toBe(false);
  });

  it("raises the residual more when it is stronger", () => {
    const peak = (intensity: number) => {
      sim = new HexacopterSim();
      sim.setWindIntensity(intensity);
      sim.triggerGust("east");
      let highest = 0;
      run(2, (t) => (highest = Math.max(highest, t.residualNorm)));
      return highest;
    };

    expect(peak(0.7)).toBeCloseTo(0.18, 2);
    expect(peak(1.4)).toBeCloseTo(0.35, 2);
  });

  it("blows the way the gust says", () => {
    sim.triggerGust("north");
    const north = sim.getTelemetry().windVector;
    sim.triggerGust("lateral");
    const lateral = sim.getTelemetry().windVector;

    expect(north.y).toBeGreaterThan(Math.abs(north.x));
    expect(lateral.x).toBeGreaterThan(0);
    expect(lateral.y).toBeLessThan(0);
  });

  it("turbulence at the default intensity is not taken for a fault, and stops when switched off", () => {
    sim.setTurbulence(true);
    const windy = run(30, (t) => expect(t.isolatedRotor).toBeNull());
    expect(windy.turbulence).toBe(true);
    expect(windy.diagnosis).toBe("wind");

    sim.setTurbulence(false);

    expect(run(5).diagnosis).toBe("nominal");
  });

  it.each([
    [0, 0.15],
    [0.9, 0.9],
    [5, 1.6],
  ])("limits an intensity of %d to %d", (asked, used) => {
    sim.setWindIntensity(asked);

    expect(sim.getTelemetry().windIntensity).toBe(used);
  });
});

describe("rotor settings", () => {
  it("cycles from healthy to weakened to failed and back", () => {
    const seen = [0, 1, 2].map(() => {
      sim.cycleRotor(3);
      const t = sim.getTelemetry();
      return [t.rotorEfficiency[3], t.rotorHealth[3]];
    });

    expect(seen).toEqual([
      [0.5, "weakened"],
      [0, "failed"],
      [1, "healthy"],
    ]);
  });

  it.each([
    [0.05, "failed"],
    [0.06, "weakened"],
    [0.94, "weakened"],
    [0.95, "healthy"],
  ])("calls an efficiency of %d %s", (efficiency, health) => {
    sim.setRotorEfficiency(1, efficiency);

    expect(sim.getTelemetry().rotorHealth[1]).toBe(health);
  });

  it("limits the efficiency and ignores a rotor that does not exist", () => {
    sim.setRotorEfficiency(0, 7);
    sim.setRotorEfficiency(1, -7);
    sim.setRotorEfficiency(-1, 0);
    sim.setRotorEfficiency(6, 0);
    sim.cycleRotor(-1);
    sim.cycleRotor(6);

    expect(sim.getTelemetry().rotorEfficiency).toEqual([1, 0, 1, 1, 1, 1]);
  });
});

it("shows the unstable warning when a rotor is lost with fault-tolerant control off", () => {
  sim.setFtcEnabled(false);
  run(1);
  sim.setRotorEfficiency(1, 0);

  const warned = timeUntil((t) => t.diagnosis === "unstable", 20);
  expect(warned).not.toBeNull();
  expect(sim.getTelemetry().diagnosisText).toBe(
    "Unstable attitude — restore rotors or enable fault-tolerant control",
  );
  expect(sim.getTelemetry().unstable).toBe(true);
});

describe("presets and reset", () => {
  it.each([
    { preset: "hover", failed: false, wind: false, turbulence: false },
    { preset: "wind", failed: false, wind: true, turbulence: false },
    { preset: "failure", failed: true, wind: false, turbulence: false },
    { preset: "wind-failure", failed: true, wind: true, turbulence: true },
  ] as const)("$preset starts again from hover", ({ preset, failed, wind, turbulence }) => {
    sim.setRotorEfficiency(5, 0);
    run(3);

    sim.applyPreset(preset);
    const t = sim.getTelemetry();

    expect(t.time).toBe(0);
    expect(t.altitude).toBe(HOVER_ALTITUDE);
    expect(t.rotorEfficiency).toEqual([failed ? 0 : 1, 1, 1, 1, 1, 1]);
    expect(t.windActive).toBe(wind);
    expect(t.turbulence).toBe(turbulence);
    expect(t.isolatedRotor).toBeNull();
    expect(run(20).isolatedRotor).toBe(failed ? 0 : null);
  });

  it.each([true, false])("keeps fault-tolerant control at %s", (enabled) => {
    sim.setFtcEnabled(enabled);
    sim.applyPreset("failure");

    expect(sim.getTelemetry().ftcEnabled).toBe(enabled);
  });

  it("clears everything a flight has changed", () => {
    sim.applyPreset("wind-failure");
    run(5);

    sim.reset();

    expect(sim.getTelemetry()).toEqual(new HexacopterSim().getTelemetry());
  });
});

it("hands out telemetry that cannot change the simulation", () => {
  const t = sim.getTelemetry();
  t.rotorEfficiency[0] = 0;
  t.rates.x = 99;

  expect(sim.getTelemetry().rotorEfficiency[0]).toBe(1);
  expect(sim.getTelemetry().rates.x).toBe(0);
});

it("shares the hover thrust evenly, equal to the weight", () => {
  const t = run(3);

  t.rotorThrust.forEach((thrust) => expect(thrust).toBeCloseTo((1.5 * 9.81) / 6, 2));
  expect(t.residualNorm).toBeLessThan(0.01);
});
