/**
 * Telemetry names follow the source article where a published symbol exists.
 * Otálora et al., Jornadas de Automática, No. 47, 2026.
 * DOI: 10.17979/ja-cea.2026.47.13880
 */

export type RotorHealth = "healthy" | "weakened" | "failed";

export type GustDirection = "north" | "east" | "lateral";

export type DiagnosisKind = "nominal" | "wind" | "isolating" | "isolated" | "unstable" | "crash";

/** The four timed scenarios of article §4.2. */
export type PaperCase = 1 | 2 | 3 | 4;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Body-torque residual r = [τ_x, τ_y, τ_z] from article eq. (10). */
export interface ResidualSample {
  roll: number;
  pitch: number;
  yaw: number;
}

export interface Telemetry {
  time: number;
  /** The paper's case that is being flown, if any. */
  paperCase: PaperCase | null;
  roll: number;
  pitch: number;
  yaw: number;
  quaternion: { w: number; x: number; y: number; z: number };
  altitude: number;
  /** Measured body rates Ω = [p, q, r]. §2.3 assumes the IMU provides Ω. */
  rates: Vec3;
  /** Commanded rotor forces F_s after saturation, article §3.1. */
  rotorCommand: number[];
  /** Delivered rotor forces F_m = (I − Θ) F_s, article eq. (5). */
  rotorThrust: number[];
  /** Remaining efficiency 1 − ε_i. Article §2.2 sets ε_i ∈ [0, 1]. */
  rotorEfficiency: number[];
  rotorHealth: RotorHealth[];
  /** Residual r of eq. (10). */
  residual: ResidualSample;
  residualNorm: number;
  /** E∥ = ‖r∥‖ after the torque-subspace projection of eq. (11). */
  residualParallel: number;
  /** Direction cosines cos(θ_i) of eq. (13), one per rotor. */
  directionCosines: number[];
  /** Filtered loss estimates ε̂_i after the latch law of eq. (15). */
  estimatedLoss: number[];
  /** Latch progress toward N_bloq = 150 samples (§4.1), as a fraction of that count. */
  persistence: number[];
  /** Permanent latch flags enci from §3.2. */
  latched: boolean[];
  isolatedRotor: number | null;
  candidateRotor: number | null;
  /** Detection flag raised when E∥ exceeds ε_thresh, §3.2. */
  detectionFlag: boolean;
  /** True once eq. (16) has scaled the isolated column. */
  allocationReconfigured: boolean;
  ftcEnabled: boolean;
  windActive: boolean;
  turbulence: boolean;
  windIntensity: number;
  windVector: Vec3;
  diagnosis: DiagnosisKind;
  diagnosisText: string;
  crashed: boolean;
  unstable: boolean;
}
