"use client";

// 3D 实验台通用基础元件：实验室台面、木质试管架、玻璃试管、通用液柱。
// 供各 3D 实验场景复用，统一观感与材质策略。
// 比例基准：1单位 = 50mm（5cm），参照真实实验室标准器具尺寸。
// 玻璃试管 / 试管架优先加载 public/models/lab 下的专业 glTF 模型，缺失则回退程序化几何。
import { ModelOrFallback } from "./ModelOrFallback";

// 实验室台面（大桌面）+ 背景墙
export function LabBench() {
  return (
    <group>
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[14, 10]} />
        <meshStandardMaterial color="#d9d2c4" roughness={0.85} metalness={0.05} />
      </mesh>
      <mesh position={[0, 3, -3.2]} receiveShadow>
        <planeGeometry args={[16, 9]} />
        <meshStandardMaterial color="#c2cdd6" roughness={1} />
      </mesh>
    </group>
  );
}

// 木质试管架：优先加载模型，缺失回退程序化几何
// 真实尺寸：底座100mm×8mm×40mm，立柱高80mm，顶板100mm×6mm×40mm
export function TubeRack() {
  return (
    <ModelOrFallback url="/models/lab/tube-rack.glb" fallback={<ProceduralTubeRack />} />
  );
}

function ProceduralTubeRack() {
  return (
    <group>
      {/* 底座：长1.0 高0.08 宽0.4，中心y=0.04 */}
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.0, 0.08, 0.4]} />
        <meshStandardMaterial color="#9a7b4f" roughness={0.75} />
      </mesh>
      {/* 两根立柱：x=±0.4，截面0.04×0.04，高0.8，中心y=0.48 */}
      {[-0.4, 0.4].map((x) => (
        <mesh key={x} position={[x, 0.48, 0]} castShadow>
          <boxGeometry args={[0.04, 0.8, 0.04]} />
          <meshStandardMaterial color="#9a7b4f" roughness={0.75} />
        </mesh>
      ))}
      {/* 顶板：长1.0 高0.06 宽0.4，中心y=0.91 */}
      <mesh position={[0, 0.91, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.0, 0.06, 0.4]} />
        <meshStandardMaterial color="#a8895c" roughness={0.7} />
      </mesh>
      {/* 孔圈：半径0.18（略大于试管0.16），在顶板上方y=0.94 */}
      <mesh position={[0, 0.94, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.18, 0.015, 12, 32]} />
        <meshStandardMaterial color="#7d6238" roughness={0.7} />
      </mesh>
    </group>
  );
}

// 玻璃试管：优先加载模型，缺失回退程序化几何
// 真实尺寸：外径16mm 长160mm → 半径0.16 高1.6
// 坐标：管壁中心y=0.4（底部y=-0.4，顶部y=1.2）
export function GlassTube() {
  return (
    <ModelOrFallback url="/models/lab/test-tube.glb" fallback={<ProceduralGlassTube />} />
  );
}

function ProceduralGlassTube() {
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
      {/* 管壁：半径0.16 高1.6 中心y=0.4 */}
      <mesh position={[0, 0.4, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 1.6, 64, 1, true]} />
        {glass}
      </mesh>
      {/* 圆底：半径0.16 在y=-0.4 */}
      <mesh position={[0, -0.4, 0]}>
        <sphereGeometry args={[0.16, 64, 40, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        {glass}
      </mesh>
      {/* 管口圈：在y=1.2 */}
      <mesh position={[0, 1.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.16, 0.01, 16, 64]} />
        <meshStandardMaterial color="#eaf4ff" roughness={0.15} metalness={0.2} transparent opacity={0.85} />
      </mesh>
    </group>
  );
}

// 通用液柱（静态色，不随反应变化）：供无变色需求的场景使用
// 匹配新试管：内径0.14，高1.0，底部贴试管底（y=-0.38），中心y=0.12
export function LiquidColumn({ color = "#cfe0ec" }: { color?: string }) {
  return (
    <group>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.14, 0.14, 1.0, 64]} />
        <meshStandardMaterial color={color} transparent opacity={0.78} roughness={0.14} emissive={color} emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.14, 64]} />
        <meshStandardMaterial color={color} transparent opacity={0.9} roughness={0.06} metalness={0.1} />
      </mesh>
    </group>
  );
}
