// 3D 场景配置：为每个实验定义容器类型、液体颜色、反应现象等参数。
// 通用场景组件根据此配置渲染对应的 3D 视觉效果，无需逐个创建独立场景文件。

export type ContainerType =
  | "tube" // 试管（试管架上的玻璃试管）
  | "beaker" // 烧杯
  | "flask" // 锥形瓶
  | "gas" // 气体制备装置（锥形瓶+导管+集气瓶）
  | "heating" // 加热装置（试管+酒精灯）
  | "electrolysis" // 电解槽
  | "cell" // 原电池
  | "flame"; // 焰色反应（火焰+铂丝）

export type EffectType =
  | "none"
  | "silver-mirror" // 银镜
  | "crystal" // 晶体生长
  | "smoke" // 白烟
  | "flame-color" // 火焰颜色
  | "color-fade" // 褪色
  | "explosion"; // 爆炸（仅 sodium-water 已有专用场景）

// 危险类型：标记实验失败时的后果类型（基于化学反应特性）
// - explosion: 爆炸（强光+冲击波+碎片+屏幕晃动）
// - fire: 起火（火焰+强光+烟）
// - eruption: 喷溅（液体喷出+气泡+烟）
export type HazardType =
  | "explosion" // 爆炸
  | "fire" // 起火
  | "eruption"; // 喷溅

export interface SceneConfig {
  container: ContainerType;
  liquidColor?: string; // 初始液体颜色
  reactedColor?: string; // 反应后液体颜色
  precipitateColor?: string; // 沉淀颜色
  hasGas?: boolean; // 是否有气泡
  hasHeating?: boolean; // 是否有加热
  effect?: EffectType; // 特殊效果
  metalColor?: string; // 金属反应物颜色
  flameColor?: string; // 火焰颜色（焰色反应）
  hazard?: HazardType; // 主危险类型（失败后果）
  extraHazards?: HazardType[]; // 叠加危险类型（与主类型同时触发，如爆炸+起火）
  hazardCondition?: "overheat" | "excess" | "mix-order"; // 触发条件
  hazardThreshold?: number; // 触发阈值（温度或加入次数）
}

// 默认配置：无色试管
const DEFAULT: SceneConfig = { container: "tube" };

// ─── 酸碱类 ───
const acidBase: Record<string, SceneConfig> = {
  "hcl-naoh-neutralization": { container: "beaker", liquidColor: "#e8f0f5", reactedColor: "#e8f0f5", hasHeating: true, effect: "none" },
  "indicator-color-change": { container: "tube", liquidColor: "#e8f0f5", reactedColor: "#ff6b9d" },
  "vinegar-soda": { container: "flask", liquidColor: "#f5f0e8", hasGas: true },
  "metal-oxide-acid": { container: "heating", liquidColor: "#3a3a3a", reactedColor: "#2f93dd", hasHeating: true },
  "limewater-co2": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#f0f0f0", hasGas: true },
  "carbonate-acid-identify": { container: "tube", liquidColor: "#e8f0f5", hasGas: true },
  "ph-measurement": { container: "tube", liquidColor: "#e8f0f5" },
  "weak-acid-ionization": { container: "tube", liquidColor: "#e8f0f5", hasGas: true, metalColor: "#c0c0c0" },
  "salt-hydrolysis": { container: "tube", liquidColor: "#e8f0f5", reactedColor: "#ffb3ba" },
  "antacid-stomach": { container: "beaker", liquidColor: "#f5e8e8", hasGas: true },
  "diprotic-acid-titration": { container: "flask", liquidColor: "#e8f0f5", reactedColor: "#ff6b9d" },
  "buffer-solution": { container: "beaker", liquidColor: "#e8f0f5" },
};

// ─── 气体类 ───
const gas: Record<string, SceneConfig> = {
  "co2-preparation": { container: "gas", liquidColor: "#e8f0f5", hasGas: true },
  "o2-from-h2o2": { container: "gas", liquidColor: "#dfeef0", hasGas: true },
  "nh3-preparation": { container: "heating", liquidColor: "#e8f0f5", hasGas: true, hasHeating: true, effect: "smoke" },
  "so2-preparation": { container: "gas", liquidColor: "#e8f0f5", hasGas: true },
  "h2s-preparation": { container: "gas", liquidColor: "#e8f0f5", hasGas: true },
  "co2-baking-soda": { container: "heating", liquidColor: "#f5f0e8", hasGas: true, hasHeating: true },
  "ammonia-fountain-hcl": { container: "flask", liquidColor: "#e8f0f5", effect: "smoke" },
  "carbonate-thermal": { container: "heating", liquidColor: "#e8f0f5", hasGas: true, hasHeating: true },
  "co2-properties": { container: "beaker", liquidColor: "#dfeef0" },
  "o2-properties": { container: "flask", effect: "flame-color", flameColor: "#ffffff" },
  "chlorine-preparation": { container: "heating", liquidColor: "#d4f0c0", hasGas: true, hasHeating: true },
};

// ─── 沉淀类 ───
const precipitation: Record<string, SceneConfig> = {
  "agcl-precipitation": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#ffffff" },
  "baso4-precipitation": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#ffffff" },
  "cuoh2-precipitation": { container: "tube", liquidColor: "#2f93dd", precipitateColor: "#1a6bb8" },
  "feoh3-precipitation": { container: "tube", liquidColor: "#d4a040", precipitateColor: "#8b4513" },
  "caco3-precipitation": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#f0f0f0" },
  "mgoh2-precipitation": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#f5f5f5" },
  "agi-precipitation": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#f0d020" },
  "agbr-precipitation": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#e8e0a0" },
  "precipitation-conversion": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#8b4513" },
  "hard-water-softening": { container: "beaker", liquidColor: "#e8f0f5", precipitateColor: "#f0f0f0" },
  "baso4-gravimetric": { container: "beaker", liquidColor: "#e8f0f5", precipitateColor: "#ffffff" },
  "double-decomposition-rule": { container: "tube", liquidColor: "#2f93dd", precipitateColor: "#1a6bb8" },
};

// ─── 氧化还原类 ───
const redox: Record<string, SceneConfig> = {
  "kmno4-oxalic-acid": { container: "tube", liquidColor: "#7b2cbf", reactedColor: "#e8f0f5", effect: "color-fade", hasHeating: true },
  "kmno4-fe2": { container: "flask", liquidColor: "#7b2cbf", reactedColor: "#e8f0f5", effect: "color-fade" },
  "halogen-displacement-cl-br": { container: "tube", liquidColor: "#e8f0f5", reactedColor: "#ff8c00" },
  "halogen-displacement-br-i": { container: "tube", liquidColor: "#ff8c00", reactedColor: "#4b0082" },
  "iodine-starch": { container: "tube", liquidColor: "#c0a020", reactedColor: "#0000ff" },
  "so2-bromine-water": { container: "tube", liquidColor: "#ff8c00", reactedColor: "#e8f0f5", effect: "color-fade" },
  "h2o2-ki-catalysis": { container: "flask", liquidColor: "#e8f0f5", hasGas: true, hazard: "eruption", hazardCondition: "excess", hazardThreshold: 3 },
  "copper-nitric-acid": { container: "tube", liquidColor: "#e8f0f5", reactedColor: "#2f93dd", hasGas: true, metalColor: "#b87333", hazard: "eruption", extraHazards: ["fire"], hazardCondition: "excess", hazardThreshold: 2 },
  "fe3-reduction-by-iron": { container: "tube", liquidColor: "#c4820e", reactedColor: "#5a9e5a", metalColor: "#9aa3ad" },
  "kmno4-ethanol": { container: "tube", liquidColor: "#7b2cbf", reactedColor: "#e8f0f5", effect: "color-fade" },
  "iodine-clock": { container: "beaker", liquidColor: "#e8f0f5", reactedColor: "#0000ff" },
  "chlorine-bleaching": { container: "tube", liquidColor: "#d4f0c0", reactedColor: "#e8f0f5", effect: "color-fade" },
  "fe2-fe3-conversion": { container: "tube", liquidColor: "#5a9e5a", reactedColor: "#c4820e" },
};

// ─── 金属类 ───
const metal: Record<string, SceneConfig> = {
  "metal-activity-acid": { container: "tube", liquidColor: "#e8f0f5", hasGas: true, metalColor: "#c0c0c0", hazard: "explosion", extraHazards: ["eruption"], hazardCondition: "excess", hazardThreshold: 3 },
  "copper-silver-nitrate": { container: "tube", liquidColor: "#e8f0f5", reactedColor: "#2f93dd", effect: "crystal", metalColor: "#b87333" },
  "iron-rusting": { container: "tube", liquidColor: "#e8f0f5", reactedColor: "#8b4513", metalColor: "#9aa3ad" },
  "aluminum-acid-base": { container: "tube", liquidColor: "#e8f0f5", hasGas: true, metalColor: "#c0c0c0", hazard: "explosion", extraHazards: ["eruption"], hazardCondition: "overheat", hazardThreshold: 70 },
  "magnesium-burning": { container: "flame", flameColor: "#ffffff", effect: "flame-color", hazard: "fire", hazardCondition: "excess", hazardThreshold: 2 },
  "thermite-reaction": { container: "heating", hasHeating: true, effect: "flame-color", flameColor: "#fff0a0", hazard: "explosion", extraHazards: ["fire"], hazardCondition: "overheat", hazardThreshold: 80 },
  "metal-displacement-series": { container: "beaker", liquidColor: "#2f93dd", reactedColor: "#bfe0f0", metalColor: "#9aa3ad" },
  "aluminum-oxide-film": { container: "tube", liquidColor: "#e8f0f5", hasGas: true, metalColor: "#c0c0c0" },
};

// ─── 配位类 ───
const coordination: Record<string, SceneConfig> = {
  "fe3-scn-coloring": { container: "tube", liquidColor: "#c4820e", reactedColor: "#8b0000" },
  "copper-ammonia-complex": { container: "tube", liquidColor: "#2f93dd", reactedColor: "#000080", precipitateColor: "#1a6bb8" },
  "fe3-equilibrium-shift": { container: "tube", liquidColor: "#8b0000", reactedColor: "#c4820e" },
  "phenol-fecl3-coloring": { container: "tube", liquidColor: "#e8f0f5", reactedColor: "#6a0dad" },
  "silver-ammonia-prep": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#a0a0a0", reactedColor: "#e8f0f5" },
  "diammine-silver-test": { container: "flask", liquidColor: "#e8f0f5", reactedColor: "#0000ff" },
  "cobalt-chloride-equilibrium": { container: "heating", liquidColor: "#ff80c0", reactedColor: "#0000ff", hasHeating: true },
  "prussian-blue": { container: "tube", liquidColor: "#5a9e5a", precipitateColor: "#000080" },
};

// ─── 有机类 ───
const organic: Record<string, SceneConfig> = {
  "ester-synthesis": { container: "heating", liquidColor: "#e8f0f5", hasGas: true, hasHeating: true, hazard: "eruption", hazardCondition: "overheat", hazardThreshold: 85 },
  "silver-mirror": { container: "heating", liquidColor: "#e8f0f5", effect: "silver-mirror", hasHeating: true },
  "glucose-fehling": { container: "heating", liquidColor: "#2f93dd", precipitateColor: "#b22222", hasHeating: true },
  "ethylene-bromine": { container: "tube", liquidColor: "#ff8c00", reactedColor: "#e8f0f5", effect: "color-fade", hasGas: true },
  "ethanol-sodium": { container: "tube", liquidColor: "#e8f0f5", hasGas: true, metalColor: "#c0c0c0", hazard: "explosion", extraHazards: ["fire"], hazardCondition: "excess", hazardThreshold: 3 },
  "phenol-bromine-water": { container: "tube", liquidColor: "#ff8c00", precipitateColor: "#ffffff", effect: "color-fade" },
  "starch-iodine-test": { container: "tube", liquidColor: "#c0a020", reactedColor: "#0000ff" },
  "sucrose-hydrolysis": { container: "heating", liquidColor: "#e8f0f5", hasHeating: true },
  "ethanol-oxidation-copper": { container: "heating", liquidColor: "#e8f0f5", hasHeating: true, metalColor: "#b87333", hazard: "fire", extraHazards: ["eruption"], hazardCondition: "overheat", hazardThreshold: 80 },
  "soap-saponification": { container: "heating", liquidColor: "#f5f0e8", hasHeating: true },
};

// ─── 热力学类 ───
const thermo: Record<string, SceneConfig> = {
  "solubility-measurement": { container: "beaker", liquidColor: "#e8f0f5", hasHeating: true },
  "dissolution-heat": { container: "beaker", liquidColor: "#e8f0f5", hasHeating: true, hazard: "eruption", hazardCondition: "mix-order", hazardThreshold: 1 },
  "neutralization-enthalpy": { container: "beaker", liquidColor: "#e8f0f5", hasHeating: true },
  "endothermic-reaction": { container: "beaker", liquidColor: "#e8f0f5", hasHeating: true },
  "reaction-rate-temperature": { container: "flask", liquidColor: "#e8f0f5", precipitateColor: "#f0f0e0", hasHeating: true },
  "concentration-rate": { container: "tube", liquidColor: "#e8f0f5", hasGas: true, metalColor: "#c0c0c0" },
  "catalyst-rate": { container: "flask", liquidColor: "#e8f0f5", hasGas: true },
  "surface-area-rate": { container: "flask", liquidColor: "#e8f0f5", hasGas: true },
  "chemical-equilibrium-temp": { container: "heating", liquidColor: "#8b0000", reactedColor: "#d4a040", hasHeating: true },
  "instant-cold-pack": { container: "beaker", liquidColor: "#e8f0f5" },
};

// ─── 分析检验/电化学类 ───
const analysis: Record<string, SceneConfig> = {
  "flame-test": { container: "flame", flameColor: "#ffd700", effect: "flame-color" },
  "chloride-identification": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#ffffff" },
  "sulfate-identification": { container: "tube", liquidColor: "#e8f0f5", precipitateColor: "#ffffff" },
  "carbonate-identification": { container: "tube", liquidColor: "#e8f0f5", hasGas: true },
  "fe3-identification": { container: "tube", liquidColor: "#c4820e", reactedColor: "#8b0000" },
  "ammonium-identification": { container: "heating", liquidColor: "#e8f0f5", hasGas: true, hasHeating: true, effect: "smoke" },
  "copper-identification": { container: "tube", liquidColor: "#2f93dd", precipitateColor: "#1a6bb8" },
  "copper-electrolysis": { container: "electrolysis", liquidColor: "#2f93dd", metalColor: "#b87333" },
  "copper-zinc-cell": { container: "cell", liquidColor: "#e8f0f5", metalColor: "#9aa3ad" },
  "electroplating-copper": { container: "electrolysis", liquidColor: "#2f93dd", metalColor: "#b87333" },
  "iron-electrochemical-corrosion": { container: "beaker", liquidColor: "#dfeef0", metalColor: "#9aa3ad" },
  "sacrificial-anode": { container: "beaker", liquidColor: "#dfeef0", metalColor: "#9aa3ad" },
  "gas-volume-measurement": { container: "gas", liquidColor: "#e8f0f5", hasGas: true },
  "crystallization-purification": { container: "heating", liquidColor: "#e8f0f5", hasHeating: true },
};

// 合并所有配置
const allConfigs: Record<string, SceneConfig> = {
  ...acidBase,
  ...gas,
  ...precipitation,
  ...redox,
  ...metal,
  ...coordination,
  ...organic,
  ...thermo,
  ...analysis,
};

export function getSceneConfig(slug: string): SceneConfig {
  return allConfigs[slug] ?? DEFAULT;
}
