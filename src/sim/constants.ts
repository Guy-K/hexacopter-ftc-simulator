export const MASS = 1.5;
export const GRAVITY = 9.81;
export const ARM_LENGTH = 0.25;
export const INERTIA = { x: 0.065, y: 0.065, z: 0.12 };
export const KF = 1.2e-5;
export const KT = 3.0e-7;
export const YAW_RATIO = KT / KF;
export const DT = 0.01;
export const HOVER_ALTITUDE = 1.15;
export const MAX_THRUST = 6.8;
export const OBSERVER_GAIN = 6;
export const RESIDUAL_THRESHOLD = 0.15;
export const LATCH_THRESHOLD = 0.15;
export const LATCH_SAMPLES = 150;
/**
 * How much evidence isolates a rotor. Each sample as the suspect adds the estimated loss, so a
 * stopped rotor gets there in under half a second, and turbulence moves on before it does.
 */
export const ISOLATION_EVIDENCE = 18;
export const COSINE_THRESHOLD = 0.94;
export const FILTER_ALPHA = 0.22;
export const ROTOR_COUNT = 6;

/** Paper rotor angles γ_i for i = 1…6. */
export const ROTOR_ANGLES = [
  (2 * Math.PI) / 3,
  Math.PI,
  (-2 * Math.PI) / 3,
  -Math.PI / 3,
  0,
  Math.PI / 3,
] as const;

/** Paper: propellers 3, 4 and 6 clockwise; the rest counter-clockwise. */
export const ROTOR_SPIN = [1, 1, -1, -1, 1, -1] as const;

export const ROTOR_COLORS = [
  "#5eead4",
  "#60a5fa",
  "#c084fc",
  "#f472b6",
  "#fbbf24",
  "#fb7185",
] as const;

export const WEAKENED_EFFICIENCY = 0.5;
export const FAILED_EFFICIENCY = 0;
