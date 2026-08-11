"use client";

import { useRef, useMemo, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import type { Group, Points, Vector2, MeshStandardMaterial } from "three";
import { Color, LatheGeometry, MathUtils, Plane, Vector2 as Vec2, Vector3 } from "three";
import { LabBench } from "./LabPrimitives";

// 试剂类型
export type ReagentType = 'naoh' | 'phenolphthalein';

export interface TitrationProps {
  buretteLevel: number;
  ph: number;
  hasFlaskLiquid: boolean;
  hasPhenolphthalein: boolean;
  dripping: boolean;
  flowRate: number;
  stopcockOpening: number;
  shaking: boolean;
  endpointReached: boolean;
  onStopcockChange?: (opening: number) => void;
}

export function TitrationScene({
  buretteLevel,
  ph,
  hasFlaskLiquid,
  hasPhenolphthalein,
  dripping,
  flowRate,
  stopcockOpening,
  shaking,
  endpointReached,
  onStopcockChange,
}: TitrationProps) {
  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />
      <group position={[0, 0, 0]}>
        <IronStand />
        <Burette level={buretteLevel} stopcockOpening={stopcockOpening} onStopcockChange={onStopcockChange} />
        <Flask
          ph={ph}
          hasLiquid={hasFlaskLiquid}
          hasPhenolphthalein={hasPhenolphthalein}
          shaking={shaking}
          endpointReached={endpointReached}
        />
        {dripping && (
          <DropStream flowRate={flowRate} buretteLevel={buretteLevel} />
        )}
        <BuretteScale />
      </group>
    </group>
  );
}

// ========== 铁架台 ==========
function IronStand() {
  return (
    <group>
      <mesh position={[-0.5, 0.04, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.08, 0.45]} />
        <meshStandardMaterial color="#2a2d32" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[-0.5, 0.09, 0]} castShadow>
        <boxGeometry args={[0.35, 0.015, 0.25]} />
        <meshStandardMaterial color="#3a3d42" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[-0.4, 1.15, 0]} castShadow>
        <cylinderGeometry args={[0.025, 0.025, 2.1, 16]} />
        <meshStandardMaterial color="#3a3d42" metalness={0.7} roughness={0.35} />
      </mesh>
      {/* 上铁夹 */}
      <group position={[-0.16, 1.75, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.018, 0.018, 0.22, 12]} />
          <meshStandardMaterial color="#4a4d52" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0.11, 0, 0]} castShadow>
          <boxGeometry args={[0.05, 0.05, 0.05]} />
          <meshStandardMaterial color="#5a5d62" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0.15, 0, 0]} rotation={[0, 0, 0]}>
          <torusGeometry args={[0.042, 0.005, 8, 24]} />
          <meshStandardMaterial color="#6a6f76" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>
      {/* 下铁夹 */}
      <group position={[-0.16, 0.95, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.015, 0.015, 0.18, 12]} />
          <meshStandardMaterial color="#4a4d52" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0.09, 0, 0]} castShadow>
          <boxGeometry args={[0.045, 0.045, 0.045]} />
          <meshStandardMaterial color="#5a5d62" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0.13, 0, 0]}>
          <torusGeometry args={[0.038, 0.004, 8, 24]} />
          <meshStandardMaterial color="#6a6f76" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>
    </group>
  );
}

// ========== 酸式滴定管 ==========
function Burette({ level, stopcockOpening, onStopcockChange }: {
  level: number;
  stopcockOpening: number;
  onStopcockChange?: (opening: number) => void;
}) {
  const totalHeight = 1.5;
  const liquidHeight = level * totalHeight * 0.82;
  const liquidRef = useRef<MeshStandardMaterial>(null);
  const stopcockBodyRef = useRef<Group>(null);
  const stopcockHandleRef = useRef<Group>(null);
  const stopcockPlugRef = useRef<Group>(null);
  const currentAngle = useRef(0);
  const isDraggingRef = useRef(false);
  const [hovered, setHovered] = useState(false);

  const { gl, raycaster, camera, controls } = useThree();

  useFrame((_, dt) => {
    // 0% = 关闭 (手柄垂直), 100% = 全开 (手柄转 90°)
    const targetAngle = (stopcockOpening / 100) * (Math.PI / 2);
    const k = Math.min(1, dt * 6);
    currentAngle.current = MathUtils.lerp(currentAngle.current, targetAngle, k);

    if (stopcockHandleRef.current) {
      stopcockHandleRef.current.rotation.x = currentAngle.current;
    }
    if (stopcockPlugRef.current) {
      stopcockPlugRef.current.rotation.x = currentAngle.current;
    }
  });

  // ====== 旋塞 3D 拖拽交互 ======
  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!onStopcockChange || !stopcockBodyRef.current) return;
    e.stopPropagation();
    e.nativeEvent.stopPropagation();
    isDraggingRef.current = true;
    document.body.style.cursor = 'grabbing';

    // 拖拽旋塞时禁用 OrbitControls，防止视角跟着转
    if (controls) {
      (controls as unknown as { enabled: boolean }).enabled = false;
    }

    // 获取旋塞旋转中心的世界坐标
    const center = new Vector3();
    stopcockBodyRef.current.getWorldPosition(center);

    // 计算初始角度 (Y-Z 平面, 绕 X 轴)
    const startAngle = Math.atan2(e.point.z - center.z, e.point.y - center.y);
    const startOpening = stopcockOpening;

    // 创建通过旋塞中心、垂直于 X 轴的平面 (用于 raycaster 求交)
    const dragPlane = new Plane(new Vector3(1, 0, 0), -center.x);

    const onMove = (ev: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const rect = gl.domElement.getBoundingClientRect();
      const mouse = new Vec2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(mouse, camera);
      const hit = new Vector3();
      if (raycaster.ray.intersectPlane(dragPlane, hit)) {
        const pointAngle = Math.atan2(hit.z - center.z, hit.y - center.y);
        let deltaAngle = pointAngle - startAngle;
        // 处理角度环绕
        if (deltaAngle > Math.PI) deltaAngle -= 2 * Math.PI;
        if (deltaAngle < -Math.PI) deltaAngle += 2 * Math.PI;

        // 90° 对应 100% 开度
        const deltaOpening = (deltaAngle / (Math.PI / 2)) * 100;
        const newOpening = Math.max(0, Math.min(100, startOpening + deltaOpening));
        onStopcockChange(newOpening);
      }
    };

    const onUp = () => {
      isDraggingRef.current = false;
      document.body.style.cursor = hovered ? 'grab' : '';
      // 恢复 OrbitControls
      if (controls) {
        (controls as unknown as { enabled: boolean }).enabled = true;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!isDraggingRef.current) document.body.style.cursor = 'grab';
    setHovered(true);
  };

  const handlePointerOut = () => {
    if (!isDraggingRef.current) document.body.style.cursor = '';
    setHovered(false);
  };

  // 可交互的手柄事件 props
  const handleEvents = onStopcockChange ? {
    onPointerDown: handlePointerDown,
    onPointerOver: handlePointerOver,
    onPointerOut: handlePointerOut,
  } : {};

  const glassMat = (
    <meshPhysicalMaterial
      color="#f0f8ff"
      transparent
      opacity={0.18}
      roughness={0.03}
      transmission={0.8}
      ior={1.3}
      side={2}
      depthWrite={false}
    />
  );

  return (
    <group>
      {/* 玻璃管身 中心 y=1.32 */}
      <mesh position={[0, 1.32, 0]}>
        <cylinderGeometry args={[0.032, 0.032, 1.5, 48, 1, true]} />
        {glassMat}
      </mesh>
      {/* 顶部管口 */}
      <mesh position={[0, 2.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.032, 0.0035, 8, 32]} />
        <meshStandardMaterial color="#eaf4ff" roughness={0.15} metalness={0.2} transparent opacity={0.85} />
      </mesh>
      {/* 顶部管壁加厚 */}
      <mesh position={[0, 2.06, 0]}>
        <cylinderGeometry args={[0.033, 0.033, 0.03, 48, 1, true]} />
        {glassMat}
      </mesh>
      {/* 下部缩颈 中心 y=0.62 */}
      <mesh position={[0, 0.62, 0]}>
        <cylinderGeometry args={[0.01, 0.016, 0.14, 24]} />
        {glassMat}
      </mesh>

      {/* ====== 旋塞主体 (酸式滴定管活塞) ====== */}
      <group ref={stopcockBodyRef} position={[0, 0.48, 0]}>
        {/* 入管口 (从缩颈下来) */}
        <mesh position={[0, 0.065, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.03, 24]} />
          {glassMat}
        </mesh>

        {/* 旋塞外套 (固定玻璃管) - 横向 */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.024, 0.024, 0.14, 32, 1, true]} />
          {glassMat}
        </mesh>

        {/* 金属加固环 (左) */}
        <mesh position={[-0.075, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.024, 0.0035, 8, 28]} />
          <meshStandardMaterial color="#9a9ea4" metalness={0.7} roughness={0.3} />
        </mesh>

        {/* 金属加固环 (右) */}
        <mesh position={[0.075, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.024, 0.0035, 8, 28]} />
          <meshStandardMaterial color="#9a9ea4" metalness={0.7} roughness={0.3} />
        </mesh>

        {/* ====== 可旋转阀芯组 ====== */}
        <group ref={stopcockPlugRef} position={[0, 0, 0]}>
          {/* 阀芯主体 (磨砂玻璃锥) - 横向 */}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.018, 0.02, 0.11, 32]} />
            <meshPhysicalMaterial
              color="#e8eef4"
              transparent
              opacity={0.55}
              roughness={0.25}
              transmission={0.4}
              ior={1.3}
              side={2}
            />
          </mesh>
          {/* 阀芯通孔 (表示打开时的流道) */}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.008, 0.008, 0.11, 20]} />
            <meshStandardMaterial
              color="#5a7a94"
              transparent
              opacity={0.4}
              emissive="#88a8c4"
              emissiveIntensity={0.3}
            />
          </mesh>
        </group>

        {/* 出管口 (向下到尖嘴) */}
        <mesh position={[0, -0.065, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.03, 24]} />
          {glassMat}
        </mesh>

        {/* ====== 手柄组 (可旋转, 可拖拽) ====== */}
        <group ref={stopcockHandleRef} position={[0.085, 0, 0]}>
          {/* 手柄基座 (连接轴) - 可拖拽 */}
          <mesh {...handleEvents}>
            <cylinderGeometry args={[0.012, 0.012, 0.018, 16]} />
            <meshStandardMaterial
              color={hovered ? "#c0c4ca" : "#b0b4ba"}
              metalness={0.6}
              roughness={0.35}
              emissive={hovered ? "#4488ff" : "#000000"}
              emissiveIntensity={hovered ? 0.15 : 0}
            />
          </mesh>

          {/* 手柄杆 (扁长形) - 可拖拽 */}
          <mesh {...handleEvents} position={[0, -0.055, 0]}>
            <boxGeometry args={[0.006, 0.095, 0.01]} />
            <meshStandardMaterial
              color={hovered ? "#9a9ea6" : "#8a8f96"}
              metalness={0.55}
              roughness={0.4}
              emissive={hovered ? "#4488ff" : "#000000"}
              emissiveIntensity={hovered ? 0.15 : 0}
            />
          </mesh>

          {/* 手柄末端圆球 - 可拖拽 */}
          <mesh {...handleEvents} position={[0, -0.11, 0]}>
            <sphereGeometry args={[0.013, 16, 12]} />
            <meshStandardMaterial
              color={hovered ? "#7a7f86" : "#6a6f76"}
              metalness={0.5}
              roughness={0.4}
              emissive={hovered ? "#4488ff" : "#000000"}
              emissiveIntensity={hovered ? 0.15 : 0}
            />
          </mesh>

          {/* 开度指示线 (红色, 显示当前开度方向) */}
          <mesh position={[0, -0.045, 0.009]}>
            <boxGeometry args={[0.002, 0.05, 0.002]} />
            <meshStandardMaterial
              color="#ff3344"
              emissive="#ff3344"
              emissiveIntensity={0.7}
            />
          </mesh>
        </group>
      </group>

      {/* 尖嘴 */}
      <mesh position={[0, 0.38, 0]}>
        <coneGeometry args={[0.005, 0.1, 20]} />
        {glassMat}
      </mesh>

      {/* 管内液体 */}
      {level > 0.001 && (
        <group position={[0, 0.62, 0]}>
          <mesh position={[0, liquidHeight / 2, 0]}>
            <cylinderGeometry args={[0.028, 0.028, Math.max(0.001, liquidHeight), 32]} />
            <meshStandardMaterial
              ref={liquidRef}
              color="#c0d8ec"
              transparent
              opacity={0.78}
              roughness={0.08}
              emissive="#a0c4dc"
              emissiveIntensity={0.2}
            />
          </mesh>
          <mesh position={[0, liquidHeight, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.028, 32]} />
            <meshStandardMaterial
              color="#b0d0e8"
              transparent
              opacity={0.85}
              roughness={0.04}
              metalness={0.1}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

// ========== 滴定管刻度 ==========
function BuretteScale() {
  const marks: JSX.Element[] = [];
  for (let i = 0; i <= 50; i += 5) {
    const y = 1.95 - (i / 50) * 1.3;
    marks.push(
      <group key={`m5-${i}`} position={[0.05, y, 0]}>
        <mesh>
          <boxGeometry args={[0.01, 0.002, 0.004]} />
          <meshStandardMaterial color="#555" roughness={0.5} />
        </mesh>
      </group>,
    );
  }
  for (let i = 0; i <= 50; i++) {
    if (i % 5 === 0) continue;
    const y = 1.95 - (i / 50) * 1.3;
    marks.push(
      <mesh key={`m-${i}`} position={[0.044, y, 0]}>
        <boxGeometry args={[0.004, 0.001, 0.002]} />
        <meshStandardMaterial color="#666" roughness={0.5} />
      </mesh>,
    );
  }
  return <group>{marks}</group>;
}

// ========== 锥形瓶 (使用 LatheGeometry 更真实) ==========
function Flask({
  ph,
  hasLiquid,
  hasPhenolphthalein,
  shaking,
  endpointReached,
}: {
  ph: number;
  hasLiquid: boolean;
  hasPhenolphthalein: boolean;
  shaking: boolean;
  endpointReached: boolean;
}) {
  const liquidRef = useRef<MeshStandardMaterial>(null);
  const groupRef = useRef<Group>(null);

  // 250mL 锥形瓶轮廓 (比例基于真实实验室锥形瓶)
  // 底部圆弧 → 锥形瓶身 → 颈部 → 瓶口
  const flaskProfile: Vector2[] = useMemo(() => {
    return [
      new Vec2(0.001, 0),       // 底部中心
      new Vec2(0.085, 0),       // 底部边缘
      new Vec2(0.11, 0.02),     // 底部圆弧
      new Vec2(0.12, 0.045),    // 瓶身最宽处
      new Vec2(0.115, 0.075),   // 开始收缩
      new Vec2(0.095, 0.13),    // 瓶身中段
      new Vec2(0.075, 0.185),   // 锥形过渡
      new Vec2(0.055, 0.24),    // 靠近颈部
      new Vec2(0.042, 0.29),    // 颈部开始
      new Vec2(0.038, 0.335),   // 颈部 (等径)
      new Vec2(0.038, 0.375),   // 瓶口下沿
      new Vec2(0.044, 0.378),   // 瓶口加厚
      new Vec2(0.044, 0.388),   // 瓶口顶面
      new Vec2(0.001, 0.388),   // 瓶口中心
    ];
  }, []);

  // 液体轮廓 (锥形瓶内液面约在颈部下方)
  const liquidProfile: Vector2[] = useMemo(() => {
    return [
      new Vec2(0.001, 0),
      new Vec2(0.105, 0),       // 液体底部
      new Vec2(0.115, 0.022),   // 底部圆弧内
      new Vec2(0.11, 0.055),    // 液体瓶身
      new Vec2(0.09, 0.115),    // 锥形段
      new Vec2(0.07, 0.175),    // 继续上升
      new Vec2(0.05, 0.235),    // 近颈部
      new Vec2(0.038, 0.285),   // 颈部下沿
      new Vec2(0.001, 0.285),   // 液面中心
    ];
  }, []);

  const getLiquidColor = () => {
    if (!hasLiquid) return { top: "#e8f4fa", bottom: "#cfe4f0" };
    if (hasPhenolphthalein && ph > 8.2) {
      const intensity = Math.min(1, (ph - 8.2) / 3);
      const r = Math.round(200 + intensity * 40);
      const g = Math.round(120 - intensity * 60);
      const b = Math.round(160 - intensity * 30);
      return {
        top: `rgb(${r}, ${g}, ${b})`,
        bottom: `rgb(${r - 20}, ${g - 20}, ${b - 20})`,
      };
    }
    if (endpointReached) {
      return { top: "#f8d4e0", bottom: "#e8b4c8" };
    }
    return { top: "#e8f4fa", bottom: "#cfe4f0" };
  };

  useFrame((_, dt) => {
    if (liquidRef.current) {
      const c = getLiquidColor();
      const targetColor = new Color(c.bottom);
      const k = Math.min(1, dt * 2);
      liquidRef.current.color.lerp(targetColor, k);
      liquidRef.current.emissive.lerp(targetColor, k);
    }
    if (groupRef.current) {
      if (shaking) {
        const t = performance.now() * 0.008;
        groupRef.current.rotation.z = Math.sin(t) * 0.08;
        groupRef.current.rotation.x = Math.sin(t * 1.3) * 0.04;
      } else {
        const k = Math.min(1, dt * 5);
        groupRef.current.rotation.z = MathUtils.lerp(groupRef.current.rotation.z, 0, k);
        groupRef.current.rotation.x = MathUtils.lerp(groupRef.current.rotation.x, 0, k);
      }
    }
  });

  const color = getLiquidColor();
  const flaskGeom = useMemo(() => new LatheGeometry(flaskProfile, 48), [flaskProfile]);
  const liquidGeom = useMemo(() => new LatheGeometry(liquidProfile, 48), [liquidProfile]);

  const glassMat = (
    <meshPhysicalMaterial
      color="#f0f8ff"
      transparent
      opacity={0.2}
      roughness={0.04}
      transmission={0.75}
      ior={1.3}
      side={2}
      depthWrite={false}
    />
  );

  return (
    <group position={[0, 0, 0]}>
      {/* 桌面阴影 */}
      <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.15, 32]} />
        <meshStandardMaterial color="#000" transparent opacity={0.1} />
      </mesh>
      <group ref={groupRef}>
        {/* 瓶身玻璃 */}
        <mesh geometry={flaskGeom} castShadow receiveShadow>
          {glassMat}
        </mesh>

        {/* 瓶口加强环 */}
        <mesh position={[0, 0.388, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.044, 0.0035, 6, 32]} />
          <meshStandardMaterial color="#eaf4ff" roughness={0.15} metalness={0.2} transparent opacity={0.85} />
        </mesh>

        {/* 瓶身标签区域 (磨砂效果, 面向观察者) */}
        <mesh position={[0, 0.14, 0.118]} rotation={[0, 0, 0]}>
          <planeGeometry args={[0.06, 0.045]} />
          <meshStandardMaterial color="#f5f5f0" roughness={0.8} transparent opacity={0.65} side={2} />
        </mesh>

        {/* 液体 */}
        {hasLiquid && (
          <mesh geometry={liquidGeom}>
            <meshStandardMaterial
              ref={liquidRef}
              color={color.bottom}
              transparent
              opacity={0.78}
              roughness={0.08}
              emissive={color.bottom}
              emissiveIntensity={0.2}
            />
          </mesh>
        )}

        {/* 液面 (圆盘, 显示液面高度) */}
        {hasLiquid && (
          <mesh position={[0, 0.285, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.036, 32]} />
            <meshStandardMaterial
              color={color.top}
              transparent
              opacity={0.9}
              roughness={0.03}
              metalness={0.15}
            />
          </mesh>
        )}
      </group>
    </group>
  );
}

// ========== 液滴流 ==========
function DropStream({
  flowRate,
  buretteLevel,
}: {
  flowRate: number;
  buretteLevel: number;
}) {
  const pointsRef = useRef<Points>(null);
  const MAX_DROPS = 40;
  const START_Y = 0.37;
  const END_Y = 0.29;

  const data = useMemo(() => {
    const positions = new Float32Array(MAX_DROPS * 3);
    const velocities = new Float32Array(MAX_DROPS);
    const active = new Float32Array(MAX_DROPS);
    for (let i = 0; i < MAX_DROPS; i++) {
      positions[i * 3] = 0;
      positions[i * 3 + 1] = START_Y;
      positions[i * 3 + 2] = 0;
      velocities[i] = 0.18 + Math.random() * 0.12;
      active[i] = 0;
    }
    return { positions, velocities, active };
  }, []);

  const dropIndex = useRef(0);
  const timer = useRef(0);

  useFrame((_, dt) => {
    if (!pointsRef.current || buretteLevel < 0.001) return;
    const posArr = pointsRef.current.geometry.attributes.position.array as Float32Array;

    timer.current += dt;
    const spawnInterval = Math.max(0.03, 0.5 - flowRate * 0.45);

    if (timer.current >= spawnInterval) {
      timer.current = 0;
      const idx = dropIndex.current % MAX_DROPS;
      dropIndex.current++;
      data.active[idx] = 1;
      posArr[idx * 3] = (Math.random() - 0.5) * 0.003;
      posArr[idx * 3 + 1] = START_Y;
      posArr[idx * 3 + 2] = (Math.random() - 0.5) * 0.003;
    }

    for (let i = 0; i < MAX_DROPS; i++) {
      if (data.active[i] === 0) continue;
      const yi = i * 3 + 1;
      posArr[yi] -= data.velocities[i] * dt;
      if (posArr[yi] <= END_Y) {
        data.active[i] = 0;
        posArr[i * 3 + 1] = START_Y;
      }
    }

    pointsRef.current.geometry.attributes.position.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#6aaad4"
        size={0.01}
        sizeAttenuation
        transparent
        opacity={0.85}
        depthWrite={false}
      />
    </points>
  );
}
