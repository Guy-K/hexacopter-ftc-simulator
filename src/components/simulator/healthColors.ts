import type { RotorHealth } from "../../sim/types";

/** The one meaning of these colours, in the 3D view, the vector display and the readouts. */
export const HEALTH_COLORS: Record<RotorHealth, string> = {
  healthy: "#3ee0c5",
  weakened: "#f5b942",
  failed: "#ff5d73",
};
