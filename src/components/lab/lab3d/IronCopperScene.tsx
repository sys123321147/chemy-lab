"use client";

// 铁置换硫酸铜 3D 场景（标杆级）：真实折射玻璃试管 + 硫酸铜蓝液(带液面) + 铁钉。
// 由父组件传入派生状态（规避 R3F 跨 reconciler 订阅失效）。
// 反应：加硫酸铜→深蓝液；加铁→铁钉浸入；混合反应→蓝色渐浅 + 铁钉表面析红铜 + 细碎颗粒。
// 比例基准：1单位=50mm，试管外径16mm长160mm → 半径0.16高1.6
import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import type { MeshStandardMaterial, Group, Points } from "three";
import { Color, MathUtils } from "three";
import { LabBench, TubeRack } from "./LabPrimitives";

export interface IronCopperProps {
  hasFe: boolean;
  hasLiquid: boolean;
  reacted: boolean;
}

export function IronCopperScene({ hasFe, hasLiquid, reacted }: IronCopperProps) {
  return (
    <group position={[0, -0.95, 0]}>
      {/* 实验室台面与背景 */}
      <LabBench />
      {/* 试管架 + 试管组（试管底部坐在试管架底座上） */}
      <TubeRack />
      <group position={[0, 0.48, 0]}>
        <GlassTube />
        {hasLiquid && <Liquid reacted={reacted} />}
        {hasFe && <IronNail reacted={reacted} />}
        {reacted && <CopperBits />}
      </group>
    </group>
  );
}

// 玻璃试管（管壁 + 圆底）。用半透明物理材质，跨设备/渲染器表现稳定、始终通透
// 半径0.16 高1.6，管壁中心y=0.4（底部y=-0.4，顶部y=1.2）
function GlassTube() {
  const glass = (
    <meshPhysicalMaterial
      color="#eef7ff"
      transparent
      opacity={0.28}
      roughness={0.08}
      metalness={0}
      transmission={0.6}
      ior={1.3}
      side={2}
      depthWrite={false}
    />
  );
  return (
    <group>
      {/* 管壁 */}
      <mesh position={[0, 0.4, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 1.6, 64, 1, true]} />
        {glass}
      </mesh>
      {/* 圆底 */}
      <mesh position={[0, -0.4, 0]}>
        <sphereGeometry args={[0.16, 64, 40, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        {glass}
      </mesh>
      {/* 管口圈 */}
      <mesh position={[0, 1.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.16, 0.01, 16, 64]} />
        <meshStandardMaterial color="#eaf4ff" roughness={0.15} metalness={0.2} transparent opacity={0.85} />
      </mesh>
    </group>
  );
}

// 液体：圆柱液柱 + 顶部液面圆盘；反应后蓝色渐浅
// 内径0.14，高1.0，中心y=0.1（底部-0.4，顶部0.6）
function Liquid({ reacted }: { reacted: boolean }) {
  const bodyMat = useRef<MeshStandardMaterial>(null);
  const surfMat = useRef<MeshStandardMaterial>(null);
  const deep = useMemo(() => new Color("#2f93dd"), []);
  const faded = useMemo(() => new Color("#bfe0f0"), []);

  useFrame((_, dt) => {
    const target = reacted ? faded : deep;
    const k = Math.min(1, dt * 0.7);
    bodyMat.current?.color.lerp(target, k);
    surfMat.current?.color.lerp(target, k);
    if (bodyMat.current) bodyMat.current.emissive.lerp(target, k);
  });

  return (
    <group>
      {/* 液柱（约占试管下 62%） */}
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.14, 0.14, 1.0, 64]} />
        <meshStandardMaterial
          ref={bodyMat}
          color="#2f93dd"
          transparent
          opacity={0.8}
          roughness={0.12}
          emissive="#2f93dd"
          emissiveIntensity={0.5}
        />
      </mesh>
      {/* 液面（圆盘 + 高光） */}
      <mesh position={[0, 0.6, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.14, 64]} />
        <meshStandardMaterial
          ref={surfMat}
          color="#54aee8"
          transparent
          opacity={0.92}
          roughness={0.06}
          metalness={0.1}
          emissive="#2a8fd6"
          emissiveIntensity={0.15}
        />
      </mesh>
    </group>
  );
}

// 铁钉：金属钉身 + 钉帽；反应后表面渐显蓬松红铜层
// 钉身半径0.02 高1.0，适配试管内径0.14
function IronNail({ reacted }: { reacted: boolean }) {
  const copperMat = useRef<MeshStandardMaterial>(null);
  const copperMesh = useRef<Group>(null);
  useFrame((_, dt) => {
    const k = Math.min(1, dt * 0.45);
    if (copperMat.current) {
      copperMat.current.opacity = MathUtils.lerp(copperMat.current.opacity, reacted ? 1 : 0, k);
    }
    if (copperMesh.current) {
      const s = reacted ? 1 : 0.4;
      copperMesh.current.scale.x = MathUtils.lerp(copperMesh.current.scale.x, s, k);
      copperMesh.current.scale.z = MathUtils.lerp(copperMesh.current.scale.z, s, k);
    }
  });
  return (
    <group position={[0.02, 0.1, 0]} rotation={[0, 0, 0.05]}>
      {/* 钉身 */}
      <mesh>
        <cylinderGeometry args={[0.02, 0.015, 1.0, 32]} />
        <meshStandardMaterial color="#9aa3ad" metalness={0.85} roughness={0.35} />
      </mesh>
      {/* 钉帽 */}
      <mesh position={[0, 0.54, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 0.04, 32]} />
        <meshStandardMaterial color="#9aa3ad" metalness={0.85} roughness={0.35} />
      </mesh>
      {/* 析出红铜层（蓬松疏松质感） */}
      <group ref={copperMesh}>
        <mesh>
          <cylinderGeometry args={[0.038, 0.03, 0.9, 24]} />
          <meshStandardMaterial
            ref={copperMat}
            color="#c0481f"
            metalness={0.35}
            roughness={0.75}
            emissive="#7a2a10"
            emissiveIntensity={0.35}
            transparent
            opacity={0}
          />
        </mesh>
      </group>
    </group>
  );
}

// 析出的铜屑：红铜颗粒缓缓下沉到液底并堆积
// 匹配试管内径0.14，液底y=-0.38
function CopperBits() {
  const pts = useRef<Points>(null);
  const data = useMemo(() => {
    const n = 70;
    const arr = new Float32Array(n * 3);
    const vy = new Float32Array(n);
    const floor = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = Math.random() * 0.12;
      const a = Math.random() * Math.PI * 2;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = -0.3 + Math.random() * 0.8;
      arr[i * 3 + 2] = Math.sin(a) * r;
      vy[i] = 0.06 + Math.random() * 0.08;
      floor[i] = -0.38 + Math.random() * 0.04;
    }
    return { arr, vy, floor, n };
  }, []);
  useFrame((_, dt) => {
    if (!pts.current) return;
    const pos = pts.current.geometry.attributes.position;
    const a = pos.array as Float32Array;
    for (let i = 0; i < data.n; i++) {
      const yi = i * 3 + 1;
      if (a[yi] > data.floor[i]) a[yi] -= data.vy[i] * dt;
    }
    pos.needsUpdate = true;
    pts.current.rotation.y += dt * 0.08;
  });
  return (
    <points ref={pts}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.arr, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#c0481f" size={0.025} sizeAttenuation transparent opacity={0.9} />
    </points>
  );
}
