/**
 * Numerical values from the source article:
 * Otálora, Gil-Martínez, Rico-Azagra, Nájera, Elvira,
 * "Actuator Fault-Tolerant Control in Hexacopters Based on
 * Directional Residual Analysis Under External Disturbances,"
 * Jornadas de Automática, No. 47, 2026.
 * DOI: 10.17979/ja-cea.2026.47.13880
 *
 * Vehicle and mixer constants are the values in §2.1 and §4.1.
 * Observer, detection, and latch constants are the values in §4.1.
 * Values the article does not publish are marked below.
 */

/** §4.1: nominal mass m = 1.5 kg. */
export const MASS = 1.5;
/** §4.1: gravity g = 9.81 m/s². */
export const GRAVITY = 9.81;
/** §4.1: lever arm l = 0.25 m. Enters the allocation matrix in eq. (4). */
export const ARM_LENGTH = 0.25;
/** §4.1: diagonal inertia J = diag(0.065, 0.065, 0.12) kg·m². Used in eq. (2). */
export const INERTIA = { x: 0.065, y: 0.065, z: 0.12 };
/** §4.1: thrust coefficient K_f = 1.2×10⁻⁵ N/rpm². */
export const KF = 1.2e-5;
/** §4.1: reaction-torque coefficient K_t = 3.0×10⁻⁷ N·m/rpm². */
export const KT = 3.0e-7;
/**
 * Yaw row of eq. (4) is c_i K_t / K_f. The mixer commands rotor force,
 * so only this ratio appears in `buildNominalAllocation`.
 */
export const YAW_RATIO = KT / KF;
/** §4.1: discrete sample interval Δt = 0.01 s for control, the observer, and the FDD supervisor. */
export const DT = 0.01;
/** Hover height used by this demo. §4.1 starts the vehicle at the origin with level attitude. */
export const HOVER_ALTITUDE = 1.15;
/** Per-rotor force limit used when saturating F_s after eq. (8). The article does not publish this limit. */
export const MAX_THRUST = 6.8;
/** §4.1: L_obs = λ I_3 with λ = 6, the correction gain in the observer of eq. (9). */
export const OBSERVER_GAIN = 6;
/** §4.1: detection threshold ε_thresh = 0.15 on the projected residual of eq. (11). */
export const RESIDUAL_THRESHOLD = 0.15;
/** §4.1: blocking threshold ε_min bloq = 0.15 used by the latch in §3.2. */
export const LATCH_THRESHOLD = 0.15;
/** §4.1: N_bloq = 150 consecutive samples (1.5 s) before the permanent latch enci is set. */
export const LATCH_SAMPLES = 150;
/**
 * §2.3 requires a sustained collinearity with one arm before a wind
 * residual can be told from a rotor fault. The article does not publish
 * a separate sample count, so isolation waits for this many aligned
 * samples. The 150-sample latch remains the irreversibility test of §3.2.
 */
export const ALIGN_SAMPLES = 25;
/**
 * The unpublished turbulence in this demo can stay aligned for up to 48
 * samples while the estimated loss stays below 0.57. A smaller loss
 * therefore waits for this longer hold. The article does not publish
 * either number. A total stop raises the loss above ISOLATION_LOSS
 * inside the shorter alignment, so that failure is still isolated in
 * time to recover.
 */
export const ALIGN_HOLD_SAMPLES = 60;
/**
 * Loss estimate that lets the shorter alignment isolate a rotor.
 * Chosen above the turbulence loss measured in this demo, and below the
 * estimate a stopped rotor reaches within ALIGN_SAMPLES. The article
 * isolates on the cosine test alone.
 */
export const ISOLATION_LOSS = 0.62;
/** §3.2 isolates a rotor only if its direction cosine clears a tolerance. The article does not publish that number. */
export const COSINE_THRESHOLD = 0.94;
/** §3.2 smooths the loss with ε̄_i(k) = (1 − α) ε̂_i(k − 1) + α ε_inst,i(k). The article does not publish α. */
export const FILTER_ALPHA = 0.22;
export const ROTOR_COUNT = 6;

/**
 * §2.1 rotor angles γ_i for i = 1…6, in the order used by the
 * allocation matrix of eq. (4): [2π/3, π, −2π/3, −π/3, 0, π/3].
 */
export const ROTOR_ANGLES = [
  (2 * Math.PI) / 3,
  Math.PI,
  (-2 * Math.PI) / 3,
  -Math.PI / 3,
  0,
  Math.PI / 3,
] as const;

/**
 * Spin coefficients c_i ∈ {−1, +1} in the yaw row of eq. (4).
 * §2.1: propellers 3, 4 and 6 turn clockwise; the others turn counter-clockwise.
 * +1 is counter-clockwise and −1 is clockwise in this sign convention.
 */
export const ROTOR_SPIN = [1, 1, -1, -1, 1, -1] as const;

export const ROTOR_COLORS = [
  "#5eead4",
  "#60a5fa",
  "#c084fc",
  "#f472b6",
  "#fbbf24",
  "#fb7185",
] as const;

/** Slider preset for a partial loss. §2.2 bounds the multiplicative loss by ε_i ∈ [0, 1]. */
export const WEAKENED_EFFICIENCY = 0.5;
/** Slider preset for a total stop. §2.2 and the §4.2 cases use ε_i = 1 for a complete rotor loss. */
export const FAILED_EFFICIENCY = 0;
