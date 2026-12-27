import type { Vec3 } from "../../sim/types";

/** Enough to fill the view at full strength. Weaker wind shows fewer of them. */
export const STREAK_COUNT = 170;
const POINTS = 14;
const POINT_INTERVAL = 1 / 60;
/** The streaks fly in a ball around the vehicle, which the camera always orbits. */
const CENTRE: Vec3 = { x: 0, y: 0, z: 1.1 };
const RADIUS = 1.7;
/** Wind this strong, in the simulator's own unit, shows every streak. */
const FULL_STRENGTH = 1.5;
const CALM = 0.04;
const HALF_WIDTH = 0.0075;
/** Streaks nearer to the camera than this fade out, so none crosses the lens. */
const NEAR_FADE = 1.5;

interface Streak {
  /** Head first, then the places it has passed: x, y, z for each point. */
  trail: Float32Array;
  age: number;
  life: number;
  /** Shown once the wind is at least this strong, from 0 to 1. */
  rank: number;
  pace: number;
  phase: number;
  shown: number;
}

/**
 * Streaks of air carried by the simulated wind. Direction, speed and number all
 * follow the wind vector, and in turbulence each streak also weaves on its own.
 */
export class WindStreaks {
  readonly positions = new Float32Array(STREAK_COUNT * POINTS * 2 * 3);
  readonly colors = new Float32Array(STREAK_COUNT * POINTS * 2 * 4);
  readonly indices: Uint16Array;
  private readonly streaks: Streak[];
  private readonly wind: Vec3 = { x: 0, y: 0, z: 0 };
  private clock = 0;
  private pending = 0;
  private strength = 0;

  constructor(private readonly random: () => number = Math.random) {
    this.streaks = Array.from({ length: STREAK_COUNT }, (_, index) => {
      const streak: Streak = {
        trail: new Float32Array(POINTS * 3),
        age: 0,
        life: 1,
        rank: index / STREAK_COUNT,
        pace: 0.8 + 0.4 * random(),
        phase: random() * Math.PI * 2,
        shown: 0,
      };
      this.respawn(streak);
      streak.age = streak.life * random();
      return streak;
    });

    this.indices = new Uint16Array(STREAK_COUNT * (POINTS - 1) * 6);
    let at = 0;
    for (let s = 0; s < STREAK_COUNT; s += 1) {
      for (let p = 0; p < POINTS - 1; p += 1) {
        const a = (s * POINTS + p) * 2;
        this.indices.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], at);
        at += 6;
      }
    }
  }

  /** False in still air, when there is nothing to draw. */
  get visible(): boolean {
    return this.strength > 0.005;
  }

  update(dt: number, wind: Vec3, turbulent: boolean, camera: Vec3): void {
    // The torque part of turbulence shakes faster than air can turn, so ease towards it.
    const ease = 1 - Math.exp(-dt / 0.12);
    this.wind.x += (wind.x - this.wind.x) * ease;
    this.wind.y += (wind.y - this.wind.y) * ease;
    this.wind.z += (wind.z - this.wind.z) * ease;
    const force = Math.hypot(this.wind.x, this.wind.y, this.wind.z);
    this.strength = force < CALM ? 0 : Math.min(1, force / FULL_STRENGTH);

    this.pending += dt;
    while (this.pending >= POINT_INTERVAL) {
      this.pending -= POINT_INTERVAL;
      this.advance(POINT_INTERVAL, force, turbulent);
    }
    this.draw(camera);
  }

  private respawn(streak: Streak): void {
    // Even spread through the ball, and always above the ground.
    const r = RADIUS * Math.cbrt(this.random());
    const up = 2 * this.random() - 1;
    const turn = this.random() * Math.PI * 2;
    const flat = Math.sqrt(1 - up * up);
    const x = CENTRE.x + r * flat * Math.cos(turn);
    const y = CENTRE.y + r * flat * Math.sin(turn);
    const z = Math.max(0.08, CENTRE.z + r * up);
    for (let p = 0; p < POINTS; p += 1) streak.trail.set([x, y, z], p * 3);
    streak.age = 0;
    streak.life = 0.7 + 0.6 * this.random();
  }

  private advance(dt: number, force: number, turbulent: boolean): void {
    this.clock += dt;
    const heading = Math.max(force, 1e-6);
    // Even a light wind has to be seen to move.
    const speed = force < CALM ? 0 : 0.7 + 1.5 * force;
    const density = this.strength === 0 ? 0 : 0.35 + 0.65 * this.strength;
    const weave = turbulent ? 0.9 : 0.12;

    for (const streak of this.streaks) {
      streak.age += dt;
      if (streak.age > streak.life) this.respawn(streak);
      const target = streak.rank < density ? 1 : 0;
      streak.shown += (target - streak.shown) * Math.min(1, dt * 8);

      const { trail } = streak;
      trail.copyWithin(3, 0, (POINTS - 1) * 3);
      const step = (speed * streak.pace * dt) / heading;
      const sway = speed * weave * dt * Math.sin(this.clock * 7 + streak.phase);
      const lift = speed * weave * 0.6 * dt * Math.cos(this.clock * 5.3 + streak.phase * 2);
      trail[0]! += this.wind.x * step - (this.wind.y / heading) * sway;
      trail[1]! += this.wind.y * step + (this.wind.x / heading) * sway;
      trail[2] = Math.max(0.04, trail[2]! + this.wind.z * step + lift);
    }
  }

  /** Lays each trail out as a ribbon that faces the camera, bright at the head. */
  private draw(camera: Vec3): void {
    const { positions, colors } = this;
    for (let s = 0; s < STREAK_COUNT; s += 1) {
      const { trail, age, life, shown } = this.streaks[s]!;
      const fade = Math.sin(Math.PI * Math.min(1, age / life)) * shown * this.visibleShare();
      for (let p = 0; p < POINTS; p += 1) {
        const at = p * 3;
        const ahead = Math.max(0, p - 1) * 3;
        const behind = Math.min(POINTS - 1, p + 1) * 3;
        const x = trail[at]!;
        const y = trail[at + 1]!;
        const z = trail[at + 2]!;
        const tx = trail[ahead]! - trail[behind]!;
        const ty = trail[ahead + 1]! - trail[behind + 1]!;
        const tz = trail[ahead + 2]! - trail[behind + 2]!;
        const vx = camera.x - x;
        const vy = camera.y - y;
        const vz = camera.z - z;
        const sx = ty * vz - tz * vy;
        const sy = tz * vx - tx * vz;
        const sz = tx * vy - ty * vx;
        const along = 1 - p / (POINTS - 1);
        const taper = p === 0 ? 0.2 : 0.2 + 0.8 * along;
        const width = (HALF_WIDTH * taper) / Math.max(1e-6, Math.hypot(sx, sy, sz));
        const near = Math.min(1, Math.max(0, Math.hypot(vx, vy, vz) / NEAR_FADE - 0.45));
        const alpha = fade * near * along;

        const vertex = (s * POINTS + p) * 2;
        for (let side = 0; side < 2; side += 1) {
          const sign = side === 0 ? width : -width;
          const v = (vertex + side) * 3;
          positions[v] = x + sx * sign;
          positions[v + 1] = y + sy * sign;
          positions[v + 2] = z + sz * sign;
          const c = (vertex + side) * 4;
          colors[c] = 0.12 + 0.5 * along * along;
          colors[c + 1] = 0.55 + 0.35 * along;
          colors[c + 2] = 1;
          colors[c + 3] = alpha;
        }
      }
    }
  }

  private visibleShare(): number {
    return this.strength === 0 ? 0 : 0.75 + 0.25 * this.strength;
  }
}
