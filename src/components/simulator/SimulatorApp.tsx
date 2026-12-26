import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { ControlPanel } from "./ControlPanel";
import { HexacopterScene } from "./HexacopterScene";
import { ResidualChart } from "./ResidualChart";
import { DiagnosisBanner, TelemetryPanel } from "./TelemetryPanel";
import { useSimulation } from "../../hooks/useSimulation";

export default function App() {
  const sim = useSimulation();
  const crashNotified = useRef(false);
  const crashToast = useRef<string | number | undefined>(undefined);

  useEffect(() => {
    if (sim.telemetry.crashed && !crashNotified.current) {
      crashToast.current = toast.error("Hexacopter crashed", {
        description: "Press Reset All to recover the hover.",
        duration: Infinity,
        closeButton: true,
        // The colours of the crash banner, because the library's red on pink is hard to read.
        // Its own close button is 20 px, too small to tap.
        classNames: {
          toast: "border-[#ff5d73]! bg-[#3a1420]! pr-14! text-[#ffd0d7]!",
          description: "text-[#ffd0d7]!",
          closeButton:
            "left-auto! right-1! top-1/2! size-11! -translate-y-1/2! transform-none! border-0! bg-transparent! text-[#ffd0d7]! [&>svg]:size-5",
        },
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

  return (
    <div className="min-h-screen bg-[#070b14] text-[#e8eefc]">
      <header className="border-b border-[#243656] bg-[#0b1324]/90 px-4 py-4 md:px-6">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-[#3ee0c5]">
              Directional residual analysis · hexacopter FTC
            </p>
            <h1 className="mt-1 text-2xl font-semibold md:text-3xl">
              Hovering hexacopter fault-tolerant control
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#b7c6e4]">
              Interactive demonstration of actuator fault-tolerant control under wind disturbances,
              based on Otálora, Gil-Martínez, Rico-Azagra, Nájera and Elvira,
              <span className="italic"> Jornadas de Automática</span>, No. 47, 2026.
            </p>
          </div>
          <a
            href="https://doi.org/10.17979/ja-cea.2026.47.13880"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-sm text-[#7dd3fc] underline-offset-4 hover:underline"
          >
            DOI: 10.17979/ja-cea.2026.47.13880
          </a>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1600px] gap-4 px-4 py-4 md:px-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(340px,0.8fr)]">
        <div className="min-w-0 space-y-4">
          <DiagnosisBanner telemetry={sim.telemetry} />
          <div className="h-[360px] sm:h-[460px] md:h-[560px]">
            <HexacopterScene
              sim={sim.sim}
              telemetry={sim.telemetry}
              onCycleRotor={sim.cycleRotor}
            />
          </div>
          <section className="rounded-2xl border border-[#243656] bg-[#0e1628] p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Directional residual vector</h2>
                <p className="text-sm text-[#9fb0d0]">
                  {/* Residual r of eq. (10), drawn against the signatures of eq. (12). */}
                  The white arrow is the live residual. A motor fault holds it on one M1–M6 ray;
                  wind makes it wander without a persistent alignment.
                </p>
              </div>
            </div>
            <ResidualChart telemetry={sim.telemetry} />
          </section>
        </div>

        <div className="min-w-0 space-y-4">
          <ControlPanel
            telemetry={sim.telemetry}
            activePreset={sim.activePreset}
            onFtc={sim.setFtcEnabled}
            onTurbulence={sim.setTurbulence}
            onWindIntensity={sim.setWindIntensity}
            onRotorEfficiency={sim.setRotorEfficiency}
            onGust={sim.triggerGust}
            onPreset={sim.applyPreset}
            onPaperCase={sim.startPaperCase}
            onReset={sim.resetAll}
          />
          <TelemetryPanel telemetry={sim.telemetry} />
        </div>
      </main>
    </div>
  );
}
