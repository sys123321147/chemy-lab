"use client";

// 通用 3D 实验场景：根据 SceneConfig 渲染对应容器与反应现象。
// 比例基准：1单位 = 50mm（5cm），参照真实实验室标准器具尺寸。
//   - 试管：外径16mm 长160mm → 半径0.16 高1.6
//   - 250mL烧杯：外径60mm 高100mm → 半径0.3 高1.0
//   - 250mL锥形瓶：底径80mm 体高130mm 颈径25mm 颈高30mm
//   - 酒精灯：外径30mm 高35mm → 半径0.15 高0.35
// 所有器具底部对齐台面（y=0），坐标经精确计算确保间距合理。
import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type { MeshStandardMaterial, Points, Mesh } from "three";
import { Color, MathUtils } from "three";
import { LabBench, TubeRack, GlassTube } from "./LabPrimitives";
import type { SceneConfig } from "./sceneConfig";
import { HazardEffect } from "./HazardEffect";

export interface GenericSceneProps {
  config: SceneConfig;
  hasLiquid: boolean;
  hasMetal: boolean;
  reacted: boolean;
  failed?: boolean; // 实验失败（触发危险后果）
  onHazardComplete?: () => void;
  ph?: number; // 当前溶液 pH 值（pH 试纸实验用）
  hasPHPaper?: boolean; // 是否显示 3D pH 试纸
  exothermic?: boolean; // 放热反应（显示蒸汽效果）
}

// ═════════════════════════════════════════════════════════════
//  主入口
// ═════════════════════════════════════════════════════════════
export function GenericScene({ config, hasLiquid, hasMetal, reacted, failed, onHazardComplete, ph, hasPHPaper, exothermic }: GenericSceneProps) {
  // 实验失败时，渲染危险后果效果（覆盖原场景）
  if (failed && config.hazard) {
    // 合并主危险类型和叠加危险类型
    const allHazards = config.extraHazards?.length
      ? [config.hazard, ...config.extraHazards]
      : [config.hazard];
    return (
      <group position={[0, -0.95, 0]}>
        <LabBench />
        <HazardEffect types={allHazards} onComplete={onHazardComplete} />
      </group>
    );
  }

  let scene: React.ReactNode;
  switch (config.container) {
    case "tube":
      scene = <TubeScene config={config} hasLiquid={hasLiquid} hasMetal={hasMetal} reacted={reacted} />;
      break;
    case "beaker":
      scene = <BeakerScene config={config} hasLiquid={hasLiquid} hasMetal={hasMetal} reacted={reacted} />;
      break;
    case "flask":
      scene = <FlaskScene config={config} hasLiquid={hasLiquid} hasMetal={hasMetal} reacted={reacted} />;
      break;
    case "gas":
      scene = <GasScene config={config} hasLiquid={hasLiquid} reacted={reacted} />;
      break;
    case "heating":
      scene = <HeatingScene config={config} hasLiquid={hasLiquid} hasMetal={hasMetal} reacted={reacted} />;
      break;
    case "electrolysis":
      scene = <ElectrolysisScene config={config} hasLiquid={hasLiquid} reacted={reacted} />;
      break;
    case "cell":
      scene = <CellScene config={config} hasLiquid={hasLiquid} hasMetal={hasMetal} reacted={reacted} />;
      break;
    case "flame":
      scene = <FlameScene config={config} reacted={reacted} />;
      break;
    default:
      scene = <TubeScene config={config} hasLiquid={hasLiquid} hasMetal={hasMetal} reacted={reacted} />;
  }

  // 放热反应蒸汽起源高度（按容器类型）
  const steamY: Record<string, number> = {
    tube: 1.3, beaker: 1.0, flask: 1.5, heating: 1.2,
    gas: 1.0, electrolysis: 0.75, cell: 1.0, flame: 1.0,
  };
  const steamOriginY = steamY[config.container] ?? 1.0;

  // 渲染场景 + 可选的 3D pH 试纸 + 放热蒸汽
  return (
    <>
      {scene}
      {hasPHPaper && (
        <group position={[0, -0.95, 0]}>
          <PHTestPaper3D ph={ph ?? 7} />
        </group>
      )}
      {reacted && exothermic && (
        <group position={[0, -0.95, 0]}>
          <SmokeEffect originY={steamOriginY} />
        </group>
      )}
    </>
  );
}

// ═════════════════════════════════════════════════════════════
//  通用材质与效果组件
// ═════════════════════════════════════════════════════════════

// 玻璃材质（每次调用生成独立实例，避免跨 mesh 共享）
function GlassMaterial() {
  return (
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
}

// 通用液体（颜色过渡）。y 为液柱中心高度，液面在 y + height/2，底部在 y - height/2
// 默认值匹配标准试管（半径0.16，底部y=-0.4）
function ReactiveLiquid({
  initialColor,
  reactedColor,
  reacted,
  height = 1.0,
  radius = 0.14,
  y = 0.1,
}: {
  initialColor: string;
  reactedColor?: string;
  reacted: boolean;
  height?: number;
  radius?: number;
  y?: number;
}) {
  const bodyMat = useRef<MeshStandardMaterial>(null);
  const surfMat = useRef<MeshStandardMaterial>(null);
  const cInit = useMemo(() => new Color(initialColor), [initialColor]);
  const cReact = useMemo(() => new Color(reactedColor ?? initialColor), [reactedColor, initialColor]);

  useFrame((_, dt) => {
    const target = reacted ? cReact : cInit;
    const k = Math.min(1, dt * 0.7);
    bodyMat.current?.color.lerp(target, k);
    surfMat.current?.color.lerp(target, k);
    if (bodyMat.current) bodyMat.current.emissive.lerp(target, k);
  });

  return (
    <group>
      <mesh position={[0, y, 0]}>
        <cylinderGeometry args={[radius, radius, height, 64]} />
        <meshStandardMaterial
          ref={bodyMat}
          color={initialColor}
          transparent
          opacity={0.8}
          roughness={0.12}
          emissive={initialColor}
          emissiveIntensity={0.35}
        />
      </mesh>
      <mesh position={[0, y + height / 2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius, 64]} />
        <meshStandardMaterial ref={surfMat} color={initialColor} transparent opacity={0.9} roughness={0.06} metalness={0.1} />
      </mesh>
    </group>
  );
}

// 通用沉淀颗粒。bottomY 为容器底部高度，topRadius 为容器内径
// 默认值匹配标准试管（底部y=-0.4）
function Precipitate({ color, bottomY = -0.35, topRadius = 0.12 }: { color: string; bottomY?: number; topRadius?: number }) {
  const pts = useRef<Points>(null);
  const data = useMemo(() => {
    const n = 60;
    const arr = new Float32Array(n * 3);
    const vy = new Float32Array(n);
    const startTop = bottomY + 0.8;
    for (let i = 0; i < n; i++) {
      const r = Math.random() * topRadius;
      const a = Math.random() * Math.PI * 2;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = startTop + Math.random() * 0.3;
      arr[i * 3 + 2] = Math.sin(a) * r;
      vy[i] = 0.04 + Math.random() * 0.06;
    }
    return { arr, vy, n, bottomY };
  }, [bottomY, topRadius]);
  useFrame((_, dt) => {
    if (!pts.current) return;
    const pos = pts.current.geometry.attributes.position;
    const a = pos.array as Float32Array;
    for (let i = 0; i < data.n; i++) {
      const yi = i * 3 + 1;
      if (a[yi] > data.bottomY + 0.02) a[yi] -= data.vy[i] * dt;
    }
    pos.needsUpdate = true;
  });
  return (
    <points ref={pts}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.arr, 3]} />
      </bufferGeometry>
      <pointsMaterial color={color} size={0.04} sizeAttenuation transparent opacity={0.85} />
    </points>
  );
}

// 通用气泡。bottom/top 为气泡循环的 y 范围
// 默认值匹配标准试管
function GasBubbles({ radius = 0.12, bottom = -0.35, top = 0.4 }: { radius?: number; bottom?: number; top?: number }) {
  const pts = useRef<Points>(null);
  const data = useMemo(() => {
    const n = 60;
    const arr = new Float32Array(n * 3);
    const vy = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = Math.random() * radius;
      const a = Math.random() * Math.PI * 2;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = bottom + Math.random() * (top - bottom);
      arr[i * 3 + 2] = Math.sin(a) * r;
      vy[i] = 0.3 + Math.random() * 0.4;
    }
    return { arr, vy, n };
  }, [radius, bottom, top]);
  useFrame((_, dt) => {
    if (!pts.current) return;
    const a = pts.current.geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < data.n; i++) {
      const yi = i * 3 + 1;
      a[yi] += data.vy[i] * dt;
      if (a[yi] > top) a[yi] = bottom;
    }
    pts.current.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={pts}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.arr, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#ffffff" size={0.03} sizeAttenuation transparent opacity={0.85} />
    </points>
  );
}

// 金属块。bottomY 为容器底部高度，spread 为水平散布范围
// 默认值匹配标准试管
function MetalPiece({ color = "#c0c0c0", count = 5, bottomY = -0.35, spread = 0.2 }: { color?: string; count?: number; bottomY?: number; spread?: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * spread,
        z: (Math.random() - 0.5) * spread,
        y: bottomY + Math.random() * 0.03,
        s: 0.04 + Math.random() * 0.03,
        r: Math.random() * Math.PI,
      })),
    [count, bottomY, spread],
  );
  return (
    <group>
      {bits.map((b, i) => (
        <mesh key={i} position={[b.x, b.y, b.z]} rotation={[b.r, b.r * 1.3, 0]} castShadow>
          <dodecahedronGeometry args={[b.s, 0]} />
          <meshStandardMaterial color={color} metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

// 酒精灯。底部在 y=0，灯身到 y≈0.35，火焰到 y≈1.0
// 真实尺寸：外径30mm 高35mm → 半径0.15 高0.35
function AlcoholLamp({ lit = true }: { lit?: boolean }) {
  const flameRef = useRef<Mesh>(null);
  useFrame((state) => {
    if (!flameRef.current || !lit) return;
    const t = state.clock.elapsedTime;
    flameRef.current.scale.y = 1 + Math.sin(t * 8) * 0.1;
    flameRef.current.scale.x = 1 + Math.cos(t * 6) * 0.05;
  });
  return (
    <group>
      {/* 灯身：直径30mm 高35mm → 半径0.15 高0.35 */}
      <mesh position={[0, 0.175, 0]} castShadow>
        <cylinderGeometry args={[0.15, 0.16, 0.35, 32]} />
        <meshStandardMaterial color="#4a4a5a" roughness={0.3} metalness={0.3} />
      </mesh>
      {/* 灯口（铜帽）：高8mm */}
      <mesh position={[0, 0.39, 0]}>
        <cylinderGeometry args={[0.05, 0.06, 0.08, 16]} />
        <meshStandardMaterial color="#8a7a3a" roughness={0.35} metalness={0.5} />
      </mesh>
      {/* 灯芯 */}
      <mesh position={[0, 0.44, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.04, 8]} />
        <meshStandardMaterial color="#3a3a3a" />
      </mesh>
      {/* 外焰：高55mm 底部在灯口上方 */}
      {lit && (
        <mesh ref={flameRef} position={[0, 0.72, 0]}>
          <coneGeometry args={[0.1, 0.55, 16]} />
          <meshStandardMaterial color="#ff8800" emissive="#ff6600" emissiveIntensity={2} transparent opacity={0.75} />
        </mesh>
      )}
      {/* 内焰：高35mm */}
      {lit && (
        <mesh position={[0, 0.63, 0]}>
          <coneGeometry args={[0.05, 0.35, 16]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffff00" emissiveIntensity={3} transparent opacity={0.65} />
        </mesh>
      )}
      {/* 点光源 */}
      {lit && <pointLight position={[0, 0.7, 0]} intensity={0.8} distance={3} color="#ffaa44" />}
    </group>
  );
}

// 银镜效果。tubeRadius 为试管内径
function SilverMirror({ reacted, tubeRadius = 0.15 }: { reacted: boolean; tubeRadius?: number }) {
  const matRef = useRef<MeshStandardMaterial>(null);
  useFrame((_, dt) => {
    if (!matRef.current) return;
    const target = reacted ? 0.85 : 0;
    matRef.current.opacity = MathUtils.lerp(matRef.current.opacity, target, Math.min(1, dt * 0.5));
  });
  return (
    <mesh position={[0, 0.3, 0]}>
      <cylinderGeometry args={[tubeRadius, tubeRadius, 1.2, 64, 1, true]} />
      <meshStandardMaterial ref={matRef} color="#c0c0c0" metalness={0.9} roughness={0.1} transparent opacity={0} side={2} />
    </mesh>
  );
}

// 白烟效果
function SmokeEffect({ originY = 0.8 }: { originY?: number }) {
  const pts = useRef<Points>(null);
  const data = useMemo(() => {
    const n = 40;
    const arr = new Float32Array(n * 3);
    const vy = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.15;
      arr[i * 3 + 1] = originY + Math.random() * 1.0;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
      vy[i] = 0.08 + Math.random() * 0.06;
    }
    return { arr, vy, n, originY };
  }, [originY]);
  useFrame((_, dt) => {
    if (!pts.current) return;
    const a = pts.current.geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < data.n; i++) {
      const yi = i * 3 + 1;
      a[yi] += data.vy[i] * dt;
      if (a[yi] > data.originY + 1.8) a[yi] = data.originY;
    }
    pts.current.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={pts}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.arr, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#f0f0f0" size={0.08} sizeAttenuation transparent opacity={0.3} />
    </points>
  );
}

// ─── 3D pH 试纸 ───
// pH 试纸颜色对照表（广泛试纸 1-14）
const PH_3D_COLORS: { ph: number; color: string }[] = [
  { ph: 1, color: "#d73027" },
  { ph: 2, color: "#ea553a" },
  { ph: 3, color: "#f46d43" },
  { ph: 4, color: "#fdae61" },
  { ph: 5, color: "#fee08b" },
  { ph: 6, color: "#d9ef8b" },
  { ph: 7, color: "#a6d96a" },
  { ph: 8, color: "#66bd63" },
  { ph: 9, color: "#1a9850" },
  { ph: 10, color: "#006837" },
  { ph: 11, color: "#1a5276" },
  { ph: 12, color: "#2166ac" },
  { ph: 13, color: "#4393c3" },
  { ph: 14, color: "#92c5de" },
];

function getPH3DColor(ph: number): string {
  const idx = Math.max(0, Math.min(13, Math.round(ph) - 1));
  return PH_3D_COLORS[idx].color;
}

// 3D pH 试纸：试纸条 + 金属夹 + 比色卡 + pH 数值标签
function PHTestPaper3D({ ph }: { ph: number }) {
  const targetColor = useMemo(() => new Color(getPH3DColor(ph)), [ph]);
  const paperMatRef = useRef<MeshStandardMaterial>(null);

  useFrame((_, dt) => {
    if (paperMatRef.current) {
      paperMatRef.current.color.lerp(targetColor, Math.min(1, dt * 0.8));
      paperMatRef.current.emissive.lerp(targetColor, Math.min(1, dt * 0.8));
    }
  });

  return (
    <group position={[0.6, 0.2, 0]}>
      {/* 试纸条：宽6mm 高80mm 厚0.5mm */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[0.06, 0.8, 0.004]} />
        <meshStandardMaterial
          ref={paperMatRef}
          color={getPH3DColor(ph)}
          emissive={getPH3DColor(ph)}
          emissiveIntensity={0.25}
          roughness={0.7}
        />
      </mesh>
      {/* 试纸手持端（浅色不浸入部分） */}
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[0.06, 0.12, 0.004]} />
        <meshStandardMaterial color="#e8dcc4" roughness={0.8} />
      </mesh>
      {/* 金属夹子 */}
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[0.09, 0.04, 0.02]} />
        <meshStandardMaterial color="#999" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* 比色卡：14 个小色块竖排，位于试纸右侧 */}
      <group position={[0.11, 0, 0]}>
        {PH_3D_COLORS.map((c, i) => (
          <mesh key={c.ph} position={[0, 0.35 - i * 0.055, 0]}>
            <boxGeometry args={[0.035, 0.05, 0.003]} />
            <meshStandardMaterial color={c.color} roughness={0.6} />
          </mesh>
        ))}
      </group>
      {/* pH 数值标签（Html 浮层） */}
      <Html position={[0, -0.5, 0]} center distanceFactor={6}>
        <div
          style={{
            background: "rgba(255,255,255,0.92)",
            padding: "3px 10px",
            borderRadius: "6px",
            fontSize: "13px",
            fontWeight: "bold",
            color: getPH3DColor(ph),
            whiteSpace: "nowrap",
            pointerEvents: "none",
            boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
          }}
        >
          pH {ph.toFixed(1)}
        </div>
      </Html>
    </group>
  );
}

// ═════════════════════════════════════════════════════════════
//  场景组件
//  坐标系：台面 y=0，器具从 y=0 向上生长
//  外层 <group position={[0,-0.95,0]}> 将台面移至 camera target 下方
// ═════════════════════════════════════════════════════════════

// ─── 试管场景 ───
// 试管（GlassTube）：半径0.16 高1.6，底部y=-0.4 顶部y=1.2
// 试管架底座高0.08，试管插入孔中，底部坐在底座上（y=0.08）
// 试管group position y=0.48 → 试管底部在0.08，顶部在1.68
function TubeScene({ config, hasLiquid, hasMetal, reacted }: GenericSceneProps) {
  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />
      <TubeRack />
      {/* 试管插入试管架孔中，底部坐在底座上 */}
      <group position={[0, 0.48, 0]}>
        <GlassTube />
        {hasLiquid && (
          <ReactiveLiquid
            initialColor={config.liquidColor ?? "#cfe0ec"}
            reactedColor={config.reactedColor}
            reacted={reacted}
          />
        )}
        {hasMetal && <MetalPiece color={config.metalColor ?? "#c0c0c0"} />}
        {reacted && config.precipitateColor && <Precipitate color={config.precipitateColor} />}
        {reacted && config.hasGas && <GasBubbles />}
        {config.effect === "silver-mirror" && <SilverMirror reacted={reacted} />}
        {config.effect === "smoke" && reacted && <SmokeEffect originY={1.0} />}
      </group>
    </group>
  );
}

// ─── 烧杯场景（250mL 标准） ───
// 真实尺寸：外径60mm 高100mm → 半径0.3 高1.0
function BeakerScene({ config, hasLiquid, hasMetal, reacted }: GenericSceneProps) {
  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />
      {/* 烧杯壁：顶部半径0.3 底部0.28 高1.0，中心在y=0.5 */}
      <mesh position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.3, 0.28, 1.0, 64, 1, true]} />
        <GlassMaterial />
      </mesh>
      {/* 烧杯底：厚2mm */}
      <mesh position={[0, 0.01, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 0.02, 64]} />
        <GlassMaterial />
      </mesh>
      {/* 烧杯嘴：在顶部右沿，向外突出 */}
      <mesh position={[0.31, 0.98, 0]} rotation={[0, 0, -Math.PI / 3.5]}>
        <boxGeometry args={[0.08, 0.05, 0.12]} />
        <GlassMaterial />
      </mesh>
      {/* 刻度线：在1/3和2/3高度处 */}
      {[0.33, 0.66].map((y, i) => (
        <mesh key={i} position={[0, y, 0]}>
          <torusGeometry args={[0.29, 0.004, 8, 64, Math.PI]} />
          <meshStandardMaterial color="#88aacc" transparent opacity={0.25} />
        </mesh>
      ))}
      {/* 液体：内径0.26，高0.7，底部在y=0.02，中心y=0.37 */}
      {hasLiquid && (
        <ReactiveLiquid
          initialColor={config.liquidColor ?? "#cfe0ec"}
          reactedColor={config.reactedColor}
          reacted={reacted}
          radius={0.26}
          height={0.7}
          y={0.37}
        />
      )}
      {/* 金属块沉底 */}
      {hasMetal && <MetalPiece color={config.metalColor ?? "#c0c0c0"} count={4} bottomY={0.04} spread={0.35} />}
      {/* 沉淀从液面下沉 */}
      {reacted && config.precipitateColor && <Precipitate color={config.precipitateColor} bottomY={0.04} topRadius={0.24} />}
      {/* 气泡从底部上升到液面 */}
      {reacted && config.hasGas && <GasBubbles radius={0.22} bottom={0.05} top={0.65} />}
    </group>
  );
}

// ─── 锥形瓶场景（250mL 标准） ───
// 真实尺寸：底径80mm 体高130mm 颈径25mm 颈高30mm 总高170mm
// 3D: 底部半径0.4 体高1.3 颈半径0.125 颈高0.3
function FlaskScene({ config, hasLiquid, hasMetal, reacted }: GenericSceneProps) {
  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />
      {/* 锥形瓶体：底部半径0.4 顶部半径0.125 高1.3 中心y=0.65 */}
      <mesh position={[0, 0.65, 0]}>
        <cylinderGeometry args={[0.125, 0.4, 1.3, 64, 1, true]} />
        <GlassMaterial />
      </mesh>
      {/* 瓶底：厚2mm */}
      <mesh position={[0, 0.01, 0]}>
        <cylinderGeometry args={[0.4, 0.4, 0.02, 64]} />
        <GlassMaterial />
      </mesh>
      {/* 颈部：底部0.125 顶部0.1 高0.3 中心y=1.45（衔接瓶体顶部y=1.3） */}
      <mesh position={[0, 1.45, 0]}>
        <cylinderGeometry args={[0.1, 0.125, 0.3, 32, 1, true]} />
        <GlassMaterial />
      </mesh>
      {/* 瓶口加厚圈：在颈部顶部y=1.6 */}
      <mesh position={[0, 1.61, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.1, 0.015, 16, 64]} />
        <meshStandardMaterial color="#eaf4ff" roughness={0.15} metalness={0.2} transparent opacity={0.85} />
      </mesh>
      {/* 液体：锥形瓶中液体，半径需小于瓶体最窄液面处半径，避免穿模
          瓶体在y=0.67处半径≈0.258，液体半径0.22留余量 */}
      {hasLiquid && (
        <ReactiveLiquid
          initialColor={config.liquidColor ?? "#cfe0ec"}
          reactedColor={config.reactedColor}
          reacted={reacted}
          radius={0.22}
          height={0.65}
          y={0.345}
        />
      )}
      {hasMetal && <MetalPiece color={config.metalColor ?? "#c0c0c0"} count={3} bottomY={0.04} spread={0.35} />}
      {reacted && config.precipitateColor && <Precipitate color={config.precipitateColor} bottomY={0.04} topRadius={0.2} />}
      {reacted && config.hasGas && <GasBubbles radius={0.18} bottom={0.05} top={0.6} />}
    </group>
  );
}

// ─── 气体制备场景（发生瓶 + 导管 + 集气瓶） ───
// 发生瓶在左(x=-0.8)，集气瓶在右(x=0.8)，间距1.6（约80mm，留足操作空间）
// 导管路径：发生瓶口 → 上 → 右 → 下 → 集气瓶内
// 发生瓶（小锥形瓶）：底半径0.3 体高0.8 颈半径0.1 颈高0.25
// 集气瓶：半径0.25 高1.0
function GasScene({ config, hasLiquid, reacted }: { config: SceneConfig; hasLiquid: boolean; reacted: boolean }) {
  const gasX = -0.8; // 发生瓶 x 坐标
  const collectX = 0.8; // 集气瓶 x 坐标
  const tubeRadius = 0.02; // 导管半径

  // 导管关键 y 坐标
  const stopperTopY = 1.15; // 塞子顶部
  const conduitTopY = 1.5; // 导管最高点
  const collectInnerY = 0.4; // 导管在集气瓶内的出口

  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />

      {/* ── 发生瓶（小锥形瓶） ── */}
      <group position={[gasX, 0, 0]}>
        {/* 瓶体：底部0.3 顶部0.1 高0.8 中心y=0.4 */}
        <mesh position={[0, 0.4, 0]}>
          <cylinderGeometry args={[0.1, 0.3, 0.8, 64, 1, true]} />
          <GlassMaterial />
        </mesh>
        <mesh position={[0, 0.01, 0]}>
          <cylinderGeometry args={[0.3, 0.3, 0.02, 64]} />
          <GlassMaterial />
        </mesh>
        {/* 颈部：高0.25 顶部y=1.05 */}
        <mesh position={[0, 0.925, 0]}>
          <cylinderGeometry args={[0.08, 0.1, 0.25, 32, 1, true]} />
          <GlassMaterial />
        </mesh>
        {/* 橡胶塞：高0.1 顶部y=1.15 */}
        <mesh position={[0, 1.1, 0]}>
          <cylinderGeometry args={[0.085, 0.085, 0.1, 32]} />
          <meshStandardMaterial color="#3a2a1a" roughness={0.8} />
        </mesh>
        {/* 液体：半径需小于发生瓶最窄液面处半径，避免穿模
            发生瓶在y=0.42处半径≈0.195，液体半径0.18留余量 */}
        {hasLiquid && (
          <ReactiveLiquid
            initialColor={config.liquidColor ?? "#cfe0ec"}
            reactedColor={config.reactedColor}
            reacted={reacted}
            radius={0.18}
            height={0.4}
            y={0.22}
          />
        )}
        {reacted && config.hasGas && <GasBubbles radius={0.15} bottom={0.05} top={0.35} />}
      </group>

      {/* ── 导管（L形：上→右→下） ── */}
      {/* 垂直段1：从塞子顶部向上到导管最高点 */}
      <mesh position={[gasX, (stopperTopY + conduitTopY) / 2, 0]}>
        <cylinderGeometry args={[tubeRadius, tubeRadius, conduitTopY - stopperTopY, 16, 1, true]} />
        <GlassMaterial />
      </mesh>
      {/* 水平段：从发生瓶到集气瓶 */}
      <mesh position={[(gasX + collectX) / 2, conduitTopY, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[tubeRadius, tubeRadius, collectX - gasX, 16, 1, true]} />
        <GlassMaterial />
      </mesh>
      {/* 垂直段2：从导管最高点向下到集气瓶内 */}
      <mesh position={[collectX, (conduitTopY + collectInnerY) / 2, 0]}>
        <cylinderGeometry args={[tubeRadius, tubeRadius, conduitTopY - collectInnerY, 16, 1, true]} />
        <GlassMaterial />
      </mesh>

      {/* ── 集气瓶 ── */}
      <group position={[collectX, 0, 0]}>
        {/* 瓶身：半径0.25 高1.0 中心y=0.5 */}
        <mesh position={[0, 0.5, 0]}>
          <cylinderGeometry args={[0.25, 0.25, 1.0, 64, 1, true]} />
          <GlassMaterial />
        </mesh>
        <mesh position={[0, 0.01, 0]}>
          <cylinderGeometry args={[0.25, 0.25, 0.02, 64]} />
          <GlassMaterial />
        </mesh>
        {/* 瓶口毛玻璃片（导管穿过） */}
        <mesh position={[0, 1.02, 0]}>
          <cylinderGeometry args={[0.26, 0.26, 0.03, 64]} />
          <meshStandardMaterial color="#dde8f0" roughness={0.5} transparent opacity={0.6} />
        </mesh>
        {/* 导管末端在瓶内y=0.4处 */}
        {reacted && <GasBubbles radius={0.18} bottom={0.42} top={0.85} />}
      </group>
    </group>
  );
}

// ─── 加热场景（铁架台 + 试管 + 酒精灯） ───
// 铁架台立柱在右(x=0.4)，试管倾斜15°被试管夹夹住，酒精灯在试管下方
// 试管底部在火焰外焰中部
function HeatingScene({ config, hasLiquid, hasMetal, reacted }: GenericSceneProps) {
  const standX = 0.4; // 铁架台立柱 x
  const tubeX = -0.1; // 试管中心 x
  const tubeScale = 0.7; // 试管缩放（加热用短试管）
  const tiltAngle = 0.262; // 15度

  // 试管缩放后尺寸：高1.6*0.7=1.12，底部偏移-0.4*0.7=-0.28
  // 试管中心y：使试管底部在火焰外焰中部（y≈0.5）
  // 试管底部y = tubeY + (-0.28)*cos(15°) = tubeY - 0.27
  // 设试管底部y=0.5 → tubeY = 0.77
  const tubeY = 0.77;
  const tubeBottomX = tubeX + (-0.28 * tubeScale / 0.7) * Math.sin(tiltAngle);
  // tubeBottomX = -0.1 + (-0.28)*sin(15°) = -0.1 - 0.072 = -0.172

  // 试管夹位置：试管中上部，倾斜后约在y=1.3
  const clampY = 1.3;

  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />

      {/* ── 铁架台 ── */}
      {/* 底座：长0.5 高0.04 宽0.2 */}
      <mesh position={[standX, 0.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.5, 0.04, 0.2]} />
        <meshStandardMaterial color="#2a2a2a" metalness={0.6} roughness={0.3} />
      </mesh>
      {/* 立柱：半径0.02 高1.8 从底座顶部到y=1.84 */}
      <mesh position={[standX, 0.94, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 1.8, 16]} />
        <meshStandardMaterial color="#2a2a2a" metalness={0.6} roughness={0.3} />
      </mesh>
      {/* 十字夹（连接立柱和试管夹） */}
      <mesh position={[(standX + tubeX) / 2, clampY, 0]} castShadow>
        <boxGeometry args={[standX - tubeX + 0.06, 0.03, 0.05]} />
        <meshStandardMaterial color="#3a3a3a" metalness={0.5} roughness={0.4} />
      </mesh>
      {/* 试管夹：夹在试管中上部 */}
      <mesh position={[tubeX, clampY, 0]} rotation={[0, 0, tiltAngle]} castShadow>
        <boxGeometry args={[0.12, 0.03, 0.05]} />
        <meshStandardMaterial color="#5a4a3a" roughness={0.6} />
      </mesh>

      {/* ── 试管（倾斜15°，被试管夹夹持） ── */}
      <group position={[tubeX, tubeY, 0]} rotation={[0, 0, tiltAngle]} scale={tubeScale}>
        <GlassTube />
        {hasLiquid && (
          <ReactiveLiquid
            initialColor={config.liquidColor ?? "#cfe0ec"}
            reactedColor={config.reactedColor}
            reacted={reacted}
            height={0.7}
            y={0.0}
          />
        )}
        {hasMetal && <MetalPiece color={config.metalColor ?? "#c0c0c0"} bottomY={-0.35} spread={0.15} />}
        {reacted && config.precipitateColor && <Precipitate color={config.precipitateColor} bottomY={-0.35} topRadius={0.1} />}
        {reacted && config.hasGas && <GasBubbles radius={0.1} bottom={-0.3} top={0.15} />}
        {config.effect === "silver-mirror" && <SilverMirror reacted={reacted} />}
      </group>

      {/* ── 酒精灯（在试管底部正下方） ── */}
      <group position={[tubeBottomX, 0, 0]}>
        <AlcoholLamp lit={true} />
      </group>
    </group>
  );
}

// ─── 电解槽场景 ──
// 长方体水槽 + 两根碳电极 + 导线 + 电池
// 槽：宽1.0 高0.7 深0.4（真实100mm×70mm×40mm）
// 电极间距0.3（x=±0.15），电极高0.8，露出液面0.1
function ElectrolysisScene({ config, hasLiquid, reacted }: { config: SceneConfig; hasLiquid: boolean; reacted: boolean }) {
  const tankW = 1.0; // 槽宽
  const tankH = 0.7; // 槽高
  const tankD = 0.4; // 槽深
  const electrodeX = 0.15; // 电极距中心的 x
  const electrodeTop = 0.85; // 电极顶部高度
  const wallT = 0.015; // 玻璃壁厚

  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />

      {/* ── 电解槽（长方体玻璃缸） ── */}
      {/* 前壁 */}
      <mesh position={[0, tankH / 2, tankD / 2]}>
        <boxGeometry args={[tankW, tankH, wallT]} />
        <GlassMaterial />
      </mesh>
      {/* 后壁 */}
      <mesh position={[0, tankH / 2, -tankD / 2]}>
        <boxGeometry args={[tankW, tankH, wallT]} />
        <GlassMaterial />
      </mesh>
      {/* 左壁 */}
      <mesh position={[-tankW / 2, tankH / 2, 0]}>
        <boxGeometry args={[wallT, tankH, tankD]} />
        <GlassMaterial />
      </mesh>
      {/* 右壁 */}
      <mesh position={[tankW / 2, tankH / 2, 0]}>
        <boxGeometry args={[wallT, tankH, tankD]} />
        <GlassMaterial />
      </mesh>
      {/* 底部 */}
      <mesh position={[0, 0.01, 0]}>
        <boxGeometry args={[tankW, 0.02, tankD]} />
        <GlassMaterial />
      </mesh>

      {/* 液体：高0.55 中心y=0.295（底部0.02 顶部0.57） */}
      {hasLiquid && (
        <mesh position={[0, 0.295, 0]}>
          <boxGeometry args={[tankW - 0.06, 0.55, tankD - 0.06]} />
          <meshStandardMaterial
            color={config.liquidColor ?? "#2f93dd"}
            transparent
            opacity={0.55}
            roughness={0.12}
            emissive={config.liquidColor ?? "#2f93dd"}
            emissiveIntensity={0.2}
          />
        </mesh>
      )}

      {/* ── 电极（碳棒） ── */}
      {/* 左电极（阴极）：底部在液体中，顶部露出液面 */}
      <mesh position={[-electrodeX, 0.45, 0]} castShadow>
        <boxGeometry args={[0.025, 0.8, 0.15]} />
        <meshStandardMaterial color="#1a1a1a" metalness={0.3} roughness={0.6} />
      </mesh>
      {/* 右电极（阳极） */}
      <mesh position={[electrodeX, 0.45, 0]} castShadow>
        <boxGeometry args={[0.025, 0.8, 0.15]} />
        <meshStandardMaterial color="#1a1a1a" metalness={0.3} roughness={0.6} />
      </mesh>

      {/* ── 导线（从电极顶部到电池） ── */}
      {/* 左水平导线：从电极到中心 */}
      <mesh position={[-electrodeX / 2, electrodeTop, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.01, 0.01, electrodeX, 8]} />
        <meshStandardMaterial color="#cc3333" />
      </mesh>
      {/* 右水平导线 */}
      <mesh position={[electrodeX / 2, electrodeTop, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.01, 0.01, electrodeX, 8]} />
        <meshStandardMaterial color="#3333cc" />
      </mesh>
      {/* 左垂直导线：连到电池 */}
      <mesh position={[-0.08, electrodeTop + 0.06, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 0.12, 8]} />
        <meshStandardMaterial color="#cc3333" />
      </mesh>
      {/* 右垂直导线 */}
      <mesh position={[0.08, electrodeTop + 0.06, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 0.12, 8]} />
        <meshStandardMaterial color="#3333cc" />
      </mesh>
      {/* 顶部水平连接（电池底部） */}
      <mesh position={[0, electrodeTop + 0.12, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.01, 0.01, 0.16, 8]} />
        <meshStandardMaterial color="#888" />
      </mesh>
      {/* 电池 */}
      <mesh position={[0, electrodeTop + 0.2, 0]}>
        <boxGeometry args={[0.15, 0.08, 0.06]} />
        <meshStandardMaterial color="#222" metalness={0.4} roughness={0.5} />
      </mesh>
      {/* 电池标签 + / - */}
      <mesh position={[-0.05, electrodeTop + 0.24, 0.031]}>
        <planeGeometry args={[0.025, 0.025]} />
        <meshBasicMaterial color="#ff4444" />
      </mesh>
      <mesh position={[0.05, electrodeTop + 0.24, 0.031]}>
        <planeGeometry args={[0.025, 0.025]} />
        <meshBasicMaterial color="#4444ff" />
      </mesh>

      {/* 电解气泡（两极各一组） */}
      {reacted && (
        <>
          <group position={[-electrodeX, 0, 0]}>
            <GasBubbles radius={0.08} bottom={0.1} top={0.5} />
          </group>
          <group position={[electrodeX, 0, 0]}>
            <GasBubbles radius={0.08} bottom={0.1} top={0.5} />
          </group>
        </>
      )}
    </group>
  );
}

// ─── 原电池场景（铜锌原电池） ──
// 烧杯（250mL）+ 锌片(左) + 铜片(右) + 导线 + 电流计
// 烧杯：半径0.3 高1.0（与BeakerScene一致）
// 电极间距0.3（x=±0.15），电极高0.9
function CellScene({ config, hasLiquid, hasMetal, reacted }: GenericSceneProps) {
  const electrodeX = 0.15;
  const electrodeTop = 0.95;
  const meterY = 1.15;

  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />

      {/* ── 烧杯（250mL，与BeakerScene统一尺寸） ── */}
      <mesh position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.3, 0.28, 1.0, 64, 1, true]} />
        <GlassMaterial />
      </mesh>
      <mesh position={[0, 0.01, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 0.02, 64]} />
        <GlassMaterial />
      </mesh>
      {/* 烧杯嘴 */}
      <mesh position={[0.31, 0.98, 0]} rotation={[0, 0, -Math.PI / 3.5]}>
        <boxGeometry args={[0.08, 0.05, 0.12]} />
        <GlassMaterial />
      </mesh>

      {/* 液体（稀硫酸） */}
      {hasLiquid && (
        <ReactiveLiquid
          initialColor={config.liquidColor ?? "#e8f0f5"}
          reactedColor={config.reactedColor}
          reacted={reacted}
          radius={0.26}
          height={0.7}
          y={0.37}
        />
      )}

      {/* ── 锌片（左，负极） ── */}
      <mesh position={[-electrodeX, 0.5, 0]} castShadow>
        <boxGeometry args={[0.02, 0.9, 0.2]} />
        <meshStandardMaterial color="#9aa3ad" metalness={0.7} roughness={0.4} />
      </mesh>
      {/* 锌片接线柱 */}
      <mesh position={[-electrodeX, electrodeTop + 0.04, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.08, 8]} />
        <meshStandardMaterial color="#9aa3ad" metalness={0.7} roughness={0.4} />
      </mesh>

      {/* ── 铜片（右，正极） ── */}
      <mesh position={[electrodeX, 0.5, 0]} castShadow>
        <boxGeometry args={[0.02, 0.9, 0.2]} />
        <meshStandardMaterial color="#b87333" metalness={0.8} roughness={0.3} />
      </mesh>
      {/* 铜片接线柱 */}
      <mesh position={[electrodeX, electrodeTop + 0.04, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.08, 8]} />
        <meshStandardMaterial color="#b87333" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* ── 导线 ── */}
      {/* 左水平：从锌片顶部到中心左侧 */}
      <mesh position={[-electrodeX / 2, electrodeTop + 0.08, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.01, 0.01, electrodeX, 8]} />
        <meshStandardMaterial color="#cc3333" />
      </mesh>
      {/* 右水平：从铜片顶部到中心右侧 */}
      <mesh position={[electrodeX / 2, electrodeTop + 0.08, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.01, 0.01, electrodeX, 8]} />
        <meshStandardMaterial color="#3333cc" />
      </mesh>
      {/* 左垂直：连到电流计 */}
      <mesh position={[-0.08, electrodeTop + 0.14, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 0.12, 8]} />
        <meshStandardMaterial color="#cc3333" />
      </mesh>
      {/* 右垂直 */}
      <mesh position={[0.08, electrodeTop + 0.14, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 0.12, 8]} />
        <meshStandardMaterial color="#3333cc" />
      </mesh>
      {/* 顶部水平连接 */}
      <mesh position={[0, electrodeTop + 0.2, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.01, 0.01, 0.16, 8]} />
        <meshStandardMaterial color="#888" />
      </mesh>

      {/* ── 电流计 ── */}
      <mesh position={[0, meterY, 0]}>
        <boxGeometry args={[0.18, 0.1, 0.06]} />
        <meshStandardMaterial color="#333" metalness={0.4} roughness={0.5} />
      </mesh>
      {/* 电流计表盘 */}
      <mesh position={[0, meterY, 0.031]}>
        <circleGeometry args={[0.035, 32]} />
        <meshStandardMaterial color="#f0f0e0" emissive="#888800" emissiveIntensity={0.2} />
      </mesh>

      {/* 锌片上产氢气泡 */}
      {reacted && (
        <group position={[-electrodeX, 0, 0]}>
          <GasBubbles radius={0.1} bottom={0.1} top={0.5} />
        </group>
      )}
    </group>
  );
}

// ─── 焰色反应场景 ──
// 酒精灯 + 铂丝（蘸样品在火焰中灼烧） + 钴玻璃
// 铂丝从右上方伸入火焰外焰中部，钴玻璃在右侧供观察
function FlameScene({ config, reacted }: { config: SceneConfig; reacted: boolean }) {
  const flameRef = useRef<Mesh>(null);
  const targetColor = useMemo(() => new Color(config.flameColor ?? "#ffd700"), [config.flameColor]);
  const matRef = useRef<MeshStandardMaterial>(null);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    if (flameRef.current) {
      flameRef.current.scale.y = 1 + Math.sin(t * 10) * 0.12;
      flameRef.current.scale.x = 1 + Math.cos(t * 7) * 0.06;
    }
    if (matRef.current && reacted) {
      matRef.current.color.lerp(targetColor, Math.min(1, dt * 0.8));
      matRef.current.emissive.lerp(targetColor, Math.min(1, dt * 0.8));
    }
  });

  return (
    <group position={[0, -0.95, 0]}>
      <LabBench />

      {/* ── 酒精灯 ── */}
      <group position={[0, 0, 0]}>
        {/* 灯身：半径0.15 高0.35 */}
        <mesh position={[0, 0.175, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.16, 0.35, 32]} />
          <meshStandardMaterial color="#4a4a5a" roughness={0.3} metalness={0.3} />
        </mesh>
        {/* 灯口 */}
        <mesh position={[0, 0.39, 0]}>
          <cylinderGeometry args={[0.05, 0.06, 0.08, 16]} />
          <meshStandardMaterial color="#8a7a3a" roughness={0.35} metalness={0.5} />
        </mesh>
        {/* 外焰：高0.7 底部在灯口上方 */}
        <mesh ref={flameRef} position={[0, 0.78, 0]}>
          <coneGeometry args={[0.16, 0.7, 16]} />
          <meshStandardMaterial
            ref={matRef}
            color={reacted ? config.flameColor ?? "#ffd700" : "#ff8800"}
            emissive={reacted ? config.flameColor ?? "#ffd700" : "#ff6600"}
            emissiveIntensity={2.5}
            transparent
            opacity={0.75}
          />
        </mesh>
        {/* 内焰 */}
        <mesh position={[0, 0.66, 0]}>
          <coneGeometry args={[0.07, 0.45, 16]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffff00" emissiveIntensity={3} transparent opacity={0.65} />
        </mesh>
        <pointLight position={[0, 0.75, 0]} intensity={1} distance={4} color={reacted ? config.flameColor ?? "#ffd700" : "#ffaa44"} />
      </group>

      {/* ── 铂丝（从右上方伸入外焰中部） ── */}
      {/* 外焰中心约在y=0.78，铂丝杆从x=0.3伸入到x=0.05 */}
      <mesh position={[0.17, 0.85, 0]} rotation={[0, 0, -Math.PI / 2.3]} castShadow>
        <cylinderGeometry args={[0.006, 0.006, 0.35, 8]} />
        <meshStandardMaterial color="#cccccc" metalness={0.9} roughness={0.2} />
      </mesh>
      {/* 铂丝环（在火焰中） */}
      <mesh position={[0.04, 0.78, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.02, 0.004, 8, 32]} />
        <meshStandardMaterial color="#cccccc" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* ── 蓝色钴玻璃（在火焰右侧，观察者透过观察） ── */}
      <mesh position={[0.5, 0.65, 0.15]} rotation={[0, -0.5, 0]}>
        <boxGeometry args={[0.015, 0.35, 0.25]} />
        <meshStandardMaterial color="#0066cc" transparent opacity={0.35} />
      </mesh>
    </group>
  );
}
