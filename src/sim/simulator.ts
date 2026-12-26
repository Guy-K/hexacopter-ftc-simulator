/**
 * Closed-loop hexacopter and fault diagnosis from the source article:
 * Otálora, Gil-Martínez, Rico-Azagra, Nájera, Elvira,
 * "Actuator Fault-Tolerant Control in Hexacopters Based on
 * Directional Residual Analysis Under External Disturbances,"
 * Jornadas de Automática, No. 47, 2026.
 * DOI: 10.17979/ja-cea.2026.47.13880
 *
 * Each step follows the article in this order:
 * §3.1 base control and mixer, eqs. (8) and, after isolation, (16)–(17);
 * §2.1 plant, eqs. (1)–(2), with the delivered force of eq. (5);
 * §3.2 observer, residual, cosines, and latch, eqs. (9)–(15).
 * Comments mark the places where the demo departs from the article.
 */
import {
  ALIGN_HOLD_SAMPLES,
  ALIGN_SAMPLES,
  COSINE_THRESHOLD,
  DT,
  FAILED_EFFICIENCY,
  FILTER_ALPHA,
  GRAVITY,
  ISOLATION_LOSS,
  HOVER_ALTITUDE,
  INERTIA,
  LATCH_SAMPLES,
  LATCH_THRESHOLD,
  MASS,
  MAX_THRUST,
  OBSERVER_GAIN,
  RESIDUAL_THRESHOLD,
  ROTOR_COUNT,
  WEAKENED_EFFICIENCY,
} from "./constants";
import {
  add,
  buildNominalAllocation,
  clamp,
  cloneMatrix,
  cross,
  dot,
  hypot3,
  inertiaInvTimes,
  inertiaTimes,
  matVec,
  pseudoinverseRight,
  quatFromEuler,
  quatIntegrate,
  quatToEuler,
  rotateBodyToWorld,
  scale,
  sub,
  torqueSignature,
  wrapAngle,
  type AllocMatrix,
  type Quat,
} from "./math";
import {
  PAPER_SCENARIOS,
  PAPER_WIND_FORCE,
  PAPER_WIND_TORQUE,
  paperWindLevel,
} from "./paperScenarios";
import type {
  DiagnosisKind,
  GustDirection,
  PaperCase,
  RotorHealth,
  Telemetry,
  Vec3,
} from "./types";

/** Nominal allocation B_n from article eqs. (3)–(4). */
const NOMINAL_B = buildNominalAllocation();
/** Torque rows of B_n. §3.1 calls this submatrix B_torque. */
const TORQUE_B = NOMINAL_B.slice(1);
/** B_torque⁺ used by the subspace projection of eq. (11). */
const TORQUE_PINV = pseudoinverseRight(TORQUE_B);

function healthFromEfficiency(efficiency: number): RotorHealth {
  if (efficiency <= 0.05) return "failed";
  if (efficiency < 0.95) return "weakened";
  return "healthy";
}

function diagnosisCopy(
  kind: DiagnosisKind,
  isolatedRotor: number | null,
  ftcEnabled: boolean,
): string {
  switch (kind) {
    case "wind":
      return "External Wind Disturbance — No False Trigger";
    case "isolating":
      return isolatedRotor === null
        ? "Residual rising — checking directional alignment"
        : `Aligning with Rotor M${isolatedRotor + 1} — confirming persistence`;
    case "isolated":
      return ftcEnabled
        ? `Fault Isolated: Rotor M${(isolatedRotor ?? 0) + 1} — Allocation Reconfigured`
        : `Fault Isolated: Rotor M${(isolatedRotor ?? 0) + 1} — FTC is OFF, allocation unchanged`;
    case "unstable":
      return "Unstable attitude — restore rotors or enable fault-tolerant control";
    case "crash":
      return "Crash — press Reset All to recover the hover";
    default:
      return "Nominal";
  }
}

export class HexacopterSim {
  time = 0;
  ftcEnabled = true;
  turbulence = false;
  windIntensity = 0.7;
  crashed = false;

  private position: Vec3 = { x: 0, y: 0, z: HOVER_ALTITUDE };
  private velocity: Vec3 = { x: 0, y: 0, z: 0 };
  private quat: Quat = quatFromEuler(0, 0, 0);
  private rates: Vec3 = { x: 0, y: 0, z: 0 };
  private observerRates: Vec3 = { x: 0, y: 0, z: 0 };

  /** Remaining efficiency 1 − ε_i. Article §2.2 bounds the loss by ε_i ∈ [0, 1]. */
  private rotorEfficiency = Array<number>(ROTOR_COUNT).fill(1);
  /** Commanded rotor forces F_s. §3.1 saturates these after the pseudoinverse mix. */
  private rotorCommand = Array<number>(ROTOR_COUNT).fill((MASS * GRAVITY) / ROTOR_COUNT);
  /** Delivered rotor forces F_m from the multiplicative fault of eq. (5). */
  private rotorThrust = Array<number>(ROTOR_COUNT).fill((MASS * GRAVITY) / ROTOR_COUNT);
  private lastFaultForce = Array<number>(ROTOR_COUNT).fill((MASS * GRAVITY) / ROTOR_COUNT);

  private integAtt = { x: 0, y: 0, z: 0 };
  private integAlt = 0;
  private integPos = { x: 0, y: 0 };

  /** Torque residual r of article eq. (10). */
  private residual: Vec3 = { x: 0, y: 0, z: 0 };
  /** E∥ = ‖r∥‖ from the projection of eq. (11). */
  private residualParallel = 0;
  /** cos(θ_i) of eq. (13). */
  private directionCosines = Array<number>(ROTOR_COUNT).fill(0);
  /** Filtered estimates ε̂_i updated by eq. (15). */
  private estimatedLoss = Array<number>(ROTOR_COUNT).fill(0);
  /** Consecutive samples with ε̂_i above ε_min bloq, counted toward N_bloq. */
  private persistence = Array<number>(ROTOR_COUNT).fill(0);
  /** Permanent latch flags enci from §3.2. */
  private latched = Array<boolean>(ROTOR_COUNT).fill(false);
  private isolatedRotor: number | null = null;
  private candidateRotor: number | null = null;
  private alignHold = 0;
  private alignRotor: number | null = null;
  private detectionFlag = false;
  private allocationReconfigured = false;

  private gustTorque: Vec3 = { x: 0, y: 0, z: 0 };
  private gustForce: Vec3 = { x: 0, y: 0, z: 0 };
  private gustTimer = 0;
  private turbTorque: Vec3 = { x: 0, y: 0, z: 0 };
  private turbPhase = 0;
  private windMemory = 0;
  private paperCase: PaperCase | null = null;
  private paperWind = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.time = 0;
    this.crashed = false;
    this.position = { x: 0, y: 0, z: HOVER_ALTITUDE };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.quat = quatFromEuler(0, 0, 0);
    this.rates = { x: 0, y: 0, z: 0 };
    this.observerRates = { x: 0, y: 0, z: 0 };
    this.rotorEfficiency = Array<number>(ROTOR_COUNT).fill(1);
    const hover = (MASS * GRAVITY) / ROTOR_COUNT;
    this.rotorCommand = Array<number>(ROTOR_COUNT).fill(hover);
    this.rotorThrust = Array<number>(ROTOR_COUNT).fill(hover);
    this.lastFaultForce = Array<number>(ROTOR_COUNT).fill(hover);
    this.integAtt = { x: 0, y: 0, z: 0 };
    this.integAlt = 0;
    this.integPos = { x: 0, y: 0 };
    this.residual = { x: 0, y: 0, z: 0 };
    this.residualParallel = 0;
    this.directionCosines = Array<number>(ROTOR_COUNT).fill(0);
    this.estimatedLoss = Array<number>(ROTOR_COUNT).fill(0);
    this.persistence = Array<number>(ROTOR_COUNT).fill(0);
    this.latched = Array<boolean>(ROTOR_COUNT).fill(false);
    this.isolatedRotor = null;
    this.candidateRotor = null;
    this.alignHold = 0;
    this.alignRotor = null;
    this.detectionFlag = false;
    this.allocationReconfigured = false;
    this.gustTorque = { x: 0, y: 0, z: 0 };
    this.gustForce = { x: 0, y: 0, z: 0 };
    this.gustTimer = 0;
    this.turbTorque = { x: 0, y: 0, z: 0 };
    this.turbPhase = 0;
    this.windMemory = 0;
    this.paperCase = null;
    this.paperWind = 0;
    this.turbulence = false;
  }

  setFtcEnabled(enabled: boolean): void {
    this.ftcEnabled = enabled;
  }

  setTurbulence(enabled: boolean): void {
    this.turbulence = enabled;
  }

  setWindIntensity(intensity: number): void {
    this.windIntensity = clamp(intensity, 0.15, 1.6);
  }

  /**
   * Sets the remaining efficiency of one rotor. Article eq. (5) applies
   * the loss as F_m = (I − Θ) F_s, with Θ = diag(ε_1 … ε_6) and ε_i = 1 − efficiency.
   * The sliders hold a constant efficiency. The article also defines a
   * step fault, eq. (6), and a saturated ramp, eq. (7); this demo has no timed ramp.
   * §2.3 treats a confirmed loss as irreversible. Restoring a rotor above
   * 95% clears its estimate so the interactive demo can recover.
   */
  setRotorEfficiency(index: number, efficiency: number): void {
    if (index < 0 || index >= ROTOR_COUNT) return;
    const next = clamp(efficiency, 0, 1);
    this.rotorEfficiency[index] = next;
    if (next >= 0.95) {
      this.estimatedLoss[index] = 0;
      this.persistence[index] = 0;
      this.latched[index] = false;
      if (this.isolatedRotor === index) this.isolatedRotor = null;
      if (this.candidateRotor === index) this.candidateRotor = null;
    }
    if (this.crashed && next >= 0.95 && this.rotorEfficiency.every((value) => value >= 0.95)) {
      this.recoverFromCrash();
    }
  }

  cycleRotor(index: number): void {
    const current = this.rotorEfficiency[index] ?? 1;
    if (current > 0.75) this.setRotorEfficiency(index, WEAKENED_EFFICIENCY);
    else if (current > 0.05) this.setRotorEfficiency(index, FAILED_EFFICIENCY);
    else this.setRotorEfficiency(index, 1);
  }

  triggerGust(direction: GustDirection): void {
    const mag = 0.42 * this.windIntensity;
    const force = 2.4 * this.windIntensity;
    // §2.3: gust torque is unstructured and is not held collinear with a
    // rotor arm. These directions lie between the signatures of eq. (12).
    // The residual is approximately −τ_ext, so the gust is aimed halfway
    // between rotor signatures.
    if (direction === "north") {
      this.gustTorque = { x: -0.5 * mag, y: -0.866 * mag, z: 0.03 * mag };
      this.gustForce = { x: 0, y: force, z: -0.25 * force };
    } else if (direction === "east") {
      this.gustTorque = { x: mag, y: 0.02 * mag, z: -0.03 * mag };
      this.gustForce = { x: force, y: 0, z: -0.2 * force };
    } else {
      this.gustTorque = { x: -0.5 * mag, y: 0.866 * mag, z: 0.04 * mag };
      this.gustForce = { x: 0.7 * force, y: -0.7 * force, z: -0.15 * force };
    }
    this.gustTimer = 1.8;
    this.windMemory = 2.4;
  }

  applyPreset(preset: "hover" | "wind" | "failure" | "wind-failure"): void {
    const keepFtc = this.ftcEnabled;
    this.reset();
    this.ftcEnabled = keepFtc;
    if (preset === "wind" || preset === "wind-failure") {
      this.triggerGust("lateral");
      this.turbulence = preset === "wind-failure";
    }
    if (preset === "failure" || preset === "wind-failure") {
      this.setRotorEfficiency(0, FAILED_EFFICIENCY);
    }
  }

  /** Starts one §4.2 case from hover, with fault-tolerant control on. */
  startPaperCase(paperCase: PaperCase): void {
    this.reset();
    this.ftcEnabled = true;
    this.paperCase = paperCase;
  }

  step(dt = DT): void {
    if (this.crashed) {
      this.time += dt;
      this.decayWind(dt);
      return;
    }

    const before = this.time;
    this.time += dt;
    this.followPaperCase(before);
    this.updateWind(dt);

    const euler = quatToEuler(this.quat);
    // §3.1: base loops command V_n, then the mixer produces F_s.
    const commands = this.computeControl(euler, dt);
    this.allocate(commands);
    // §2.1 plant, driven by the delivered forces of eq. (5).
    this.integratePlant(dt);
    // §3.2: observer, residual, detection, isolation, and latch.
    this.updateObserverAndFdd(commands.expectedTorque, dt);
    this.updateDiagnosis();
    this.checkCrash();
  }

  getTelemetry(): Telemetry {
    const euler = quatToEuler(this.quat);
    const windActive = this.isWindBlowing() || this.windMemory > 0;
    const diagnosis = this.currentDiagnosis();
    return {
      time: this.time,
      paperCase: this.paperCase,
      roll: euler.roll,
      pitch: euler.pitch,
      yaw: euler.yaw,
      quaternion: { ...this.quat },
      altitude: this.position.z,
      rates: { ...this.rates },
      rotorCommand: this.rotorCommand.slice(),
      rotorThrust: this.rotorThrust.slice(),
      rotorEfficiency: this.rotorEfficiency.slice(),
      rotorHealth: this.rotorEfficiency.map(healthFromEfficiency),
      residual: { roll: this.residual.x, pitch: this.residual.y, yaw: this.residual.z },
      residualNorm: hypot3(this.residual),
      residualParallel: this.residualParallel,
      directionCosines: this.directionCosines.slice(),
      estimatedLoss: this.estimatedLoss.slice(),
      persistence: this.persistence.map((value) => value / LATCH_SAMPLES),
      latched: this.latched.slice(),
      isolatedRotor: this.isolatedRotor,
      candidateRotor: this.candidateRotor,
      detectionFlag: this.detectionFlag,
      allocationReconfigured: this.allocationReconfigured,
      ftcEnabled: this.ftcEnabled,
      windActive,
      turbulence: this.turbulence,
      windIntensity: this.windIntensity,
      windVector: this.currentWindVector(),
      diagnosis,
      diagnosisText: diagnosisCopy(diagnosis, this.isolatedRotor, this.ftcEnabled),
      crashed: this.crashed,
      unstable: this.isUnstable(),
    };
  }

  /**
   * Applies the §4.2 event times. A failure is a total loss of motor 1,
   * the step fault of eq. (6) with ε̄ = 1. Wind windows are those of Cases 1, 3, and 4.
   */
  private followPaperCase(before: number): void {
    if (this.paperCase === null) return;
    const scenario = PAPER_SCENARIOS[this.paperCase];
    this.paperWind = paperWindLevel(scenario, this.time);
    // Only at that moment, so that a visitor can still repair the rotor afterwards.
    if (scenario.failure !== null && before < scenario.failure && this.time >= scenario.failure) {
      this.setRotorEfficiency(0, FAILED_EFFICIENCY);
    }
  }

  private recoverFromCrash(): void {
    this.crashed = false;
    this.position.z = Math.max(this.position.z, 0.35);
    this.velocity = { x: 0, y: 0, z: 0 };
    this.rates = { x: 0, y: 0, z: 0 };
    this.quat = quatFromEuler(0, 0, quatToEuler(this.quat).yaw);
  }

  /**
   * Base attitude and altitude loops of article §3.1.
   * The article uses PI+D with anti-windup and states that the loop
   * structure is not decisive for the diagnosis. The gains are not published.
   * These loops are PD plus a bounded integral. Position hold is added
   * because the demo also integrates horizontal motion, which §2.1 does not model.
   * The returned wrench is V_n = [u_f, τ_ctrl] of eq. (3).
   */
  private computeControl(
    euler: { roll: number; pitch: number; yaw: number },
    dt: number,
  ): { thrust: number; torque: Vec3; expectedTorque: Vec3 } {
    const posKp = 0.55;
    const posKd = 0.85;
    this.integPos.x = clamp(this.integPos.x + this.position.x * dt, -0.4, 0.4);
    this.integPos.y = clamp(this.integPos.y + this.position.y * dt, -0.4, 0.4);

    const ax = -posKp * this.position.x - posKd * this.velocity.x - 0.12 * this.integPos.x;
    const ay = -posKp * this.position.y - posKd * this.velocity.y - 0.12 * this.integPos.y;
    const cy = Math.cos(euler.yaw);
    const sy = Math.sin(euler.yaw);
    const axBody = ax * cy + ay * sy;
    const ayBody = -ax * sy + ay * cy;
    const pitchCmd = clamp(axBody / GRAVITY, -0.28, 0.28);
    const rollCmd = clamp(-ayBody / GRAVITY, -0.28, 0.28);

    const altErr = HOVER_ALTITUDE - this.position.z;
    this.integAlt = clamp(this.integAlt + altErr * dt, -1.2, 1.2);
    const thrust = MASS * GRAVITY + 9.5 * altErr - 7.2 * this.velocity.z + 2.4 * this.integAlt;

    const rollErr = wrapAngle(rollCmd - euler.roll);
    const pitchErr = wrapAngle(pitchCmd - euler.pitch);
    const yawErr = wrapAngle(0 - euler.yaw);
    this.integAtt.x = clamp(this.integAtt.x + rollErr * dt, -0.35, 0.35);
    this.integAtt.y = clamp(this.integAtt.y + pitchErr * dt, -0.35, 0.35);
    this.integAtt.z = clamp(this.integAtt.z + yawErr * dt, -0.25, 0.25);

    // §3.1: proportional-integral action on the angle error and derivative
    // action on the body rate. The integrators are clamped as anti-windup.
    const torque: Vec3 = {
      x: 3.1 * rollErr + 0.12 * this.integAtt.x - 0.38 * this.rates.x,
      y: 3.1 * pitchErr + 0.12 * this.integAtt.y - 0.38 * this.rates.y,
      z: 1.4 * yawErr + 0.08 * this.integAtt.z - 0.28 * this.rates.z,
    };

    return {
      thrust: clamp(thrust, 0.4, ROTOR_COUNT * MAX_THRUST * 0.85),
      torque,
      expectedTorque: torque,
    };
  }

  /**
   * Control allocation of article §3.1 and §3.3.
   * Before isolation, eq. (8) is F_s = B_n⁺ V_n. After isolation, eq. (17)
   * uses the reconfigured matrix B_r. Both results are saturated.
   */
  private allocate(commands: { thrust: number; torque: Vec3 }): void {
    const allocation = this.currentAllocationMatrix();
    this.allocationReconfigured =
      this.ftcEnabled && this.isolatedRotor !== null && this.estimatedLoss[this.isolatedRotor]! > 0;

    const wrench = [commands.thrust, commands.torque.x, commands.torque.y, commands.torque.z];
    if (this.allocationReconfigured) {
      // Eq. (17): F_s = B_r⁺ V_n, including yaw, when that mix still
      // delivers thrust, roll, and pitch. The abstract asks for
      // lateral-longitudinal stability. After M5 or M6 fails, the
      // four-row mix can saturate, so thrust, roll, and pitch are
      // allocated first and yaw is corrected only in their nullspace.
      const full = this.allocateWithSaturation(allocation, wrench);
      if (this.meetsPrimaryWrench(full, wrench)) {
        this.rotorCommand = full;
      } else {
        const primary = this.allocateWithSaturation(allocation.slice(0, 3), wrench.slice(0, 3));
        this.rotorCommand = this.recoverYaw(allocation, primary, commands.torque.z);
      }
    } else {
      // Eq. (8): nominal mix F_s = B_n⁺ V_n, then saturation.
      this.rotorCommand = this.allocateWithSaturation(allocation, wrench);
    }

    if (this.allocationReconfigured && this.isolatedRotor !== null) {
      const scaleFactor = clamp(1 - this.estimatedLoss[this.isolatedRotor]!, 0, 1);
      // A cancelled column leaves that rotor force free in the pseudoinverse.
      // Commanding it would put a phantom torque into τ_n,esp of §3.1, so the
      // cancelled rotor is commanded to zero.
      if (scaleFactor < 0.05) this.rotorCommand[this.isolatedRotor] = 0;
    }

    // Eq. (5): the plant receives the delivered force F_m,i = (1 − ε_i) F_s,i.
    this.rotorThrust = this.rotorCommand.map((force, i) => force * this.rotorEfficiency[i]!);
  }

  /**
   * Checks whether the four-row mix of eq. (17) still meets thrust, roll,
   * and pitch. The check uses the delivered column scale of eq. (16).
   */
  private meetsPrimaryWrench(forces: number[], wrench: number[]): boolean {
    const physical = forces.map((force, i) => {
      const effectiveness = this.isolatedRotor === i ? 1 - this.estimatedLoss[i]! : 1;
      return force * effectiveness;
    });
    const achieved = matVec(NOMINAL_B, physical);
    return (
      Math.abs(achieved[0]! - wrench[0]!) < 0.4 &&
      Math.abs(achieved[1]! - wrench[1]!) < 0.08 &&
      Math.abs(achieved[2]! - wrench[2]!) < 0.08
    );
  }

  /**
   * Yaw recovery used only when eq. (17) saturates. Thrust, roll, and
   * pitch stay at the primary mix, and yaw is adjusted inside that nullspace.
   */
  private recoverYaw(allocation: AllocMatrix, forces: number[], yawTorque: number): number[] {
    const primary = allocation.slice(0, 3);
    const target = matVec(primary, forces);
    let best = forces.slice();
    let bestYaw = Math.abs(yawTorque - matVec(allocation, best)[3]!);
    let current = forces.slice();
    for (let iter = 0; iter < 8; iter += 1) {
      const yawNow = matVec(allocation, current)[3]!;
      const deficit = yawTorque - yawNow;
      if (Math.abs(deficit) < 1e-4) return current;
      const pushed = current.map((force, i) => force + NOMINAL_B[3]![i]! * deficit * 8);
      const restored = pushed.slice();
      const pinv = pseudoinverseRight(primary);
      for (let inner = 0; inner < 4; inner += 1) {
        const achieved = matVec(primary, restored);
        const error = target.map((value, i) => value - achieved[i]!);
        const correction = matVec(pinv, error);
        for (let i = 0; i < restored.length; i += 1) restored[i]! += correction[i]!;
        for (let i = 0; i < restored.length; i += 1) {
          restored[i] = clamp(restored[i]!, 0, MAX_THRUST);
        }
      }
      const primaryNow = matVec(primary, restored);
      const primaryErr = Math.hypot(
        primaryNow[0]! - target[0]!,
        primaryNow[1]! - target[1]!,
        primaryNow[2]! - target[2]!,
      );
      const yawErr = Math.abs(yawTorque - matVec(allocation, restored)[3]!);
      if (primaryErr < 0.05 && yawErr < bestYaw) {
        best = restored;
        bestYaw = yawErr;
        current = restored;
      } else {
        break;
      }
    }
    return best;
  }

  /**
   * Pseudoinverse mix followed by the saturation described after eq. (8).
   * Saturated rotors are clamped, and the remaining error is redistributed
   * with the same pseudoinverse.
   */
  private allocateWithSaturation(allocation: AllocMatrix, wrench: number[]): number[] {
    const pinv = pseudoinverseRight(allocation);
    let forces = matVec(pinv, wrench);
    for (let iter = 0; iter < 4; iter += 1) {
      forces = forces.map((force) => clamp(force, 0, MAX_THRUST));
      const achieved = matVec(allocation, forces);
      const error = wrench.map((value, i) => value - achieved[i]!);
      const correction = matVec(pinv, error);
      forces = forces.map((force, i) => force + correction[i]!);
    }
    return forces.map((force) => clamp(force, 0, MAX_THRUST));
  }

  /**
   * Reconfigured allocation of article §3.3. Healthy columns stay equal
   * to B_n. With fault-tolerant control off, the mixer keeps B_n.
   */
  private currentAllocationMatrix(): AllocMatrix {
    const matrix = cloneMatrix(NOMINAL_B);
    if (!this.ftcEnabled) return matrix;
    for (let i = 0; i < ROTOR_COUNT; i += 1) {
      if (this.isolatedRotor !== i) continue;
      // Eq. (16): B_r(:, i_fault) = B_n(:, i_fault) (1 − ε̂(i_fault)).
      const scaleFactor = clamp(1 - this.estimatedLoss[i]!, 0, 1);
      for (let row = 0; row < 4; row += 1) {
        matrix[row]![i]! *= scaleFactor;
      }
    }
    return matrix;
  }

  /**
   * Rigid-body plant of article §2.1.
   * Eq. (1) in the PDF is printed as m z̈ = −mg + (1/m) R u_f + F_ext,z.
   * That extra 1/m is dimensionally inconsistent if u_f is a force, so
   * altitude uses z̈ = −g + (R u_f)_z / m. Horizontal motion is integrated
   * here as well; §2.1 models only altitude and attitude.
   */
  private integratePlant(dt: number): void {
    const totalThrust = this.rotorThrust.reduce((sum, value) => sum + value, 0);
    const bodyThrust: Vec3 = { x: 0, y: 0, z: totalThrust };
    const worldThrust = rotateBodyToWorld(this.quat, bodyThrust);
    const wind = this.currentWindForce();

    const accel: Vec3 = {
      x: (worldThrust.x + wind.x) / MASS - 0.35 * this.velocity.x,
      y: (worldThrust.y + wind.y) / MASS - 0.35 * this.velocity.y,
      // Eq. (1), with the printed 1/m omitted: z̈ = −g + (R u_f)_z / m + F_ext,z / m.
      z: (worldThrust.z + wind.z) / MASS - GRAVITY - 0.25 * this.velocity.z,
    };

    this.velocity = add(this.velocity, scale(accel, dt));
    this.position = add(this.position, scale(this.velocity, dt));
    if (this.position.z < 0.04) {
      this.position.z = 0.04;
      this.velocity.z = Math.max(0, this.velocity.z);
    }

    const actualTorque = this.actualTorque();
    const windTorque = this.currentWindTorque();
    // Eq. (2): J Ω̇ = −Ω × (JΩ) + τ_ctrl + τ_ext. Rotor gyroscopic effects
    // are left inside τ_ext, as §2.1 states.
    const gyro = cross(this.rates, inertiaTimes(this.rates));
    // The article model has no yaw drag. It is added so an unallocated
    // yaw bias does not keep spinning the vehicle after M5 or M6 fails.
    const yawDrag = { x: 0, y: 0, z: -0.42 * this.rates.z };
    const net = add(add(sub(actualTorque, gyro), windTorque), yawDrag);
    const angAccel = inertiaInvTimes(net);
    this.rates = add(this.rates, scale(angAccel, dt));
    // Rate limits are not in the article. They keep a failed demo from
    // integrating an unbounded spin after the vehicle has already left hover.
    this.rates.x = clamp(this.rates.x, -8, 8);
    this.rates.y = clamp(this.rates.y, -8, 8);
    this.rates.z = clamp(this.rates.z * (1 - 0.35 * dt), -6, 6);
    this.quat = quatIntegrate(this.quat, this.rates, dt);
  }

  /** Torque produced by the delivered rotor forces, through the torque rows of eq. (3). */
  private actualTorque(): Vec3 {
    const wrench = matVec(NOMINAL_B, this.rotorThrust);
    return { x: wrench[1]!, y: wrench[2]!, z: wrench[3]! };
  }

  /**
   * Expected torque τ_n,esp = B_torque F_s,sat from the sentence after eq. (8).
   * The nominal matrix is used even after reconfiguration, so a rotor fault
   * still appears as a missing torque in the residual.
   */
  private expectedTorqueFromCommands(): Vec3 {
    const wrench = matVec(NOMINAL_B, this.rotorCommand);
    return { x: wrench[1]!, y: wrench[2]!, z: wrench[3]! };
  }

  /**
   * Fault detection and isolation of article §3.2, followed by the
   * reconfiguration trigger of §3.3.
   */
  private updateObserverAndFdd(commandedTorque: Vec3, dt: number): void {
    const expected = this.expectedTorqueFromCommands();
    const tauEsp = hypot3(expected) > 1e-4 ? expected : commandedTorque;
    const gyro = cross(this.rates, inertiaTimes(this.rates));
    const yawDrag = { x: 0, y: 0, z: -0.42 * this.rates.z };
    const innovation = sub(this.rates, this.observerRates);
    // Eq. (9): Ω̂̇ = J⁻¹(τ_n,esp − Ω × (JΩ)) + L_obs(Ω − Ω̂).
    // The gyroscopic term uses the measured rate Ω, as the article writes it.
    // The same yaw drag as the plant is included so a steady yaw rate
    // is not read as a torque fault.
    const observerDot = add(
      inertiaInvTimes(add(sub(tauEsp, gyro), yawDrag)),
      scale(innovation, OBSERVER_GAIN),
    );
    this.observerRates = add(this.observerRates, scale(observerDot, dt));

    const jOmegaDot = {
      x: INERTIA.x * observerDot.x,
      y: INERTIA.y * observerDot.y,
      z: INERTIA.z * observerDot.z,
    };
    // Eq. (10): r = τ_n,esp − (J Ω̂̇ + Ω × (JΩ)), compensated for the plant yaw drag.
    this.residual = add(sub(sub(tauEsp, jOmegaDot), gyro), yawDrag);

    // Eq. (11): r∥ = B_torque B_torque⁺ r. Detection fires when E∥ = ‖r∥‖ > ε_thresh.
    const rVec = [this.residual.x, this.residual.y, this.residual.z];
    const projected = matVec(TORQUE_B, matVec(TORQUE_PINV, rVec));
    this.residualParallel = Math.hypot(projected[0]!, projected[1]!, projected[2]!);
    this.detectionFlag = this.residualParallel > RESIDUAL_THRESHOLD;

    const residualNorm = hypot3(this.residual);
    let bestIndex = 0;
    let bestCos = -1;
    for (let i = 0; i < ROTOR_COUNT; i += 1) {
      // Eqs. (12)–(13): τ_i = B_torque,i F_s,i and cos(θ_i) = (r · τ_i) / (‖r‖ ‖τ_i‖).
      // A cancelled command leaves the ray undefined, so the last nonzero
      // command keeps the direction of eq. (12).
      const command = this.rotorCommand[i]!;
      if (command > 0.05) this.lastFaultForce[i] = command;
      const signatureForce = command > 1e-4 ? command : this.lastFaultForce[i]!;
      const signature = torqueSignature(TORQUE_B, i, signatureForce);
      const denom = residualNorm * hypot3(signature);
      const cosine = denom > 1e-6 ? dot(this.residual, signature) / denom : 0;
      this.directionCosines[i] = cosine;
      if (cosine > bestCos) {
        bestCos = cosine;
        bestIndex = i;
      }
    }

    // §3.2 selects the rotor that maximises cos(θ_i), if that cosine clears
    // the tolerance. Otherwise no rotor is labelled faulty.
    this.candidateRotor = this.detectionFlag && bestCos >= COSINE_THRESHOLD ? bestIndex : null;
    if (this.candidateRotor !== null && this.candidateRotor === this.alignRotor) {
      this.alignHold += 1;
    } else if (this.candidateRotor !== null) {
      this.alignRotor = this.candidateRotor;
      this.alignHold = 1;
    } else {
      this.alignRotor = null;
      this.alignHold = 0;
    }

    for (let i = 0; i < ROTOR_COUNT; i += 1) {
      let instant = 0;
      if (this.candidateRotor === i || this.isolatedRotor === i) {
        const col = { x: TORQUE_B[0]![i]!, y: TORQUE_B[1]![i]!, z: TORQUE_B[2]![i]! };
        if (this.rotorCommand[i]! > 0.05) this.lastFaultForce[i] = this.rotorCommand[i]!;
        const force =
          this.rotorCommand[i]! > 1e-4 ? this.rotorCommand[i]! : this.lastFaultForce[i]!;
        // Eq. (14): ε_inst = |r · B_torque,fault| / (‖B_torque,fault‖² F_s,fault).
        // The residual lags behind the command. When the reallocation lowers
        // the command, dividing by it directly would overstate the loss, so
        // the denominator does not go below the hover force. The article has
        // no such floor.
        const hoverForce = (MASS * GRAVITY) / ROTOR_COUNT;
        instant = clamp(
          Math.abs(dot(this.residual, col)) / (dot(col, col) * Math.max(force, hoverForce)),
          0,
          1,
        );
      }
      // §3.2 filter: ε̄_i(k) = (1 − α) ε̂_i(k − 1) + α ε_inst,i(k).
      const filtered = (1 - FILTER_ALPHA) * this.estimatedLoss[i]! + FILTER_ALPHA * instant;
      // Eq. (15): before the latch, ε̂ follows the filter. After the latch,
      // the anti-reduction barrier allows the estimate to rise and not to fall.
      // A cancelled rotor is commanded to zero, so it adds nothing to τ_n,esp
      // and the residual says nothing about it. Its estimate is kept, or it
      // would fade and the stopped rotor would be commanded again.
      const cancelled = this.isolatedRotor === i && this.rotorCommand[i]! <= 1e-4;
      if (this.latched[i]) {
        this.estimatedLoss[i] = Math.max(this.estimatedLoss[i]!, filtered);
      } else if (!cancelled) {
        this.estimatedLoss[i] = filtered;
      }

      if (!this.latched[i]) {
        // §3.2 and §4.1: count consecutive samples with ε̂_i > ε_min bloq.
        // Reaching N_bloq = 150 sets the permanent latch enci.
        if (this.estimatedLoss[i]! > LATCH_THRESHOLD) {
          this.persistence[i]! += 1;
        } else {
          this.persistence[i] = 0;
        }
        if (this.persistence[i]! >= LATCH_SAMPLES) {
          this.latched[i] = true;
        }
      }
    }

    // §3.3 reconfigures once the cosine test has isolated a rotor.
    // The label is held once set: after the column is scaled down, the
    // residual falls and the cosine test would otherwise release it before
    // the 150-sample latch. The article does not spell out that hold.
    // §2.3 also asks for sustained collinearity, so the first isolation
    // waits for ALIGN_SAMPLES aligned samples. The article isolates on
    // that cosine test alone. This demo's turbulence can stay aligned
    // longer than ALIGN_SAMPLES while the loss stays modest, so a loss
    // at or below ISOLATION_LOSS also waits for ALIGN_HOLD_SAMPLES.
    const latchedIndex = this.latched.findIndex(Boolean);
    const candidateLoss =
      this.candidateRotor === null ? 0 : this.estimatedLoss[this.candidateRotor]!;
    const alignedLongEnough =
      this.alignHold >= ALIGN_HOLD_SAMPLES ||
      (this.alignHold >= ALIGN_SAMPLES && candidateLoss > ISOLATION_LOSS);
    if (latchedIndex >= 0) {
      this.isolatedRotor = latchedIndex;
    } else if (this.isolatedRotor === null && this.candidateRotor !== null && alignedLongEnough) {
      this.isolatedRotor = this.candidateRotor;
    } else if (
      this.isolatedRotor !== null &&
      this.estimatedLoss[this.isolatedRotor]! <= LATCH_THRESHOLD &&
      this.candidateRotor !== this.isolatedRotor
    ) {
      // Before the latch, eq. (15) still lets the estimate fall. A motor
      // loss that drops back under ε_min bloq releases the isolation. Another
      // rotor must complete its own hold before it can be isolated.
      this.isolatedRotor = null;
    }
  }

  private isWindBlowing(): boolean {
    return this.gustTimer > 0 || this.turbulence || this.paperWind > 0;
  }

  private updateDiagnosis(): void {
    if (this.isWindBlowing()) {
      this.windMemory = Math.max(this.windMemory, 0.8);
    } else {
      this.windMemory = Math.max(0, this.windMemory - DT);
    }
  }

  private currentDiagnosis(): DiagnosisKind {
    if (this.crashed) return "crash";
    if (this.isUnstable()) return "unstable";
    if (this.isolatedRotor !== null) return "isolated";
    if (this.candidateRotor !== null) {
      return "isolating";
    }
    if (this.detectionFlag || this.windMemory > 0 || this.isWindBlowing()) {
      return "wind";
    }
    return "nominal";
  }

  private isUnstable(): boolean {
    const euler = quatToEuler(this.quat);
    // Display threshold only. A recovering failure can tilt past 0.18 rad
    // before the reallocated mixer levels the vehicle again.
    return Math.abs(euler.roll) > 0.48 || Math.abs(euler.pitch) > 0.48 || this.position.z < 0.7;
  }

  private checkCrash(): void {
    const euler = quatToEuler(this.quat);
    if (
      Math.abs(euler.roll) > 1.15 ||
      Math.abs(euler.pitch) > 1.15 ||
      (this.position.z <= 0.05 && this.time > 0.4)
    ) {
      this.crashed = true;
      this.rates = scale(this.rates, 0.2);
    }
  }

  private updateWind(dt: number): void {
    this.decayWind(dt);
    this.turbPhase += dt;
    if (this.turbulence) {
      const a = this.turbPhase;
      // §2.3: wind torque is not held on a rotor arm. Incommensurate beating
      // keeps the residual wandering. The article does not publish this wind.
      const magT = 0.2 * this.windIntensity;
      this.turbTorque = {
        x: magT * Math.sin(4.6 * a) + 0.1 * Math.sin(8.3 * a + 0.7),
        y: magT * Math.cos(5.4 * a + 0.4) + 0.09 * Math.sin(7.1 * a),
        z: 0.03 * Math.sin(3.1 * a),
      };
    } else {
      this.turbTorque = scale(this.turbTorque, Math.max(0, 1 - 4 * dt));
    }
  }

  private decayWind(dt: number): void {
    if (this.gustTimer > 0) {
      this.gustTimer = Math.max(0, this.gustTimer - dt);
      const decay = Math.exp(-1.6 * dt);
      this.gustTorque = scale(this.gustTorque, decay);
      this.gustForce = scale(this.gustForce, decay);
    } else {
      this.gustTorque = { x: 0, y: 0, z: 0 };
      this.gustForce = { x: 0, y: 0, z: 0 };
    }
  }

  private currentWindTorque(): Vec3 {
    return add(add(this.gustTorque, this.turbTorque), scale(PAPER_WIND_TORQUE, this.paperWind));
  }

  private currentWindForce(): Vec3 {
    const turbForce = this.turbulence
      ? {
          x: 0.55 * this.windIntensity * Math.sin(1.1 * this.turbPhase),
          y: 0.5 * this.windIntensity * Math.cos(0.9 * this.turbPhase),
          z: 0,
        }
      : { x: 0, y: 0, z: 0 };
    return add(add(this.gustForce, turbForce), scale(PAPER_WIND_FORCE, this.paperWind));
  }

  private currentWindVector(): Vec3 {
    const force = this.currentWindForce();
    const torque = this.currentWindTorque();
    return {
      x: force.x + torque.y * 2,
      y: force.y - torque.x * 2,
      z: force.z,
    };
  }
}
