"use client";

// 钠与水反应 3D 场景：烧杯 + 水面 + 钠块浮游 + 氢气泡 + 酚酞显色
// 正常操作：小块钠浮熔游响红；操作不当：钠块过大引发爆炸
import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh, Group, Points, InstancedMesh, Object3D, MeshStandardMaterial } from "three";
import { Color, MathUtils, Object3D as Obj3D } from "three";

export interface SodiumWaterProps {
  hasWater: boolean;
  hasNa: boolean;
  reacted: boolean;
  isExploded: boolean;
  onExplosionComplete?: () => void;
}

export function SodiumWaterScene({
  hasWater,
  hasNa,
  reacted,
  isExploded,
  onExplosionComplete,
}: SodiumWaterProps) {
  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />
      <group position={[0, 0.1, 0]} scale={0.85}>
        <SimpleStand />
        <group position={[0.2, 0, 0]}>
          {!isExploded && <Beaker />}
          {!isExploded && hasWater && <WaterLayer reacted={reacted} />}
          {!isExploded && hasNa && <SodiumChunk reacted={reacted} hasWater={hasWater} />}
          {!isExploded && reacted && <HydrogenBubbles />}
          {isExploded && (
            <Explosion
              key="explosion"
              onComplete={onExplosionComplete}
            />
          )}
        </group>
      </group>
    </group>
  );
}

// 实验室台面
function LabBench() {
  return (
    <group>
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[14, 10]} />
        <meshStandardMaterial color="#d9d2c4" roughness={0.85} />
      </mesh>
      <mesh position={[0, 3, -3.2]} receiveShadow>
        <planeGeometry args={[16, 9]} />
        <meshStandardMaterial color="#c2cdd6" roughness={1} />
      </mesh>
    </group>
  );
}

// 简化铁架台
function SimpleStand() {
  return (
    <group position={[-0.5, 0, 0]}>
      <mesh position={[0, 0.04, 0]} castShadow>
        <boxGeometry args={[0.6, 0.08, 0.35]} />
        <meshStandardMaterial color="#2a2a2a" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.55, 0]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 1.05, 12]} />
        <meshStandardMaterial color="#555" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0.12, 0.5, 0]}>
        <boxGeometry args={[0.18, 0.03, 0.03]} />
        <meshStandardMaterial color="#777" metalness={0.4} roughness={0.5} />
      </mesh>
    </group>
  );
}

// 烧杯
function Beaker() {
  return (
    <group>
      <mesh position={[0, 0.3, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.24, 0.6, 48, 1, true]} />
        <meshPhysicalMaterial
          color="#e8f4ff"
          transparent
          opacity={0.25}
          roughness={0.05}
          transmission={0.75}
          ior={1.3}
          side={2}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, -0.02, 0]}>
        <cylinderGeometry args={[0.24, 0.24, 0.04, 48]} />
        <meshPhysicalMaterial
          color="#e8f4ff"
          transparent
          opacity={0.3}
          roughness={0.05}
          transmission={0.7}
          ior={1.3}
        />
      </mesh>
      <mesh position={[0, 0.6, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.28, 0.012, 12, 48]} />
        <meshStandardMaterial color="#d0dce8" metalness={0.1} roughness={0.2} transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

// 水层 + 酚酞显色
function WaterLayer({ reacted }: { reacted: boolean }) {
  const matRef = useRef<MeshStandardMaterial>(null);
  const targetColor = useMemo(() => new Color("#ff88cc"), []);
  const normalColor = useMemo(() => new Color("#c8e8f8"), []);

  useFrame((_, dt) => {
    if (!matRef.current) return;
    matRef.current.color.lerp(reacted ? targetColor : normalColor, dt * 0.8);
    matRef.current.opacity = MathUtils.lerp(matRef.current.opacity, reacted ? 0.65 : 0.75, dt * 0.8);
  });

  return (
    <group>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.25, 0.22, 0.35, 48]} />
        <meshStandardMaterial
          ref={matRef}
          color="#c8e8f8"
          transparent
          opacity={0.75}
          roughness={0.1}
        />
      </mesh>
      <mesh position={[0, 0.375, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.25, 48]} />
        <meshStandardMaterial
          color={reacted ? "#ffaadd" : "#a8d8f0"}
          transparent
          opacity={0.9}
          roughness={0.05}
        />
      </mesh>
    </group>
  );
}

// 钠块：浮、熔、游、响
function SodiumChunk({ reacted, hasWater }: { reacted: boolean; hasWater: boolean }) {
  const meshRef = useRef<Mesh>(null);
  const meltRef = useRef(0);

  useFrame((state, dt) => {
    if (!meshRef.current) return;
    meltRef.current = Math.min(1, meltRef.current + dt * (reacted ? 1.5 : 0.5));
    const t = state.clock.elapsedTime;

    if (hasWater) {
      meshRef.current.position.y = 0.375 + Math.sin(t * 3) * 0.008;
      meshRef.current.position.x = Math.sin(t * 2) * 0.08;
      meshRef.current.position.z = Math.cos(t * 2.3) * 0.06;
      meshRef.current.rotation.y += dt * 2;
    }

    const s = 1 - meltRef.current * 0.5;
    meshRef.current.scale.set(s, s, s);
    const mat = meshRef.current.material as MeshStandardMaterial;
    mat.color.setRGB(
      0.55 + meltRef.current * 0.2,
      0.58 - meltRef.current * 0.1,
      0.62 - meltRef.current * 0.1,
    );
    mat.emissive.setRGB(
      meltRef.current * 0.3,
      meltRef.current * 0.1,
      meltRef.current * 0.2,
    );
    mat.emissiveIntensity = meltRef.current * 0.4;
  });

  return (
    <mesh ref={meshRef} position={[0, 0.375, 0]} castShadow>
      <sphereGeometry args={[0.06, 16, 12]} />
      <meshStandardMaterial
        color="#9aa8b8"
        metalness={0.7}
        roughness={0.3}
      />
    </mesh>
  );
}

// 氢气泡
function HydrogenBubbles() {
  const pts = useRef<Points>(null);
  const data = useMemo(() => {
    const n = 40;
    const positions = new Float32Array(n * 3);
    const velocities = new Float32Array(n);
    const phases = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = 0.08 + Math.random() * 0.12;
      const a = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.05 + Math.random() * 0.25;
      positions[i * 3 + 2] = Math.sin(a) * r;
      velocities[i] = 0.3 + Math.random() * 0.5;
      phases[i] = Math.random() * Math.PI * 2;
    }
    return { positions, velocities, phases, n };
  }, []);

  useFrame((state, dt) => {
    if (!pts.current) return;
    const pos = pts.current.geometry.attributes.position;
    const arr = pos.array as Float32Array;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < data.n; i++) {
      const yi = i * 3 + 1;
      arr[yi] += data.velocities[i] * dt;
      if (arr[yi] > 0.35) {
        arr[yi] = 0.02;
        const r = 0.08 + Math.random() * 0.12;
        const a = Math.random() * Math.PI * 2;
        arr[i * 3] = Math.cos(a) * r;
        arr[i * 3 + 2] = Math.sin(a) * r;
      }
      arr[i * 3] += Math.sin(t * 3 + data.phases[i]) * dt * 0.05;
    }
    pos.needsUpdate = true;
  });

  return (
    <points ref={pts}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#ffffff"
        size={0.015}
        sizeAttenuation
        transparent
        opacity={0.8}
        depthWrite={false}
      />
    </points>
  );
}

// 爆炸效果：强光+冲击波+大量碎片+浓烟
function Explosion({ onComplete }: { onComplete?: () => void }) {
  const lightRef = useRef<any>(null);
  const flashRef = useRef<Mesh>(null); // 核心闪光球
  const flashOuterRef = useRef<Mesh>(null); // 外层强光扩散
  const shockwaveRef = useRef<Mesh>(null); // 冲击波环
  const fragmentsRef = useRef<InstancedMesh>(null);
  const smokeRef = useRef<Points>(null);
  const heavySmokeRef = useRef<Points>(null); // 浓密黑烟
  const timeRef = useRef(0);
  const dummy = useMemo(() => new Obj3D(), []);
  const flashMatRef = useRef<MeshStandardMaterial>(null);
  const flashOuterMatRef = useRef<MeshStandardMaterial>(null);
  const shockwaveMatRef = useRef<MeshStandardMaterial>(null);

  const fragmentData = useMemo(() => {
    const n = 60;
    const data = [];
    for (let i = 0; i < n; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 2.5 + Math.random() * 5;
      data.push({
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.abs(Math.sin(phi) * Math.sin(theta)) * speed + 1.5,
        vz: Math.cos(phi) * speed,
        rx: (Math.random() - 0.5) * 12,
        ry: (Math.random() - 0.5) * 12,
        rz: (Math.random() - 0.5) * 12,
        size: 0.025 + Math.random() * 0.06,
      });
    }
    return data;
  }, []);

  const smokePositions = useMemo(() => {
    const n = 50;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.4;
      arr[i * 3 + 1] = Math.random() * 0.3;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    }
    return arr;
  }, []);

  const heavySmokePositions = useMemo(() => {
    const n = 35;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.25;
      arr[i * 3 + 1] = Math.random() * 0.15;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 0.25;
    }
    return arr;
  }, []);

  useFrame((_, dt) => {
    timeRef.current += dt;
    const t = timeRef.current;

    // 核心点光源：超强初始闪光，快速衰减
    if (lightRef.current) {
      const flashPhase = Math.min(1, t / 0.5);
      lightRef.current.intensity = Math.max(0, (1 - flashPhase) * 40);
      lightRef.current.distance = 3 + t * 15;
    }

    // 核心闪光球：从0迅速膨胀再快速消失
    if (flashMatRef.current) {
      const s = Math.min(1, t / 0.08);
      const fade = Math.max(0, 1 - t / 0.25);
      const scale = 0.15 + s * 1.8;
      if (flashRef.current) {
        flashRef.current.scale.setScalar(scale);
      }
      flashMatRef.current.opacity = fade;
      flashMatRef.current.emissiveIntensity = fade * 8;
    }

    // 外层强光扩散：从核心向外扩散的大光球
    if (flashOuterMatRef.current) {
      const s = Math.min(1, t / 0.4);
      const fade = Math.max(0, 1 - t / 0.6);
      const scale = 0.3 + s * 4;
      if (flashOuterRef.current) {
        flashOuterRef.current.scale.setScalar(scale);
      }
      flashOuterMatRef.current.opacity = fade * 0.6;
      flashOuterMatRef.current.emissiveIntensity = fade * 5;
    }

    // 冲击波环：水平方向快速扩张
    if (shockwaveMatRef.current) {
      const s = Math.min(1, t / 0.35);
      const fade = Math.max(0, 1 - t / 0.5);
      const scale = 0.2 + s * 5;
      if (shockwaveRef.current) {
        shockwaveRef.current.scale.set(scale, 0.3, scale);
      }
      shockwaveMatRef.current.opacity = fade * 0.7;
      shockwaveMatRef.current.emissiveIntensity = fade * 4;
    }

    // 碎片飞散 + 重力 + 旋转
    if (fragmentsRef.current) {
      for (let i = 0; i < fragmentData.length; i++) {
        const d = fragmentData[i];
        const life = Math.min(1, t / 2.2);
        dummy.position.set(
          d.vx * t,
          d.vy * t - 0.5 * 4 * t * t,
          d.vz * t,
        );
        dummy.rotation.set(d.rx * t, d.ry * t, d.rz * t);
        dummy.scale.setScalar(d.size * Math.max(0.25, 1 - life * 0.75));
        dummy.updateMatrix();
        fragmentsRef.current.setMatrixAt(i, dummy.matrix);
      }
      fragmentsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 烟尘上升扩散（淡白烟）
    if (smokeRef.current) {
      const pos = smokeRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] += (0.3 + Math.random() * 0.1) * dt;
        arr[i * 3] += (Math.random() - 0.5) * 0.03;
        arr[i * 3 + 2] += (Math.random() - 0.5) * 0.03;
      }
      pos.needsUpdate = true;
    }

    // 浓密黑烟：上升更快，体积更大
    if (heavySmokeRef.current) {
      const pos = heavySmokeRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      const fade = Math.min(1, t / 0.5);
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] += (0.45 + Math.random() * 0.15) * dt;
        arr[i * 3] *= 1 + 0.8 * dt;
        arr[i * 3 + 2] *= 1 + 0.8 * dt;
      }
      pos.needsUpdate = true;
      const mat = heavySmokeRef.current.material as any;
      if (mat && mat.opacity !== undefined) {
        mat.opacity = Math.min(0.65, fade * 0.65);
      }
    }

    if (t > 2.5 && onComplete) {
      onComplete();
      onComplete = undefined;
    }
  });

  return (
    <group position={[0, 0.375, 0]}>
      {/* 超强点光源闪光 */}
      <pointLight
        ref={lightRef}
        position={[0, 0, 0]}
        color="#ffffff"
        intensity={40}
        distance={3}
      />
      {/* 橙红辅助闪光 */}
      <pointLight
        position={[0, 0.1, 0]}
        color="#ff5522"
        intensity={25}
        distance={4}
      />

      {/* 核心纯白闪光球 */}
      <mesh ref={flashRef}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial
          ref={flashMatRef}
          color="#ffffff"
          emissive="#ffffff"
          emissiveIntensity={8}
          transparent
          opacity={1}
          depthWrite={false}
        />
      </mesh>

      {/* 外层黄白色强光扩散球 */}
      <mesh ref={flashOuterRef}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial
          ref={flashOuterMatRef}
          color="#ffeecc"
          emissive="#ffcc66"
          emissiveIntensity={5}
          transparent
          opacity={0.6}
          depthWrite={false}
        />
      </mesh>

      {/* 冲击波水平环：橙红色火焰环快速扩张 */}
      <mesh ref={shockwaveRef} position={[0, -0.05, 0]}>
        <torusGeometry args={[1, 0.08, 16, 64]} />
        <meshStandardMaterial
          ref={shockwaveMatRef}
          color="#ff6622"
          emissive="#ff4400"
          emissiveIntensity={4}
          transparent
          opacity={0.7}
          depthWrite={false}
          side={2}
        />
      </mesh>

      {/* 玻璃碎片（60片） */}
      <instancedMesh ref={fragmentsRef} args={[undefined, undefined, 60]}>
        <tetrahedronGeometry args={[0.04, 0]} />
        <meshStandardMaterial
          color="#c8d8f0"
          metalness={0.2}
          roughness={0.3}
          transparent
          opacity={0.92}
        />
      </instancedMesh>

      {/* 浓黑烟层 */}
      <points ref={heavySmokeRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[heavySmokePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#2a2a2a"
          size={0.22}
          sizeAttenuation
          transparent
          opacity={0}
          depthWrite={false}
        />
      </points>

      {/* 淡白烟层（外层扩散） */}
      <points ref={smokeRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[smokePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#a0a0a0"
          size={0.15}
          sizeAttenuation
          transparent
          opacity={0.45}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
