import { Pause, Play } from "lucide-react";
import { PAPER_SCENARIOS } from "../../sim/paperScenarios";
import type { Telemetry } from "../../sim/types";
import { HEALTH_COLORS } from "./healthColors";
import { schedule } from "./schedule";

/** Seconds the timeline shows: every event of the paper's cases, and what follows the last. */
const TIMELINE_SECONDS = 40;

const at = (seconds: number) =>
  `${(Math.min(seconds, TIMELINE_SECONDS) / TIMELINE_SECONDS) * 100}%`;

interface PlayerBarProps {
  telemetry: Telemetry;
  paused: boolean;
  onPause: (paused: boolean) => void;
}

/** Stops and starts the simulated time and, in a case from the paper, shows where it is. */
export function PlayerBar({ telemetry, paused, onPause }: PlayerBarProps) {
  const flown = telemetry.paperCase === null ? null : PAPER_SCENARIOS[telemetry.paperCase];
  const Icon = paused ? Play : Pause;

  return (
    <div
      className={`pointer-events-none flex items-center rounded-xl bg-[#0d1b2e]/90 ${flown ? "" : "w-fit"}`}
    >
      <button
        type="button"
        aria-label={paused ? "Resume" : "Pause"}
        onClick={() => onPause(!paused)}
        className="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-xl hover:bg-[#1b3a68]"
      >
        <Icon aria-hidden="true" className="size-4 fill-current" />
      </button>
      <span className="w-14 shrink-0 whitespace-nowrap pr-2 text-right font-mono text-xs">
        {telemetry.time.toFixed(1)} s
      </span>
      {flown && (
        <div role="img" aria-label={`Timeline. ${schedule(flown)}`} className="mx-3 h-8 flex-1">
          <div className="relative h-4 text-[11px] leading-4">
            {flown.wind && (
              <span className="absolute text-[#7dd3fc]" style={{ left: at(flown.wind[0]) }}>
                Wind
              </span>
            )}
            {flown.failure !== null && (
              <span
                className="absolute whitespace-nowrap text-[#ff8a9a]"
                style={{ left: at(flown.failure) }}
              >
                M1 stops
              </span>
            )}
          </div>
          <div className="relative mt-1 h-2 rounded-full bg-[#2a3d63]">
            {flown.wind && (
              <div
                className="absolute inset-y-0 bg-[#7dd3fc]/60"
                style={{ left: at(flown.wind[0]), right: `calc(100% - ${at(flown.wind[1])})` }}
              />
            )}
            {flown.failure !== null && (
              <div
                className="absolute -inset-y-0.5 w-[3px] rounded-full"
                style={{ left: at(flown.failure), background: HEALTH_COLORS.failed }}
              />
            )}
            <div
              data-testid="playhead"
              className="absolute -top-1 size-4 -translate-x-1/2 rounded-full border-2 border-[#0d1b2e] bg-white"
              style={{ left: at(telemetry.time) }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
