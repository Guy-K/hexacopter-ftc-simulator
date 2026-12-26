import { Billboard, OrbitControls, Text } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import labelFont from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff?url";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
// Rotor angles and spin follow article §2.1 and the allocation of eq. (4).
import { ROTOR_ANGLES, ROTOR_COLORS, ROTOR_SPIN } from "../../sim/constants";
import type { HexacopterSim } from "../../sim/simulator";
import type { Telemetry } from "../../sim/types";

const MODEL_SCALE = 2.6;

interface SceneProps {
  sim: HexacopterSim;
  telemetry: Telemetry;
  onCycleRotor: (index: number) => void;
}

function healthColor(efficiency: number): string {
  if (efficiency <= 0.05) return "#ff5d73";
  if (efficiency < 0.95) return "#f5b942";
  return "#3ee0c5";
}

function Rotor({
  index,
  sim,
  onCycleRotor,
}: {
  index: number;
  sim: HexacopterSim;
  onCycleRotor: (index: number) => void;
}) {
  const propRef = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Mesh>(null);
  const gamma = ROTOR_ANGLES[index];
  const x = Math.cos(gamma!) * 0.25 * MODEL_SCALE;
  const y = Math.sin(gamma!) * 0.25 * MODEL_SCALE;

  useFrame((_, dt) => {
    const telemetry = sim.getTelemetry();
    const thrust = telemetry.rotorThrust[index] ?? 0;
    const efficiency = telemetry.rotorEfficiency[index] ?? 1;
    if (propRef.current) {
      const spin = efficiency <= 0.05 ? 0 : 12 + thrust * 9;
      propRef.current.rotation.z += ROTOR_SPIN[index]! * spin * dt;
    }
    if (glowRef.current) {
      const material = glowRef.current.material as THREE.MeshBasicMaterial;
      const intensity = Math.min(1, thrust / 5);
      glowRef.current.scale.setScalar(0.7 + intensity * 0.8);
      material.opacity = 0.16 + intensity * 0.5;
      material.color.set(healthColor(efficiency));
    }
  });

  const telemetry = sim.getTelemetry();
  const efficiency = telemetry.rotorEfficiency[index] ?? 1;
  const color = healthColor(efficiency);

  return (
    <group position={[x, y, 0.02]}>
      <mesh
        rotation={[Math.PI / 2, 0, 0]}
        onClick={(event) => {
          event.stopPropagation();
          onCycleRotor(index);
        }}
        onPointerOver={() => {
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "auto";
        }}
      >
        <cylinderGeometry args={[0.11, 0.13, 0.08, 20]} />
        <meshStandardMaterial color="#1b2740" metalness={0.4} roughness={0.35} />
      </mesh>
      <mesh
        position={[0, 0, 0.05]}
        onClick={(event) => {
          event.stopPropagation();
          onCycleRotor(index);
        }}
      >
        <sphereGeometry args={[0.2, 16, 16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0, 0.055]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.05, 16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
      </mesh>
      <group ref={propRef} position={[0, 0, 0.09]}>
        <mesh>
          <boxGeometry args={[0.38, 0.04, 0.012]} />
          <meshStandardMaterial
            color={color}
            transparent
            opacity={efficiency <= 0.05 ? 0.28 : 0.92}
          />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <boxGeometry args={[0.38, 0.04, 0.012]} />
          <meshStandardMaterial
            color={color}
            transparent
            opacity={efficiency <= 0.05 ? 0.28 : 0.92}
          />
        </mesh>
      </group>
      <mesh ref={glowRef} position={[0, 0, -0.03]}>
        <ringGeometry args={[0.09, 0.17, 28]} />
        <meshBasicMaterial color={color} transparent opacity={0.4} side={THREE.DoubleSide} />
      </mesh>
      {/* Text waits for its font. Without Suspense here the whole page is hidden meanwhile, and
          without a font of its own it asks a CDN, which leaves the page blank when that fails. */}
      <Suspense fallback={null}>
        <Billboard position={[0, 0, 0.24]}>
          <Text
            font={labelFont}
            fontSize={0.09}
            color={color}
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.008}
            outlineColor="#07101d"
          >
            {`M${index + 1}`}
          </Text>
        </Billboard>
      </Suspense>
    </group>
  );
}

function Vehicle({
  sim,
  onCycleRotor,
}: {
  sim: HexacopterSim;
  onCycleRotor: (index: number) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const telemetry = sim.getTelemetry();
    if (!groupRef.current) return;
    groupRef.current.position.set(0, 0, telemetry.altitude);
    groupRef.current.quaternion.set(
      telemetry.quaternion.x,
      telemetry.quaternion.y,
      telemetry.quaternion.z,
      telemetry.quaternion.w,
    );
  });

  const arms = useMemo(
    () =>
      ROTOR_ANGLES.map((gamma, index) => {
        const length = 0.25 * MODEL_SCALE;
        return {
          index,
          x: Math.cos(gamma) * length * 0.5,
          y: Math.sin(gamma) * length * 0.5,
          rot: gamma,
        };
      }),
    [],
  );

  return (
    <group ref={groupRef}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.17, 0.2, 0.09, 6]} />
        <meshStandardMaterial color="#dbe7ff" metalness={0.35} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0, 0.07]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.08, 0.1, 0.045, 16]} />
        <meshStandardMaterial color="#3ee0c5" emissive="#3ee0c5" emissiveIntensity={0.25} />
      </mesh>
      {arms.map((arm) => (
        <mesh key={arm.index} position={[arm.x, arm.y, 0]} rotation={[0, 0, arm.rot]}>
          <boxGeometry args={[0.25 * MODEL_SCALE, 0.05, 0.028]} />
          <meshStandardMaterial color="#8ea4c9" metalness={0.3} roughness={0.4} />
        </mesh>
      ))}
      {ROTOR_ANGLES.map((_, index) => (
        <Rotor key={index} index={index} sim={sim} onCycleRotor={onCycleRotor} />
      ))}
    </group>
  );
}

function WindField({ sim }: { sim: HexacopterSim }) {
  const pointsRef = useRef<THREE.Points>(null);
  const arrowRef = useRef<THREE.Group>(null);
  const positions = useMemo(() => {
    const data = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i += 1) {
      const seed = i * 17.13;
      data[i * 3] = ((Math.sin(seed) + 1) * 0.5 - 0.5) * 4;
      data[i * 3 + 1] = ((Math.cos(seed * 1.7) + 1) * 0.5 - 0.5) * 4;
      data[i * 3 + 2] = (Math.sin(seed * 0.37) + 1) * 0.5 * 2.2;
    }
    return data;
  }, []);

  useFrame((_, dt) => {
    const telemetry = sim.getTelemetry();
    const active = telemetry.windActive;
    if (pointsRef.current) {
      pointsRef.current.visible = active;
      const attr = pointsRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      const wind = telemetry.windVector;
      for (let i = 0; i < attr.count; i += 1) {
        let x = attr.getX(i) + wind.x * dt * 0.35;
        let y = attr.getY(i) + wind.y * dt * 0.35;
        const z = attr.getZ(i);
        if (x > 2.2) x = -2.2;
        if (x < -2.2) x = 2.2;
        if (y > 2.2) y = -2.2;
        if (y < -2.2) y = 2.2;
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }
    if (arrowRef.current) {
      arrowRef.current.visible = active;
      const dir = new THREE.Vector3(telemetry.windVector.x, telemetry.windVector.y, 0);
      if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
      dir.normalize();
      arrowRef.current.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      arrowRef.current.scale.setScalar(0.85 + telemetry.windIntensity * 0.35);
    }
  });

  return (
    <group>
      <points ref={pointsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#7dd3fc" size={0.035} transparent opacity={0.75} />
      </points>
      <group ref={arrowRef} position={[-1.5, -1.5, 0.85]}>
        <mesh position={[0.45, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <cylinderGeometry args={[0.025, 0.025, 0.9, 8]} />
          <meshBasicMaterial color="#7dd3fc" />
        </mesh>
        <mesh position={[0.95, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.07, 0.18, 10]} />
          <meshBasicMaterial color="#7dd3fc" />
        </mesh>
      </group>
    </group>
  );
}

function SceneContents({ sim, onCycleRotor }: SceneProps) {
  return (
    <>
      <color attach="background" args={["#070b14"]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, -2, 5]} intensity={1.4} />
      <directionalLight position={[-3, 2, 2]} intensity={0.4} />
      <gridHelper args={[8, 24, "#1d3b63", "#13243f"]} rotation={[Math.PI / 2, 0, 0]} />
      <mesh position={[0, 0, -0.01]}>
        <circleGeometry args={[3.6, 48]} />
        <meshStandardMaterial color="#0b1424" />
      </mesh>
      <Vehicle sim={sim} onCycleRotor={onCycleRotor} />
      <WindField sim={sim} />
      <OrbitControls enablePan={false} minDistance={1.8} maxDistance={6} target={[0, 0, 1.1]} />
    </>
  );
}

export function HexacopterScene({ sim, telemetry, onCycleRotor }: SceneProps) {
  return (
    <div className="relative h-full overflow-hidden rounded-2xl border border-[#243656] bg-[#070b14]">
      <Canvas
        camera={{ position: [2.15, -2.45, 2.05], fov: 40, near: 0.1, far: 40, up: [0, 0, 1] }}
        onCreated={({ camera }) => {
          camera.up.set(0, 0, 1);
          camera.lookAt(0, 0, 1.1);
        }}
      >
        <SceneContents sim={sim} telemetry={telemetry} onCycleRotor={onCycleRotor} />
      </Canvas>
      <div className="pointer-events-none absolute left-3 right-3 top-8 rounded-lg bg-[#07101dcc] px-3 py-2 text-xs text-[#c5d4f0] sm:right-32 sm:top-3">
        <span className="sm:hidden">
          Drag to orbit · pinch to zoom · tap a rotor to cycle healthy → 50% → failed
        </span>
        <span className="hidden sm:inline">
          Drag to orbit · scroll to zoom · click a rotor to cycle healthy → 50% → failed
        </span>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 flex gap-2 text-[11px]">
        <span className="rounded-full bg-[#0d1b2e] px-2 py-1 text-[#3ee0c5]">Healthy</span>
        <span className="rounded-full bg-[#0d1b2e] px-2 py-1 text-[#f5b942]">Weakened</span>
        <span className="rounded-full bg-[#0d1b2e] px-2 py-1 text-[#ff5d73]">Failed</span>
      </div>
      <div className="pointer-events-none absolute right-3 top-3 flex gap-2">
        {ROTOR_COLORS.map((color, index) => (
          <span
            key={color}
            className="h-2.5 w-2.5 rounded-full"
            style={{ background: color }}
            title={`M${index + 1}`}
          />
        ))}
      </div>
    </div>
  );
}
