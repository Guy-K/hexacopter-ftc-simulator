/**
 * Linear algebra for the source article.
 * Otálora et al., Jornadas de Automática, No. 47, 2026.
 * DOI: 10.17979/ja-cea.2026.47.13880
 *
 * `buildNominalAllocation` is eqs. (3)–(4). `torqueSignature` is eq. (12).
 * `pseudoinverseRight` is the Moore–Penrose operator used in eqs. (8), (11), and (17).
 */
import { ARM_LENGTH, INERTIA, ROTOR_ANGLES, ROTOR_SPIN, YAW_RATIO } from "./constants";
import type { Vec3 } from "./types";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function hypot3(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export type AllocMatrix = number[][];

export function zeros(rows: number, cols: number): AllocMatrix {
  return Array.from({ length: rows }, () => Array<number>(cols).fill(0));
}

export function cloneMatrix(m: AllocMatrix): AllocMatrix {
  return m.map((row) => row.slice());
}

export function matVec(m: AllocMatrix, v: number[]): number[] {
  return m.map((row) => row.reduce((sum, value, i) => sum + value * v[i]!, 0));
}

export function transpose(m: AllocMatrix): AllocMatrix {
  const rows = m.length;
  const cols = m[0]?.length ?? 0;
  const out = zeros(cols, rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      out[c]![r] = m[r]![c]!;
    }
  }
  return out;
}

export function matMul(a: AllocMatrix, b: AllocMatrix): AllocMatrix {
  const rows = a.length;
  const inner = b.length;
  const cols = b[0]?.length ?? 0;
  const out = zeros(rows, cols);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let sum = 0;
      for (let k = 0; k < inner; k += 1) {
        sum += a[r]![k]! * b[k]![c]!;
      }
      out[r]![c] = sum;
    }
  }
  return out;
}

function invertSquare(m: AllocMatrix): AllocMatrix | null {
  const n = m.length;
  const a = m.map((row) => row.slice());
  const inv = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  );

  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    }
    if (Math.abs(a[pivot]![col]!) < 1e-10) return null;
    if (pivot !== col) {
      [a[col], a[pivot]] = [a[pivot]!, a[col]!];
      [inv[col], inv[pivot]] = [inv[pivot]!, inv[col]!];
    }
    const diag = a[col]![col];
    for (let j = 0; j < n; j += 1) {
      a[col]![j]! /= diag!;
      inv[col]![j]! /= diag!;
    }
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row]![col];
      for (let j = 0; j < n; j += 1) {
        a[row]![j]! -= factor! * a[col]![j]!;
        inv[row]![j]! -= factor! * inv[col]![j]!;
      }
    }
  }

  return inv;
}

/**
 * Moore–Penrose right pseudoinverse B⁺ = Bᵀ (B Bᵀ)⁻¹.
 * The article uses this operator for the nominal mix of eq. (8),
 * the residual projection of eq. (11), and the reconfigured mix of eq. (17).
 */
export function pseudoinverseRight(b: AllocMatrix): AllocMatrix {
  const bt = transpose(b);
  const gram = matMul(b, bt);
  const inv = invertSquare(gram);
  if (!inv) {
    return zeros(b[0]?.length ?? 0, b.length);
  }
  return matMul(bt, inv);
}

/**
 * Nominal allocation matrix B_n of article eqs. (3)–(4).
 * Rows are collective force u_f and the three body torques τ_ctrl.
 * Column i uses arm length l, rotor angle γ_i, and yaw coefficient
 * c_i K_t / K_f, with the force command already in newtons.
 */
export function buildNominalAllocation(): AllocMatrix {
  const b = zeros(4, 6);
  for (let i = 0; i < 6; i += 1) {
    const gamma = ROTOR_ANGLES[i];
    // Eq. (4): thrust row, then roll and pitch arms, then yaw.
    b[0]![i] = 1;
    b[1]![i] = ARM_LENGTH * Math.sin(gamma!);
    b[2]![i] = -ARM_LENGTH * Math.cos(gamma!);
    b[3]![i] = ROTOR_SPIN[i]! * YAW_RATIO;
  }
  return b;
}

/**
 * Structural fault signature of article eq. (12):
 * τ_i = B_torque,i F_s,i, the torque ray of rotor i at the commanded force.
 * Direction cosines in eq. (13) compare the residual with this ray.
 */
export function torqueSignature(bTorque: AllocMatrix, rotor: number, force: number): Vec3 {
  return {
    x: bTorque[0]![rotor]! * force,
    y: bTorque[1]![rotor]! * force,
    z: bTorque[2]![rotor]! * force,
  };
}

/**
 * Unit direction of the same arm signature used by the residual chart.
 * It is the roll-pitch-yaw direction of eq. (12) at unit force, scaled
 * so the chart can draw the six rays of §3.2 without a live command.
 */
export function geometricSignature(rotor: number): Vec3 {
  const gamma = ROTOR_ANGLES[rotor];
  return {
    x: Math.sin(gamma!),
    y: -Math.cos(gamma!),
    z: (ROTOR_SPIN[rotor]! * YAW_RATIO) / ARM_LENGTH,
  };
}

export interface Quat {
  w: number;
  x: number;
  y: number;
  z: number;
}

export function quatNormalize(q: Quat): Quat {
  const n = Math.hypot(q.w, q.x, q.y, q.z) || 1;
  return { w: q.w / n, x: q.x / n, y: q.y / n, z: q.z / n };
}

export function quatFromEuler(roll: number, pitch: number, yaw: number): Quat {
  const cr = Math.cos(roll * 0.5);
  const sr = Math.sin(roll * 0.5);
  const cp = Math.cos(pitch * 0.5);
  const sp = Math.sin(pitch * 0.5);
  const cy = Math.cos(yaw * 0.5);
  const sy = Math.sin(yaw * 0.5);
  return quatNormalize({
    w: cr * cp * cy + sr * sp * sy,
    x: sr * cp * cy - cr * sp * sy,
    y: cr * sp * cy + sr * cp * sy,
    z: cr * cp * sy - sr * sp * cy,
  });
}

export function quatIntegrate(q: Quat, rates: Vec3, dt: number): Quat {
  const half = 0.5 * dt;
  const dq: Quat = {
    w: -half * (q.x * rates.x + q.y * rates.y + q.z * rates.z),
    x: half * (q.w * rates.x + q.y * rates.z - q.z * rates.y),
    y: half * (q.w * rates.y + q.z * rates.x - q.x * rates.z),
    z: half * (q.w * rates.z + q.x * rates.y - q.y * rates.x),
  };
  return quatNormalize({
    w: q.w + dq.w,
    x: q.x + dq.x,
    y: q.y + dq.y,
    z: q.z + dq.z,
  });
}

export function quatToEuler(q: Quat): { roll: number; pitch: number; yaw: number } {
  const sinr = 2 * (q.w * q.x + q.y * q.z);
  const cosr = 1 - 2 * (q.x * q.x + q.y * q.y);
  const roll = Math.atan2(sinr, cosr);

  const sinp = 2 * (q.w * q.y - q.z * q.x);
  const pitch = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);

  const siny = 2 * (q.w * q.z + q.x * q.y);
  const cosy = 1 - 2 * (q.y * q.y + q.z * q.z);
  const yaw = Math.atan2(siny, cosy);
  return { roll, pitch, yaw };
}

export function rotateBodyToWorld(q: Quat, v: Vec3): Vec3 {
  const qv: Quat = { w: 0, x: v.x, y: v.y, z: v.z };
  const qConj: Quat = { w: q.w, x: -q.x, y: -q.y, z: -q.z };
  const tmp = quatMul(q, qv);
  const out = quatMul(tmp, qConj);
  return { x: out.x, y: out.y, z: out.z };
}

function quatMul(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

/** Body angular momentum JΩ used by the gyroscopic term −Ω × (JΩ) in article eq. (2). */
export function inertiaTimes(rates: Vec3): Vec3 {
  return {
    x: INERTIA.x * rates.x,
    y: INERTIA.y * rates.y,
    z: INERTIA.z * rates.z,
  };
}

/** J⁻¹ applied to a torque. The observer of article eq. (9) uses this map. */
export function inertiaInvTimes(torque: Vec3): Vec3 {
  return {
    x: torque.x / INERTIA.x,
    y: torque.y / INERTIA.y,
    z: torque.z / INERTIA.z,
  };
}
