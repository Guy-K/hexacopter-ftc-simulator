import { PAPER_CASES, PAPER_SCENARIOS, type PaperScenario } from "../../sim/paperScenarios";
import type { GustDirection, PaperCase, Telemetry } from "../../sim/types";
import type { ScenarioPreset } from "../../hooks/useSimulation";

interface ControlPanelProps {
  telemetry: Telemetry;
  activePreset?: ScenarioPreset | null;
  activeGust?: GustDirection | null;
  onFtc: (enabled: boolean) => void;
  onTurbulence: (enabled: boolean) => void;
  onWindIntensity: (intensity: number) => void;
  onRotorEfficiency: (index: number, efficiency: number) => void;
  onGust: (direction: GustDirection) => void;
  onPreset: (preset: "hover" | "wind" | "failure" | "wind-failure") => void;
  onPaperCase: (paperCase: PaperCase) => void;
  onReset: () => void;
}

function schedule({ wind, failure }: PaperScenario): string {
  const events = [
    wind && { at: wind[0], text: `wind from ${wind[0]} to ${wind[1]} s` },
    failure !== null && { at: failure, text: `M1 stops at ${failure} s` },
  ].filter((event) => event !== false && event !== null);
  const text = events
    .sort((a, b) => a.at - b.at)
    .map((event) => event.text)
    .join(", ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function healthLabel(efficiency: number): string {
  if (efficiency <= 0.05) return "Failed";
  if (efficiency < 0.95) return "Weakened";
  return "Healthy";
}

export function ControlPanel({
  telemetry,
  activePreset = null,
  activeGust = null,
  onFtc,
  onTurbulence,
  onWindIntensity,
  onRotorEfficiency,
  onGust,
  onPreset,
  onPaperCase,
  onReset,
}: ControlPanelProps) {
  const flown = telemetry.paperCase === null ? null : PAPER_SCENARIOS[telemetry.paperCase];

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#243656] bg-[#0e1628] p-4">
        <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.18em] text-[#8aa0c8]">
              Fault-tolerant control
            </p>
            <h2 className="text-lg font-semibold">Observer, isolation, reallocation</h2>
          </div>
          <button
            type="button"
            onClick={() => onFtc(!telemetry.ftcEnabled)}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${
              telemetry.ftcEnabled ? "bg-[#3ee0c5] text-[#06211c]" : "bg-[#ff5d73] text-[#2b0a10]"
            }`}
          >
            FTC {telemetry.ftcEnabled ? "ON" : "OFF"}
          </button>
        </div>
        <p className="text-sm leading-6 text-[#b7c6e4]">
          With FTC on, a persistent residual aligned with one rotor is isolated and the
          pseudoinverse mixer reallocates thrust. Wind gusts raise the residual without latching a
          false motor fault.
        </p>
      </section>

      <section className="rounded-2xl border border-[#243656] bg-[#0e1628] p-4">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <h3 className="font-semibold">Rotor efficiency</h3>
          <span className="text-xs text-[#8aa0c8]">Click a 3D rotor or use the sliders</span>
        </div>
        <div className="space-y-3">
          {telemetry.rotorEfficiency.map((efficiency, index) => (
            <label key={index} className="block">
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="font-medium">M{index + 1}</span>
                <span className="font-mono text-xs text-[#9fb0d0]">
                  {Math.round(efficiency * 100)}% · {healthLabel(efficiency)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(efficiency * 100)}
                onChange={(event) => onRotorEfficiency(index, Number(event.target.value) / 100)}
                className="h-6 w-full accent-[#3ee0c5]"
              />
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-[#243656] bg-[#0e1628] p-4">
        <h3 className="mb-3 font-semibold">Wind gusts and turbulence</h3>
        <div className="mb-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            aria-pressed={activeGust === "north"}
            className="min-h-11 rounded-lg bg-[#173056] px-3 py-2 text-sm aria-pressed:bg-[#7dd3fc] aria-pressed:text-[#062033]"
            onClick={() => onGust("north")}
          >
            North gust
          </button>
          <button
            type="button"
            aria-pressed={activeGust === "east"}
            className="min-h-11 rounded-lg bg-[#173056] px-3 py-2 text-sm aria-pressed:bg-[#7dd3fc] aria-pressed:text-[#062033]"
            onClick={() => onGust("east")}
          >
            East gust
          </button>
          <button
            type="button"
            aria-pressed={activeGust === "lateral"}
            className="min-h-11 rounded-lg bg-[#173056] px-3 py-2 text-sm aria-pressed:bg-[#7dd3fc] aria-pressed:text-[#062033]"
            onClick={() => onGust("lateral")}
          >
            Lateral gust
          </button>
        </div>
        <label className="mb-3 block text-sm">
          <div className="mb-1 flex justify-between">
            <span>Wind intensity</span>
            <span className="font-mono text-xs text-[#9fb0d0]">
              {telemetry.windIntensity.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={15}
            max={160}
            value={Math.round(telemetry.windIntensity * 100)}
            onChange={(event) => onWindIntensity(Number(event.target.value) / 100)}
            className="h-6 w-full accent-[#7dd3fc]"
          />
        </label>
        <button
          type="button"
          onClick={() => onTurbulence(!telemetry.turbulence)}
          className={`min-h-11 w-full rounded-lg px-3 py-2 text-sm font-medium ${
            telemetry.turbulence ? "bg-[#7dd3fc] text-[#062033]" : "bg-[#173056]"
          }`}
        >
          Turbulence {telemetry.turbulence ? "ON" : "OFF"}
        </button>
      </section>

      <section className="rounded-2xl border border-[#243656] bg-[#0e1628] p-4">
        <h3 className="mb-3 font-semibold">Scenario presets</h3>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={activePreset === "hover"}
            className="min-h-11 rounded-lg bg-[#173056] px-3 py-2 text-sm aria-pressed:bg-[#7dd3fc] aria-pressed:text-[#062033]"
            onClick={() => onPreset("hover")}
          >
            Normal Hover
          </button>
          <button
            type="button"
            aria-pressed={activePreset === "wind"}
            className="min-h-11 rounded-lg bg-[#173056] px-3 py-2 text-sm aria-pressed:bg-[#7dd3fc] aria-pressed:text-[#062033]"
            onClick={() => onPreset("wind")}
          >
            Wind Gust Only
          </button>
          <button
            type="button"
            aria-pressed={activePreset === "failure"}
            className="min-h-11 rounded-lg bg-[#173056] px-3 py-2 text-sm aria-pressed:bg-[#7dd3fc] aria-pressed:text-[#062033]"
            onClick={() => onPreset("failure")}
          >
            Single Rotor Failure
          </button>
          <button
            type="button"
            aria-pressed={activePreset === "wind-failure"}
            className="min-h-11 rounded-lg bg-[#173056] px-3 py-2 text-sm aria-pressed:bg-[#7dd3fc] aria-pressed:text-[#062033]"
            onClick={() => onPreset("wind-failure")}
          >
            Wind + Rotor Failure
          </button>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="mt-3 min-h-11 w-full rounded-lg border border-[#3ee0c5] px-3 py-2 text-sm font-semibold text-[#3ee0c5]"
        >
          Reset All
        </button>
      </section>

      <section className="rounded-2xl border border-[#243656] bg-[#0e1628] p-4">
        <h3 className="font-semibold">Cases from the paper</h3>
        <p className="mb-3 mt-1 text-sm text-[#b7c6e4]">
          {/* Section 4.2 event times. The article does not publish the wind. */}
          The four cases the paper simulates, at its times. Each one starts from hover with FTC on.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {PAPER_CASES.map((paperCase) => (
            <button
              key={paperCase}
              type="button"
              aria-pressed={telemetry.paperCase === paperCase}
              className={`min-h-11 rounded-lg px-3 py-2 text-sm ${
                telemetry.paperCase === paperCase ? "bg-[#7dd3fc] text-[#062033]" : "bg-[#173056]"
              }`}
              onClick={() => onPaperCase(paperCase)}
            >
              {paperCase}. {PAPER_SCENARIOS[paperCase].title}
            </button>
          ))}
        </div>
        {flown && (
          <div className="mt-3 text-sm leading-6 text-[#b7c6e4]">
            <p>
              <span className="font-mono text-[#e8eefc]">{telemetry.time.toFixed(1)} s</span> ·{" "}
              {schedule(flown)}
            </p>
            <p>In the paper: {flown.expected}</p>
          </div>
        )}
      </section>
    </div>
  );
}
