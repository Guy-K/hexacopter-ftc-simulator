import { useEffect, useState } from "react";
import { HexacopterSim } from "../sim/simulator";
import type { GustDirection, PaperCase, Telemetry } from "../sim/types";

export type ScenarioPreset = "hover" | "wind" | "failure" | "wind-failure";

export interface SimulationApi {
  sim: HexacopterSim;
  telemetry: Telemetry;
  activePreset: ScenarioPreset | null;
  activeGust: GustDirection | null;
  setFtcEnabled: (enabled: boolean) => void;
  setTurbulence: (enabled: boolean) => void;
  setWindIntensity: (intensity: number) => void;
  setRotorEfficiency: (index: number, efficiency: number) => void;
  cycleRotor: (index: number) => void;
  triggerGust: (direction: GustDirection) => void;
  applyPreset: (preset: ScenarioPreset) => void;
  startPaperCase: (paperCase: PaperCase) => void;
  resetAll: () => void;
}

export function useSimulation(): SimulationApi {
  const [sim] = useState(() => new HexacopterSim());
  const [telemetry, setTelemetry] = useState<Telemetry>(() => sim.getTelemetry());
  const [activePreset, setActivePreset] = useState<ScenarioPreset | null>(null);
  const [gustSelection, setGustSelection] = useState<{
    direction: GustDirection;
    endsAt: number;
  } | null>(null);

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let accumulator = 0;
    let uiClock = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(0.05, (now - last) / 1000);
      last = now;
      accumulator += elapsed;
      // Article §4.1: control, the observer, and the FDD supervisor run at Δt = 0.01 s.
      while (accumulator >= 0.01) {
        sim.step(0.01);
        accumulator -= 0.01;
      }
      uiClock += elapsed;
      if (uiClock >= 1 / 24) {
        uiClock = 0;
        setTelemetry(sim.getTelemetry());
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [sim]);

  return {
    sim,
    telemetry,
    activePreset,
    activeGust:
      gustSelection && telemetry.time < gustSelection.endsAt ? gustSelection.direction : null,
    setFtcEnabled: (enabled) => {
      sim.setFtcEnabled(enabled);
      setTelemetry(sim.getTelemetry());
    },
    setTurbulence: (enabled) => {
      sim.setTurbulence(enabled);
      setTelemetry(sim.getTelemetry());
    },
    setWindIntensity: (intensity) => {
      sim.setWindIntensity(intensity);
      setTelemetry(sim.getTelemetry());
    },
    setRotorEfficiency: (index, efficiency) => {
      sim.setRotorEfficiency(index, efficiency);
      setTelemetry(sim.getTelemetry());
    },
    cycleRotor: (index) => {
      sim.cycleRotor(index);
      setTelemetry(sim.getTelemetry());
    },
    triggerGust: (direction) => {
      sim.triggerGust(direction);
      // Match the simulator's 1.8-second pulse, not persistent turbulence or wind memory.
      setGustSelection({ direction, endsAt: sim.time + 1.8 });
      setTelemetry(sim.getTelemetry());
    },
    applyPreset: (preset) => {
      sim.applyPreset(preset);
      setGustSelection(null);
      setActivePreset(preset);
      setTelemetry(sim.getTelemetry());
    },
    startPaperCase: (paperCase) => {
      sim.startPaperCase(paperCase);
      setGustSelection(null);
      setActivePreset(null);
      setTelemetry(sim.getTelemetry());
    },
    resetAll: () => {
      const ftc = sim.ftcEnabled;
      sim.reset();
      setGustSelection(null);
      setActivePreset(null);
      sim.setFtcEnabled(ftc);
      setTelemetry(sim.getTelemetry());
    },
  };
}
