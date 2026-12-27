import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ControlPanel } from "./ControlPanel";
import { HexacopterScene } from "./HexacopterScene";
import { InfoButton } from "./InfoButton";
import { PlayerBar } from "./PlayerBar";
import { ResidualChart } from "./ResidualChart";
import { AttitudeReadout, DiagnosisBanner, IsolationPanel, ThrustPanel } from "./TelemetryPanel";
import { useSimulation } from "../../hooks/useSimulation";

const TABS = [
  ["controls", "Controls"],
  ["state", "Current state"],
] as const;

export default function App() {
  const sim = useSimulation();
  const [tab, setTab] = useState<"controls" | "state">("controls");
  const main = useRef<HTMLElement>(null);
  const crashNotified = useRef(false);
  const crashToast = useRef<string | number | undefined>(undefined);

  useEffect(() => {
    if (sim.telemetry.crashed && !crashNotified.current) {
      crashToast.current = toast.error("Hexacopter crashed", {
        description: "Press Reset All to recover the hover.",
        duration: Infinity,
        closeButton: true,
      });
    } else if (!sim.telemetry.crashed && crashNotified.current) {
      toast.dismiss(crashToast.current);
    }
    crashNotified.current = sim.telemetry.crashed;
  }, [sim.telemetry.crashed]);

  useEffect(
    () => () => {
      if (crashToast.current !== undefined) toast.dismiss(crashToast.current);
    },
    [],
  );

  // On a phone the two groups share one place, so the vehicle stays in sight above them.
  const shownOnPhone = (group: "controls" | "state") => (group === tab ? "" : "max-lg:hidden");

  const showGroup = (group: "controls" | "state") => {
    setTab(group);
    // Start at the top of the group, not as far down as the other one was scrolled.
    const top = main.current?.offsetTop ?? 0;
    if (window.scrollY > top) window.scrollTo({ top });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#070b14] text-[#e8eefc]">
      <header className="border-b border-[#243656] bg-[#0b1324]">
        <div className="mx-auto flex max-w-[1760px] items-center px-4">
          <h1 className="text-base font-semibold leading-tight lg:text-lg">
            Hovering hexacopter fault-tolerant control
          </h1>
          <InfoButton topic="this simulator">
            <p>
              Interactive demonstration of actuator fault-tolerant control under wind disturbances,
              based on Otálora, Gil-Martínez, Rico-Azagra, Nájera and Elvira,
              <span className="italic"> Jornadas de Automática</span>, No. 47, 2026.
            </p>
          </InfoButton>
          <a
            href="https://doi.org/10.17979/ja-cea.2026.47.13880"
            target="_blank"
            rel="noreferrer"
            aria-label="Paper, DOI: 10.17979/ja-cea.2026.47.13880"
            className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-end whitespace-nowrap text-sm text-[#7dd3fc] underline-offset-4 hover:underline"
          >
            Paper<span className="hidden sm:inline">, DOI: 10.17979/ja-cea.2026.47.13880</span>
          </a>
        </div>
      </header>

      <main
        ref={main}
        className="mx-auto grid w-full max-w-[1760px] flex-1 grid-cols-1 content-start gap-2 p-2 lg:grid-cols-[minmax(340px,384px)_minmax(0,1.35fr)_minmax(0,0.25fr)_minmax(252px,0.75fr)] lg:grid-rows-[auto_auto_minmax(190px,1fr)_auto] lg:content-stretch lg:px-4 short:gap-1.5"
      >
        <div className="z-10 -m-2 flex flex-col gap-2 bg-[#070b14] p-2 tall:sticky tall:top-0 lg:contents">
          <div className="lg:col-span-2 lg:col-start-2 lg:row-start-2">
            <DiagnosisBanner telemetry={sim.telemetry} />
          </div>
          <div className="relative h-[clamp(180px,34dvh,460px)] lg:col-start-2 lg:row-start-3 lg:h-auto">
            <div className="absolute inset-0">
              <HexacopterScene
                sim={sim.sim}
                telemetry={sim.telemetry}
                paused={sim.paused}
                onCycleRotor={sim.cycleRotor}
              />
            </div>
            <div className="pointer-events-none absolute inset-x-2 bottom-2">
              <PlayerBar telemetry={sim.telemetry} paused={sim.paused} onPause={sim.setPaused} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0e1628] p-1 lg:hidden">
            {TABS.map(([group, label]) => (
              <button
                key={group}
                type="button"
                aria-pressed={tab === group}
                onClick={() => showGroup(group)}
                className="min-h-11 rounded-lg text-sm font-semibold text-[#b7c6e4] aria-pressed:bg-[#24406b] aria-pressed:text-white"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`flex flex-col gap-2 lg:col-start-1 lg:row-span-4 lg:row-start-1 short:gap-1.5 ${shownOnPhone("controls")}`}
        >
          <h2 className="text-sm font-semibold max-lg:sr-only">
            Controls <span className="font-normal text-[#9fb0d0]">what you change</span>
          </h2>
          <ControlPanel
            telemetry={sim.telemetry}
            activePreset={sim.activePreset}
            activeGust={sim.activeGust}
            onFtc={sim.setFtcEnabled}
            onTurbulence={sim.setTurbulence}
            onWindIntensity={sim.setWindIntensity}
            onRotorEfficiency={sim.setRotorEfficiency}
            onGust={sim.triggerGust}
            onPreset={sim.applyPreset}
            onPaperCase={sim.startPaperCase}
            onReset={sim.resetAll}
          />
        </div>

        <div className={`grid gap-2 md:max-lg:grid-cols-2 lg:contents ${shownOnPhone("state")}`}>
          <h2 className="text-sm font-semibold max-lg:sr-only lg:col-span-3 lg:col-start-2 lg:row-start-1">
            Current state{" "}
            <span className="font-normal text-[#9fb0d0]">what the simulation reports</span>
          </h2>
          <div className="md:max-lg:col-span-2 lg:col-start-4 lg:row-start-2 lg:grid">
            <AttitudeReadout telemetry={sim.telemetry} />
          </div>
          <section className="flex min-w-0 flex-col rounded-2xl border border-[#243656] bg-[#0e1628] p-2 max-lg:h-[300px] md:max-lg:col-span-2 lg:col-span-2 lg:col-start-3 lg:row-start-3">
            <div className="flex min-h-7 items-center pl-2">
              <h3 className="text-sm font-semibold">Directional residual vector</h3>
              <InfoButton topic="the directional residual vector" side="top" className="-my-3">
                {/* Residual r of eq. (10), drawn against the signatures of eq. (12). */}
                <p>
                  The white arrow is the live residual. A motor fault holds it on one M1–M6 ray;
                  wind makes it wander without a persistent alignment.
                </p>
              </InfoButton>
            </div>
            <div className="relative flex-1">
              <ResidualChart telemetry={sim.telemetry} />
            </div>
          </section>
          <div className="min-w-0 lg:col-start-2 lg:row-start-4 lg:grid">
            <IsolationPanel telemetry={sim.telemetry} />
          </div>
          <div className="min-w-0 lg:col-span-2 lg:col-start-3 lg:row-start-4 lg:grid">
            <ThrustPanel telemetry={sim.telemetry} />
          </div>
        </div>
      </main>
    </div>
  );
}
