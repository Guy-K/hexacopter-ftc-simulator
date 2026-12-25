export type RotorHealth = "healthy" | "weakened" | "failed";

export type GustDirection = "north" | "east" | "lateral";

export type DiagnosisKind = "nominal" | "wind" | "isolating" | "isolated" | "unstable" | "crash";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ResidualSample {
  roll: number;
  pitch: number;
  yaw: number;
}

export interface Telemetry {
  time: number;
  roll: number;
  pitch: number;
  yaw: number;
  quaternion: { w: number; x: number; y: number; z: number };
  altitude: number;
  rates: Vec3;
  rotorCommand: number[];
  rotorThrust: number[];
  rotorEfficiency: number[];
  rotorHealth: RotorHealth[];
  residual: ResidualSample;
  residualNorm: number;
  residualParallel: number;
  directionCosines: number[];
  estimatedLoss: number[];
  persistence: number[];
  latched: boolean[];
  isolatedRotor: number | null;
  candidateRotor: number | null;
  detectionFlag: boolean;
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
