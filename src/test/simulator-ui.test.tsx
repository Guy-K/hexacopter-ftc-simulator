import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ControlPanel } from "@/components/simulator/ControlPanel";
import { HEALTH_COLORS } from "@/components/simulator/healthColors";
import { ResidualChart } from "@/components/simulator/ResidualChart";
import SimulatorApp from "@/components/simulator/SimulatorApp";
import {
  AttitudeReadout,
  DiagnosisBanner,
  IsolationPanel,
  ThrustPanel,
} from "@/components/simulator/TelemetryPanel";
import { useSimulation } from "@/hooks/useSimulation";
import { HexacopterSim } from "@/sim/simulator";
import { toast } from "sonner";

// jsdom has no WebGL. The browser tests in e2e/ draw the real scene.
vi.mock("@/components/simulator/HexacopterScene", () => ({
  HexacopterScene: ({ onCycleRotor }: { onCycleRotor: (index: number) => void }) => (
    <button onClick={() => onCycleRotor(1)}>Rotor M2 in the scene</button>
  ),
}));

let frames: FrameRequestCallback[];
let now: number;

/** Runs the animation loop as a browser would, at 50 frames a second. */
function play(seconds: number) {
  act(() => {
    for (let i = 0; i < seconds * 50; i += 1) {
      now += 20;
      frames.splice(0).forEach((frame) => frame(now));
    }
  });
}

beforeEach(() => {
  frames = [];
  now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", () => frames.splice(0));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function flown(seconds: number, prepare: (sim: HexacopterSim) => void) {
  const sim = new HexacopterSim();
  prepare(sim);
  for (let i = 0; i < seconds * 100; i += 1) sim.step();
  return sim.getTelemetry();
}

const ftc = () => screen.getByRole("switch", { name: "Fault-tolerant control" });
const turbulence = () => screen.getByRole("switch", { name: "Turbulence" });

describe("the simulator page", () => {
  it("highlights each gust direction exclusively and clears when the pulse expires", () => {
    render(<SimulatorApp />);
    const names = ["North gust", "East gust", "Lateral gust"];
    for (const name of names) {
      fireEvent.click(screen.getByRole("button", { name }));
      for (const other of names) {
        expect(screen.getByRole("button", { name: other })).toHaveAttribute(
          "aria-pressed",
          String(other === name),
        );
      }
      expect(screen.getByText("External Wind Disturbance — No False Trigger")).toBeInTheDocument();
    }
    fireEvent.click(turbulence());
    play(1.5);
    expect(screen.getByRole("button", { name: "Lateral gust" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    play(0.4);
    for (const name of names) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
    expect(turbulence()).toBeChecked();
  });

  it.each(["Reset All", "Normal Hover", "Wind Gust Only", "1. Wind, no failure"])(
    "%s clears manual gust selection",
    (name) => {
      render(<SimulatorApp />);
      fireEvent.click(screen.getByRole("button", { name: "East gust" }));
      expect(screen.getByRole("button", { name: "East gust" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      fireEvent.click(screen.getByRole("button", { name }));
      for (const gust of ["North gust", "East gust", "Lateral gust"]) {
        expect(screen.getByRole("button", { name: gust })).toHaveAttribute("aria-pressed", "false");
      }
    },
  );

  it("retriggering the same gust restarts its selection duration", () => {
    const { result } = renderHook(() => useSimulation());
    act(() => result.current.triggerGust("north"));
    play(1.5);
    act(() => result.current.triggerGust("north"));
    play(0.5);
    expect(result.current.activeGust).toBe("north");
    play(1.4);
    expect(result.current.activeGust).toBeNull();
  });

  it("highlights only the activated preset and clears it for paper cases and reset", () => {
    render(<SimulatorApp />);
    const names = [
      "Normal Hover",
      "Wind Gust Only",
      "Single Rotor Failure",
      "Wind + Rotor Failure",
    ];
    const paper = [
      "1. Wind, no failure",
      "2. Failure, no wind",
      "3. Failure, then wind",
      "4. Wind, then failure",
    ];
    for (const name of names) {
      fireEvent.click(screen.getByRole("button", { name }));
      play(0.1);
      for (const other of names) {
        expect(screen.getByRole("button", { name: other })).toHaveAttribute(
          "aria-pressed",
          String(other === name),
        );
      }
      for (const other of paper) {
        expect(screen.getByRole("button", { name: other })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
      }
    }
    fireEvent.click(screen.getByRole("button", { name: "2. Failure, no wind" }));
    for (const name of names) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
    expect(screen.getByRole("button", { name: "2. Failure, no wind" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "4. Wind, then failure" }));
    expect(screen.getByRole("button", { name: "2. Failure, no wind" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "4. Wind, then failure" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Normal Hover" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset All" }));
    expect(screen.getByRole("button", { name: "Normal Hover" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "4. Wind, then failure" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("notifies once per crash, dismisses on reset, and notifies for the next crash", () => {
    const notify = vi.spyOn(toast, "error").mockReturnValue("crash-test");
    const dismiss = vi.spyOn(toast, "dismiss");
    render(<SimulatorApp />);
    expect(notify).not.toHaveBeenCalled();
    const crash = () => {
      fireEvent.click(ftc());
      fireEvent.change(screen.getByLabelText(/^M5/), { target: { value: "0" } });
      play(4);
      expect(screen.getByText("Crash — press Reset All to recover the hover")).toBeInTheDocument();
    };
    crash();
    expect(notify).toHaveBeenCalledExactlyOnceWith(
      "Hexacopter crashed",
      expect.objectContaining({
        description: "Press Reset All to recover the hover.",
        duration: Infinity,
        closeButton: true,
      }),
    );
    play(2);
    expect(notify).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Reset All" }));
    expect(dismiss).toHaveBeenCalledWith("crash-test");
    fireEvent.click(ftc());
    crash();
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("dismisses the crash notice when every rotor is repaired, then notifies again", () => {
    const notify = vi.spyOn(toast, "error").mockReturnValue("crash-repair");
    const dismiss = vi.spyOn(toast, "dismiss");
    render(<SimulatorApp />);
    fireEvent.click(ftc());
    fireEvent.change(screen.getByLabelText(/^M5/), { target: { value: "0" } });
    play(4);
    expect(notify).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/^M5/), { target: { value: "100" } });
    play(0.2);
    expect(
      screen.queryByText("Crash — press Reset All to recover the hover"),
    ).not.toBeInTheDocument();
    expect(dismiss).toHaveBeenCalledWith("crash-repair");

    fireEvent.change(screen.getByLabelText(/^M5/), { target: { value: "0" } });
    play(4);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("dismisses a crash toast when the page unmounts", () => {
    vi.spyOn(toast, "error").mockReturnValue("crash-unmount");
    const dismiss = vi.spyOn(toast, "dismiss");
    const { unmount } = render(<SimulatorApp />);
    fireEvent.click(ftc());
    fireEvent.change(screen.getByLabelText(/^M5/), { target: { value: "0" } });
    play(4);

    unmount();

    expect(dismiss).toHaveBeenCalledWith("crash-unmount");
  });

  it("isolates a rotor failed by its slider, and resets", () => {
    render(<SimulatorApp />);
    play(0.5);
    expect(screen.getByText("Nominal")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^M3/), { target: { value: "0" } });
    expect(screen.getByLabelText(/^M3/)).toHaveValue("0");
    play(3);
    expect(
      screen.getByText("Fault Isolated: Rotor M3 — Allocation Reconfigured"),
    ).toBeInTheDocument();
    expect(screen.getByText("Latch ON")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset All" }));
    expect(screen.getByText("Nominal")).toBeInTheDocument();
    expect(screen.getByLabelText(/^M3/)).toHaveValue("100");
  });

  it("cycles a rotor that is clicked in the scene", () => {
    render(<SimulatorApp />);

    fireEvent.click(screen.getByRole("button", { name: "Rotor M2 in the scene" }));

    expect(screen.getByLabelText(/^M2/)).toHaveValue("50");
    expect(screen.getByText("Weakened 50%")).toBeInTheDocument();
  });

  it("passes the wind controls on to the simulation", () => {
    render(<SimulatorApp />);

    fireEvent.change(screen.getByLabelText(/Wind intensity/), { target: { value: "120" } });
    expect(screen.getByText("120%")).toBeInTheDocument();
    fireEvent.click(turbulence());
    expect(turbulence()).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "North gust" }));
    expect(screen.getByText("External Wind Disturbance — No False Trigger")).toBeInTheDocument();
  });

  it("keeps fault-tolerant control off through a preset and a reset", () => {
    render(<SimulatorApp />);

    fireEvent.click(ftc());
    fireEvent.click(screen.getByRole("button", { name: "Single Rotor Failure" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset All" }));

    expect(ftc()).not.toBeChecked();
  });
});

describe("the (i) buttons", () => {
  const name = "About fault-tolerant control";
  const text = /pseudoinverse mixer reallocates thrust/;

  it("keep the explanation out of sight until it is asked for", async () => {
    render(<SimulatorApp />);
    expect(screen.queryByText(text)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.getByRole("dialog", { name })).toHaveTextContent(text);

    fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  });

  it("open on hover with a mouse, and stay open after a click", () => {
    vi.useFakeTimers();
    render(<SimulatorApp />);
    const button = screen.getByRole("button", { name });
    const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    const shown = screen.getByText(text);
    // On the way from the button to the text, it must not vanish.
    fireEvent.pointerLeave(button);
    pass(50);
    fireEvent.pointerEnter(shown.parentElement!, { pointerType: "mouse" });
    pass(500);
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.pointerLeave(shown.parentElement!);
    pass(500);
    expect(screen.queryByText(text)).not.toBeInTheDocument();

    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    fireEvent.click(button);
    fireEvent.pointerLeave(button);
    pass(500);
    expect(screen.getByText(text)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("do not open when a finger only brushes past", () => {
    render(<SimulatorApp />);
    fireEvent.pointerEnter(screen.getByRole("button", { name }), { pointerType: "touch" });
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  });
});

describe("the phone's switch between the two groups", () => {
  it("shows one group at a time, from its top", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    render(<SimulatorApp />);
    const controls = screen.getByRole("button", { name: "Controls" });
    const state = screen.getByRole("button", { name: "Current state" });
    expect(controls).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(state);
    expect(state).toHaveAttribute("aria-pressed", "true");
    expect(controls).toHaveAttribute("aria-pressed", "false");
    expect(scrollTo).not.toHaveBeenCalled();

    vi.stubGlobal("scrollY", 400);
    fireEvent.click(controls);
    expect(controls).toHaveAttribute("aria-pressed", "true");
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0 });
  });
});

describe("the cases from the paper", () => {
  it("fly at the paper's times and say what to expect", () => {
    render(<SimulatorApp />);
    fireEvent.click(ftc());

    fireEvent.click(screen.getByRole("button", { name: "2. Failure, no wind" }));

    expect(screen.getByRole("button", { name: "2. Failure, no wind" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(ftc()).toBeChecked();
    expect(screen.getByRole("img", { name: "Timeline. M1 stops at 3 s." })).toBeInTheDocument();
    play(2.5);
    expect(screen.getByLabelText(/^M1/)).toHaveValue("100");
    play(2);
    expect(screen.getByLabelText(/^M1/)).toHaveValue("0");
    expect(screen.getByText(/^Fault Isolated: Rotor M1/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset All" }));
    expect(screen.queryByText(/In the paper:/)).not.toBeInTheDocument();
  });

  it.each([
    ["3. Failure, then wind", "M1 stops at 3 s, wind from 15 to 30 s."],
    ["4. Wind, then failure", "Wind from 3 to 30 s, M1 stops at 15 s."],
  ])("%s lists its events in order", (name, events) => {
    render(<SimulatorApp />);

    fireEvent.click(screen.getByRole("button", { name }));

    expect(screen.getByRole("img", { name: `Timeline. ${events}` })).toBeInTheDocument();
  });
});

describe("the pause button and the timeline", () => {
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("stops the simulated time, and picks it up where it was", () => {
    render(<SimulatorApp />);
    press("3. Failure, then wind");
    play(2);
    press("Pause");
    const stopped = screen.getByText(/^\d+\.\d s$/).textContent!;
    expect(parseFloat(stopped)).toBeCloseTo(2, 0);
    play(5);
    expect(screen.getByText(stopped)).toBeInTheDocument();
    expect(screen.getByLabelText(/^M1/)).toHaveValue("100");

    press("Resume");
    play(2);
    expect(screen.getByLabelText(/^M1/)).toHaveValue("0");
  });

  it.each(["Normal Hover", "1. Wind, no failure", "Reset All"])(
    "%s starts a new run, also from a pause",
    (name) => {
      render(<SimulatorApp />);
      press("Pause");
      press(name);
      expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
      play(1);
      expect(screen.getByText(/^(0\.9|1\.0) s$/)).toBeInTheDocument();
    },
  );

  it("moves along the timeline and waits at its end", () => {
    render(<SimulatorApp />);
    expect(screen.queryByRole("img", { name: /^Timeline/ })).not.toBeInTheDocument();
    press("1. Wind, no failure");
    play(10);
    const left = () => parseFloat(screen.getByTestId("playhead").style.left);
    expect(left()).toBeCloseTo(25, 0);
    play(35);
    expect(left()).toBe(100);
  });
});

describe("the animation loop", () => {
  it("runs in real time, and skips ahead no more than 50 ms after a pause", () => {
    const { result, unmount } = renderHook(() => useSimulation());
    play(1);
    expect(result.current.sim.time).toBeCloseTo(1, 1);

    now += 60_000;
    play(0.02);
    expect(result.current.sim.time).toBeLessThan(1.1);

    unmount();
    expect(frames).toHaveLength(0);
  });

  it("keeps the active preset until a paper case or reset clears it", () => {
    const { result } = renderHook(() => useSimulation());

    expect(result.current.activePreset).toBeNull();
    act(() => result.current.applyPreset("wind-failure"));
    expect(result.current.activePreset).toBe("wind-failure");
    act(() => result.current.applyPreset("hover"));
    expect(result.current.activePreset).toBe("hover");
    act(() => result.current.startPaperCase(3));
    expect(result.current.activePreset).toBeNull();
    act(() => result.current.applyPreset("failure"));
    expect(result.current.activePreset).toBe("failure");
    act(() => result.current.resetAll());
    expect(result.current.activePreset).toBeNull();
  });
});

describe("the control panel", () => {
  it.each([
    ["Normal Hover", "hover"],
    ["Wind Gust Only", "wind"],
    ["Single Rotor Failure", "failure"],
    ["Wind + Rotor Failure", "wind-failure"],
  ])("the button %s starts the preset %s", async (name, preset) => {
    const onPreset = vi.fn();
    const ignore = () => {};
    render(
      <ControlPanel
        telemetry={new HexacopterSim().getTelemetry()}
        onFtc={ignore}
        onTurbulence={ignore}
        onWindIntensity={ignore}
        onRotorEfficiency={ignore}
        onGust={ignore}
        onPreset={onPreset}
        onPaperCase={ignore}
        onReset={ignore}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name }));

    expect(onPreset).toHaveBeenCalledExactlyOnceWith(preset);
  });

  it.each(["East gust", "Lateral gust"] as const)("the button %s sends that gust", async (name) => {
    const onGust = vi.fn();
    const ignore = () => {};
    render(
      <ControlPanel
        telemetry={new HexacopterSim().getTelemetry()}
        onFtc={ignore}
        onTurbulence={ignore}
        onWindIntensity={ignore}
        onRotorEfficiency={ignore}
        onGust={onGust}
        onPreset={ignore}
        onPaperCase={ignore}
        onReset={ignore}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name }));

    expect(onGust).toHaveBeenCalledExactlyOnceWith(name === "East gust" ? "east" : "lateral");
  });

  it("marks the active preset as pressed", () => {
    const ignore = () => {};
    render(
      <ControlPanel
        telemetry={new HexacopterSim().getTelemetry()}
        activePreset="failure"
        onFtc={ignore}
        onTurbulence={ignore}
        onWindIntensity={ignore}
        onRotorEfficiency={ignore}
        onGust={ignore}
        onPreset={ignore}
        onPaperCase={ignore}
        onReset={ignore}
      />,
    );

    expect(screen.getByRole("button", { name: "Single Rotor Failure" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Normal Hover" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("the readouts", () => {
  it("name the isolated rotor and show its thrust", () => {
    const t = flown(3, (sim) => sim.setRotorEfficiency(0, 0));
    render(
      <>
        <ThrustPanel telemetry={t} />
        <AttitudeReadout telemetry={t} />
      </>,
    );

    expect(screen.getByText("M1 isolated")).toBeInTheDocument();
    const row = screen.getByText("M1").parentElement!;
    expect(within(row).getAllByText(/ N$/)[0]).toHaveTextContent("0.00 N");
    expect(screen.getByText(`${t.altitude.toFixed(2)} m`)).toBeInTheDocument();
  });

  it("show how far the latch has got", () => {
    const t = flown(1, (sim) => sim.setRotorEfficiency(0, 0.5));
    const percent = Math.round(t.persistence[0]! * 100);
    expect(percent).toBeGreaterThan(0);
    expect(percent).toBeLessThan(100);

    render(<IsolationPanel telemetry={t} />);

    expect(screen.getByText(`Latching ${percent}%`)).toBeInTheDocument();
  });

  it("never show a minus sign in front of zero", () => {
    const t = { ...flown(0.1, () => {}), roll: -0.0001, pitch: -0.1 };
    render(<AttitudeReadout telemetry={t} />);

    expect(screen.getByText("0.0°")).toBeInTheDocument();
    expect(screen.getByText("-5.7°")).toBeInTheDocument();
  });

  it("give each diagnosis its own colour", () => {
    const states = [
      flown(1, () => {}),
      flown(1, (sim) => sim.triggerGust("east")),
      flown(8, (sim) => sim.setRotorEfficiency(0, 0)),
      flown(3, (sim) => {
        sim.setFtcEnabled(false);
        sim.setRotorEfficiency(4, 0);
      }),
      { ...flown(8, (sim) => sim.setRotorEfficiency(0, 0)), ftcEnabled: false },
    ];
    expect(states.map((t) => t.diagnosis)).toEqual([
      "nominal",
      "wind",
      "isolated",
      "crash",
      "isolated",
    ]);

    const colours = states.map((t) => {
      const { container, unmount } = render(<DiagnosisBanner telemetry={t} />);
      const { className } = container.firstElementChild!;
      unmount();
      return className;
    });

    expect(new Set(colours).size).toBe(states.length);
  });
});

describe("the residual chart", () => {
  it("draws the rays, the readings and an arrow along the failed rotor", () => {
    const texts: string[] = [];
    const lines: Array<[number, number]> = [];
    const labels: Record<string, unknown> = {};
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, name: string) => {
        if (name === "fillText") {
          return (text: string) => {
            texts.push(text);
            labels[text] = target["fillStyle"];
          };
        }
        if (name === "lineTo") return (x: number, y: number) => lines.push([x, y]);
        return target[name] ?? (() => {});
      },
    });
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(400);
    vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(300);
    const t = flown(0.4, (sim) => sim.setRotorEfficiency(1, 0));

    render(<ResidualChart telemetry={t} />);

    expect(texts).toEqual(expect.arrayContaining(["M1", "M2", "M3", "M4", "M5", "M6"]));
    // The colours mean health here too, as in the 3D view.
    expect(labels["M2"]).toBe(HEALTH_COLORS.failed);
    expect(labels["M1"]).toBe(HEALTH_COLORS.healthy);
    expect(texts).toContain(`‖r‖ = ${t.residualNorm.toFixed(3)} N·m`);
    // Two axes and six rays come first, then the arrow. M2 lies along +pitch, which is up.
    const [x, y] = lines[8]!;
    expect(Math.abs(x - 200)).toBeLessThan(5);
    expect(y).toBeLessThan(150);
  });

  it("keeps the arrow in the picture when a crash sends the residual off the scale", () => {
    const lines: Array<[number, number]> = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, name: string) =>
        name === "lineTo"
          ? (x: number, y: number) => lines.push([x, y])
          : (target[name] ?? (() => {})),
    });
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(400);
    vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(300);

    render(
      <ResidualChart
        telemetry={{ ...flown(0, () => {}), residual: { roll: 0, pitch: -9, yaw: 0 } }}
      />,
    );

    const [x, y] = lines[8]!;
    expect(x).toBeCloseTo(200);
    expect(y).toBeGreaterThan(250);
    expect(y).toBeLessThan(300);
  });

  it("draws nothing when the canvas has no 2D context", () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    const t = flown(0.2, () => {});

    expect(() => render(<ResidualChart telemetry={t} />)).not.toThrow();
  });
});
