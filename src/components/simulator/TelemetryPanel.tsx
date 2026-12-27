import { PAPER_SCENARIOS, type PaperScenario } from "../../sim/paperScenarios";
import { HEALTH_COLORS } from "./healthColors";
import { InfoButton } from "./InfoButton";
import { LATCH_SAMPLES } from "../../sim/constants";
import type { Telemetry } from "../../sim/types";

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

interface TelemetryPanelProps {
  telemetry: Telemetry;
}

/** Rounds for display, and writes a rounded -0 as 0. */
function fixed(value: number, digits: number): string {
  const text = value.toFixed(digits);
  return Number(text) === 0 ? (0).toFixed(digits) : text;
}

function deg(rad: number): string {
  return `${fixed((rad * 180) / Math.PI, 1)}°`;
}

function bannerTone(telemetry: Telemetry): string {
  if (telemetry.diagnosis === "crash" || telemetry.diagnosis === "unstable") {
    return "border-[#ff5d73] bg-[#3a1420] text-[#ffd0d7]";
  }
  if (telemetry.diagnosis === "isolated") {
    return telemetry.ftcEnabled
      ? "border-[#3ee0c5] bg-[#0d2b28] text-[#c9fff4]"
      : "border-[#f5b942] bg-[#33260d] text-[#ffe7b0]";
  }
  if (telemetry.diagnosis === "wind" || telemetry.diagnosis === "isolating") {
    return "border-[#7dd3fc] bg-[#10263a] text-[#d7f1ff]";
  }
  return "border-[#243656] bg-[#0e1628] text-[#dce7fb]";
}

export function DiagnosisBanner({ telemetry }: TelemetryPanelProps) {
  const flown = telemetry.paperCase === null ? null : PAPER_SCENARIOS[telemetry.paperCase];

  return (
    <div
      className={`flex min-h-[74px] lg:min-h-16 min-w-0 flex-1 flex-col justify-center rounded-2xl border px-4 py-1.5 ${bannerTone(telemetry)}`}
    >
      {!flown && <p className="text-xs opacity-80">Live diagnosis</p>}
      <p className="font-semibold leading-snug lg:text-lg lg:leading-snug">
        {telemetry.diagnosisText}
      </p>
      {flown && (
        <p className="text-xs leading-snug">
          <span className="font-mono">{telemetry.time.toFixed(1)} s</span> · {schedule(flown)} In
          the paper: {flown.expected}
        </p>
      )}
    </div>
  );
}

export function AttitudeReadout({ telemetry }: TelemetryPanelProps) {
  return (
    <dl className="grid shrink-0 grid-cols-3 gap-2">
      {[
        ["Roll", deg(telemetry.roll)],
        ["Pitch", deg(telemetry.pitch)],
        ["Altitude", `${telemetry.altitude.toFixed(2)} m`],
      ].map(([label, value]) => (
        <div
          key={label}
          className="flex flex-col justify-center rounded-xl border border-[#243656] bg-[#0e1628] px-2 py-1.5 sm:px-3 lg:px-2.5 "
        >
          <dt className="text-xs text-[#8aa0c8]">{label}</dt>
          <dd className="whitespace-nowrap font-mono text-base">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-[#1a2a48]">
      <div
        className="h-full rounded-full"
        style={{ width: `${Math.min(1, Math.max(0, value)) * 100}%`, background: color }}
      />
    </div>
  );
}

const CARD = "min-w-0 rounded-2xl border border-[#243656] bg-[#0e1628] px-4 py-2.5 short:py-1.5";
const ROW =
  "grid grid-cols-[1.5rem_minmax(0,1fr)_3.75rem_3.75rem] items-center gap-2 text-xs leading-5 lg:leading-[18px] short:leading-4";

export function IsolationPanel({ telemetry }: TelemetryPanelProps) {
  const latchActive = telemetry.latched.some(Boolean);
  const latchProgress = Math.max(...telemetry.persistence);

  return (
    <section className={CARD}>
      <div className="flex items-center">
        {/* Cosines are eq. (13). The latch badge is the §3.2 persistence test. */}
        <h3 className="text-sm font-semibold">Direction-cosine isolation</h3>
        <InfoButton topic="direction-cosine isolation" className="-my-3">
          <p>
            Each cosine says how closely the residual points along that rotor&apos;s signature. ε̂ is
            the estimated loss of efficiency.
          </p>
          <p>
            A rotor is latched once the alignment holds for {LATCH_SAMPLES} samples. The latch then
            stays on, as an anti-reduction barrier.
          </p>
        </InfoButton>
        <span
          className={`ml-auto whitespace-nowrap rounded-full px-2 text-xs font-semibold leading-5 ${
            latchActive ? "bg-[#3ee0c5] text-[#06211c]" : "bg-[#173056] text-[#d5e4ff]"
          }`}
        >
          {latchActive ? "Latch ON" : `Latching ${Math.round(latchProgress * 100)}%`}
        </span>
      </div>
      <div className={`${ROW} text-[#9fb0d0]`}>
        <span className="col-start-3 text-right">cosine</span>
        <span className="text-right">loss ε̂</span>
      </div>
      {telemetry.directionCosines.map((cosine, index) => (
        <div key={index} className={ROW}>
          <span>M{index + 1}</span>
          <Bar value={cosine} color="#7dd3fc" />
          <span className="text-right font-mono">{fixed(cosine, 2)}</span>
          <span className="text-right font-mono">{telemetry.estimatedLoss[index]!.toFixed(2)}</span>
        </div>
      ))}
    </section>
  );
}

export function ThrustPanel({ telemetry }: TelemetryPanelProps) {
  const isolated = telemetry.allocationReconfigured ? telemetry.isolatedRotor : null;

  return (
    <section className={CARD}>
      <div className="flex min-h-5 items-center">
        <h3 className="text-sm font-semibold">Thrust allocation</h3>
        {isolated !== null && (
          <span className="ml-auto whitespace-nowrap rounded-full bg-[#3ee0c5] px-2 text-xs font-semibold leading-5 text-[#06211c]">
            M{isolated + 1} isolated
          </span>
        )}
      </div>
      <div className={`${ROW} text-[#9fb0d0]`}>
        <span className="col-start-3 text-right">actual</span>
        <span className="text-right">command</span>
      </div>
      {telemetry.rotorThrust.map((thrust, index) => (
        <div key={index} className={ROW}>
          <span>M{index + 1}</span>
          <Bar value={thrust / 6.8} color={HEALTH_COLORS[telemetry.rotorHealth[index]!]} />
          <span className="text-right font-mono">{thrust.toFixed(2)} N</span>
          <span className="text-right font-mono">
            {telemetry.rotorCommand[index]!.toFixed(2)} N
          </span>
        </div>
      ))}
    </section>
  );
}
