import { LATCH_SAMPLES } from "../../sim/constants";
import type { Telemetry } from "../../sim/types";

interface TelemetryPanelProps {
  telemetry: Telemetry;
}

function deg(rad: number): string {
  return `${((rad * 180) / Math.PI).toFixed(1)}°`;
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
  return (
    <div className={`rounded-2xl border px-4 py-3 ${bannerTone(telemetry)}`}>
      <p className="text-xs uppercase tracking-[0.18em] opacity-80">Live diagnosis</p>
      <p className="text-lg font-semibold">{telemetry.diagnosisText}</p>
    </div>
  );
}

export function TelemetryPanel({ telemetry }: TelemetryPanelProps) {
  const latchActive = telemetry.latched.some(Boolean);
  const latchProgress = Math.max(...telemetry.persistence);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#243656] bg-[#0e1628] p-4">
        <div className="mb-3 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          {/* Cosines are eq. (13). The latch badge is the §3.2 persistence test. */}
          <h3 className="font-semibold">Direction-cosine isolation</h3>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              latchActive ? "bg-[#3ee0c5] text-[#06211c]" : "bg-[#173056] text-[#d5e4ff]"
            }`}
          >
            {latchActive
              ? "Temporal latch ON · anti-reduction barrier"
              : `Latching ${Math.round(latchProgress * 100)}% of ${LATCH_SAMPLES} samples`}
          </span>
        </div>
        <div className="space-y-2">
          {telemetry.directionCosines.map((cosine, index) => (
            <div key={index}>
              <div className="mb-1 flex justify-between text-xs">
                <span>M{index + 1} cosine</span>
                <span className="font-mono">
                  {cosine.toFixed(2)} · ε̂ {telemetry.estimatedLoss[index]!.toFixed(2)}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#132038]">
                <div
                  className="h-full rounded-full bg-[#7dd3fc]"
                  style={{ width: `${Math.max(0, cosine) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-[#243656] bg-[#0e1628] p-4">
        <h3 className="mb-3 font-semibold">Thrust allocation</h3>
        <div className="space-y-2">
          {telemetry.rotorThrust.map((thrust, index) => (
            <div key={index}>
              <div className="mb-1 flex justify-between text-xs">
                <span>
                  M{index + 1}{" "}
                  {telemetry.allocationReconfigured && telemetry.isolatedRotor === index
                    ? "· isolated"
                    : ""}
                </span>
                <span className="font-mono">
                  {thrust.toFixed(2)} N / cmd {telemetry.rotorCommand[index]!.toFixed(2)} N
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#132038]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, (thrust / 6.8) * 100)}%`,
                    background:
                      telemetry.rotorHealth[index] === "failed"
                        ? "#ff5d73"
                        : telemetry.rotorHealth[index] === "weakened"
                          ? "#f5b942"
                          : "#3ee0c5",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-3 gap-2">
        {[
          ["Roll", deg(telemetry.roll)],
          ["Pitch", deg(telemetry.pitch)],
          ["Altitude", `${telemetry.altitude.toFixed(2)} m`],
        ].map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-xl border border-[#243656] bg-[#0e1628] px-2 py-3 sm:px-3"
          >
            <p className="text-[10px] uppercase tracking-[0.08em] text-[#8aa0c8] sm:text-xs sm:tracking-[0.16em]">
              {label}
            </p>
            <p className="mt-1 font-mono text-base sm:text-lg">{value}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
