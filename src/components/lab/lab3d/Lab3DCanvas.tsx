"use client";

// 3D 实验台画布：R3F Canvas + 灯光 + 轨道控制器，按 slug 选择 3D 场景。
// 复用 labStore 状态与现有交互逻辑（加试剂/混合/清空），让 3D 与 2D 共享同一实验进程。
import { Suspense, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Environment, Lightformer, ContactShadows } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as THREE from "three";
import { useLabStore } from "../labStore";
import { resolveSubstance } from "../reagents";
import { IronCopperScene } from "./IronCopperScene";
import { ZincAcidScene } from "./ZincAcidScene";
import TitrationLab from "./TitrationLab";
import { SodiumWaterScene } from "./SodiumWaterScene";
import { GenericScene } from "./GenericScene";
import { getSceneConfig } from "./sceneConfig";

export default function Lab3DCanvas({
  slug,
  reagents,
}: {
  slug: string;
  reagents: string[];
}) {
  const { contents, result, readings, addReagent, setTemperature, mix, reset } = useLabStore();
  const has = (f: string) => contents.some((c) => c.formula === f);
  const reactedNow = Boolean(result?.reacted);

  // 钠与水实验：爆炸交互状态
  const [isExploded, setIsExploded] = useState(false);
  const naCountRef = useRef(0);

  // 通用实验失败状态（用于有 hazard 配置的实验）
  const [isFailed, setIsFailed] = useState(false);
  const addCountRef = useRef(0); // 试剂累计加入次数（用于 excess 触发）
  const currentConfig = useMemo(() => getSceneConfig(slug), [slug]);

  // 高温爆炸判定：钠与水实验中，温度超过 85℃ 且容器内有钠和水 → 爆炸
  useEffect(() => {
    if (slug === "sodium-water" && !isExploded) {
      const hasNa = contents.some((c) => c.formula === "Na");
      const hasWater = contents.some((c) => c.formula === "H2O");
      if (hasNa && hasWater && readings.temperature >= 85) {
        setIsExploded(true);
      }
    }
  }, [slug, isExploded, contents, readings.temperature]);

  // 通用 hazard 触发检测：根据 config.hazardCondition 检测
  useEffect(() => {
    if (!currentConfig.hazard || isFailed) return;
    const cond = currentConfig.hazardCondition;
    const threshold = currentConfig.hazardThreshold ?? 99;

    if (cond === "overheat" && readings.temperature >= threshold) {
      // 加热类实验：温度超阈值且已有试剂 → 失败
      if (contents.length > 0) setIsFailed(true);
    }
    if (cond === "excess" && addCountRef.current >= threshold) {
      // 过量类实验：加入次数达阈值 → 失败
      setIsFailed(true);
    }
  }, [currentConfig, isFailed, readings.temperature, contents.length]);

  // 包装 addReagent：在 sodium-water 场景下跟踪钠块加入次数，通用实验累计加入次数
  const addReagentTracked = useCallback(
    (label: string) => {
      const substance = resolveSubstance(label);
      if (slug === "sodium-water" && substance.formula === "Na") {
        naCountRef.current += 1;
        const hasWater = contents.some((c) => c.formula === "H2O");
        // 爆炸条件：钠块>2 或 高温下加入钠（温度>=60℃）
        if (naCountRef.current > 2 || (hasWater && readings.temperature >= 60)) {
          setIsExploded(true);
          return;
        }
      }
      // 通用实验：累计加入次数（用于 excess 触发）
      if (currentConfig.hazard && currentConfig.hazardCondition === "excess") {
        addCountRef.current += 1;
        if (addCountRef.current >= (currentConfig.hazardThreshold ?? 99)) {
          setIsFailed(true);
          return;
        }
      }
      addReagent(substance);
    },
    [addReagent, slug, contents, readings.temperature, currentConfig],
  );

  // 清空时重置爆炸/失败状态
  useEffect(() => {
    if (contents.length === 0) {
      setIsExploded(false);
      setIsFailed(false);
      naCountRef.current = 0;
      addCountRef.current = 0;
    }
  }, [contents.length]);

  // 相机抖动控制：用 ref 向子组件传递爆炸状态
  const shakeActiveRef = useRef(false);
  const shakeTimeRef = useRef(0);

  useEffect(() => {
    if (isExploded || (isFailed && currentConfig.hazard === "explosion")) {
      shakeActiveRef.current = true;
      shakeTimeRef.current = 0;
    }
  }, [isExploded, isFailed, currentConfig.hazard]);

  // 相机抖动组件：在 R3F 场景内运行 useFrame
  function CameraShake() {
    const { camera } = useThree();
    const controlsRef = useRef<any>(null);
    const originRef = useRef<THREE.Vector3 | null>(null);
    const targetOriginRef = useRef<THREE.Vector3 | null>(null);
    const seedRef = useRef(Math.random() * 1000);

    return (
      <>
        <OrbitControls
          ref={controlsRef}
          enablePan={false}
          target={[0, 0.2, 0]}
          minDistance={3.5}
          maxDistance={9}
          minPolarAngle={Math.PI / 6}
          maxPolarAngle={Math.PI / 2.2}
        />
        <ShakeLoop
          camera={camera}
          controlsRef={controlsRef}
          originRef={originRef}
          targetOriginRef={targetOriginRef}
          seedRef={seedRef}
        />
      </>
    );
  }

  function ShakeLoop({
    camera,
    controlsRef,
    originRef,
    targetOriginRef,
    seedRef,
  }: {
    camera: any;
    controlsRef: any;
    originRef: any;
    targetOriginRef: any;
    seedRef: any;
  }) {
    useFrame((_, dt) => {
      const controls = controlsRef.current;
      if (!controls) return;

      // 保存初始相机位置和 target（只在抖动开始前和结束后保存）
      if (!shakeActiveRef.current) {
        if (!originRef.current) originRef.current = camera.position.clone();
        if (!targetOriginRef.current) targetOriginRef.current = controls.target.clone();
        shakeTimeRef.current = 0;
        return;
      }

      // 初始化 origin（抖动开始的第一帧）
      if (shakeTimeRef.current === 0) {
        originRef.current = camera.position.clone();
        targetOriginRef.current = controls.target.clone();
      }
      shakeTimeRef.current += dt;
      const t = shakeTimeRef.current;

      // 抖动时长 2.5 秒，指数衰减
      const shakeDuration = 2.5;
      if (t > shakeDuration) {
        // 复位
        if (originRef.current) camera.position.copy(originRef.current);
        if (targetOriginRef.current) controls.target.copy(targetOriginRef.current);
        controls.update();
        shakeActiveRef.current = false;
        return;
      }

      // 衰减系数：从 1 到 0（前 0.4 秒保持满强度强震，之后指数衰减）
      const rawDecay = t < 0.4 ? 1 : Math.pow(1 - (t - 0.4) / (shakeDuration - 0.4), 2);

      // 最大抖动幅度（单位）：相机平移 1.5，target 平移 0.85
      const posAmp = 1.5 * rawDecay;
      const tgtAmp = 0.85 * rawDecay;

      const seed = seedRef.current;
      // 用三角函数 + 不同频率生成伪随机抖动（系数已加大）
      const nx =
        Math.sin(t * 45 + seed) * 0.6 +
        Math.sin(t * 95 + seed * 1.7) * 0.4 +
        Math.sin(t * 180 + seed * 0.3) * 0.3;
      const ny =
        Math.sin(t * 55 + seed * 2.1) * 0.6 +
        Math.sin(t * 115 + seed * 0.9) * 0.4 +
        Math.sin(t * 165 + seed * 1.3) * 0.3;
      const nz =
        Math.sin(t * 65 + seed * 3.3) * 0.6 +
        Math.sin(t * 125 + seed * 2.7) * 0.4 +
        Math.sin(t * 145 + seed * 0.5) * 0.3;

      if (originRef.current && targetOriginRef.current) {
        camera.position.x = originRef.current.x + nx * posAmp;
        camera.position.y = originRef.current.y + ny * posAmp * 0.7;
        camera.position.z = originRef.current.z + nz * posAmp;

        controls.target.x = targetOriginRef.current.x + nx * tgtAmp;
        controls.target.y = targetOriginRef.current.y + ny * tgtAmp * 0.7;
        controls.target.z = targetOriginRef.current.z + nz * tgtAmp;

        controls.update();
      }
    });
    return null;
  }

  // 滴定实验使用独立的 TitrationLab 组件（自带控制面板和逻辑）
  if (slug === "acid-base-titration") {
    return <TitrationLab />;
  }

  // 各实验在 Canvas 外计算派生状态后构造场景
  function renderScene() {
    switch (slug) {
      case "iron-copper-sulfate":
        return (
          <IronCopperScene
            hasFe={has("Fe")}
            hasLiquid={has("CuSO4") || contents.length > 0}
            reacted={reactedNow && has("Fe") && has("CuSO4")}
          />
        );
      case "h2-from-zinc":
        return (
          <ZincAcidScene
            hasMetal={has("Zn")}
            hasLiquid={has("H2SO4") || contents.length > 0}
            reacted={reactedNow && has("Zn") && has("H2SO4")}
          />
        );
      case "sodium-water":
        return (
          <SodiumWaterScene
            hasWater={has("H2O") || contents.length > 0}
            hasNa={has("Na")}
            reacted={reactedNow && has("Na") && (has("H2O") || contents.length > 0)}
            isExploded={isExploded}
            onExplosionComplete={() => setIsExploded(false)}
          />
        );
      default: {
        // 通用场景：根据 sceneConfig 配置渲染对应容器与反应现象
        const config = getSceneConfig(slug);
        return (
          <GenericScene
            config={config}
            hasLiquid={contents.length > 0}
            hasMetal={contents.some((c) =>
              ["Fe", "Zn", "Cu", "Mg", "Al", "Na"].includes(c.formula),
            )}
            reacted={reactedNow}
            failed={isFailed}
            onHazardComplete={() => setIsFailed(false)}
            ph={readings.ph}
            hasPHPaper={slug === "ph-measurement" || contents.some((c) => c.formula === "ph-paper")}
            exothermic={result?.thermal === "exothermic"}
          />
        );
      }
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-[180px_1fr]">
      {/* 试剂 + 操作 */}
      <aside className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground/70">试剂</h3>
        {reagents.map((label) => {
          const inUse = contents.some(
            (c) => c.formula === resolveSubstance(label).formula,
          );
          return (
            <button
              key={label}
              type="button"
              onClick={() => addReagentTracked(label)}
              className={`rounded-xl border px-3 py-2 text-left text-sm transition-all active:scale-[0.98] ${
                inUse
                  ? "border-brand-400/50 bg-brand-500/8"
                  : "border-foreground/15 bg-surface/70 hover:border-brand-400/50"
              }`}
            >
              {label}
              {inUse ? " ✓" : ""}
            </button>
          );
        })}
        {/* 温度控制：加热/冷却 */}
        {slug === "sodium-water" && (
          <div className="mt-3 rounded-lg border border-foreground/15 bg-surface/50 p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="text-foreground/70">🌡 温度</span>
              <span className={`font-mono font-semibold ${readings.temperature >= 85 ? 'text-rose-500' : readings.temperature >= 60 ? 'text-amber-500' : 'text-foreground'}`}>
                {readings.temperature}℃
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={readings.temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="w-full accent-brand-500"
            />
            {readings.temperature >= 85 && (
              <p className="mt-1 text-xs text-rose-500">⚠ 高温危险！</p>
            )}
          </div>
        )}
        <div className="mt-2 flex flex-col gap-2">
          <button
            type="button"
            onClick={mix}
            disabled={contents.length < 2}
            className="rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-3 py-2 text-sm font-medium text-white shadow-soft transition-all hover:shadow-glow disabled:opacity-40"
          >
            混合反应
          </button>
          <button
            type="button"
            onClick={reset}
            className="rounded-xl border border-foreground/20 px-3 py-2 text-sm transition-colors hover:border-brand-400/50"
          >
            清空
          </button>
        </div>
        {result?.reacted && (
          <p className="mt-1 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {result.description}
          </p>
        )}
      </aside>

      {/* 3D 画布 */}
      <div className="relative h-[520px] overflow-hidden rounded-2xl bg-gradient-to-b from-[#dfe7ee] to-[#c2cdd6]">
        <Canvas
          shadows
          camera={{ position: [2.8, 2.0, 4.4], fov: 40 }}
          dpr={[1, 2]}
          gl={{ antialias: true, alpha: false }}
        >
          <color attach="background" args={["#d3dce4"]} />
          <ambientLight intensity={0.85} />
          <directionalLight
            position={[4, 7, 4]}
            intensity={2}
            castShadow
            shadow-mapSize={[2048, 2048]}
            shadow-camera-near={0.5}
            shadow-camera-far={20}
          />
          <Suspense fallback={null}>
            {renderScene()}
            {/* 程序化环境光：自发光面光源构成反射环境，无需外网 HDR */}
            <Environment resolution={256}>
              <Lightformer intensity={2} position={[0, 3, 2]} scale={[4, 4, 1]} color="#ffffff" />
              <Lightformer intensity={1.2} position={[-3, 1, 1]} scale={[3, 3, 1]} color="#bcd8ff" />
              <Lightformer intensity={1} position={[3, 1, -1]} scale={[3, 3, 1]} color="#ffe6c4" />
            </Environment>
            <ContactShadows position={[0, -0.94, 0]} opacity={0.35} scale={10} blur={2.6} far={4} />
            <EffectComposer>
              <Bloom luminanceThreshold={0.8} intensity={0.35} mipmapBlur radius={0.5} />
            </EffectComposer>
          </Suspense>
          <CameraShake />
        </Canvas>
        {(isExploded || (isFailed && currentConfig.hazard === "explosion")) && <ScreenCrackOverlay />}
      </div>
      {/* 画布外的操作提示 / 安全警示，避免遮挡 3D 场景 */}
      <p className="text-center text-xs text-foreground/50">拖拽旋转视角 · 滚轮缩放</p>
      {isExploded && slug === "sodium-water" && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          <div className="mb-1 font-semibold">⚠ 操作不当 · 爆炸！</div>
          <div className="opacity-90">
            高温/过量钠 → 反应失控 → 氢气燃烧 → 烧杯炸裂。
          </div>
          <div className="mt-1 text-xs opacity-75">
            正确操作：用小刀切取绿豆大小的钠，低温下缓慢伸入水中，避免高温加热。
          </div>
          <button
            type="button"
            onClick={() => {
              reset();
              setIsExploded(false);
              naCountRef.current = 0;
            }}
            className="mt-2 rounded-lg bg-rose-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-rose-700"
          >
            重新实验
          </button>
        </div>
      )}
      {isFailed && currentConfig.hazard && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          <div className="mb-1 font-semibold">
            ⚠ 操作不当 · {currentConfig.hazard === "explosion" ? "爆炸" : currentConfig.hazard === "fire" ? "起火" : "喷溅"}！
          </div>
          <div className="opacity-90">
            {currentConfig.hazard === "explosion" && "反应失控，产生大量气体与热量，容器炸裂。"}
            {currentConfig.hazard === "fire" && "温度过高引燃可燃物，火势蔓延。"}
            {currentConfig.hazard === "eruption" && "反应剧烈，液体沸腾喷溅飞出容器。"}
          </div>
          <div className="mt-1 text-xs opacity-75">
            正确操作：{
              currentConfig.hazardCondition === "overheat"
                ? "控制加热温度，避免过热。"
                : currentConfig.hazardCondition === "excess"
                  ? "控制试剂用量，分次少量加入。"
                  : "注意试剂添加顺序，避免混合过快。"
            }
          </div>
          <button
            type="button"
            onClick={() => {
              reset();
              setIsFailed(false);
              addCountRef.current = 0;
            }}
            className="mt-2 rounded-lg bg-rose-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-rose-700"
          >
            重新实验
          </button>
        </div>
      )}
    </div>
  );
}

// 屏幕裂纹覆盖层：爆炸时显示，用 Canvas 绘制真实蜘蛛网式碎裂纹理
function ScreenCrackOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    // 用 requestAnimationFrame 确保 DOM 布局完成后再测量尺寸
    const rafId = requestAnimationFrame(() => {
      const rect = container.getBoundingClientRect();
      let w = rect.width;
      let h = rect.height;

      // 兜底：如果尺寸为 0（极少见），使用父容器
      if (w < 10 || h < 10) {
        const parent = container.parentElement;
        if (parent) {
          const pr = parent.getBoundingClientRect();
          w = pr.width;
          h = pr.height;
        }
      }
      if (w < 10 || h < 10) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;

      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);

      const cx = w / 2;
      const cy = h / 2;
      const maxR = Math.sqrt(cx * cx + cy * cy) * 1.1;

      const crackData = generateShatterCracks(cx, cy, maxR, w, h);
      drawShatter(ctx, crackData, cx, cy);
    });

    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-10"
      style={{ animation: "screenCrackFade 3.2s ease-out forwards" }}
    >
      <canvas ref={canvasRef} className="h-full w-full" />
      <style>{`
        @keyframes screenCrackFade {
          0% { opacity: 0; }
          3% { opacity: 1; }
          80% { opacity: 0.8; }
          100% { opacity: 0; }
        }
      `}</style>
    </div>
  );
}

// ─── 裂纹生成算法：真实蜘蛛网式碎裂 ───
interface CrackBranch {
  points: [number, number][];
  depth: number; // 0=主裂纹, 1=次裂纹, 2=细微裂纹
  thickness: number;
  opacity: number;
}

interface ShatterData {
  branches: CrackBranch[];
  rings: { points: [number, number][]; thickness: number; opacity: number }[];
  centerBurst: { x: number; y: number; r: number };
}

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return s / 2147483647;
  };
}

function generateShatterCracks(
  cx: number,
  cy: number,
  maxR: number,
  w: number,
  h: number,
): ShatterData {
  const rand = seededRandom(42);
  const branches: CrackBranch[] = [];

  // 1. 主辐射裂纹：12条（不均匀分布）
  const mainCount = 12;
  const angles: number[] = [];
  for (let i = 0; i < mainCount; i++) {
    const baseAngle = (i / mainCount) * Math.PI * 2;
    // 添加随机偏移，使分布不完美对称
    const offset = (rand() - 0.5) * 0.25;
    angles.push(baseAngle + offset);
  }
  // 按角度排序
  angles.sort((a, b) => a - b);

  // 每条主裂纹由多段折线组成（模拟不规则路径）
  for (let i = 0; i < angles.length; i++) {
    const angle = angles[i];
    const nextAngle = angles[(i + 1) % angles.length];
    // 裂纹长度：0.7~1.0倍maxR，近中心处较长
    const lenFactor = 0.75 + rand() * 0.25;
    const endX = cx + Math.cos(angle) * maxR * lenFactor;
    const endY = cy + Math.sin(angle) * maxR * lenFactor;

    // 生成折线段：从中心向外，每段有轻微角度偏移
    const points: [number, number][] = [[cx, cy]];
    const segments = 8 + Math.floor(rand() * 5);
    let prevAngle = angle;
    for (let s = 1; s <= segments; s++) {
      const t = s / segments;
      // 越靠近中心偏移越小，越向外偏移越大
      const jitter = (1 - t) * 0.02 + rand() * 0.08;
      const newAngle = angle + (rand() - 0.5) * jitter * 2;
      const r = maxR * lenFactor * t;
      const x = cx + Math.cos(newAngle) * r;
      const y = cy + Math.sin(newAngle) * r;
      points.push([x, y]);
      prevAngle = newAngle;

      // 从主裂纹分出次级裂纹
      if (t > 0.15 && t < 0.7 && rand() < 0.4) {
        const branchCount = 1 + Math.floor(rand() * 2);
        for (let b = 0; b < branchCount; b++) {
          const branchAngle = newAngle + (rand() > 0.5 ? 1 : -1) * (0.3 + rand() * 0.5);
          const branchLen = maxR * (0.15 + rand() * 0.25) * (1 - t * 0.5);
          const bp: [number, number][] = [[x, y]];
          const bSegs = 3 + Math.floor(rand() * 3);
          for (let bs = 1; bs <= bSegs; bs++) {
            const bt = bs / bSegs;
            const br = branchLen * bt;
            const ba = branchAngle + (rand() - 0.5) * 0.15;
            bp.push([x + Math.cos(ba) * br, y + Math.sin(ba) * br]);
          }
          branches.push({
            points: bp,
            depth: 1,
            thickness: 0.8 + rand() * 0.6,
            opacity: 0.55 + rand() * 0.25,
          });
        }
      }

      // 从次级裂纹再分出细微裂纹
      if (t > 0.3 && t < 0.6 && rand() < 0.25) {
        const microAngle = newAngle + (rand() > 0.5 ? 1 : -1) * 0.6;
        const microLen = maxR * (0.08 + rand() * 0.12);
        const mp: [number, number][] = [[x, y]];
        const mSegs = 2 + Math.floor(rand() * 2);
        for (let ms = 1; ms <= mSegs; ms++) {
          const mt = ms / mSegs;
          const mr = microLen * mt;
          const ma = microAngle + (rand() - 0.5) * 0.2;
          mp.push([x + Math.cos(ma) * mr, y + Math.sin(ma) * mr]);
        }
        branches.push({
          points: mp,
          depth: 2,
          thickness: 0.3 + rand() * 0.3,
          opacity: 0.3 + rand() * 0.2,
        });
      }
    }
    points.push([endX, endY]);

    // 主裂纹：近中心粗，向外细
    branches.push({
      points,
      depth: 0,
      thickness: 2.2,
      opacity: 0.95,
    });
  }

  // 2. 环形交叉裂纹（蜘蛛网线）：6圈不规则环
  const rings: ShatterData["rings"] = [];
  const ringCount = 6;
  for (let r = 0; r < ringCount; r++) {
    const ringR = maxR * (0.12 + (r / ringCount) * 0.75);
    // 每圈由多段弧线组成，在主裂纹之间形成交叉
    const ringPoints: [number, number][] = [];
    const steps = 24 + r * 4;
    for (let s = 0; s <= steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      // 半径有轻微波动，模拟不规则环形
      const wobble = 1 + Math.sin(a * (3 + r)) * 0.04 + (rand() - 0.5) * 0.03;
      const rr = ringR * wobble;
      ringPoints.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    const thickness = 1.2 - r * 0.15;
    const opacity = 0.7 - r * 0.08;
    rings.push({ points: ringPoints, thickness, opacity });
  }

  // 3. 中心爆裂区
  const centerBurst = { x: cx, y: cy, r: maxR * 0.06 };

  return { branches, rings, centerBurst };
}

function drawShatter(
  ctx: CanvasRenderingContext2D,
  data: ShatterData,
  cx: number,
  cy: number,
) {
  // 先绘制环形交叉裂纹（在下层）
  for (const ring of data.rings) {
    ctx.beginPath();
    ctx.moveTo(ring.points[0][0], ring.points[0][1]);
    for (let i = 1; i < ring.points.length; i++) {
      ctx.lineTo(ring.points[i][0], ring.points[i][1]);
    }
    ctx.closePath();
    ctx.strokeStyle = `rgba(230, 235, 245, ${ring.opacity})`;
    ctx.lineWidth = ring.thickness;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // 发光效果
    ctx.shadowColor = "rgba(200, 210, 230, 0.4)";
    ctx.shadowBlur = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // 绘制辐射裂纹（在上层）
  for (const b of data.branches) {
    ctx.beginPath();
    ctx.moveTo(b.points[0][0], b.points[0][1]);
    for (let i = 1; i < b.points.length; i++) {
      ctx.lineTo(b.points[i][0], b.points[i][1]);
    }

    // 主裂纹：近中心粗 -> 向外渐变细
    if (b.depth === 0) {
      // 用 path 分段绘制，实现近粗远细
      const pts = b.points;
      for (let i = 1; i < pts.length; i++) {
        const t = i / pts.length;
        const thickness = b.thickness * (1 - t * 0.6);
        ctx.beginPath();
        ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
        ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.strokeStyle = `rgba(240, 245, 255, ${b.opacity * (1 - t * 0.3)})`;
        ctx.lineWidth = thickness;
        ctx.lineCap = "round";
        ctx.shadowColor = "rgba(255, 255, 255, 0.5)";
        ctx.shadowBlur = 4;
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    } else {
      ctx.strokeStyle = `rgba(220, 228, 240, ${b.opacity})`;
      ctx.lineWidth = b.thickness;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = "rgba(200, 210, 230, 0.3)";
      ctx.shadowBlur = 2;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  // 中心爆裂区
  const { centerBurst } = data;
  // 外圈碎裂
  ctx.beginPath();
  ctx.arc(centerBurst.x, centerBurst.y, centerBurst.r * 2.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
  ctx.fill();

  // 中圈
  ctx.beginPath();
  ctx.arc(centerBurst.x, centerBurst.y, centerBurst.r * 1.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
  ctx.fill();

  // 核心白亮
  ctx.beginPath();
  ctx.arc(centerBurst.x, centerBurst.y, centerBurst.r * 0.8, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
  ctx.fill();

  // 中心高光
  ctx.beginPath();
  ctx.arc(centerBurst.x, centerBurst.y, centerBurst.r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
  ctx.fill();

  // 碎裂缺口：在中心周围随机画一些小三角形
  const rand = seededRandom(99);
  for (let i = 0; i < 8; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = centerBurst.r * (1 + rand() * 1.5);
    const size = centerBurst.r * (0.3 + rand() * 0.5);
    const px = centerBurst.x + Math.cos(angle) * dist;
    const py = centerBurst.y + Math.sin(angle) * dist;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(angle + 0.5) * size, py + Math.sin(angle + 0.5) * size);
    ctx.lineTo(px + Math.cos(angle - 0.3) * size, py + Math.sin(angle - 0.3) * size);
    ctx.closePath();
    ctx.fillStyle = `rgba(255, 255, 255, ${0.05 + rand() * 0.1})`;
    ctx.fill();
  }
}
