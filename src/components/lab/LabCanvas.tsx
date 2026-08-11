"use client";

// 实验画布交互组件：试剂面板以「彩色试剂瓶」呈现，支持点击即加 / 拖拽两种方式，
// 容器内试剂以可移除标签显示，液面随试剂量上升；点击混合触发反应引擎，
// 由 Glassware 按实验仪器以立体 SVG（烧杯/锥形瓶/试管）渲染变色/气泡/沉淀/蒸汽与读数。
// 反应判定一律委托 src/lib/chem/engine，本组件不含任何反应规则。
import { useEffect, useState, useRef, useCallback } from "react";
import type { SubstanceCategory, ReactionResult } from "@/lib/chem/engine";
import { useLabStore } from "./labStore";
import { resolveSubstance } from "./reagents";
import { Glassware } from "./Glassware";
import { GasCollection } from "./GasCollection";
import { GasDelivery } from "./GasDelivery";
import { FlameTest } from "./FlameTest";
import { ElectrolysisCell } from "./ElectrolysisCell";
import { GalvanicCell } from "./GalvanicCell";
import { ConductivityTester } from "./ConductivityTester";
import { ElectroLab } from "./ElectroLab";
import { resolveLabMode } from "./labMode";
import {
  chooseVessel,
  usesGasCollection,
  usesGasDelivery,
  usesFlameTest,
  isInertAnode,
} from "./vesselGeom";
import { electrolyze, isElectrolyte } from "@/lib/chem/electrolysis";
import { galvanicCell, isGalvanicMetal } from "@/lib/chem/galvanic";
import { conductivity } from "@/lib/chem/conductivity";
import { ControlPanel } from "./ControlPanel";
import { safetyNotes, operationHint } from "./safety";
import { getSceneConfig, type HazardType } from "./lab3d/sceneConfig";

// 试剂瓶液体配色：按物质类别给出直观的色彩提示（仅用于界面，与反应无关）
const CATEGORY_COLOR: Record<SubstanceCategory, string> = {
  acid: "#f29393",
  base: "#94b8f0",
  salt: "#c4d2e0",
  carbonate: "#dcd4c2",
  metal: "#b6bec9",
  oxide: "#e0ad7e",
  gas: "#d2e7ec",
  water: "#a9d8f5",
  indicator: "#e29bdb",
  oxidizer: "#f1c25e",
  reducer: "#a3d9aa",
  organic: "#cadc97",
  other: "#d3dae1",
};

// 溶质特征色：常见有色离子 / 物质的真实溶液色泽（仅用于可视化）。
// 键为化学式，按容器内试剂匹配，混合前即呈现真实色彩。
const SOLUTION_TINT: Record<string, { top: string; bottom: string }> = {
  CuSO4: { top: "#7cc0ea", bottom: "#2f7fc7" }, // 硫酸铜·蓝
  CuCl2: { top: "#7fcadf", bottom: "#2f9bbf" }, // 氯化铜·蓝绿
  "Cu(NO3)2": { top: "#7cc0ea", bottom: "#2f7fc7" }, // 硝酸铜·蓝
  FeCl3: { top: "#e0b56a", bottom: "#b9772c" }, // 氯化铁·黄棕
  "Fe(NO3)3": { top: "#e0b56a", bottom: "#b9772c" },
  FeCl2: { top: "#bfe0b6", bottom: "#7fbf86" }, // 氯化亚铁·浅绿
  FeSO4: { top: "#bfe0b6", bottom: "#7fbf86" },
  KMnO4: { top: "#c08fe0", bottom: "#7a2fb0" }, // 高锰酸钾·紫
  K2Cr2O7: { top: "#f0b06a", bottom: "#d9722c" }, // 重铬酸钾·橙
  K2CrO4: { top: "#f5d96a", bottom: "#e0b62c" }, // 铬酸钾·黄
  I2: { top: "#c9a06a", bottom: "#8a5a2c" }, // 碘·棕
  CoCl2: { top: "#f0a0b8", bottom: "#d95a82" }, // 氯化钴·粉红
  NiSO4: { top: "#9fd9a8", bottom: "#4fae5e" }, // 硫酸镍·绿
};

export function LabCanvas({
  slug,
  experimentId,
  reagents,
  apparatus,
}: {
  slug: string;
  experimentId: string;
  reagents: string[];
  apparatus: string[];
}) {
  const {
    contents,
    result,
    readings,
    completed,
    initSession,
    addReagent,
    removeReagent,
    setTemperature,
    energized,
    setEnergized,
    mix,
    reset,
    complete,
  } = useLabStore();
  // 拖拽悬停高亮容器
  const [dragOver, setDragOver] = useState(false);
  // 自定义拖拽：瓶子跟随鼠标
  const [draggingLabel, setDraggingLabel] = useState<string | null>(null);
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const dragMovedRef = useRef(false);
  // 倾倒动画
  const [pouringLabel, setPouringLabel] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // 实验失败状态：支持爆炸/起火/喷溅，可叠加
  const [failedHazards, setFailedHazards] = useState<HazardType[] | null>(null);
  const failedHazardsRef = useRef<HazardType[] | null>(null);
  const naCountRef = useRef(0);
  const addCountRef = useRef(0);
  const currentConfig = getSceneConfig(slug);

  // 同步 ref，避免闭包陈旧
  useEffect(() => {
    failedHazardsRef.current = failedHazards;
  }, [failedHazards]);

  // 挂载时绑定实验并创建会话（未登录则静默无会话）
  useEffect(() => {
    initSession(experimentId);
  }, [experimentId, initSession]);

  // 通用 hazard 触发检测：根据 config.hazardCondition 检测
  useEffect(() => {
    if (!currentConfig.hazard || failedHazards) return;
    const cond = currentConfig.hazardCondition;
    const threshold = currentConfig.hazardThreshold ?? 99;

    if (cond === "overheat" && readings.temperature >= threshold) {
      if (contents.length > 0) {
        const allHazards = currentConfig.extraHazards?.length
          ? [currentConfig.hazard, ...currentConfig.extraHazards]
          : [currentConfig.hazard];
        setFailedHazards(allHazards);
      }
    }
    if (cond === "excess" && addCountRef.current >= threshold) {
      const allHazards = currentConfig.extraHazards?.length
        ? [currentConfig.hazard, ...currentConfig.extraHazards]
        : [currentConfig.hazard];
      setFailedHazards(allHazards);
    }
  }, [currentConfig, failedHazards, readings.temperature, contents.length]);

  // 解析标签并入容器（点击 / 拖拽共用）
  const pour = useCallback((label: string) => {
    // 已触发失败则不再加入试剂
    if (failedHazardsRef.current) return;
    const substance = resolveSubstance(label);
    // 钠与水实验特殊处理
    if (slug === "sodium-water" && substance.formula === "Na") {
      naCountRef.current += 1;
      const hasWater = contents.some((c) => c.formula === "H2O");
      if (naCountRef.current > 2 || (hasWater && readings.temperature >= 60)) {
        const allHazards: HazardType[] = ["explosion"];
        if (currentConfig.extraHazards?.length) {
          allHazards.push(...currentConfig.extraHazards);
        }
        setFailedHazards(allHazards);
        return;
      }
    }
    // 通用实验：累计加入次数（用于 excess 触发）
    if (currentConfig.hazard && currentConfig.hazardCondition === "excess") {
      addCountRef.current += 1;
      if (addCountRef.current >= (currentConfig.hazardThreshold ?? 99)) {
        const allHazards = currentConfig.extraHazards?.length
          ? [currentConfig.hazard, ...currentConfig.extraHazards]
          : [currentConfig.hazard];
        setFailedHazards(allHazards);
        return;
      }
    }
    addReagent(substance);
  }, [addReagent, slug, contents, readings.temperature, currentConfig]);

  // 自定义拖拽：pointer 事件驱动瓶子跟随鼠标
  const handleDragStart = useCallback((label: string, e: React.PointerEvent) => {
    e.preventDefault();
    dragMovedRef.current = false;
    setDraggingLabel(label);
    setDragPos({ x: e.clientX, y: e.clientY });

    const onMove = (ev: PointerEvent) => {
      dragMovedRef.current = true;
      setDragPos({ x: ev.clientX, y: ev.clientY });
      // 检测是否悬停在容器上方
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const over = ev.clientX >= rect.left && ev.clientX <= rect.right &&
                     ev.clientY >= rect.top && ev.clientY <= rect.bottom;
        setDragOver(over);
      }
    };

    const onUp = (ev: PointerEvent) => {
      const moved = dragMovedRef.current;
      setDraggingLabel(null);
      setDragOver(false);

      if (moved && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const isOver = ev.clientX >= rect.left && ev.clientX <= rect.right &&
                       ev.clientY >= rect.top && ev.clientY <= rect.bottom;
        if (isOver) {
          // 触发倾倒动画，动画结束后再 pour
          setPouringLabel(label);
        }
      }
      // 如果没有移动（click），由 onClick 处理
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

  // 倾倒动画完成回调
  const handlePourComplete = useCallback(() => {
    if (pouringLabel) {
      pour(pouringLabel);
      setPouringLabel(null);
    }
  }, [pouringLabel, pour]);

  // 点击加入（仅当未拖拽时触发）
  const handleClick = useCallback((label: string) => {
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }
    pour(label);
  }, [pour]);

  // 液面比例：随容器内试剂数量增长，空杯为 0
  const fill =
    contents.length === 0 ? 0 : Math.min(0.82, 0.28 + contents.length * 0.16);

  // 容器内首个具有特征色的溶质决定液体色泽（混合前即呈现真实色彩）
  const tint = contents
    .map((c) => SOLUTION_TINT[c.formula])
    .find(Boolean);

  // 按实验仪器选择器皿造型（试管 / 锥形瓶 / 烧杯）
  const vessel = chooseVessel(apparatus);
  // 产气类实验：显示排水法集气装置，反应产气时联动收集
  const gasSetup = usesGasCollection(apparatus);
  const collecting = Boolean(result?.reacted && result.producesGas);
  // 导气→吸收/检验类：主容器产气经导管通入接收瓶吸收液
  const deliverySetup = usesGasDelivery(apparatus, reagents);
  // 焰色反应：铂丝蘸金属盐灼烧，火焰随所选金属离子变色
  const flameSetup = usesFlameTest(apparatus);
  // 焰色样品：取容器内首个含焰色金属的试剂（formula 优先，回退名称）
  const flameSample = contents[0]
    ? contents[0].formula + contents[0].name
    : undefined;
  // 接收瓶吸收液名称（从仪器/试剂里识别）
  const absorbentLabel =
    [...apparatus, ...reagents].find((s) =>
      /饱和碳酸钠|碳酸钠溶液|石灰水|氢氧化钙|溴水|硝酸银|高锰酸钾溶液|品红/.test(s),
    ) ?? "吸收液";

  // 安全提醒与操作提示（教学反馈）
  const notes = safetyNotes(contents);
  const hint = operationHint(contents, result);

  // 实验台模式（导电性 / 电解 / 原电池 / 混合），决定操作界面形态
  const mode = resolveLabMode(
    apparatus,
    reagents.map((r) => resolveSubstance(r)),
  );

  // 导电性对比模式：电导率仪实验，并排比较强 / 弱电解质灯泡亮度
  if (mode === "conductivity") {
    const solutions = reagents
      .map((r) => resolveSubstance(r))
      .filter((s) => s.category !== "metal" && s.category !== "other");
    return (
      <ElectroLab
        apparatus={apparatus}
        infoLine="相同浓度下比较溶液的导电能力（灯泡亮度反映离子浓度）。"
        device={<ConductivityTester solutions={solutions} powered={energized} />}
        caption={energized ? "通电检测中：灯泡越亮，导电能力越强" : "点击「通电检测」，比较各溶液的导电能力"}
        notes={solutions.map((s) => (
          <span key={s.formula}>{conductivity(s).note}</span>
        ))}
        toggleIdleLabel="💡 通电检测"
        toggleActiveLabel="断电"
        energized={energized}
        onToggle={() => setEnergized(!energized)}
        onComplete={complete}
        completed={completed}
      />
    );
  }

  // 电解模式：外加直流电源实验，用电解槽替代混合台
  const electrolyte = reagents
    .map((r) => resolveSubstance(r).formula)
    .find(isElectrolyte);

  if (mode === "electrolysis" && electrolyte) {
    const inert = isInertAnode(apparatus);
    const er = electrolyze(electrolyte, { inertAnode: inert });
    const elyteName = resolveSubstance(
      reagents.find((r) => resolveSubstance(r).formula === electrolyte) ?? "",
    ).name;
    return (
      <ElectroLab
        apparatus={apparatus}
        infoLine={`电解液：${elyteName}（${electrolyte}）·阳极${inert ? "惰性（碳）" : "活性（金属，会溶解）"}`}
        device={<ElectrolysisCell electrolyte={electrolyte} inertAnode={inert} powered={energized} />}
        caption={energized ? "电解进行中…" : "点击「通电」开始电解，观察两极现象"}
        notes={
          er ? (
            <>
              <span className="font-medium text-foreground/80">{er.overall}</span>
              <span>阴极（−）：{er.cathode.observation}</span>
              <span>阳极（＋）：{er.anode.observation}</span>
              {er.colorFades && <span>溶液：蓝色逐渐变浅（铜离子被消耗）</span>}
            </>
          ) : undefined
        }
        toggleIdleLabel="⚡ 通电"
        toggleActiveLabel="断电"
        energized={energized}
        onToggle={() => setEnergized(!energized)}
        onComplete={complete}
        completed={completed}
      />
    );
  }

  // 原电池 / 电化学腐蚀模式：两金属 + 电解液，「连接电路」自发放电
  const galvanicMetals = reagents
    .map((r) => resolveSubstance(r))
    .filter((s) => isGalvanicMetal(s.formula));
  if (mode === "galvanic") {
    const acidR = reagents
      .map((r) => resolveSubstance(r))
      .find((s) => s.category === "acid");
    const saltR = reagents
      .map((r) => resolveSubstance(r))
      .find((s) => /食盐|盐水/.test(s.name) || s.formula === "NaCl");
    const electrolyte = acidR ?? saltR ?? { formula: "NaCl", name: "食盐水" };
    const gr = galvanicCell(
      galvanicMetals.map((m) => m.formula),
      electrolyte,
    );
    return (
      <ElectroLab
        apparatus={apparatus}
        infoLine={`电解质：${electrolyte.name}`}
        device={
          <GalvanicCell
            metals={galvanicMetals.map((m) => m.formula)}
            electrolyte={electrolyte}
            connected={energized}
          />
        }
        caption={energized ? "电路接通，电流计偏转，原电池放电中…" : "点击「接通电路」，观察电流计偏转与两极现象"}
        notes={
          gr ? (
            <>
              <span>负极（−）：{gr.negative.observation}</span>
              <span>正极（＋）：{gr.positive.observation}</span>
              <span>{gr.electronFlow}；{gr.current}</span>
            </>
          ) : undefined
        }
        toggleIdleLabel="🔌 接通电路"
        toggleActiveLabel="断开电路"
        energized={energized}
        onToggle={() => setEnergized(!energized)}
        onComplete={complete}
        completed={completed}
      />
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-[240px_1fr]">
      {/* —— 试剂面板 —— */}
      <aside className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-foreground/70">试剂架</h2>
        <ul className="flex flex-col gap-2">
          {reagents.map((label) => {
            const color = CATEGORY_COLOR[resolveSubstance(label).category];
            const inUse = contents.some(
              (c) => c.formula === resolveSubstance(label).formula,
            );
            return (
              <li key={label}>
                <button
                  type="button"
                  onPointerDown={(e) => handleDragStart(label, e)}
                  onClick={() => handleClick(label)}
                  className={`group flex w-full cursor-grab items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm shadow-soft transition-all active:scale-[0.98] active:cursor-grabbing ${
                    inUse
                      ? "border-brand-400/50 bg-brand-500/8"
                      : "border-foreground/15 bg-surface/70 hover:border-brand-400/50 hover:bg-brand-500/5"
                  }`}
                >
                  <BottleIcon color={color} />
                  <span className="flex-1">{label}</span>
                  <span className="text-xs text-brand-600 opacity-0 transition-opacity group-hover:opacity-100 dark:text-brand-300">
                    {inUse ? "已加" : "拖拽 / 点击"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <h2 className="mt-2 text-sm font-semibold text-foreground/70">仪器</h2>
        <ul className="flex flex-wrap gap-2">
          {apparatus.map((label) => (
            <li
              key={label}
              className="rounded-full border border-foreground/15 bg-surface/50 px-2.5 py-1 text-xs text-foreground/70"
            >
              {label}
            </li>
          ))}
        </ul>
      </aside>

      {/* —— 画布主区 —— */}
      <section className="flex flex-col gap-4">
        <div
          ref={containerRef}
          className={`relative flex flex-col items-center gap-3 overflow-hidden rounded-2xl border p-6 transition-all ${
            dragOver
              ? "border-brand-400 bg-brand-500/8 scale-[1.01]"
              : "border-foreground/12 bg-gradient-to-b from-surface/30 to-brand-500/[0.04]"
          }`}
        >
          {/* 实验台台面投影 */}
          <div className="pointer-events-none absolute bottom-9 h-4 w-44 rounded-[100%] bg-foreground/10 blur-md" />
          {/* 容器区域：倾倒动画覆盖层以此为定位锚点 */}
          <div className="relative flex items-end justify-center gap-1">
            {!deliverySetup && !flameSetup && (
              <Glassware
                kind={vessel}
                result={result}
                fill={fill}
                tint={tint}
                hot={readings.temperature >= 55}
              />
            )}
            {flameSetup && <FlameTest sample={flameSample} />}
            {gasSetup && <GasCollection collecting={collecting} />}
            {deliverySetup && (
              <GasDelivery
                delivering={collecting}
                hot={readings.temperature >= 55}
                absorbentLabel={absorbentLabel}
              />
            )}
            {/* 2D PH 试纸：当容器内有 pH 试纸时显示 */}
            {contents.some((c) => c.formula === "ph-paper") && (
              <PHTestPaper2D ph={readings.ph} />
            )}
            {/* 2D 反应现象：气泡/沉淀/蒸汽/颜色变化 */}
            <ReactionPhenomena2D
              result={result}
              hot={readings.temperature >= 55}
            />
            {/* 倾倒动画覆盖层：定位到容器正上方 */}
            {pouringLabel && (
              <PouringBottle2D
                label={pouringLabel}
                color={CATEGORY_COLOR[resolveSubstance(pouringLabel).category]}
                onComplete={handlePourComplete}
              />
            )}
          </div>

          {/* 容器内试剂标签（可移除） */}
          <div className="flex min-h-[2rem] flex-wrap items-center justify-center gap-2">
            {contents.length === 0 ? (
              <p className="text-xs text-foreground/45">
                点击左侧试剂瓶或拖拽至此加入容器
              </p>
            ) : (
              contents.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => removeReagent(c.formula)}
                  title="点击移除"
                  className="group flex items-center gap-1.5 rounded-full border border-foreground/15 bg-surface/80 px-3 py-1 text-xs shadow-soft transition-colors hover:border-rose-400/50 hover:bg-rose-500/5"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: CATEGORY_COLOR[c.category] }}
                  />
                  {c.name}
                  <span className="text-foreground/30 transition-colors group-hover:text-rose-500">
                    ×
                  </span>
                </button>
              ))
            )}
          </div>

          {/* 实验失败覆盖层：支持爆炸/起火/喷溅叠加 */}
          {failedHazards && failedHazards.includes("explosion") && (
            <ExplosionOverlay2D
              onDismiss={() => {
                setFailedHazards(null);
                naCountRef.current = 0;
                addCountRef.current = 0;
              }}
              title={slug === "sodium-water" ? "操作不当！" : "实验失控！"}
              message={slug === "sodium-water"
                ? "高温/过量钠 → 反应失控 → 氢气燃烧 → 容器炸裂"
                : "违反操作规范 → 反应失控 → 容器炸裂"}
              tip="请严格遵守实验规范，控制反应条件"
            />
          )}
          {failedHazards && failedHazards.includes("fire") && !failedHazards.includes("explosion") && (
            <FireOverlay2D
              onDismiss={() => {
                setFailedHazards(null);
                naCountRef.current = 0;
                addCountRef.current = 0;
              }}
            />
          )}
          {failedHazards && failedHazards.includes("eruption") && !failedHazards.includes("explosion") && (
            <EruptionOverlay2D
              onDismiss={() => {
                setFailedHazards(null);
                naCountRef.current = 0;
                addCountRef.current = 0;
              }}
            />
          )}
        </div>

        {/* 实时读数 */}
        <div className="grid grid-cols-2 gap-3">
          <Reading label="pH" value={readings.ph.toFixed(1)} />
          <Reading label="温度" value={`${readings.temperature} ℃`} />
        </div>

        {/* 操作参数：加热 / 冷却体系温度（借鉴 mathviz 参数面板） */}
        <ControlPanel
          title="操作参数"
          params={[
            {
              key: "temperature",
              label: "加热温度",
              value: readings.temperature,
              min: 0,
              max: 100,
              step: 1,
              unit: "℃",
            },
          ]}
          onChange={(_, v) => setTemperature(v)}
        />

        {/* 安全提醒：加入危险试剂时给出真实安全规范 */}
        {notes.length > 0 && (
          <ul className="flex flex-col gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/8 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
            {notes.map((n) => (
              <li key={n} className="flex gap-2">
                <span aria-hidden>⚠️</span>
                <span>{n}</span>
              </li>
            ))}
          </ul>
        )}

        {/* 操作提示：混合无反应时的引导 */}
        {hint && (
          <p className="flex gap-2 rounded-lg border border-sky-500/25 bg-sky-500/8 px-4 py-3 text-sm text-sky-700 dark:text-sky-300">
            <span aria-hidden>💡</span>
            <span>{hint}</span>
          </p>
        )}

        {/* 现象描述 */}
        {result && (
          <p
            className={`rounded-lg px-4 py-3 text-sm ${
              result.reacted
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "bg-foreground/5 text-foreground/60"
            }`}
          >
            {result.equation ? `${result.equation}　` : ""}
            {result.description}
          </p>
        )}

        {/* 操作按钮 */}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={mix}
            disabled={contents.length < 2}
            className="rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-5 py-2.5 text-sm font-medium text-white shadow-soft transition-all hover:shadow-glow active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:shadow-soft"
          >
            混合反应
          </button>
          <button
            type="button"
            onClick={() => {
              reset();
              naCountRef.current = 0;
              addCountRef.current = 0;
              setFailedHazards(null);
            }}
            className="rounded-xl border border-foreground/20 px-5 py-2.5 text-sm font-medium transition-colors hover:border-brand-400/50 hover:bg-brand-500/5 active:scale-[0.98]"
          >
            清空容器
          </button>
          <button
            type="button"
            onClick={complete}
            disabled={completed || !result}
            className="rounded-xl border border-emerald-500/40 px-5 py-2.5 text-sm font-medium text-emerald-700 transition-colors hover:bg-emerald-500/10 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:text-emerald-300"
          >
            {completed ? "实验已完成" : "完成实验"}
          </button>
        </div>
      </section>

      {/* 拖拽时跟随鼠标的试剂瓶 */}
      {draggingLabel && (
        <div
          className="pointer-events-none fixed z-50"
          style={{
            left: dragPos.x - 18,
            top: dragPos.y - 22,
            transform: dragOver ? 'rotate(-25deg)' : 'rotate(0deg)',
            transition: 'transform 0.15s ease',
          }}
        >
          <BottleIcon color={CATEGORY_COLOR[resolveSubstance(draggingLabel).category]} />
          <div className="mt-0.5 text-center text-[10px] font-medium text-foreground/60">
            {draggingLabel}
          </div>
        </div>
      )}
    </div>
  );
}

// 试剂瓶迷你图标：玻璃瓶内盛对应颜色液体
function BottleIcon({ color }: { color: string }) {
  return (
    <svg width="18" height="22" viewBox="0 0 18 22" aria-hidden="true">
      <path
        d="M6 1 h6 v4 l3 6 v8 a2 2 0 0 1 -2 2 H5 a2 2 0 0 1 -2 -2 v-8 l3 -6 Z"
        fill="rgba(255,255,255,0.5)"
        stroke="currentColor"
        strokeWidth="1"
        className="text-foreground/40"
      />
      <path
        d="M4 13 h10 v6 a2 2 0 0 1 -2 2 H6 a2 2 0 0 1 -2 -2 Z"
        fill={color}
      />
    </svg>
  );
}

// 单个读数卡片
function Reading({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-foreground/15 bg-surface/60 px-4 py-3 shadow-soft">
      <span className="text-xs text-foreground/50">{label}</span>
      <span className="bg-gradient-to-r from-brand-500 to-brand-700 bg-clip-text text-2xl font-semibold tabular-nums text-transparent">
        {value}
      </span>
    </div>
  );
}

// 2D 倾倒动画：瓶子从容器上方落下 → 倾斜倒液 → 收回，液流垂直注入容器中心
function PouringBottle2D({
  label,
  color,
  onComplete,
}: {
  label: string;
  color: string;
  onComplete: () => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-visible">
      <style>{`
        @keyframes labPourBottle {
          0%   { transform: translate(-50%, -160px) rotate(0deg); opacity: 0; }
          10%  { transform: translate(-50%, -90px) rotate(0deg); opacity: 1; }
          28%  { transform: translate(-50%, -82px) rotate(-75deg); opacity: 1; }
          65%  { transform: translate(-50%, -82px) rotate(-75deg); opacity: 1; }
          78%  { transform: translate(-50%, -90px) rotate(0deg); opacity: 1; }
          100% { transform: translate(-50%, -160px) rotate(0deg); opacity: 0; }
        }
        @keyframes labPourStream {
          0%, 20%  { opacity: 0; height: 0; }
          28%      { opacity: 0.9; height: 20px; }
          38%      { opacity: 1; height: 70px; }
          65%      { opacity: 1; height: 70px; }
          75%      { opacity: 0; height: 15px; }
          100%     { opacity: 0; height: 0; }
        }
        @keyframes labPourSplash {
          0%, 30%  { opacity: 0; transform: scale(0) translateY(0); }
          40%      { opacity: 0.8; transform: scale(1) translateY(-4px); }
          55%      { opacity: 0.5; transform: scale(1.3) translateY(-8px); }
          70%,100% { opacity: 0; transform: scale(1.5) translateY(-10px); }
        }
        @keyframes labPourDrop {
          0%, 25%  { opacity: 0; transform: translateY(-6px) scale(0.6); }
          35%      { opacity: 1; transform: translateY(0) scale(1); }
          50%      { opacity: 0.7; transform: translateY(10px) scale(1.1); }
          65%      { opacity: 0; transform: translateY(18px) scale(0.8); }
        }
      `}</style>

      {/* 瓶子：容器中心上方 160px 处落下并倾斜倒入 */}
      <div
        className="absolute left-1/2 top-1/2"
        style={{
          animation: 'labPourBottle 1.9s ease-in-out forwards',
          transformOrigin: 'bottom center',
        }}
        onAnimationEnd={onComplete}
      >
        <svg width="34" height="48" viewBox="0 0 18 26" fill="none">
          {/* 瓶身 */}
          <path
            d="M6 1 h6 v4 l3 6 v9 a2 2 0 0 1 -2 2 H5 a2 2 0 0 1 -2 -2 v-9 l3 -6 Z"
            fill="rgba(255,255,255,0.55)"
            stroke="#8899aa"
            strokeWidth="1"
          />
          {/* 液体 */}
          <path
            d="M4 13 h10 v7 a2 2 0 0 1 -2 2 H6 a2 2 0 0 1 -2 -2 Z"
            fill={color}
          />
          {/* 瓶口液滴（倾倒时显示） */}
          <circle
            cx="9" cy="0" r="1.2"
            fill={color}
            opacity="0.6"
            style={{
              transformOrigin: 'center',
              animation: 'labPourDrop 1.9s ease-in-out forwards',
            }}
          />
        </svg>
      </div>

      {/* 液流：从瓶口（容器中心上方）垂直注入容器 */}
      <div
        className="absolute left-1/2 -translate-x-1/2"
        style={{
          top: '35%',
          width: '5px',
          transformOrigin: 'top center',
          animation: 'labPourStream 1.9s ease-in-out forwards',
        }}
      >
        <div
          className="w-full rounded-full"
          style={{
            height: '70px',
            background: `linear-gradient(to bottom, ${color}dd, ${color}88)`,
            boxShadow: `0 0 6px 2px ${color}66`,
          }}
        />
      </div>

      {/* 容器内液面飞溅 */}
      <div
        className="absolute left-1/2 -translate-x-1/2"
        style={{ top: '58%', animation: 'labPourSplash 1.9s ease-out forwards' }}
      >
        <svg width="40" height="14" viewBox="0 0 40 14">
          <ellipse cx="20" cy="10" rx="14" ry="3" fill={color} opacity="0.4" />
          <circle cx="8" cy="6" r="2.2" fill={color} opacity="0.55" />
          <circle cx="20" cy="3" r="1.6" fill={color} opacity="0.45" />
          <circle cx="32" cy="7" r="2.2" fill={color} opacity="0.55" />
          <circle cx="14" cy="4" r="1.3" fill={color} opacity="0.4" />
          <circle cx="26" cy="5" r="1.3" fill={color} opacity="0.4" />
        </svg>
      </div>
    </div>
  );
}

// 2D 爆炸动画覆盖层：强光 → 冲击波 → 碎片飞散 → 火球 → 烟尘 → 安全提示
function ExplosionOverlay2D({
  onDismiss,
  title = "操作不当！",
  message = "反应失控 → 容器炸裂",
  tip = "请严格遵守实验规范操作",
}: {
  onDismiss: () => void;
  title?: string;
  message?: string;
  tip?: string;
}) {
  const fragments = Array.from({ length: 30 }, (_, i) => ({
    id: i,
    angle: (Math.PI * 2 * i) / 30 + Math.random() * 0.35,
    distance: 50 + Math.random() * 90,
    size: 5 + Math.random() * 14,
    rot: Math.random() * 900 - 450,
    delay: Math.random() * 0.2,
  }));

  const embers = Array.from({ length: 16 }, (_, i) => ({
    id: i,
    angle: Math.random() * Math.PI * 2,
    distance: 60 + Math.random() * 80,
    size: 2 + Math.random() * 3,
    delay: Math.random() * 0.3,
  }));

  return (
    <div className="pointer-events-auto absolute inset-0 z-30 overflow-hidden bg-black/20">
      <style>{`
        @keyframes exFlash {
          0%   { opacity: 0; transform: scale(0.2); }
          8%   { opacity: 1; transform: scale(1.4); }
          30%  { opacity: 0.9; transform: scale(1.8); }
          80%  { opacity: 0.4; transform: scale(2.4); }
          100% { opacity: 0; transform: scale(3); }
        }
        @keyframes exShockwave {
          0%   { opacity: 0.9; transform: translate(-50%,-50%) scale(0.2); }
          40%  { opacity: 0.5; transform: translate(-50%,-50%) scale(1.5); }
          100% { opacity: 0; transform: translate(-50%,-50%) scale(2.8); }
        }
        @keyframes exFire {
          0%   { opacity: 0; transform: scale(0.3); }
          12%  { opacity: 1; transform: scale(1.2); }
          45%  { opacity: 0.9; transform: scale(1.5); }
          80%  { opacity: 0.5; transform: scale(1.1); }
          100% { opacity: 0; transform: scale(0.6); }
        }
        @keyframes exFragment {
          0%   { transform: translate(0, 0) rotate(0deg); opacity: 1; }
          50%  { opacity: 1; }
          100% { transform: translate(var(--fx), var(--fy)) rotate(var(--rot)); opacity: 0; }
        }
        @keyframes exEmber {
          0%   { transform: translate(0,0) scale(1); opacity: 1; }
          100% { transform: translate(var(--ex), var(--ey)) scale(0); opacity: 0; }
        }
        @keyframes exShake {
          0%   { transform: translate(0, 0); }
          2%   { transform: translate(-18px, 14px); }
          4%   { transform: translate(16px, -10px); }
          6%   { transform: translate(-14px, -16px); }
          8%   { transform: translate(18px, 10px); }
          10%  { transform: translate(-12px, 14px); }
          12%  { transform: translate(14px, -8px); }
          14%  { transform: translate(-16px, 8px); }
          16%  { transform: translate(10px, -12px); }
          18%  { transform: translate(-8px, 10px); }
          22%  { transform: translate(9px, -7px); }
          26%  { transform: translate(-7px, 8px); }
          30%  { transform: translate(8px, -5px); }
          34%  { transform: translate(-6px, 6px); }
          38%  { transform: translate(5px, -5px); }
          42%  { transform: translate(-4px, 4px); }
          46%  { transform: translate(3px, -3px); }
          50%  { transform: translate(0, 0); }
          100% { transform: translate(0, 0); }
        }
        @keyframes exSmoke {
          0%   { opacity: 0; transform: translateY(0) scale(0.3); }
          25%  { opacity: 0.7; transform: translateY(-12px) scale(0.7); }
          80%  { opacity: 0.5; transform: translateY(-30px) scale(1.1); }
          100% { opacity: 0; transform: translateY(-50px) scale(1.5); }
        }
        @keyframes exText {
          0%, 60% { opacity: 0; transform: translateY(10px); }
          72% { opacity: 1; transform: translateY(0); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes exCrackFade {
          0%   { opacity: 0; }
          3%   { opacity: 1; }
          80%  { opacity: 0.75; }
          100% { opacity: 0; }
        }
      `}</style>

      {/* 屏幕裂纹 */}
      <ScreenCrack2D />

      <div className="relative h-full w-full" style={{ animation: 'exShake 2.8s ease-out' }}>
        {/* 白色强光 */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
          style={{
            width: 200,
            height: 200,
            animation: 'exFlash 0.9s ease-out forwards',
            boxShadow: '0 0 100px 60px rgba(255,220,100,0.9), 0 0 160px 80px rgba(255,120,50,0.6), 0 0 250px 120px rgba(255,80,20,0.3)',
          }}
        />

        {/* 冲击波环 */}
        <div
          className="absolute left-1/2 top-1/2 rounded-full border-4 border-white/80"
          style={{
            width: 100,
            height: 100,
            animation: 'exShockwave 1.2s ease-out forwards',
          }}
        />
        <div
          className="absolute left-1/2 top-1/2 rounded-full border-2 border-amber-300/70"
          style={{
            width: 100,
            height: 100,
            animation: 'exShockwave 1.2s ease-out 0.08s forwards',
          }}
        />

        {/* 多层火球 */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ animation: 'exFire 1.2s ease-out forwards' }}
        >
          <svg width="140" height="140" viewBox="0 0 140 140">
            <ellipse cx="70" cy="85" rx="55" ry="45" fill="#ff4010" opacity="0.85" />
            <ellipse cx="70" cy="75" rx="40" ry="38" fill="#ff8020" opacity="0.9" />
            <ellipse cx="70" cy="68" rx="28" ry="30" fill="#ffc020" opacity="0.95" />
            <ellipse cx="70" cy="62" rx="16" ry="20" fill="#fff5c0" opacity="0.9" />
            <ellipse cx="70" cy="58" rx="6" ry="10" fill="#ffffff" opacity="0.85" />
          </svg>
        </div>

        {/* 玻璃碎片 */}
        {fragments.map((f) => (
          <div
            key={f.id}
            className="absolute left-1/2 top-1/2"
            style={{
              // @ts-ignore
              '--fx': `${Math.cos(f.angle) * f.distance}px`,
              '--fy': `${Math.sin(f.angle) * f.distance}px`,
              '--rot': `${f.rot}deg`,
              animation: `exFragment 1.0s ease-out ${f.delay}s forwards`,
            } as React.CSSProperties}
          >
            <svg width={f.size} height={f.size * 0.8} viewBox="0 0 10 8">
              <polygon
                points={generateFragmentPoints()}
                fill="rgba(200,220,255,0.88)"
                stroke="rgba(140,170,210,0.65)"
                strokeWidth="0.5"
              />
            </svg>
          </div>
        ))}

        {/* 火星/火花 */}
        {embers.map((e) => (
          <div
            key={`e-${e.id}`}
            className="absolute left-1/2 top-1/2 rounded-full bg-amber-300"
            style={{
              // @ts-ignore
              '--ex': `${Math.cos(e.angle) * e.distance}px`,
              '--ey': `${Math.sin(e.angle) * e.distance - 20}px`,
              width: e.size * 2,
              height: e.size * 2,
              boxShadow: '0 0 6px 2px rgba(255,180,50,0.9)',
              animation: `exEmber 1.2s ease-out ${e.delay}s forwards`,
            } as React.CSSProperties}
          />
        ))}

        {/* 浓烟 */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ animation: 'exSmoke 2.0s ease-out 0.2s forwards' }}
        >
          <svg width="160" height="120" viewBox="0 0 160 120">
            <circle cx="35" cy="75" r="28" fill="#555" opacity="0.5" />
            <circle cx="70" cy="60" r="35" fill="#444" opacity="0.55" />
            <circle cx="110" cy="70" r="24" fill="#555" opacity="0.45" />
            <circle cx="55" cy="85" r="20" fill="#666" opacity="0.4" />
            <circle cx="95" cy="90" r="22" fill="#666" opacity="0.4" />
            <circle cx="130" cy="85" r="18" fill="#777" opacity="0.35" />
          </svg>
        </div>

        {/* 安全提示 */}
        <div
          className="absolute inset-x-0 bottom-4 flex flex-col items-center gap-2"
          style={{ animation: 'exText 2.2s ease-out forwards' }}
        >
          <div className="rounded-xl bg-rose-600/90 px-5 py-3 text-center text-white shadow-lg">
            <div className="mb-1 text-lg font-bold">⚠ {title}</div>
            <div className="text-sm opacity-90">{message}</div>
            <div className="mt-1 text-xs opacity-75">{tip}</div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg bg-white/90 px-4 py-2 text-sm font-medium text-rose-700 shadow transition-colors hover:bg-white"
          >
            我知道了，重新实验
          </button>
        </div>
      </div>
    </div>
  );
}

// 2D 起火动画覆盖层
function FireOverlay2D({
  onDismiss,
  title = "实验起火！",
  message = "反应放热，引发燃烧",
  tip = "保持冷静，切断热源，使用灭火器",
}: {
  onDismiss: () => void;
  title?: string;
  message?: string;
  tip?: string;
}) {
  const embers = Array.from({ length: 20 }, (_, i) => ({
    id: i,
    angle: Math.random() * Math.PI * 2,
    distance: 40 + Math.random() * 70,
    size: 2 + Math.random() * 3,
    delay: Math.random() * 0.4,
  }));

  return (
    <div className="pointer-events-auto absolute inset-0 z-30 overflow-hidden bg-black/10">
      <style>{`
        @keyframes fireShake {
          0%,100% { transform: translate(0,0); }
          10% { transform: translate(-4px,3px); }
          20% { transform: translate(5px,-2px); }
          30% { transform: translate(-3px,4px); }
          40% { transform: translate(4px,-3px); }
          50% { transform: translate(-2px,2px); }
          60% { transform: translate(3px,-2px); }
          70% { transform: translate(-1px,1px); }
        }
        @keyframes fireGlow {
          0%,100% { filter: brightness(1); }
          50% { filter: brightness(1.3); }
        }
        @keyframes fireFlicker {
          0%,100% { transform: scaleY(1) scaleX(1); }
          25% { transform: scaleY(1.1) scaleX(0.95); }
          50% { transform: scaleY(0.95) scaleX(1.05); }
          75% { transform: scaleY(1.05) scaleX(0.98); }
        }
        @keyframes fireSmoke {
          0%   { opacity: 0; transform: translateY(0) scale(0.3); }
          30%  { opacity: 0.6; transform: translateY(-15px) scale(0.8); }
          100% { opacity: 0; transform: translateY(-60px) scale(1.4); }
        }
        @keyframes fireText {
          0%, 65% { opacity: 0; transform: translateY(10px); }
          75% { opacity: 1; transform: translateY(0); }
          100% { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <div className="relative h-full w-full" style={{ animation: 'fireShake 2s ease-in-out infinite' }}>
        {/* 大火 */}
        <div
          className="absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2"
          style={{ animation: 'fireGlow 0.4s ease-in-out infinite, fireFlicker 0.3s ease-in-out infinite' }}
        >
          <svg width="160" height="200" viewBox="0 0 160 200">
            <ellipse cx="80" cy="160" rx="60" ry="20" fill="#ff3010" opacity="0.6" />
            <ellipse cx="80" cy="130" rx="50" ry="60" fill="#ff5020" opacity="0.85" />
            <ellipse cx="80" cy="115" rx="35" ry="55" fill="#ff8020" opacity="0.9" />
            <ellipse cx="80" cy="100" rx="22" ry="45" fill="#ffc020" opacity="0.95" />
            <ellipse cx="80" cy="90" rx="12" ry="30" fill="#fff0c0" opacity="0.9" />
            <ellipse cx="80" cy="85" rx="5" ry="15" fill="#ffffff" opacity="0.85" />
          </svg>
        </div>

        {/* 火星 */}
        {embers.map((e) => (
          <div
            key={`fe-${e.id}`}
            className="absolute left-1/2 top-[45%] rounded-full bg-amber-400"
            style={{
              // @ts-ignore
              '--ex': `${Math.cos(e.angle) * e.distance}px`,
              '--ey': `${Math.sin(e.angle) * e.distance - 30}px`,
              width: e.size * 2,
              height: e.size * 2,
              boxShadow: '0 0 8px 3px rgba(255,180,50,0.9)',
              animation: `exEmber 1.5s ease-out ${e.delay}s forwards`,
            } as React.CSSProperties}
          />
        ))}

        {/* 浓烟上升 */}
        <div
          className="absolute left-1/2 top-[30%] -translate-x-1/2"
          style={{ animation: 'fireSmoke 2.5s ease-out infinite' }}
        >
          <svg width="140" height="180" viewBox="0 0 140 180">
            <circle cx="35" cy="150" r="25" fill="#555" opacity="0.5" />
            <circle cx="70" cy="130" r="30" fill="#444" opacity="0.55" />
            <circle cx="100" cy="145" r="20" fill="#555" opacity="0.45" />
            <circle cx="55" cy="110" r="22" fill="#666" opacity="0.4" />
            <circle cx="85" cy="100" r="25" fill="#666" opacity="0.4" />
            <circle cx="45" cy="80" r="20" fill="#777" opacity="0.35" />
            <circle cx="90" cy="65" r="18" fill="#888" opacity="0.3" />
          </svg>
        </div>

        {/* 安全提示 */}
        <div
          className="absolute inset-x-0 bottom-4 flex flex-col items-center gap-2"
          style={{ animation: 'fireText 1.8s ease-out forwards' }}
        >
          <div className="rounded-xl bg-orange-600/90 px-5 py-3 text-center text-white shadow-lg">
            <div className="mb-1 text-lg font-bold">🔥 {title}</div>
            <div className="text-sm opacity-90">{message}</div>
            <div className="mt-1 text-xs opacity-75">{tip}</div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg bg-white/90 px-4 py-2 text-sm font-medium text-orange-700 shadow transition-colors hover:bg-white"
          >
            我知道了，重新实验
          </button>
        </div>
      </div>
    </div>
  );
}

// 2D 喷溅/喷发动画覆盖层
function EruptionOverlay2D({
  onDismiss,
  title = "液体喷溅！",
  message = "反应剧烈，液体喷出容器",
  tip = "佩戴护目镜，远离危险区域",
}: {
  onDismiss: () => void;
  title?: string;
  message?: string;
  tip?: string;
}) {
  const droplets = Array.from({ length: 28 }, (_, i) => ({
    id: i,
    angle: -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.2,
    distance: 80 + Math.random() * 100,
    size: 3 + Math.random() * 5,
    delay: Math.random() * 0.3,
    duration: 0.8 + Math.random() * 0.6,
  }));

  return (
    <div className="pointer-events-auto absolute inset-0 z-30 overflow-hidden bg-black/10">
      <style>{`
        @keyframes erShake {
          0%,100% { transform: translate(0,0); }
          15% { transform: translate(-6px,4px); }
          30% { transform: translate(5px,-5px); }
          45% { transform: translate(-4px,3px); }
          60% { transform: translate(3px,-2px); }
          75% { transform: translate(-2px,1px); }
        }
        @keyframes erDrop {
          0%   { transform: translate(0,0) scale(0.5); opacity: 1; }
          60%  { opacity: 1; }
          100% { transform: translate(var(--erx), var(--ery)) scale(0.3); opacity: 0; }
        }
        @keyframes erSplashWave {
          0%   { opacity: 0.8; transform: translate(-50%,-50%) scale(0.3); }
          100% { opacity: 0; transform: translate(-50%,-50%) scale(2); }
        }
        @keyframes erText {
          0%, 60% { opacity: 0; transform: translateY(10px); }
          72% { opacity: 1; transform: translateY(0); }
          100% { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <div className="relative h-full w-full" style={{ animation: 'erShake 1.5s ease-out forwards' }}>
        {/* 飞溅波纹 */}
        <div
          className="absolute left-1/2 top-[40%] rounded-full border-4 border-cyan-300/70"
          style={{
            width: 80,
            height: 30,
            animation: 'erSplashWave 1.0s ease-out forwards',
          }}
        />

        {/* 液滴飞散 */}
        {droplets.map((d) => (
          <div
            key={`d-${d.id}`}
            className="absolute left-1/2 top-[40%] rounded-full bg-cyan-400"
            style={{
              // @ts-ignore
              '--erx': `${Math.cos(d.angle) * d.distance}px`,
              '--ery': `${Math.sin(d.angle) * d.distance}px`,
              width: d.size * 2,
              height: d.size * 2,
              boxShadow: '0 0 4px 1px rgba(100,200,255,0.6)',
              animation: `erDrop ${d.duration}s ease-out ${d.delay}s forwards`,
            } as React.CSSProperties}
          />
        ))}

        {/* 警示雾气 */}
        <div
          className="absolute left-1/2 top-[35%] -translate-x-1/2 -translate-y-1/2"
          style={{ animation: 'exSmoke 1.2s ease-out 0.2s forwards' }}
        >
          <svg width="120" height="80" viewBox="0 0 120 80">
            <circle cx="30" cy="60" r="18" fill="#aaddee" opacity="0.35" />
            <circle cx="60" cy="45" r="22" fill="#99ccdd" opacity="0.4" />
            <circle cx="90" cy="55" r="16" fill="#aaddcc" opacity="0.35" />
          </svg>
        </div>

        {/* 安全提示 */}
        <div
          className="absolute inset-x-0 bottom-4 flex flex-col items-center gap-2"
          style={{ animation: 'erText 1.8s ease-out forwards' }}
        >
          <div className="rounded-xl bg-amber-600/90 px-5 py-3 text-center text-white shadow-lg">
            <div className="mb-1 text-lg font-bold">💧 {title}</div>
            <div className="text-sm opacity-90">{message}</div>
            <div className="mt-1 text-xs opacity-75">{tip}</div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg bg-white/90 px-4 py-2 text-sm font-medium text-amber-700 shadow transition-colors hover:bg-white"
          >
            我知道了，重新实验
          </button>
        </div>
      </div>
    </div>
  );
}

// pH 试纸颜色对照表（广泛试纸 1-14）
const PH_COLOR_MAP: { ph: number; color: string }[] = [
  { ph: 1, color: '#d73027' },
  { ph: 2, color: '#ea553a' },
  { ph: 3, color: '#f46d43' },
  { ph: 4, color: '#fdae61' },
  { ph: 5, color: '#fee08b' },
  { ph: 6, color: '#d9ef8b' },
  { ph: 7, color: '#a6d96a' },
  { ph: 8, color: '#66bd63' },
  { ph: 9, color: '#1a9850' },
  { ph: 10, color: '#006837' },
  { ph: 11, color: '#1a5276' },
  { ph: 12, color: '#2166ac' },
  { ph: 13, color: '#4393c3' },
  { ph: 14, color: '#92c5de' },
];

function getPHColor(ph: number): string {
  const idx = Math.max(0, Math.min(13, Math.round(ph) - 1));
  return PH_COLOR_MAP[idx].color;
}

// 2D PH 试纸组件：浸入溶液后试纸条变色
function PHTestPaper2D({ ph }: { ph: number }) {
  const targetColor = getPHColor(ph);
  const displayPH = ph.toFixed(1);

  return (
    <div className="pointer-events-none absolute left-[60%] top-[15%] z-20">
      <style>{`
        @keyframes phDip {
          0%   { transform: translateY(-30px); opacity: 0; }
          20%  { transform: translateY(10px); opacity: 1; }
          55%  { transform: translateY(12px); opacity: 1; }
          100% { transform: translateY(12px); opacity: 1; }
        }
        @keyframes phColor {
          0%   { background-color: #f5f5dc; }
          100% { background-color: var(--ph-color); }
        }
      `}</style>

      <div style={{ animation: 'phDip 1.5s ease-out forwards' }}>
        <svg width="18" height="80" viewBox="0 0 18 80">
          {/* 试纸上端（手持部分） */}
          <rect x="5" y="0" width="8" height="12" rx="1" fill="#e8dcc4" stroke="#b8a88a" strokeWidth="0.5" />
          {/* 夹子 */}
          <rect x="3" y="10" width="12" height="6" rx="1" fill="#888" />
          {/* 试纸主体 */}
          <rect
            x="4" y="14" width="10" height="60" rx="1"
            fill={targetColor}
            stroke="#c0b896"
            strokeWidth="0.3"
            style={{
              transition: 'fill 1.2s ease-in-out',
            }}
          />
          {/* 比色条刻度 */}
          {PH_COLOR_MAP.map((c, i) => (
            <rect
              key={c.ph}
              x="0" y={i * 4}
              width="3" height="3"
              fill={c.color}
              opacity="0.7"
            />
          ))}
        </svg>
        <div
          className="mt-1 text-center text-xs font-semibold"
          style={{ color: targetColor }}
        >
          pH {displayPH}
        </div>
      </div>
    </div>
  );
}

// 2D 反应现象组件：气泡/颜色渐变/沉淀/蒸汽
function ReactionPhenomena2D({
  result,
  hot,
}: {
  result: ReactionResult | null;
  hot: boolean;
}) {
  if (!result?.reacted) return null;

  return (
    <>
      {result.producesGas && <ReactionBubbles2D />}
      {result.producesPrecipitate && <ReactionPrecipitate2D />}
      {(hot || result.thermal === "exothermic") && <ReactionSteam2D />}
      {result.colorChange && <ReactionColorGlow2D />}
    </>
  );
}

// 气泡动画：从底部上升的气泡
function ReactionBubbles2D() {
  const bubbles = Array.from({ length: 10 }, (_, i) => ({
    id: i,
    x: 20 + Math.random() * 60,
    size: 3 + Math.random() * 6,
    delay: Math.random() * 1.5,
    duration: 1.5 + Math.random() * 1.0,
  }));

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <style>{`
        @keyframes bubbleRise {
          0%   { transform: translateY(0) scale(0.5); opacity: 0; }
          10%  { opacity: 0.9; }
          100% { transform: translateY(-100px) scale(1); opacity: 0; }
        }
      `}</style>
      {bubbles.map((b) => (
        <div
          key={b.id}
          className="absolute rounded-full bg-white/70"
          style={{
            left: `${b.x}%`,
            bottom: '20%',
            width: b.size,
            height: b.size,
            boxShadow: '0 0 2px 1px rgba(255,255,255,0.6)',
            animation: `bubbleRise ${b.duration}s ease-in ${b.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

// 沉淀动画：底部出现沉淀
function ReactionPrecipitate2D() {
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <style>{`
        @keyframes precipitateForm {
          0%   { opacity: 0; transform: translateY(-20px); }
          60%  { opacity: 0.7; }
          100% { opacity: 0.85; transform: translateY(0); }
        }
      `}</style>
      <div
        className="absolute bottom-[18%] left-[25%] right-[25%] h-[12%] rounded-b-lg"
        style={{
          background: 'linear-gradient(to top, rgba(180,190,210,0.8), rgba(180,190,210,0.2))',
          animation: 'precipitateForm 1.5s ease-out forwards',
        }}
      />
    </div>
  );
}

// 蒸汽/烟雾动画：液面上升的蒸汽
function ReactionSteam2D() {
  const steams = Array.from({ length: 6 }, (_, i) => ({
    id: i,
    x: 30 + Math.random() * 40,
    delay: Math.random() * 1.5,
    duration: 2 + Math.random() * 1.5,
  }));

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <style>{`
        @keyframes steamRise {
          0%   { opacity: 0; transform: translateY(0) scale(0.6); }
          30%  { opacity: 0.5; }
          100% { opacity: 0; transform: translateY(-50px) scale(1.2); }
        }
      `}</style>
      {steams.map((s) => (
        <div
          key={s.id}
          className="absolute rounded-full bg-white/30 blur-sm"
          style={{
            left: `${s.x}%`,
            bottom: '40%',
            width: 14,
            height: 14,
            animation: `steamRise ${s.duration}s ease-out ${s.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

// 颜色变化动画：液体发光提示
function ReactionColorGlow2D() {
  return (
    <div className="pointer-events-none absolute inset-0 z-5">
      <style>{`
        @keyframes colorPulse {
          0%,100% { box-shadow: 0 0 0 0 rgba(255,180,200,0); }
          50%     { box-shadow: 0 0 20px 6px rgba(255,180,200,0.3); }
        }
      `}</style>
      <div
        className="absolute bottom-[20%] left-[20%] right-[20%] h-[30%] rounded-b-lg"
        style={{ animation: 'colorPulse 2s ease-in-out infinite' }}
      />
    </div>
  );
}

// 生成不规则碎片多边形顶点
function generateFragmentPoints(): string {
  const n = 4 + Math.floor(Math.random() * 3);
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    const r = 3 + Math.random() * 4;
    pts.push(`${5 + Math.cos(a) * r},${4 + Math.sin(a) * r}`);
  }
  return pts.join(' ');
}

// 2D 屏幕裂纹覆盖层：Canvas 绘制蜘蛛网式碎裂纹理
function ScreenCrack2D() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rafId = requestAnimationFrame(() => {
      const rect = container.getBoundingClientRect();
      let w = rect.width;
      let h = rect.height;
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

      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);

      drawShatter2D(ctx, w / 2, h / 2, Math.sqrt((w / 2) ** 2 + (h / 2) ** 2) * 1.1);
    });

    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-40"
      style={{ animation: 'exCrackFade 3.2s ease-out forwards' }}
    >
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}

// 种子随机
function seededRand2D(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

// 绘制蜘蛛网式裂纹
function drawShatter2D(ctx: CanvasRenderingContext2D, cx: number, cy: number, maxR: number) {
  const rand = seededRand2D(42);

  // 1. 环形交叉裂纹（6圈）
  for (let r = 0; r < 6; r++) {
    const ringR = maxR * (0.12 + (r / 6) * 0.75);
    const steps = 24 + r * 4;
    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      const wobble = 1 + Math.sin(a * (3 + r)) * 0.04 + (rand() - 0.5) * 0.03;
      const rr = ringR * wobble;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = `rgba(240, 245, 255, ${0.7 - r * 0.08})`;
    ctx.lineWidth = 1.2 - r * 0.15;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(200, 210, 230, 0.4)';
    ctx.shadowBlur = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // 2. 主辐射裂纹（12条，不均匀分布）
  const angles: number[] = [];
  for (let i = 0; i < 12; i++) {
    angles.push((i / 12) * Math.PI * 2 + (rand() - 0.5) * 0.25);
  }
  angles.sort((a, b) => a - b);

  for (const angle of angles) {
    const lenFactor = 0.75 + rand() * 0.25;
    const segments = 8 + Math.floor(rand() * 5);
    let prevAngle = angle;
    let prevX = cx;
    let prevY = cy;

    for (let s = 1; s <= segments; s++) {
      const t = s / segments;
      const jitter = (1 - t) * 0.02 + rand() * 0.08;
      const newAngle = angle + (rand() - 0.5) * jitter * 2;
      const r = maxR * lenFactor * t;
      const x = cx + Math.cos(newAngle) * r;
      const y = cy + Math.sin(newAngle) * r;

      // 主裂纹：近粗远细
      const thickness = 2.2 * (1 - t * 0.6);
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(x, y);
      ctx.strokeStyle = `rgba(245, 248, 255, ${0.95 * (1 - t * 0.3)})`;
      ctx.lineWidth = thickness;
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
      ctx.shadowBlur = 4;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 分出次级裂纹
      if (t > 0.15 && t < 0.7 && rand() < 0.4) {
        const branchAngle = newAngle + (rand() > 0.5 ? 1 : -1) * (0.3 + rand() * 0.5);
        const branchLen = maxR * (0.15 + rand() * 0.25) * (1 - t * 0.5);
        const bSegs = 3 + Math.floor(rand() * 3);
        let bx = x;
        let by = y;
        for (let bs = 1; bs <= bSegs; bs++) {
          const bt = bs / bSegs;
          const br = branchLen * bt;
          const ba = branchAngle + (rand() - 0.5) * 0.15;
          const nx = x + Math.cos(ba) * br;
          const ny = y + Math.sin(ba) * br;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(nx, ny);
          ctx.strokeStyle = `rgba(220, 228, 240, ${0.55 + rand() * 0.25})`;
          ctx.lineWidth = 0.8 + rand() * 0.6;
          ctx.lineCap = 'round';
          ctx.shadowColor = 'rgba(200, 210, 230, 0.3)';
          ctx.shadowBlur = 2;
          ctx.stroke();
          ctx.shadowBlur = 0;
          bx = nx;
          by = ny;
        }
      }

      prevAngle = newAngle;
      prevX = x;
      prevY = y;
    }
  }

  // 3. 中心爆裂区
  const burstR = maxR * 0.06;
  ctx.beginPath();
  ctx.arc(cx, cy, burstR * 2.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, burstR * 1.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, burstR * 0.8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, burstR * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.fill();

  // 碎裂缺口
  const gapRand = seededRand2D(99);
  for (let i = 0; i < 8; i++) {
    const angle = gapRand() * Math.PI * 2;
    const dist = burstR * (1 + gapRand() * 1.5);
    const size = burstR * (0.3 + gapRand() * 0.5);
    const px = cx + Math.cos(angle) * dist;
    const py = cy + Math.sin(angle) * dist;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(angle + 0.5) * size, py + Math.sin(angle + 0.5) * size);
    ctx.lineTo(px + Math.cos(angle - 0.3) * size, py + Math.sin(angle - 0.3) * size);
    ctx.closePath();
    ctx.fillStyle = `rgba(255, 255, 255, ${0.05 + gapRand() * 0.1})`;
    ctx.fill();
  }
}
