"use client";

// 酸碱中和滴定 - 3D 实验台主组件
// 包含：3D 场景渲染 + 控制面板（滴定管读数、pH计、滴定曲线、操作按钮）
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Environment, Lightformer, ContactShadows } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { Suspense } from "react";
import { TitrationScene } from "./TitrationScene";

// 常量
const BURETTE_TOTAL = 50; // 滴定管总容量 mL
const NAOH_VOLUME = 20; // 待测 NaOH 溶液体积 mL
const NAOH_CONCENTRATION = 0.1; // 待测 NaOH 浓度 mol/L (实际值，学生需要通过滴定计算)
const HCl_CONCENTRATION = 0.1; // 标准盐酸浓度 mol/L
const PHENOLPHTHALEIN_RANGE = { min: 8.2, max: 10.0 }; // 酚酞变色范围

// 滴定数据点
interface TitrationPoint {
  volume: number; // 加入 HCl 体积 mL
  ph: number;
}

// 计算滴定 pH 曲线
function calculatePH(hclAddedMl: number): number {
  const naohMoles = NAOH_CONCENTRATION * NAOH_VOLUME / 1000; // 0.002 mol
  const hclMoles = HCl_CONCENTRATION * hclAddedMl / 1000;
  const totalVolume = (NAOH_VOLUME + hclAddedMl) / 1000;

  if (hclAddedMl < 20) {
    // NaOH 过量
    const ohMoles = naohMoles - hclMoles;
    const ohConc = ohMoles / totalVolume;
    const ph = 14 - (-Math.log10(ohConc));
    return Math.min(14, Math.max(0, ph));
  } else if (hclAddedMl === 20) {
    // 等当点 (pH=7, 但实际由于水解略偏碱)
    return 7;
  } else {
    // HCl 过量
    const hExcess = hclMoles - naohMoles;
    const hConc = hExcess / totalVolume;
    const ph = -Math.log10(hConc);
    return Math.min(14, Math.max(0, ph));
  }
}

// pH 描述
function describePH(ph: number): string {
  if (ph >= 13) return "强碱性";
  if (ph >= 11) return "碱性";
  if (ph >= 9) return "弱碱性";
  if (ph >= 7) return "中性";
  if (ph >= 5) return "弱酸性";
  if (ph >= 3) return "酸性";
  return "强酸性";
}

export default function TitrationLab() {
  // 实验状态
  const [step, setStep] = useState<"init" | "titrating" | "finished">("init");
  const [hasFlaskLiquid, setHasFlaskLiquid] = useState(false);
  const [hasPhenolphthalein, setHasPhenolphthalein] = useState(false);
  const [buretteLevel, setBuretteLevel] = useState(1); // 0-1, 1=满50mL
  const [hclAdded, setHclAdded] = useState(0); // 已加入锥形瓶的 HCl 体积 mL
  const [stopcockOpening, setStopcockOpening] = useState(0); // 旋塞开度 0-100%
  const [shaking, setShaking] = useState(false);
  const [endpointReached, setEndpointReached] = useState(false);
  const [titrationCurve, setTitrationCurve] = useState<TitrationPoint[]>([]);
  const [readingLocked, setReadingLocked] = useState<number | null>(null); // 终点读数
  const [message, setMessage] = useState<string>("");
  const [isDripping, setIsDripping] = useState(false);

  // 定时器引用
  const dripTimer = useRef<number | null>(null);

  // Refs 用于在 interval 中读取最新状态，避免嵌套 setState
  const buretteLevelRef = useRef(1);
  const hclAddedRef = useRef(0);
  const stopcockOpeningRef = useRef(0);
  const hasFlaskLiquidRef = useRef(false);
  const stepRef = useRef<"init" | "titrating" | "finished">("init");
  const hasPhenolphthaleinRef = useRef(false);
  const endpointReachedRef = useRef(false);
  const titrationCurveRef = useRef<TitrationPoint[]>([]);
  const isDrippingRef = useRef(false);

  // 同步 refs
  useEffect(() => { buretteLevelRef.current = buretteLevel; }, [buretteLevel]);
  useEffect(() => { hclAddedRef.current = hclAdded; }, [hclAdded]);
  useEffect(() => { stopcockOpeningRef.current = stopcockOpening; }, [stopcockOpening]);
  useEffect(() => { hasFlaskLiquidRef.current = hasFlaskLiquid; }, [hasFlaskLiquid]);
  useEffect(() => { stepRef.current = step; }, [step]);
  useEffect(() => { hasPhenolphthaleinRef.current = hasPhenolphthalein; }, [hasPhenolphthalein]);
  useEffect(() => { endpointReachedRef.current = endpointReached; }, [endpointReached]);
  useEffect(() => { titrationCurveRef.current = titrationCurve; }, [titrationCurve]);
  useEffect(() => { isDrippingRef.current = isDripping; }, [isDripping]);

  const currentPH = hasFlaskLiquid ? calculatePH(hclAdded) : 0;
  const currentBuretteReading = hclAdded; // 从滴定管放出的体积

  // 获取待测液（移液管取液 + 滴酚酞）
  const handlePipette = useCallback(() => {
    setHasFlaskLiquid(true);
    setHasPhenolphthalein(true);
    setStep("titrating");
    setMessage("已取 20.00 mL 待测 NaOH 溶液 + 滴酚酞指示剂，溶液呈红色。现在可以开始滴定。");
    setTitrationCurve([{ volume: 0, ph: 13 }]);

    // 同步 refs
    hasFlaskLiquidRef.current = true;
    hasPhenolphthaleinRef.current = true;
    stepRef.current = "titrating";
    titrationCurveRef.current = [{ volume: 0, ph: 13 }];
  }, []);

  // 滴液（连续）- 使用 refs 避免嵌套 setState
  const startDripping = useCallback(() => {
    if (stopcockOpeningRef.current <= 0 || !hasFlaskLiquidRef.current || stepRef.current !== "titrating") return;
    if (buretteLevelRef.current <= 0.001) return;

    setIsDripping(true);
    isDrippingRef.current = true;
    if (dripTimer.current) return;

    const interval = Math.max(25, 320 - stopcockOpeningRef.current * 3); // ms
    dripTimer.current = window.setInterval(() => {
      const opening = stopcockOpeningRef.current;
      const currentLevel = buretteLevelRef.current;
      const dropVolume = Math.max(0.004, (opening / 100) * 0.12); // 每次滴液体积 (mL)

      if (currentLevel <= 0.001) {
        if (dripTimer.current) {
          clearInterval(dripTimer.current);
          dripTimer.current = null;
        }
        setIsDripping(false);
        isDrippingRef.current = false;
        buretteLevelRef.current = 0;
        return;
      }

      // 滴定管液位更新
      const newLevel = Math.max(0, currentLevel - dropVolume / BURETTE_TOTAL);
      buretteLevelRef.current = newLevel;
      setBuretteLevel(newLevel);

      // HCl 加入量更新
      const currentHcl = hclAddedRef.current;
      const newH = Math.min(BURETTE_TOTAL, currentHcl + dropVolume);
      hclAddedRef.current = newH;
      setHclAdded(newH);

      // 检查终点
      if (hasPhenolphthaleinRef.current && !endpointReachedRef.current) {
        const ph = calculatePH(newH);
        if (ph <= PHENOLPHTHALEIN_RANGE.max && ph >= PHENOLPHTHALEIN_RANGE.min) {
          endpointReachedRef.current = true;
          setEndpointReached(true);
          setMessage(`溶液颜色刚好褪去，接近滴定终点！当前体积 ${newH.toFixed(2)} mL，pH ≈ ${ph.toFixed(2)}`);
        }
      }

      // 记录滴定曲线
      const curve = titrationCurveRef.current;
      const lastVol = curve.length > 0 ? curve[curve.length - 1].volume : -1;
      if (newH - lastVol >= 0.1) {
        const newPoint = { volume: newH, ph: calculatePH(newH) };
        titrationCurveRef.current = [...curve, newPoint];
        setTitrationCurve(titrationCurveRef.current);
      }
    }, interval);
  }, []);

  // 停止滴液
  const stopDripping = useCallback(() => {
    if (dripTimer.current) {
      clearInterval(dripTimer.current);
      dripTimer.current = null;
    }
    setIsDripping(false);
    isDrippingRef.current = false;
  }, []);

  // 监听旋塞开度变化
  useEffect(() => {
    if (stopcockOpening > 0 && hasFlaskLiquid && step === "titrating" && !isDripping) {
      startDripping();
    }
    if (stopcockOpening === 0 && isDripping) {
      stopDripping();
    }
  }, [stopcockOpening, hasFlaskLiquid, step, isDripping, startDripping, stopDripping]);

  // 组件卸载时清理
  useEffect(() => {
    return () => {
      if (dripTimer.current) {
        clearInterval(dripTimer.current);
      }
    };
  }, []);

  // 加半滴（0.025 mL）
  const handleHalfDrop = useCallback(() => {
    if (!hasFlaskLiquidRef.current || stepRef.current !== "titrating" || buretteLevelRef.current <= 0.001) return;
    const dropVolume = 0.025; // mL
    const newLevel = Math.max(0, buretteLevelRef.current - dropVolume / BURETTE_TOTAL);
    const newH = Math.min(BURETTE_TOTAL, hclAddedRef.current + dropVolume);
    const ph = calculatePH(newH);

    buretteLevelRef.current = newLevel;
    setBuretteLevel(newLevel);

    hclAddedRef.current = newH;
    setHclAdded(newH);

    if (hasPhenolphthaleinRef.current && !endpointReachedRef.current) {
      if (ph <= PHENOLPHTHALEIN_RANGE.max && ph >= PHENOLPHTHALEIN_RANGE.min) {
        endpointReachedRef.current = true;
        setEndpointReached(true);
        setMessage(`加半滴后溶液颜色刚好褪去，达到滴定终点！体积 ${newH.toFixed(3)} mL，pH ≈ ${ph.toFixed(2)}`);
      } else if (ph < PHENOLPHTHALEIN_RANGE.min) {
        setMessage(`已超过终点，溶液无色。体积 ${newH.toFixed(3)} mL，pH ≈ ${ph.toFixed(2)}`);
      }
    }

    // 记录滴定曲线
    const curve = titrationCurveRef.current;
    const lastVol = curve.length > 0 ? curve[curve.length - 1].volume : -1;
    if (newH - lastVol >= 0.05) {
      const newPoint = { volume: newH, ph };
      titrationCurveRef.current = [...curve, newPoint];
      setTitrationCurve(titrationCurveRef.current);
    }
  }, []);

  // 摇动锥形瓶
  const handleShake = useCallback(() => {
    setShaking(true);
    setMessage("正在摇动锥形瓶，使溶液均匀混合...");
    setTimeout(() => setShaking(false), 1500);
  }, []);

  // 判定终点
  const handleJudgeEndpoint = useCallback(() => {
    if (!endpointReached && currentPH > PHENOLPHTHALEIN_RANGE.max) {
      setMessage("溶液仍显粉红，继续滴加。颜色变浅、褪色变慢时应放慢至逐滴控制。");
      return;
    }
    if (endpointReached) {
      setReadingLocked(currentBuretteReading);
      setStep("finished");
      setMessage(`判定终点：消耗盐酸 ${currentBuretteReading.toFixed(2)} mL。计算得 NaOH 浓度 = (0.1 × ${currentBuretteReading.toFixed(2)}) / 20.00 = ${(0.1 * currentBuretteReading / NAOH_VOLUME * 1000).toFixed(4)} mol/L`);
    } else {
      setMessage("尚未到达终点，请继续滴定。");
    }
  }, [endpointReached, currentBuretteReading, currentPH]);

  // 重新开始
  const handleRestart = useCallback(() => {
    stopDripping();
    setStep("init");
    setHasFlaskLiquid(false);
    setHasPhenolphthalein(false);
    setBuretteLevel(1);
    setHclAdded(0);
    setStopcockOpening(0);
    setShaking(false);
    setEndpointReached(false);
    setTitrationCurve([]);
    setReadingLocked(null);
    setMessage("");
    setIsDripping(false);

    // 重置所有 refs
    buretteLevelRef.current = 1;
    hclAddedRef.current = 0;
    stopcockOpeningRef.current = 0;
    hasFlaskLiquidRef.current = false;
    stepRef.current = "init";
    hasPhenolphthaleinRef.current = false;
    endpointReachedRef.current = false;
    titrationCurveRef.current = [];
    isDrippingRef.current = false;
  }, [stopDripping]);

  // pH 颜色
  const getPHColor = (ph: number) => {
    if (ph >= 8.2 && ph <= 10) return "text-pink-500";
    if (ph > 10) return "text-rose-600";
    return "text-emerald-600";
  };

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_360px]">
      {/* 3D 画布 */}
      <div className="relative flex flex-col gap-3">
        <div className="relative h-[560px] overflow-hidden rounded-2xl bg-gradient-to-b from-[#dfe7ee] to-[#c2cdd6]">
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
              <TitrationScene
                buretteLevel={buretteLevel}
                ph={currentPH}
                hasFlaskLiquid={hasFlaskLiquid}
                hasPhenolphthalein={hasPhenolphthalein}
                dripping={isDripping}
                flowRate={stopcockOpening / 100}
                stopcockOpening={stopcockOpening}
                shaking={shaking}
                endpointReached={endpointReached}
                onStopcockChange={setStopcockOpening}
              />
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
            <OrbitControls
              makeDefault
              enablePan={false}
              target={[0, 0.5, 0]}
              minDistance={3}
              maxDistance={8}
              minPolarAngle={Math.PI / 6}
              maxPolarAngle={Math.PI / 2.2}
            />
          </Canvas>
        </div>
        {/* 画布外底部提示 */}
        <div className="flex justify-center gap-3">
          <span className="rounded-full bg-foreground/8 px-3 py-1 text-xs text-foreground/60">
            🖱 拖拽旋转 · 滚轮缩放
          </span>
          <span className="rounded-full bg-foreground/8 px-3 py-1 text-xs text-foreground/60">
            🎯 可直接拖拽 3D 旋塞手柄控制滴速
          </span>
        </div>
      </div>

      {/* 控制面板 */}
      <div className="flex flex-col gap-3">
        {/* 操作步骤按钮 */}
        <div className="flex flex-col gap-2">
          {step === "init" && (
            <button
              type="button"
              onClick={handlePipette}
              className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-4 py-3 text-sm font-medium text-white shadow-soft transition-all hover:shadow-glow active:scale-[0.98]"
            >
              移液管取 20.00 mL 待测液 + 滴酚酞
            </button>
          )}
          {step === "titrating" && (
            <>
              <button
                type="button"
                onClick={handleHalfDrop}
                disabled={buretteLevel <= 0.001}
                className="rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-3 text-sm font-medium text-white shadow-soft transition-all hover:shadow-glow active:scale-[0.98] disabled:opacity-40"
              >
                加半滴 (0.025 mL)
              </button>
              <button
                type="button"
                onClick={handleShake}
                className="rounded-xl border border-foreground/20 bg-surface/70 px-4 py-3 text-sm font-medium transition-colors hover:border-brand-400/50 active:scale-[0.98]"
              >
                摇动锥形瓶
              </button>
              <button
                type="button"
                onClick={handleJudgeEndpoint}
                className={`rounded-xl px-4 py-3 text-sm font-medium text-white shadow-soft transition-all active:scale-[0.98] ${
                  endpointReached
                    ? "bg-gradient-to-r from-emerald-500 to-emerald-600 hover:shadow-glow"
                    : "bg-gradient-to-r from-amber-500 to-amber-600 hover:shadow-glow"
                }`}
              >
                判定为终点并读数
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleRestart}
            className="rounded-xl border border-foreground/20 px-4 py-3 text-sm font-medium transition-colors hover:border-rose-400/50 active:scale-[0.98]"
          >
            重新开始
          </button>
        </div>

        {/* 数据面板 */}
        <div className="grid grid-cols-2 gap-2">
          {/* 滴定管读数 */}
          <div className="rounded-xl border border-foreground/15 bg-surface/60 px-3 py-2.5 shadow-soft">
            <span className="text-xs text-foreground/50">滴定管读数</span>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="text-2xl font-semibold tabular-nums text-foreground/90">
                {readingLocked !== null ? readingLocked.toFixed(2) : currentBuretteReading.toFixed(2)}
              </span>
              <span className="text-xs text-foreground/50">mL / 共 50</span>
            </div>
          </div>
          {/* pH 计 */}
          <div className="rounded-xl border border-foreground/15 bg-surface/60 px-3 py-2.5 shadow-soft">
            <span className="text-xs text-foreground/50">pH 计</span>
            {hasFlaskLiquid ? (
              <div className="mt-0.5">
                <span className={`text-2xl font-semibold tabular-nums ${getPHColor(currentPH)}`}>
                  {currentPH.toFixed(2)}
                </span>
                <div className="text-xs text-foreground/50">{describePH(currentPH)}</div>
              </div>
            ) : (
              <div className="mt-0.5">
                <span className="text-2xl font-semibold text-foreground/30">—</span>
                <div className="text-xs text-foreground/30">待装液</div>
              </div>
            )}
          </div>
        </div>

        {/* 旋塞开度控制 */}
        <div className="rounded-xl border border-foreground/15 bg-surface/60 px-3 py-3 shadow-soft">
          <div className="flex items-center justify-between">
            <label className="text-sm text-foreground/75">旋塞开度</label>
            <span className="text-lg font-semibold tabular-nums text-brand-600">{stopcockOpening}%</span>
          </div>
          <div className="relative mt-2 flex h-6 items-center">
            <div className="absolute inset-x-0 h-2 overflow-hidden rounded-full bg-foreground/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all duration-150"
                style={{ width: `${stopcockOpening}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={stopcockOpening}
              onChange={(e) => setStopcockOpening(parseInt(e.target.value))}
              disabled={step !== "titrating" || !hasFlaskLiquid}
              className="relative z-10 h-6 w-full cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed
                [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4
                [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full
                [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-brand-500
                [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-soft
                [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-110"
            />
          </div>
          <p className="mt-1 text-xs text-foreground/45">
            与 3D 旋塞联动，开度越大滴速越快；逐滴控制用 10% ~ 20%
          </p>
        </div>

        {/* 滴定曲线 */}
        <div className="rounded-xl border border-foreground/15 bg-surface/60 px-3 py-3 shadow-soft">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm text-foreground/75">滴定曲线 (pH — V 盐酸)</span>
          </div>
          <TitrationChart data={titrationCurve} currentVol={currentBuretteReading} currentPH={currentPH} />
          <div className="mt-1 flex gap-3 text-xs text-foreground/45">
            <span>粉带为酚酞变色区</span>
            <span>橙线为等当点</span>
          </div>
        </div>

        {/* 操作提示 */}
        <div className="rounded-xl border border-sky-500/20 bg-sky-500/8 px-3 py-3 text-sm text-sky-700 dark:text-sky-300">
          <div className="font-medium">操作要点</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
            <li>直接拖拽 3D 场景中旋塞手柄旋转，或拖动滑块控制开度</li>
            <li>接近终点改用「加半滴」</li>
            <li>终点为粉红刚好褪去且半分钟不复色</li>
          </ul>
        </div>

        {/* 消息提示 */}
        {message && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2.5 text-sm text-amber-700 dark:text-amber-300">
            {message}
          </div>
        )}

        {/* 终点计算结果 */}
        {step === "finished" && readingLocked !== null && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-3 text-sm text-emerald-700 dark:text-emerald-300">
            <div className="font-medium">✓ 滴定完成</div>
            <div className="mt-1 text-xs">
              消耗盐酸：{readingLocked.toFixed(2)} mL<br />
              NaOH 浓度 = (0.1 × {readingLocked.toFixed(2)}) / 20.00 ={" "}
              <span className="font-semibold">{(0.1 * readingLocked / NAOH_VOLUME * 1000).toFixed(4)} mol/L</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ========== 滴定曲线图表组件 ==========
function TitrationChart({
  data,
  currentVol,
  currentPH,
}: {
  data: TitrationPoint[];
  currentVol: number;
  currentPH: number;
}) {
  const width = 300;
  const height = 120;
  const padding = { top: 10, right: 10, bottom: 24, left: 28 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const maxVol = Math.max(50, Math.ceil((currentVol + 5) / 5) * 5);
  const minPH = 0;
  const maxPH = 14;

  const xScale = (v: number) => padding.left + (v / maxVol) * chartW;
  const yScale = (ph: number) =>
    padding.top + chartH - ((ph - minPH) / (maxPH - minPH)) * chartH;

  // 酚酞变色区 (pH 8.2-10.0)
  const phenolphthaleinY1 = yScale(PHENOLPHTHALEIN_RANGE.max);
  const phenolphthaleinY2 = yScale(PHENOLPHTHALEIN_RANGE.min);

  // 等当点 (pH=7, HCl 20 mL)
  const equivalenceY = yScale(7);
  const equivalenceX = xScale(20);

  // 预计算理论滴定曲线 (100 个点)
  const theoreticalPoints = useMemo(() => {
    const pts: { volume: number; ph: number }[] = [];
    for (let v = 0; v <= 50; v += 0.5) {
      pts.push({ volume: v, ph: calculatePH(v) });
    }
    return pts;
  }, []);

  const theoreticalPathD =
    "M " +
    theoreticalPoints.map((p) => `${xScale(p.volume).toFixed(1)},${yScale(p.ph).toFixed(1)}`).join(" L ");

  // 实际滴定数据路径
  const pathD =
    data.length > 0
      ? "M " +
        data.map((p) => `${xScale(p.volume).toFixed(1)},${yScale(p.ph).toFixed(1)}`).join(" L ")
      : "";

  // 当前点
  const showCurrent = currentVol > 0;

  // 体积轴刻度
  const volTicks: number[] = [];
  const step = maxVol <= 25 ? 5 : maxVol <= 50 ? 10 : 10;
  for (let v = 0; v <= maxVol; v += step) volTicks.push(v);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ maxHeight: 140 }}>
      {/* 网格背景 */}
      <rect x={padding.left} y={padding.top} width={chartW} height={chartH} fill="#fafbfc" rx={2} />
      {/* 酚酞变色区 (粉色带) */}
      <rect
        x={padding.left}
        y={phenolphthaleinY1}
        width={chartW}
        height={phenolphthaleinY2 - phenolphthaleinY1}
        fill="#f472b6"
        opacity={0.2}
      />
      {/* 等当点线 */}
      <line
        x1={padding.left}
        y1={equivalenceY}
        x2={width - padding.right}
        y2={equivalenceY}
        stroke="#f97316"
        strokeWidth={0.8}
        strokeDasharray="3 2"
        opacity={0.7}
      />
      <line
        x1={equivalenceX}
        y1={padding.top}
        x2={equivalenceX}
        y2={padding.top + chartH}
        stroke="#f97316"
        strokeWidth={0.8}
        strokeDasharray="3 2"
        opacity={0.7}
      />
      {/* 理论曲线 (浅色虚线背景) */}
      <path
        d={theoreticalPathD}
        fill="none"
        stroke="#94a3b8"
        strokeWidth={1}
        strokeDasharray="3 3"
        opacity={0.6}
      />
      {/* 实际滴定曲线 (亮色实线) */}
      {pathD && (
        <path
          d={pathD}
          fill="none"
          stroke="#0ea5e9"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {/* 数据点 */}
      {data.map((p, i) => (
        <circle
          key={i}
          cx={xScale(p.volume)}
          cy={yScale(p.ph)}
          r={1.5}
          fill="#0284c7"
        />
      ))}
      {/* 当前点 (高亮) */}
      {showCurrent && (
        <g>
          <circle
            cx={xScale(currentVol)}
            cy={yScale(currentPH)}
            r={6}
            fill="#0ea5e9"
            opacity={0.25}
          >
            <animate attributeName="r" values="4;7;4" dur="1.5s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.5;0.1;0.5" dur="1.5s" repeatCount="indefinite" />
          </circle>
          <circle
            cx={xScale(currentVol)}
            cy={yScale(currentPH)}
            r={3.5}
            fill="#0ea5e9"
            stroke="white"
            strokeWidth={1.5}
          />
        </g>
      )}
      {/* pH 轴刻度 */}
      {[0, 7, 14].map((ph) => (
        <g key={ph}>
          <line
            x1={padding.left - 3}
            y1={yScale(ph)}
            x2={padding.left}
            y2={yScale(ph)}
            stroke="#888"
            strokeWidth={0.5}
          />
          <text
            x={padding.left - 5}
            y={yScale(ph) + 3}
            textAnchor="end"
            fontSize={8}
            fill="#888"
          >
            {ph}
          </text>
        </g>
      ))}
      {/* 体积轴刻度 */}
      {volTicks.map((v) => (
        <g key={v}>
          <line
            x1={xScale(v)}
            y1={padding.top + chartH}
            x2={xScale(v)}
            y2={padding.top + chartH + 3}
            stroke="#888"
            strokeWidth={0.5}
          />
          <text
            x={xScale(v)}
            y={padding.top + chartH + 12}
            textAnchor="middle"
            fontSize={8}
            fill="#888"
          >
            {v}
          </text>
        </g>
      ))}
      {/* 坐标轴标签 */}
      <text
        x={width / 2}
        y={height - 2}
        textAnchor="middle"
        fontSize={8}
        fill="#666"
      >
        V (mL)
      </text>
      <text
        x={6}
        y={height / 2}
        textAnchor="middle"
        fontSize={8}
        fill="#666"
        transform={`rotate(-90, 6, ${height / 2})`}
      >
        pH
      </text>
    </svg>
  );
}


