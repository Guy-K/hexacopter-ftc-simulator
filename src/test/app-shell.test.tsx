import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { HexacopterScene } from "@/components/simulator/HexacopterScene";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { getRouter } from "@/router";
import { HexacopterSim } from "@/sim/simulator";

vi.mock("@react-three/fiber", () => ({
  Canvas: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useFrame: () => {},
}));

vi.mock("@react-three/drei", () => ({
  Billboard: ({ children }: { children: ReactNode }) => <>{children}</>,
  OrbitControls: () => null,
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));

describe("the 3D scene chrome", () => {
  it("names the rotors and the health colours around the canvas", () => {
    const sim = new HexacopterSim();
    render(
      <HexacopterScene
        sim={sim}
        telemetry={sim.getTelemetry()}
        paused={false}
        onCycleRotor={() => {}}
      />,
    );

    expect(screen.getByText("Healthy")).toBeInTheDocument();
    expect(screen.getByText("Weakened")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About the 3D view" }));
    expect(screen.getByText(/tap a rotor to cycle it: healthy/)).toBeInTheDocument();
  });
});

describe("page helpers", () => {
  it("joins class names and lets a later Tailwind class win", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });

  it("builds a router whose home route is the simulator", () => {
    const router = getRouter();

    expect(router.matchRoutes("/").at(-1)?.routeId).toBe("/");
  });

  it("reports a phone-width viewport as mobile", () => {
    vi.stubGlobal("innerWidth", 390);

    const { result } = renderHook(() => useIsMobile());

    expect(result.current).toBe(true);
  });

  it("does not report a desktop-width viewport as mobile", () => {
    const { result } = renderHook(() => useIsMobile());

    expect(window.innerWidth).toBe(1024);
    expect(result.current).toBe(false);
  });
});
