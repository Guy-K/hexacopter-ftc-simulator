import {
  COSINE_THRESHOLD,
  DT,
  FAILED_EFFICIENCY,
  FILTER_ALPHA,
  GRAVITY,
  HOVER_ALTITUDE,
  ISOLATION_EVIDENCE,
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

const NOMINAL_B = buildNominalAllocation();
const TORQUE_B = NOMINAL_B.slice(1);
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

  private rotorEfficiency = Array<number>(ROTOR_COUNT).fill(1);
  private rotorCommand = Array<number>(ROTOR_COUNT).fill((MASS * GRAVITY) / ROTOR_COUNT);
  private rotorThrust = Array<number>(ROTOR_COUNT).fill((MASS * GRAVITY) / ROTOR_COUNT);

  private integAtt = { x: 0, y: 0, z: 0 };
  private integAlt = 0;
  private integPos = { x: 0, y: 0 };

  private residual: Vec3 = { x: 0, y: 0, z: 0 };
  private residualParallel = 0;
  private directionCosines = Array<number>(ROTOR_COUNT).fill(0);
  private estimatedLoss = Array<number>(ROTOR_COUNT).fill(0);
  private persistence = Array<number>(ROTOR_COUNT).fill(0);
  private isolationEvidence = Array<number>(ROTOR_COUNT).fill(0);
  private latched = Array<boolean>(ROTOR_COUNT).fill(false);
  private isolatedRotor: number | null = null;
  private candidateRotor: number | null = null;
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
    this.integAtt = { x: 0, y: 0, z: 0 };
    this.integAlt = 0;
    this.integPos = { x: 0, y: 0 };
    this.residual = { x: 0, y: 0, z: 0 };
    this.residualParallel = 0;
    this.directionCosines = Array<number>(ROTOR_COUNT).fill(0);
    this.estimatedLoss = Array<number>(ROTOR_COUNT).fill(0);
    this.persistence = Array<number>(ROTOR_COUNT).fill(0);
    this.isolationEvidence = Array<number>(ROTOR_COUNT).fill(0);
    this.latched = Array<boolean>(ROTOR_COUNT).fill(false);
    this.isolatedRotor = null;
    this.candidateRotor = null;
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

  setRotorEfficiency(index: number, efficiency: number): void {
    if (index < 0 || index >= ROTOR_COUNT) return;
    const next = clamp(efficiency, 0, 1);
    this.rotorEfficiency[index] = next;
    if (next >= 0.95) {
      this.estimatedLoss[index] = 0;
      this.persistence[index] = 0;
      this.isolationEvidence[index] = 0;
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
    // Place gust torques between rotor-arm signatures so a disturbance
    // cannot sit on a fault ray and impersonate a motor failure.
    // Residual ≈ −τ_ext. Aim the residual halfway between rotor signatures
    // so a gust cannot impersonate a motor-arm fault ray.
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

  /** Starts one of the paper's cases from hover, with fault-tolerant control on, as in the paper. */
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
    const commands = this.computeControl(euler, dt);
    this.allocate(commands);
    this.integratePlant(dt);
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

  private allocate(commands: { thrust: number; torque: Vec3 }): void {
    const allocation = this.currentAllocationMatrix();
    this.allocationReconfigured =
      this.ftcEnabled &&
      this.isolatedRotor !== null &&
      this.estimatedLoss[this.isolatedRotor]! > 0.08;

    if (this.allocationReconfigured) {
      // Paper prioritises lateral-longitudinal survival: keep thrust, roll
      // and pitch feasible, then recover yaw in the remaining nullspace.
      const reduced = allocation.slice(0, 3);
      this.rotorCommand = this.allocateWithSaturation(reduced, [
        commands.thrust,
        commands.torque.x,
        commands.torque.y,
      ]);
    } else {
      const wrench = [commands.thrust, commands.torque.x, commands.torque.y, commands.torque.z];
      this.rotorCommand = this.allocateWithSaturation(allocation, wrench);
    }

    this.rotorThrust = this.rotorCommand.map((force, i) => force * this.rotorEfficiency[i]!);
  }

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

  private currentAllocationMatrix(): AllocMatrix {
    const matrix = cloneMatrix(NOMINAL_B);
    if (!this.ftcEnabled) return matrix;
    for (let i = 0; i < ROTOR_COUNT; i += 1) {
      const loss = this.latched[i] || this.isolatedRotor === i ? this.estimatedLoss[i] : 0;
      const scaleFactor = loss! > 0.55 ? 0.02 : clamp(1 - loss!, 0.05, 1);
      if (scaleFactor < 0.999) {
        for (let row = 0; row < 4; row += 1) {
          matrix[row]![i]! *= scaleFactor;
        }
      }
    }
    return matrix;
  }

  private integratePlant(dt: number): void {
    const totalThrust = this.rotorThrust.reduce((sum, value) => sum + value, 0);
    const bodyThrust: Vec3 = { x: 0, y: 0, z: totalThrust };
    const worldThrust = rotateBodyToWorld(this.quat, bodyThrust);
    const wind = this.currentWindForce();

    const accel: Vec3 = {
      x: (worldThrust.x + wind.x) / MASS - 0.35 * this.velocity.x,
      y: (worldThrust.y + wind.y) / MASS - 0.35 * this.velocity.y,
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
    const gyro = cross(this.rates, inertiaTimes(this.rates));
    const yawDrag = { x: 0, y: 0, z: -0.42 * this.rates.z };
    const net = add(add(sub(actualTorque, gyro), windTorque), yawDrag);
    const angAccel = inertiaInvTimes(net);
    this.rates = add(this.rates, scale(angAccel, dt));
    this.rates.x = clamp(this.rates.x, -8, 8);
    this.rates.y = clamp(this.rates.y, -8, 8);
    this.rates.z = clamp(this.rates.z * (1 - 0.35 * dt), -6, 6);
    this.quat = quatIntegrate(this.quat, this.rates, dt);
  }

  private actualTorque(): Vec3 {
    const wrench = matVec(NOMINAL_B, this.rotorThrust);
    return { x: wrench[1]!, y: wrench[2]!, z: wrench[3]! };
  }

  private expectedTorqueFromCommands(): Vec3 {
    const wrench = matVec(NOMINAL_B, this.rotorCommand);
    return { x: wrench[1]!, y: wrench[2]!, z: wrench[3]! };
  }

  private updateObserverAndFdd(commandedTorque: Vec3, dt: number): void {
    const expected = this.expectedTorqueFromCommands();
    const tauEsp = hypot3(expected) > 1e-4 ? expected : commandedTorque;
    const gyro = cross(this.rates, inertiaTimes(this.rates));
    const yawDrag = { x: 0, y: 0, z: -0.42 * this.rates.z };
    const innovation = sub(this.rates, this.observerRates);
    const observerDot = add(
      inertiaInvTimes(add(sub(tauEsp, gyro), yawDrag)),
      scale(innovation, OBSERVER_GAIN),
    );
    this.observerRates = add(this.observerRates, scale(observerDot, dt));

    const jOmegaDot = {
      x: 0.065 * observerDot.x,
      y: 0.065 * observerDot.y,
      z: 0.12 * observerDot.z,
    };
    this.residual = sub(add(sub(tauEsp, jOmegaDot), yawDrag), gyro);

    const rVec = [this.residual.x, this.residual.y, this.residual.z];
    const projected = matVec(TORQUE_B, matVec(TORQUE_PINV, rVec));
    this.residualParallel = Math.hypot(projected[0]!, projected[1]!, projected[2]!);
    this.detectionFlag = this.residualParallel > RESIDUAL_THRESHOLD;

    const residualNorm = hypot3(this.residual);
    let bestIndex = 0;
    let bestCos = -1;
    for (let i = 0; i < ROTOR_COUNT; i += 1) {
      const signature = torqueSignature(TORQUE_B, i, Math.max(this.rotorCommand[i]!, 0.2));
      const denom = residualNorm * hypot3(signature);
      const cosine = denom > 1e-6 ? dot(this.residual, signature) / denom : 0;
      this.directionCosines[i] = cosine;
      if (cosine > bestCos) {
        bestCos = cosine;
        bestIndex = i;
      }
    }

    // Isolation uses residual geometry only. A healthy rotor can still be a
    // candidate until persistence and the estimated loss confirm a real fault.
    this.candidateRotor = this.detectionFlag && bestCos >= COSINE_THRESHOLD ? bestIndex : null;

    for (let i = 0; i < ROTOR_COUNT; i += 1) {
      let instant = 0;
      if (this.candidateRotor === i || this.isolatedRotor === i) {
        const col = { x: TORQUE_B[0]![i]!, y: TORQUE_B[1]![i]!, z: TORQUE_B[2]![i]! };
        const hoverForce = (MASS * GRAVITY) / ROTOR_COUNT;
        const force = Math.max(this.rotorCommand[i]!, hoverForce);
        instant = clamp(Math.abs(dot(this.residual, col)) / (dot(col, col) * force), 0, 1);
      }
      const filtered = (1 - FILTER_ALPHA) * this.estimatedLoss[i]! + FILTER_ALPHA * instant;
      const holdEstimate = this.latched[i] || this.isolatedRotor === i;
      this.estimatedLoss[i] = holdEstimate ? Math.max(this.estimatedLoss[i]!, filtered) : filtered;

      if (this.isolatedRotor === i) {
        this.persistence[i]! += 1;
        this.isolationEvidence[i] = Math.max(this.isolationEvidence[i]!, ISOLATION_EVIDENCE);
      } else if (this.candidateRotor === i && this.estimatedLoss[i]! > LATCH_THRESHOLD) {
        this.persistence[i]! += 1;
        this.isolationEvidence[i]! += this.estimatedLoss[i]!;
      } else if (!this.latched[i]) {
        this.persistence[i] = Math.max(0, this.persistence[i]! - 2);
        this.isolationEvidence[i] = Math.max(0, this.isolationEvidence[i]! - 2);
      }

      if (this.persistence[i]! >= LATCH_SAMPLES) {
        this.latched[i] = true;
      }
    }

    if (this.isolatedRotor === null) {
      const isolated = this.isolationEvidence.findIndex(
        (evidence, i) => evidence >= ISOLATION_EVIDENCE && this.estimatedLoss[i]! > 0.1,
      );
      if (isolated >= 0) this.isolatedRotor = isolated;
    }
    const latchedIndex = this.latched.findIndex(Boolean);
    if (this.isolatedRotor === null && latchedIndex >= 0) {
      this.isolatedRotor = latchedIndex;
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
    if (
      this.candidateRotor !== null &&
      this.isolationEvidence[this.candidateRotor]! >= ISOLATION_EVIDENCE / 3
    ) {
      return "isolating";
    }
    if (this.detectionFlag || this.windMemory > 0 || this.isWindBlowing()) {
      return "wind";
    }
    return "nominal";
  }

  private isUnstable(): boolean {
    const euler = quatToEuler(this.quat);
    return Math.abs(euler.roll) > 0.18 || Math.abs(euler.pitch) > 0.18 || this.position.z < 0.7;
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
      // Incommensurate beating keeps the residual wandering, so on its own it does not
      // dwell on a rotor-arm signature long enough to isolate a fault.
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
