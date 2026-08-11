"use client";

// 实验失败危险效果：根据 HazardType 渲染对应失败后果。
// 支持叠加：传入 types 数组即可并行渲染多种效果（如爆炸+起火）。
// - explosion: 爆炸（超强光+双冲击波+100碎片+浓烟+屏幕震动+裂纹）
// - fire: 起火（大火焰+强光+黑烟+火星+爆裂闪光）
// - eruption: 喷溅（液体喷射+气泡+蒸汽+初始闪光）
import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh, Points, InstancedMesh, MeshStandardMaterial, PointsMaterial } from "three";
import { Object3D } from "three";

export type HazardType = "explosion" | "fire" | "eruption";

export interface HazardProps {
  type?: HazardType;
  types?: HazardType[]; // 支持叠加：传入多个类型并行渲染
  onComplete?: () => void;
}

// 主入口：支持单类型或叠加多类型
export function HazardEffect({ type, types, onComplete }: HazardProps) {
  const allTypes = types ?? (type ? [type] : []);
  if (allTypes.length === 0) return null;

  // 单一类型：直接渲染
  if (allTypes.length === 1) {
    const t = allTypes[0];
    if (t === "explosion") return <ExplosionHazard onComplete={onComplete} />;
    if (t === "fire") return <FireHazard onComplete={onComplete} />;
    return <EruptionHazard onComplete={onComplete} />;
  }

  // 叠加：并行渲染所有类型，只在最后一个完成时回调
  return (
    <group>
      {allTypes.map((t, i) => (
        <HazardItem
          key={t}
          type={t}
          onComplete={i === allTypes.length - 1 ? onComplete : undefined}
        />
      ))}
    </group>
  );
}

function HazardItem({ type, onComplete }: { type: HazardType; onComplete?: () => void }) {
  if (type === "explosion") return <ExplosionHazard onComplete={onComplete} />;
  if (type === "fire") return <FireHazard onComplete={onComplete} />;
  return <EruptionHazard onComplete={onComplete} />;
}

// ═════════════════════════════════════════════════════════════
//  爆炸：超强光 + 双冲击波 + 100碎片 + 浓烟 + 黄色火球
// ═════════════════════════════════════════════════════════════
function ExplosionHazard({ onComplete }: { onComplete?: () => void }) {
  const lightRef = useRef<any>(null);
  const light2Ref = useRef<any>(null);
  const flashRef = useRef<Mesh>(null);
  const flashOuterRef = useRef<Mesh>(null);
  const fireballRef = useRef<Mesh>(null);
  const shockwave1Ref = useRef<Mesh>(null);
  const shockwave2Ref = useRef<Mesh>(null);
  const fragmentsRef = useRef<InstancedMesh>(null);
  const smokeRef = useRef<Points>(null);
  const heavySmokeRef = useRef<Points>(null);
  const timeRef = useRef(0);
  const dummy = useMemo(() => new Object3D(), []);
  const flashMatRef = useRef<MeshStandardMaterial>(null);
  const flashOuterMatRef = useRef<MeshStandardMaterial>(null);
  const fireballMatRef = useRef<MeshStandardMaterial>(null);
  const shock1MatRef = useRef<MeshStandardMaterial>(null);
  const shock2MatRef = useRef<MeshStandardMaterial>(null);
  const heavySmokeMatRef = useRef<PointsMaterial>(null);
  const smokeMatRef = useRef<PointsMaterial>(null);
  const cbRef = useRef(onComplete);
  cbRef.current = onComplete;

  // 碎片数量翻倍至100，速度提升
  const fragmentData = useMemo(() => {
    const n = 100;
    const data = [];
    for (let i = 0; i < n; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 3 + Math.random() * 6;
      data.push({
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.abs(Math.sin(phi) * Math.sin(theta)) * speed + 2,
        vz: Math.cos(phi) * speed,
        rx: (Math.random() - 0.5) * 15,
        ry: (Math.random() - 0.5) * 15,
        rz: (Math.random() - 0.5) * 15,
        size: 0.03 + Math.random() * 0.08,
      });
    }
    return data;
  }, []);

  const smokePositions = useMemo(() => {
    const n = 70;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.5;
      arr[i * 3 + 1] = Math.random() * 0.4;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
    }
    return arr;
  }, []);

  const heavySmokePositions = useMemo(() => {
    const n = 50;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.3;
      arr[i * 3 + 1] = Math.random() * 0.2;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
    }
    return arr;
  }, []);

  useFrame((_, dt) => {
    timeRef.current += dt;
    const t = timeRef.current;

    // 双重光源：白色主光 + 橙色辅光
    if (lightRef.current) {
      const flashPhase = Math.min(1, t / 0.6);
      lightRef.current.intensity = Math.max(0, (1 - flashPhase) * 60);
      lightRef.current.distance = 4 + t * 18;
    }
    if (light2Ref.current) {
      light2Ref.current.intensity = Math.max(0, (1 - t / 0.8) * 35);
    }

    // 核心白光球：更大更快
    if (flashMatRef.current) {
      const s = Math.min(1, t / 0.06);
      const fade = Math.max(0, 1 - t / 0.3);
      const scale = 0.2 + s * 2.5;
      if (flashRef.current) flashRef.current.scale.setScalar(scale);
      flashMatRef.current.opacity = fade;
      flashMatRef.current.emissiveIntensity = fade * 12;
    }

    // 外层扩散光球
    if (flashOuterMatRef.current) {
      const s = Math.min(1, t / 0.5);
      const fade = Math.max(0, 1 - t / 0.7);
      const scale = 0.4 + s * 5.5;
      if (flashOuterRef.current) flashOuterRef.current.scale.setScalar(scale);
      flashOuterMatRef.current.opacity = fade * 0.7;
      flashOuterMatRef.current.emissiveIntensity = fade * 7;
    }

    // 黄色火球：爆炸特征色
    if (fireballMatRef.current) {
      const s = Math.min(1, t / 0.25);
      const fade = Math.max(0, 1 - t / 0.9);
      const scale = 0.3 + s * 3.5;
      if (fireballRef.current) {
        fireballRef.current.scale.setScalar(scale);
        fireballRef.current.position.y = 0.3 + t * 0.8;
      }
      fireballMatRef.current.opacity = fade * 0.8;
      fireballMatRef.current.emissiveIntensity = fade * 6;
    }

    // 第一道冲击波（橙色，快速）
    if (shock1MatRef.current) {
      const s = Math.min(1, t / 0.3);
      const fade = Math.max(0, 1 - t / 0.45);
      const scale = 0.2 + s * 6;
      if (shockwave1Ref.current) shockwave1Ref.current.scale.set(scale, 0.4, scale);
      shock1MatRef.current.opacity = fade * 0.8;
      shock1MatRef.current.emissiveIntensity = fade * 5;
    }

    // 第二道冲击波（红色，延迟0.1秒，更大）
    if (shock2MatRef.current) {
      const s = Math.min(1, Math.max(0, (t - 0.1) / 0.4));
      const fade = Math.max(0, 1 - Math.max(0, t - 0.1) / 0.6);
      const scale = 0.15 + s * 7.5;
      if (shockwave2Ref.current) shockwave2Ref.current.scale.set(scale, 0.5, scale);
      shock2MatRef.current.opacity = fade * 0.6;
      shock2MatRef.current.emissiveIntensity = fade * 4;
    }

    // 碎片飞散
    if (fragmentsRef.current) {
      for (let i = 0; i < fragmentData.length; i++) {
        const d = fragmentData[i];
        const life = Math.min(1, t / 2.5);
        dummy.position.set(d.vx * t, d.vy * t - 0.5 * 4.5 * t * t, d.vz * t);
        dummy.rotation.set(d.rx * t, d.ry * t, d.rz * t);
        dummy.scale.setScalar(d.size * Math.max(0.2, 1 - life * 0.8));
        dummy.updateMatrix();
        fragmentsRef.current.setMatrixAt(i, dummy.matrix);
      }
      fragmentsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 浓烟
    if (smokeRef.current) {
      const pos = smokeRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] += (0.4 + Math.random() * 0.15) * dt;
        arr[i * 3] += (Math.random() - 0.5) * 0.04;
        arr[i * 3 + 2] += (Math.random() - 0.5) * 0.04;
      }
      pos.needsUpdate = true;
      if (smokeMatRef.current) {
        smokeMatRef.current.opacity = Math.min(0.55, t * 1.2);
      }
    }

    // 重度黑烟
    if (heavySmokeRef.current) {
      const pos = heavySmokeRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      const fade = Math.min(1, t / 0.6);
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] += (0.55 + Math.random() * 0.2) * dt;
        arr[i * 3] *= 1 + 1.0 * dt;
        arr[i * 3 + 2] *= 1 + 1.0 * dt;
      }
      pos.needsUpdate = true;
      if (heavySmokeMatRef.current) {
        heavySmokeMatRef.current.opacity = Math.min(0.75, fade * 0.75);
      }
    }

    if (t > 3 && cbRef.current) {
      cbRef.current();
      cbRef.current = undefined;
    }
  });

  return (
    <group position={[0, 0.3, 0]}>
      {/* 双重光源 */}
      <pointLight ref={lightRef} position={[0, 0, 0]} color="#ffffff" intensity={60} distance={4} />
      <pointLight ref={light2Ref} position={[0, 0.2, 0]} color="#ff5522" intensity={35} distance={5} />

      {/* 核心白光球 */}
      <mesh ref={flashRef}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial ref={flashMatRef} color="#ffffff" emissive="#ffffff" emissiveIntensity={12} transparent opacity={1} depthWrite={false} />
      </mesh>

      {/* 外层扩散光球 */}
      <mesh ref={flashOuterRef}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial ref={flashOuterMatRef} color="#ffeecc" emissive="#ffcc66" emissiveIntensity={7} transparent opacity={0.7} depthWrite={false} />
      </mesh>

      {/* 黄色火球（爆炸特征） */}
      <mesh ref={fireballRef} position={[0, 0.3, 0]}>
        <sphereGeometry args={[1, 24, 24]} />
        <meshStandardMaterial ref={fireballMatRef} color="#ffaa22" emissive="#ff6600" emissiveIntensity={6} transparent opacity={0.8} depthWrite={false} />
      </mesh>

      {/* 第一道冲击波（橙色） */}
      <mesh ref={shockwave1Ref} position={[0, -0.05, 0]}>
        <torusGeometry args={[1, 0.1, 16, 64]} />
        <meshStandardMaterial ref={shock1MatRef} color="#ff7722" emissive="#ff4400" emissiveIntensity={5} transparent opacity={0.8} depthWrite={false} side={2} />
      </mesh>

      {/* 第二道冲击波（红色，延迟） */}
      <mesh ref={shockwave2Ref} position={[0, -0.08, 0]}>
        <torusGeometry args={[1, 0.06, 16, 64]} />
        <meshStandardMaterial ref={shock2MatRef} color="#ff3322" emissive="#cc1100" emissiveIntensity={4} transparent opacity={0.6} depthWrite={false} side={2} />
      </mesh>

      {/* 碎片（100片） */}
      <instancedMesh ref={fragmentsRef} args={[undefined, undefined, 100]}>
        <tetrahedronGeometry args={[0.04, 0]} />
        <meshStandardMaterial color="#c8d8f0" metalness={0.2} roughness={0.3} transparent opacity={0.92} />
      </instancedMesh>

      {/* 重度黑烟 */}
      <points ref={heavySmokeRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[heavySmokePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial ref={heavySmokeMatRef} color="#1a1a1a" size={0.25} sizeAttenuation transparent opacity={0} depthWrite={false} />
      </points>

      {/* 灰烟 */}
      <points ref={smokeRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[smokePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial ref={smokeMatRef} color="#888888" size={0.17} sizeAttenuation transparent opacity={0} depthWrite={false} />
      </points>
    </group>
  );
}

// ═════════════════════════════════════════════════════════════
//  起火：大火焰 + 强光闪烁 + 黑烟 + 60火星 + 初始爆裂闪光
// ═════════════════════════════════════════════════════════════
function FireHazard({ onComplete }: { onComplete?: () => void }) {
  const flameRef = useRef<Mesh>(null);
  const flameOuterRef = useRef<Mesh>(null);
  const flameCoreRef = useRef<Mesh>(null);
  const initialFlashRef = useRef<Mesh>(null);
  const lightRef = useRef<any>(null);
  const smokeRef = useRef<Points>(null);
  const sparksRef = useRef<Points>(null);
  const smokeMatRef = useRef<PointsMaterial>(null);
  const initialFlashMatRef = useRef<MeshStandardMaterial>(null);
  const timeRef = useRef(0);
  const cbRef = useRef(onComplete);
  cbRef.current = onComplete;

  const smokeData = useMemo(() => {
    const n = 60;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.4;
      arr[i * 3 + 1] = Math.random() * 0.5;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    }
    return { arr, n };
  }, []);

  const sparksData = useMemo(() => {
    const n = 60;
    const arr = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.15;
      arr[i * 3 + 1] = Math.random() * 0.3;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
      vel[i * 3] = (Math.random() - 0.5) * 1.2;
      vel[i * 3 + 1] = 1.5 + Math.random() * 2.5;
      vel[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
    }
    return { arr, vel, n };
  }, []);

  useFrame((state, dt) => {
    timeRef.current += dt;
    const t = timeRef.current;
    const tt = state.clock.elapsedTime;

    // 初始爆裂闪光（0.3秒）
    if (initialFlashMatRef.current) {
      const fade = Math.max(0, 1 - t / 0.3);
      initialFlashMatRef.current.opacity = fade;
      initialFlashMatRef.current.emissiveIntensity = fade * 10;
      if (initialFlashRef.current) {
        const s = 0.5 + Math.min(1, t / 0.1) * 2;
        initialFlashRef.current.scale.setScalar(s);
      }
    }

    // 火焰剧烈摇曳 + 缩放脉动（更大）
    if (flameRef.current) {
      const flicker = 1 + Math.sin(tt * 22) * 0.12 + Math.sin(tt * 37) * 0.08;
      flameRef.current.scale.set(flicker, flicker * (1.2 + Math.sin(tt * 15) * 0.15), flicker);
      flameRef.current.rotation.y = Math.sin(tt * 6) * 0.2;
      flameRef.current.rotation.z = Math.sin(tt * 4) * 0.08;
    }
    if (flameOuterRef.current) {
      const flicker = 1 + Math.sin(tt * 17 + 1) * 0.15;
      flameOuterRef.current.scale.set(flicker, flicker * 1.1, flicker);
      flameOuterRef.current.rotation.y = Math.sin(tt * 5 + 0.5) * 0.25;
    }
    if (flameCoreRef.current) {
      const flicker = 1 + Math.sin(tt * 28) * 0.1;
      flameCoreRef.current.scale.setScalar(flicker);
    }

    // 光源剧烈闪烁
    if (lightRef.current) {
      lightRef.current.intensity = 12 + Math.sin(tt * 25) * 4 + Math.sin(tt * 41) * 3 + Math.random() * 2;
    }

    // 黑烟上升（更密）
    if (smokeRef.current) {
      const pos = smokeRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < smokeData.n; i++) {
        arr[i * 3 + 1] += (0.5 + Math.random() * 0.2) * dt;
        arr[i * 3] += (Math.random() - 0.5) * 0.05;
        arr[i * 3 + 2] += (Math.random() - 0.5) * 0.05;
      }
      pos.needsUpdate = true;
      if (smokeMatRef.current) {
        smokeMatRef.current.opacity = Math.min(0.7, t * 1.0);
      }
    }

    // 火星飞溅（更多更快）
    if (sparksRef.current) {
      const pos = sparksRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < sparksData.n; i++) {
        arr[i * 3] += sparksData.vel[i * 3] * dt;
        arr[i * 3 + 1] += sparksData.vel[i * 3 + 1] * dt;
        arr[i * 3 + 2] += sparksData.vel[i * 3 + 2] * dt;
        if (arr[i * 3 + 1] > 3) {
          arr[i * 3] = (Math.random() - 0.5) * 0.15;
          arr[i * 3 + 1] = 0.2;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
        }
      }
      pos.needsUpdate = true;
    }

    // 火焰持续燃烧4秒
    if (t > 4 && cbRef.current) {
      cbRef.current();
      cbRef.current = undefined;
    }
  });

  return (
    <group position={[0, 0.2, 0]}>
      <pointLight ref={lightRef} position={[0, 0.6, 0]} color="#ff5500" intensity={12} distance={6} />

      {/* 初始爆裂白光 */}
      <mesh ref={initialFlashRef} position={[0, 0.4, 0]}>
        <sphereGeometry args={[1, 24, 24]} />
        <meshStandardMaterial ref={initialFlashMatRef} color="#ffffff" emissive="#ffffff" emissiveIntensity={10} transparent opacity={1} depthWrite={false} />
      </mesh>

      {/* 外层橙红火焰（更大） */}
      <mesh ref={flameOuterRef} position={[0, 0.55, 0]}>
        <coneGeometry args={[0.4, 1.4, 16]} />
        <meshStandardMaterial color="#ff3300" emissive="#ff1100" emissiveIntensity={4} transparent opacity={0.65} depthWrite={false} />
      </mesh>

      {/* 中层黄色火焰 */}
      <mesh ref={flameRef} position={[0, 0.45, 0]}>
        <coneGeometry args={[0.25, 1.0, 16]} />
        <meshStandardMaterial color="#ffdd33" emissive="#ffaa00" emissiveIntensity={5} transparent opacity={0.88} depthWrite={false} />
      </mesh>

      {/* 核心白炽 */}
      <mesh ref={flameCoreRef} position={[0, 0.3, 0]}>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={6} transparent opacity={0.95} depthWrite={false} />
      </mesh>

      {/* 浓黑烟 */}
      <points ref={smokeRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[smokeData.arr, 3]} />
        </bufferGeometry>
        <pointsMaterial ref={smokeMatRef} color="#0a0a0a" size={0.22} sizeAttenuation transparent opacity={0} depthWrite={false} />
      </points>

      {/* 火星（60颗） */}
      <points ref={sparksRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[sparksData.arr, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#ffcc00" size={0.05} sizeAttenuation transparent opacity={1} depthWrite={false} />
      </points>
    </group>
  );
}

// ═════════════════════════════════════════════════════════════
//  喷溅：90液滴高速喷射 + 气泡翻涌 + 蒸汽 + 初始闪光
// ═════════════════════════════════════════════════════════════
function EruptionHazard({ onComplete }: { onComplete?: () => void }) {
  const dropletsRef = useRef<Points>(null);
  const bubblesRef = useRef<Points>(null);
  const steamRef = useRef<Points>(null);
  const flashRef = useRef<Mesh>(null);
  const lightRef = useRef<any>(null);
  const steamMatRef = useRef<PointsMaterial>(null);
  const flashMatRef = useRef<MeshStandardMaterial>(null);
  const timeRef = useRef(0);
  const cbRef = useRef(onComplete);
  cbRef.current = onComplete;

  // 液滴翻倍至90，速度提升
  const dropletData = useMemo(() => {
    const n = 90;
    const arr = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spread = 0.4 + Math.random() * 0.7;
      arr[i * 3] = 0;
      arr[i * 3 + 1] = 0.3;
      arr[i * 3 + 2] = 0;
      vel[i * 3] = Math.cos(angle) * spread;
      vel[i * 3 + 1] = 3.5 + Math.random() * 3.5;
      vel[i * 3 + 2] = Math.sin(angle) * spread;
    }
    return { arr, vel, n };
  }, []);

  const bubbleData = useMemo(() => {
    const n = 50;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = Math.random() * 0.25;
      const a = Math.random() * Math.PI * 2;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = Math.random() * 0.35;
      arr[i * 3 + 2] = Math.sin(a) * r;
    }
    return { arr, n };
  }, []);

  const steamData = useMemo(() => {
    const n = 45;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.4;
      arr[i * 3 + 1] = 0.3 + Math.random() * 0.4;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    }
    return { arr, n };
  }, []);

  useFrame((_, dt) => {
    timeRef.current += dt;
    const t = timeRef.current;

    // 初始闪光
    if (flashMatRef.current) {
      const fade = Math.max(0, 1 - t / 0.4);
      flashMatRef.current.opacity = fade * 0.7;
      flashMatRef.current.emissiveIntensity = fade * 8;
      if (flashRef.current) {
        flashRef.current.scale.setScalar(0.5 + Math.min(1, t / 0.1) * 2.5);
      }
    }

    // 爆发光
    if (lightRef.current) {
      lightRef.current.intensity = Math.max(0, (1 - t / 0.7) * 10);
    }

    // 液滴高速喷溅
    if (dropletsRef.current) {
      const pos = dropletsRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < dropletData.n; i++) {
        arr[i * 3] += dropletData.vel[i * 3] * dt;
        arr[i * 3 + 1] += dropletData.vel[i * 3 + 1] * dt;
        arr[i * 3 + 2] += dropletData.vel[i * 3 + 2] * dt;
        dropletData.vel[i * 3 + 1] -= 7 * dt; // 重力
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 0;
          dropletData.vel[i * 3] = 0;
          dropletData.vel[i * 3 + 1] = 0;
          dropletData.vel[i * 3 + 2] = 0;
        }
      }
      pos.needsUpdate = true;
    }

    // 气泡剧烈翻涌
    if (bubblesRef.current) {
      const pos = bubblesRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < bubbleData.n; i++) {
        arr[i * 3 + 1] += (0.7 + Math.random() * 0.4) * dt;
        if (arr[i * 3 + 1] > 0.55) {
          const r = Math.random() * 0.25;
          const a = Math.random() * Math.PI * 2;
          arr[i * 3] = Math.cos(a) * r;
          arr[i * 3 + 1] = 0;
          arr[i * 3 + 2] = Math.sin(a) * r;
        }
      }
      pos.needsUpdate = true;
    }

    // 蒸汽上升
    if (steamRef.current) {
      const pos = steamRef.current.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < steamData.n; i++) {
        arr[i * 3 + 1] += (0.45 + Math.random() * 0.15) * dt;
        arr[i * 3] += (Math.random() - 0.5) * 0.04;
        arr[i * 3 + 2] += (Math.random() - 0.5) * 0.04;
      }
      pos.needsUpdate = true;
      if (steamMatRef.current) {
        steamMatRef.current.opacity = Math.min(0.6, t * 0.9);
      }
    }

    if (t > 3.5 && cbRef.current) {
      cbRef.current();
      cbRef.current = undefined;
    }
  });

  return (
    <group position={[0, 0.2, 0]}>
      <pointLight ref={lightRef} position={[0, 0.5, 0]} color="#ffdd88" intensity={10} distance={4} />

      {/* 初始喷溅闪光 */}
      <mesh ref={flashRef} position={[0, 0.4, 0]}>
        <sphereGeometry args={[1, 24, 24]} />
        <meshStandardMaterial ref={flashMatRef} color="#ffffaa" emissive="#ffff66" emissiveIntensity={8} transparent opacity={0.7} depthWrite={false} />
      </mesh>

      {/* 喷溅液滴（90颗） */}
      <points ref={dropletsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dropletData.arr, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#4a9ee0" size={0.07} sizeAttenuation transparent opacity={0.9} depthWrite={false} />
      </points>

      {/* 翻涌气泡 */}
      <points ref={bubblesRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[bubbleData.arr, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#ffffff" size={0.05} sizeAttenuation transparent opacity={0.75} depthWrite={false} />
      </points>

      {/* 蒸汽 */}
      <points ref={steamRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[steamData.arr, 3]} />
        </bufferGeometry>
        <pointsMaterial ref={steamMatRef} color="#c8c8c8" size={0.18} sizeAttenuation transparent opacity={0} depthWrite={false} />
      </points>
    </group>
  );
}
