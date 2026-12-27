import { Billboard, OrbitControls, Text } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import labelFont from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff?url";
import { Suspense, type ComponentRef, useMemo, useRef, useState } from "react";
import * as THREE from "three";
// Rotor angles and spin follow article §2.1 and the allocation of eq. (4).
import { ROTOR_ANGLES, ROTOR_SPIN } from "../../sim/constants";
import { HEALTH_COLORS } from "./healthColors";
import { InfoButton } from "./InfoButton";
import { WindStreaks } from "./windStreaks";
import type { HexacopterSim } from "../../sim/simulator";
import type { Telemetry } from "../../sim/types";

const MODEL_SCALE = 2.6;

interface SceneProps {
  sim: HexacopterSim;
  telemetry: Telemetry;
  /** Freezes the propellers and the wind, but not the camera. */
  paused: boolean;
  onCycleRotor: (index: number) => void;
}

const LABEL_DISTANCE = 0.3;
const rotorAt = new THREE.Vector3();
const outward = new THREE.Vector3();
const sight = new THREE.Vector3();

/**
 * Puts a rotor's name beside it, on the side away from the body as the camera
 * sees it, so that it covers neither the body nor another rotor from any angle.
 */
function placeLabel(label: THREE.Object3D, rotor: THREE.Object3D, camera: THREE.Camera) {
  rotor.getWorldPosition(rotorAt);
  if (rotor.parent) rotor.parent.getWorldPosition(outward);
  outward.subVectors(rotorAt, outward);
  sight.subVectors(rotorAt, camera.position).normalize();
  outward.addScaledVector(sight, -outward.dot(sight)).normalize();
  // A rotor seen from the side is flat, so above or below it the label can sit closer.
  outward.multiplyScalar(LABEL_DISTANCE - 0.1 * Math.abs(outward.z));
  label.position.copy(rotor.worldToLocal(rotorAt.add(outward)));
}

function Rotor({
  index,
  sim,
  paused,
  onCycleRotor,
}: {
  index: number;
  sim: HexacopterSim;
  paused: boolean;
  onCycleRotor: (index: number) => void;
}) {
  const propRef = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Mesh>(null);
  const rotorRef = useRef<THREE.Group>(null);
  const labelRef = useRef<THREE.Group>(null);
  const gamma = ROTOR_ANGLES[index];
  const x = Math.cos(gamma!) * 0.25 * MODEL_SCALE;
  const y = Math.sin(gamma!) * 0.25 * MODEL_SCALE;

  useFrame(({ camera }, dt) => {
    if (rotorRef.current && labelRef.current) {
      placeLabel(labelRef.current, rotorRef.current, camera);
    }
    const telemetry = sim.getTelemetry();
    const thrust = telemetry.rotorThrust[index] ?? 0;
    const efficiency = telemetry.rotorEfficiency[index] ?? 1;
    if (propRef.current) {
      const spin = efficiency <= 0.05 ? 0 : 12 + thrust * 9;
      propRef.current.rotation.z += ROTOR_SPIN[index]! * spin * (paused ? 0 : dt);
    }
    if (glowRef.current) {
      const material = glowRef.current.material as THREE.MeshBasicMaterial;
      const intensity = Math.min(1, thrust / 5);
      glowRef.current.scale.setScalar(0.7 + intensity * 0.8);
      material.opacity = 0.16 + intensity * 0.5;
      material.color.set(HEALTH_COLORS[telemetry.rotorHealth[index] ?? "healthy"]);
    }
  });

  const telemetry = sim.getTelemetry();
  const efficiency = telemetry.rotorEfficiency[index] ?? 1;
  const color = HEALTH_COLORS[telemetry.rotorHealth[index] ?? "healthy"];

  return (
    <group ref={rotorRef} position={[x, y, 0.02]}>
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
        <Billboard ref={labelRef}>
          <Text
            font={labelFont}
            fontSize={0.09}
            color={color}
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.008}
            outlineColor="#07101d"
            renderOrder={2}
            material-depthTest={false}
          >
            {`M${index + 1}`}
          </Text>
        </Billboard>
      </Suspense>
    </group>
  );
}

const tip = new THREE.Vector3();

function Vehicle({
  sim,
  paused,
  onCycleRotor,
}: {
  sim: HexacopterSim;
  paused: boolean;
  onCycleRotor: (index: number) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);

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

  useFrame(() => {
    const telemetry = sim.getTelemetry();
    if (!groupRef.current) return;
    const { quaternion } = groupRef.current;
    quaternion.set(
      telemetry.quaternion.x,
      telemetry.quaternion.y,
      telemetry.quaternion.z,
      telemetry.quaternion.w,
    );
    // A crashed vehicle lies on its rotors. Without this, those on the low side sink into the ground.
    const lowest = Math.min(
      ...arms.map((arm) => tip.set(2 * arm.x, 2 * arm.y, 0).applyQuaternion(quaternion).z),
    );
    groupRef.current.position.set(0, 0, Math.max(telemetry.altitude, 0.08 - lowest));
  });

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
        <Rotor key={index} index={index} sim={sim} paused={paused} onCycleRotor={onCycleRotor} />
      ))}
    </group>
  );
}

/** Moving air. It says nothing in still air, and never takes a click from a rotor. */
function WindField({ sim, paused }: { sim: HexacopterSim; paused: boolean }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [streaks] = useState(() => new WindStreaks());

  useFrame(({ camera }, dt) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const telemetry = sim.getTelemetry();
    // A tab that was in the background reports one very long frame.
    streaks.update(
      paused ? 0 : Math.min(dt, 0.1),
      telemetry.windVector,
      telemetry.turbulence,
      camera.position,
    );
    mesh.visible = streaks.visible;
    mesh.geometry.getAttribute("position").needsUpdate = true;
    mesh.geometry.getAttribute("color").needsUpdate = true;
  });

  return (
    <mesh ref={meshRef} frustumCulled={false} raycast={() => null} renderOrder={1}>
      <bufferGeometry>
        <bufferAttribute attach="index" args={[streaks.indices, 1]} />
        <bufferAttribute attach="attributes-position" args={[streaks.positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[streaks.colors, 4]} />
      </bufferGeometry>
      <meshBasicMaterial
        vertexColors
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}

const HOVER_TARGET: [number, number, number] = [0, 0, 1.1];

/** Orbits the vehicle, and looks down after it when it falls. */
function CameraRig({ sim }: { sim: HexacopterSim }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);

  useFrame((_, dt) => {
    const target = controls.current?.target;
    if (!target) return;
    const wanted = Math.min(HOVER_TARGET[2], Math.max(0.7, sim.getTelemetry().altitude));
    target.z += (wanted - target.z) * (1 - Math.exp(-4 * Math.min(dt, 0.1)));
  });

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      minDistance={1.8}
      maxDistance={6}
      target={HOVER_TARGET}
    />
  );
}

function SceneContents({ sim, paused, onCycleRotor }: SceneProps) {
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
      <Vehicle sim={sim} paused={paused} onCycleRotor={onCycleRotor} />
      <WindField sim={sim} paused={paused} />
      <CameraRig sim={sim} />
    </>
  );
}

export function HexacopterScene({ sim, telemetry, paused, onCycleRotor }: SceneProps) {
  return (
    <div className="relative h-full overflow-hidden rounded-2xl border border-[#243656] bg-[#070b14]">
      <Canvas
        camera={{ position: [1.75, -2, 1.9], fov: 40, near: 0.1, far: 40, up: [0, 0, 1] }}
        onCreated={({ camera }) => {
          camera.up.set(0, 0, 1);
          camera.lookAt(0, 0, 1.1);
        }}
      >
        <SceneContents
          sim={sim}
          telemetry={telemetry}
          paused={paused}
          onCycleRotor={onCycleRotor}
        />
      </Canvas>
      <InfoButton topic="the 3D view" className="absolute right-0 top-0">
        <p>Drag to orbit. Scroll or pinch to zoom.</p>
        <p>Click or tap a rotor to cycle it: healthy → 50% → failed.</p>
      </InfoButton>
      <div className="pointer-events-none absolute left-2 top-2 flex gap-2 text-[11px]">
        <span className="rounded-full bg-[#0d1b2e] px-2 py-1 text-[#3ee0c5]">Healthy</span>
        <span className="rounded-full bg-[#0d1b2e] px-2 py-1 text-[#f5b942]">Weakened</span>
        <span className="rounded-full bg-[#0d1b2e] px-2 py-1 text-[#ff5d73]">Failed</span>
      </div>
    </div>
  );
}
