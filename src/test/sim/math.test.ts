import { describe, expect, it } from "vitest";

import * as constants from "@/sim/constants";
import {
  add,
  buildNominalAllocation,
  clamp,
  cloneMatrix,
  cross,
  dot,
  geometricSignature,
  hypot3,
  inertiaInvTimes,
  inertiaTimes,
  matMul,
  matVec,
  pseudoinverseRight,
  quatFromEuler,
  quatIntegrate,
  quatNormalize,
  quatToEuler,
  rotateBodyToWorld,
  scale,
  sub,
  torqueSignature,
  transpose,
  wrapAngle,
} from "@/sim/math";
import type { Vec3 } from "@/sim/types";

const HALF_TURN = Math.PI / 2;

function expectVec(actual: Vec3, x: number, y: number, z: number) {
  expect(actual.x).toBeCloseTo(x, 10);
  expect(actual.y).toBeCloseTo(y, 10);
  expect(actual.z).toBeCloseTo(z, 10);
}

describe("parameters taken from the paper", () => {
  it("uses the published vehicle, observer and latch values", () => {
    expect(constants.MASS).toBe(1.5);
    expect(constants.GRAVITY).toBe(9.81);
    expect(constants.ARM_LENGTH).toBe(0.25);
    expect(constants.INERTIA).toEqual({ x: 0.065, y: 0.065, z: 0.12 });
    expect(constants.KF).toBe(1.2e-5);
    expect(constants.KT).toBe(3.0e-7);
    expect(constants.DT).toBe(0.01);
    expect(constants.OBSERVER_GAIN).toBe(6);
    expect(constants.RESIDUAL_THRESHOLD).toBe(0.15);
    expect(constants.LATCH_THRESHOLD).toBe(0.15);
    expect(constants.LATCH_SAMPLES).toBe(150);
    expect(constants.ALIGN_SAMPLES).toBe(25);
    expect(constants.ALIGN_HOLD_SAMPLES).toBe(60);
    expect(constants.ISOLATION_LOSS).toBe(0.62);
  });

  it("builds the published allocation matrix", () => {
    const h = Math.sqrt(3) / 2;
    const expected = [
      [1, 1, 1, 1, 1, 1],
      [0.25 * h, 0, -0.25 * h, -0.25 * h, 0, 0.25 * h],
      [0.125, 0.25, 0.125, -0.125, -0.25, -0.125],
      [0.025, 0.025, -0.025, -0.025, 0.025, -0.025],
    ];

    const actual = buildNominalAllocation();

    expect(actual).toHaveLength(4);
    expected.forEach((row, r) => {
      row.forEach((value, c) =>
        expect(actual[r]?.[c], `row ${r}, rotor ${c + 1}`).toBeCloseTo(value, 10),
      );
    });
  });
});

describe("vectors", () => {
  const a = { x: 1, y: 2, z: 3 };
  const b = { x: 4, y: -5, z: 6 };

  it("adds, subtracts, scales and multiplies", () => {
    expect(add(a, b)).toEqual({ x: 5, y: -3, z: 9 });
    expect(sub(a, b)).toEqual({ x: -3, y: 7, z: -3 });
    expect(scale(a, -2)).toEqual({ x: -2, y: -4, z: -6 });
    expect(dot(a, b)).toBe(12);
    expect(cross(a, b)).toEqual({ x: 27, y: 6, z: -13 });
    expect(hypot3({ x: 2, y: 3, z: 6 })).toBe(7);
  });

  it.each([
    [-1, 0],
    [0.4, 0.4],
    [2, 1],
  ])("clamps %d to %d", (value, expected) => {
    expect(clamp(value, 0, 1)).toBe(expected);
  });

  it.each([
    [3 * Math.PI + 0.1, -Math.PI + 0.1],
    [-3 * Math.PI - 0.1, Math.PI - 0.1],
    [Math.PI, Math.PI],
    [-Math.PI, -Math.PI],
    [0.5, 0.5],
  ])("wraps an angle of %d to %d", (angle, expected) => {
    expect(wrapAngle(angle)).toBeCloseTo(expected, 10);
  });

  it("applies the same inertia as the constants, and its inverse", () => {
    const { x, y, z } = constants.INERTIA;

    expectVec(inertiaTimes({ x: 1, y: 1, z: 1 }), x, y, z);
    expectVec(inertiaInvTimes(inertiaTimes(b)), b.x, b.y, b.z);
  });
});

describe("matrices", () => {
  it("multiplies and transposes", () => {
    const m = [
      [1, 2, 3],
      [4, 5, 6],
    ];

    expect(transpose(m)).toEqual([
      [1, 4],
      [2, 5],
      [3, 6],
    ]);
    expect(matMul(m, transpose(m))).toEqual([
      [14, 32],
      [32, 77],
    ]);
    expect(matVec(m, [1, 0, -1])).toEqual([-2, -2]);
    expect(transpose([])).toEqual([]);
  });

  it("clones without sharing rows", () => {
    const original = [[1, 2]];
    const copy = cloneMatrix(original);
    copy[0]![0] = 9;

    expect(original).toEqual([[1, 2]]);
  });

  it("finds rotor forces that produce the wrench asked for", () => {
    const allocation = buildNominalAllocation();
    const wrench = [14.7, 0.3, -0.2, 0.05];

    const achieved = matVec(allocation, matVec(pseudoinverseRight(allocation), wrench));

    achieved.forEach((value, i) => expect(value).toBeCloseTo(wrench[i]!, 10));
  });

  it("swaps rows when a pivot is zero", () => {
    const inverse = pseudoinverseRight([
      [0, 2],
      [1, 0],
    ]);

    expect(inverse[0]![1]).toBeCloseTo(1, 10);
    expect(inverse[1]![0]).toBeCloseTo(0.5, 10);
    expect(inverse[0]![0]).toBeCloseTo(0, 10);
  });

  it("keeps the inverse right when rows are swapped for a larger pivot", () => {
    const allocation = [
      [0.1, 0],
      [1, 0.1],
    ];
    const wrench = [1.2, -0.4];

    const achieved = matVec(allocation, matVec(pseudoinverseRight(allocation), wrench));

    achieved.forEach((value, i) => expect(value).toBeCloseTo(wrench[i]!, 10));
  });

  it("gives no forces when the matrix cannot be inverted", () => {
    expect(
      pseudoinverseRight([
        [1, 1],
        [1, 1],
      ]),
    ).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });
});

describe("rotor signatures", () => {
  it("scales a column of the torque matrix by the force", () => {
    const torque = buildNominalAllocation().slice(1);

    expectVec(torqueSignature(torque, 1, 4), 0, 1, 0.1);
  });

  it("points along the same direction as the torque of that rotor", () => {
    const torque = buildNominalAllocation().slice(1);
    for (let rotor = 0; rotor < 6; rotor += 1) {
      const a = geometricSignature(rotor);
      const b = torqueSignature(torque, rotor, 1);
      expect(dot(a, b) / (hypot3(a) * hypot3(b))).toBeCloseTo(1, 10);
    }
  });
});

describe("quaternions", () => {
  it.each([
    [0.3, -0.2, 0.9],
    [-1.1, 0.7, -2.5],
    [0, 0, 0],
  ])("converts roll %d, pitch %d, yaw %d there and back", (roll, pitch, yaw) => {
    const euler = quatToEuler(quatFromEuler(roll, pitch, yaw));

    expect(euler.roll).toBeCloseTo(roll, 10);
    expect(euler.pitch).toBeCloseTo(pitch, 10);
    expect(euler.yaw).toBeCloseTo(yaw, 10);
  });

  it.each([1, -1])("keeps the pitch at a right angle when pointing straight up or down", (sign) => {
    const s = Math.SQRT1_2 * 1.0001;

    expect(quatToEuler({ w: s, x: 0, y: sign * s, z: 0 }).pitch).toBeCloseTo(sign * HALF_TURN, 10);
  });

  it("normalises, and leaves a zero quaternion alone", () => {
    expect(quatNormalize({ w: 0, x: 3, y: 0, z: 4 })).toEqual({ w: 0, x: 0.6, y: 0, z: 0.8 });
    expect(quatNormalize({ w: 0, x: 0, y: 0, z: 0 })).toEqual({ w: 0, x: 0, y: 0, z: 0 });
  });

  it("turns body axes into world axes", () => {
    const up = { x: 0, y: 0, z: 2 };

    expectVec(rotateBodyToWorld(quatFromEuler(0, 0, 0), up), 0, 0, 2);
    expectVec(rotateBodyToWorld(quatFromEuler(HALF_TURN, 0, 0), up), 0, -2, 0);
    expectVec(rotateBodyToWorld(quatFromEuler(0, HALF_TURN, 0), up), 2, 0, 0);
    expectVec(rotateBodyToWorld(quatFromEuler(0, 0, HALF_TURN), { x: 1, y: 0, z: 0 }), 0, 1, 0);
  });

  it.each(["roll", "pitch", "yaw"] as const)(
    "integrates a steady %s rate into that angle",
    (axis) => {
      const rates = {
        x: axis === "roll" ? 0.5 : 0,
        y: axis === "pitch" ? 0.5 : 0,
        z: axis === "yaw" ? 0.5 : 0,
      };
      let q = quatFromEuler(0, 0, 0);
      for (let i = 0; i < 100; i += 1) q = quatIntegrate(q, rates, 0.01);

      expect(quatToEuler(q)).toEqual({
        roll: expect.closeTo(rates.x, 4),
        pitch: expect.closeTo(rates.y, 4),
        yaw: expect.closeTo(rates.z, 4),
      });
    },
  );

  it("takes body rates about the turned axes, not the world ones", () => {
    let q = quatFromEuler(0, 0, HALF_TURN);
    for (let i = 0; i < 100; i += 1) q = quatIntegrate(q, { x: 0.2, y: 0.1, z: 0 }, 0.01);
    const axis = rotateBodyToWorld(q, { x: 0, y: 0, z: 1 });

    // Facing +y: rolling right tips the thrust towards +x, pitching tips it towards +y.
    expect(axis.x).toBeCloseTo(Math.sin(0.2), 2);
    expect(axis.y).toBeCloseTo(Math.sin(0.1), 2);
  });
});
