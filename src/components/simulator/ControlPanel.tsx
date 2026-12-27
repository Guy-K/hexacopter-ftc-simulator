import type { ReactNode } from "react";
import { HEALTH_COLORS } from "./healthColors";
import { ToggleSwitch } from "./ToggleSwitch";
import { InfoButton } from "./InfoButton";
import { PAPER_CASES, PAPER_SCENARIOS } from "../../sim/paperScenarios";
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

const PRESETS: ReadonlyArray<readonly [ScenarioPreset, string]> = [
  ["hover", "Normal Hover"],
  ["wind", "Wind Gust Only"],
  ["failure", "Single Rotor Failure"],
  ["wind-failure", "Wind + Rotor Failure"],
];

const GUSTS: ReadonlyArray<readonly [GustDirection, string]> = [
  ["north", "North gust"],
  ["east", "East gust"],
  ["lateral", "Lateral gust"],
];

function healthLabel(efficiency: number): string {
  if (efficiency <= 0.05) return "Failed";
  if (efficiency < 0.95) return "Weakened";
  return "Healthy";
}

function healthTone(efficiency: number): string {
  if (efficiency <= 0.05) return "text-[#ff8a9a]";
  if (efficiency < 0.95) return "text-[#f5b942]";
  return "text-[#9fb0d0]";
}

function GroupTitle({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-1 flex min-h-5 items-center gap-1">
      <h3 className="text-sm font-semibold">{title}</h3>
      {hint && <span className="text-xs text-[#9fb0d0]">{hint}</span>}
      {children}
    </div>
  );
}

function Choice({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="min-h-11 rounded-lg bg-[#1b3a68] px-1.5 text-[13px] leading-tight hover:bg-[#24497f] aria-pressed:bg-[#7dd3fc] aria-pressed:text-[#062033] short:min-h-9 roomy:min-h-14 roomy:text-sm"
    >
      {children}
    </button>
  );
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
  const intensity = Math.round(telemetry.windIntensity * 100);

  return (
    <div className="flex flex-1 flex-col justify-between gap-2 rounded-2xl border border-[#2f5f73] bg-[#0d1a2e] p-3 short:gap-1 short:py-2">
      <section className="flex items-center gap-1">
        <h3 className="text-sm font-semibold leading-tight">Fault-tolerant control</h3>
        <InfoButton topic="fault-tolerant control">
          <p>
            With FTC on, a persistent residual aligned with one rotor is isolated and the
            pseudoinverse mixer reallocates thrust.
          </p>
          <p>Wind gusts raise the residual without latching a false motor fault.</p>
        </InfoButton>
        <div className="ml-auto">
          <ToggleSwitch
            label="Fault-tolerant control"
            hideLabel
            checked={telemetry.ftcEnabled}
            onChange={onFtc}
          />
        </div>
        <button
          type="button"
          onClick={onReset}
          className="ml-1 min-h-11 shrink-0 whitespace-nowrap rounded-lg border border-[#6f86b0] px-3 text-sm font-semibold hover:bg-[#1b3a68] short:min-h-9"
        >
          Reset All
        </button>
      </section>

      <section>
        <GroupTitle title="Scenarios" />
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map(([preset, label]) => (
            <Choice key={preset} pressed={activePreset === preset} onClick={() => onPreset(preset)}>
              {label}
            </Choice>
          ))}
        </div>
      </section>

      <section>
        <GroupTitle title="Cases from the paper">
          <InfoButton topic="the cases from the paper" className="-my-3">
            {/* Section 4.2 event times. The article does not publish the wind. */}
            <p>
              The four cases the paper simulates, at its times. Each one starts from hover with FTC
              on.
            </p>
          </InfoButton>
        </GroupTitle>
        <div className="grid grid-cols-2 gap-1.5">
          {PAPER_CASES.map((paperCase) => (
            <Choice
              key={paperCase}
              pressed={telemetry.paperCase === paperCase}
              onClick={() => onPaperCase(paperCase)}
            >
              {paperCase}. {PAPER_SCENARIOS[paperCase].title}
            </Choice>
          ))}
        </div>
      </section>

      <section>
        <GroupTitle title="Rotor efficiency" hint="or click a rotor in the 3D view" />
        <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3 sm:gap-x-3 roomy:grid-cols-2 roomy:gap-x-4 roomy:gap-y-2">
          {telemetry.rotorEfficiency.map((efficiency, index) => (
            <label key={index} className="block min-h-11 short:min-h-10">
              <div className="flex items-baseline justify-between gap-1 text-xs">
                <span className="font-semibold">M{index + 1}</span>
                <span className={`whitespace-nowrap ${healthTone(efficiency)}`}>
                  {healthLabel(efficiency)} {Math.round(efficiency * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(efficiency * 100)}
                onChange={(event) => onRotorEfficiency(index, Number(event.target.value) / 100)}
                style={{ accentColor: HEALTH_COLORS[telemetry.rotorHealth[index]!] }}
                className="h-6 w-full"
              />
            </label>
          ))}
        </div>
      </section>

      <section>
        <GroupTitle title="Wind" />
        <div className="grid grid-cols-3 gap-1.5">
          {GUSTS.map(([gust, label]) => (
            <Choice key={gust} pressed={activeGust === gust} onClick={() => onGust(gust)}>
              {label}
            </Choice>
          ))}
        </div>
        <div className="mt-1.5 flex items-center gap-4 short:mt-0.5">
          <ToggleSwitch label="Turbulence" checked={telemetry.turbulence} onChange={onTurbulence} />
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-xs short:min-h-9">
            <span>Intensity</span>
            <input
              type="range"
              aria-label="Wind intensity"
              min={15}
              max={160}
              value={intensity}
              aria-valuetext={`${intensity}%`}
              onChange={(event) => onWindIntensity(Number(event.target.value) / 100)}
              className="h-6 min-w-0 flex-1 accent-[#7dd3fc]"
            />
            <span className="w-9 text-right font-mono text-[#9fb0d0]">{intensity}%</span>
          </label>
        </div>
      </section>
    </div>
  );
}
