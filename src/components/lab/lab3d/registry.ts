// 3D 实验注册表。已注册的实验在实验台提供 3D 视图切换。
// 专用场景：4 个（有独立 3D 组件，含特殊交互逻辑）
// 通用场景：约 97 个（由 GenericScene 根据 sceneConfig 配置驱动渲染）

// 拥有专用 3D 组件的实验（独立文件，含特殊交互如滴定曲线、爆炸等）
export const SPECIAL_3D_SCENES = new Set<string>([
  "iron-copper-sulfate", // 铁置换硫酸铜
  "h2-from-zinc", // 锌与稀硫酸制氢
  "acid-base-titration", // 酸碱中和滴定
  "sodium-water", // 钠与水反应（含爆炸交互）
]);

// 所有实验均提供 3D 视图
export const EXPERIMENTS_WITH_3D = new Set<string>([
  // ─── 酸碱类 ───
  "acid-base-titration",
  "hcl-naoh-neutralization",
  "indicator-color-change",
  "vinegar-soda",
  "metal-oxide-acid",
  "limewater-co2",
  "carbonate-acid-identify",
  "ph-measurement",
  "weak-acid-ionization",
  "salt-hydrolysis",
  "antacid-stomach",
  "diprotic-acid-titration",
  "buffer-solution",
  // ─── 气体类 ───
  "co2-preparation",
  "o2-from-h2o2",
  "h2-from-zinc",
  "nh3-preparation",
  "so2-preparation",
  "h2s-preparation",
  "co2-baking-soda",
  "ammonia-fountain-hcl",
  "carbonate-thermal",
  "co2-properties",
  "o2-properties",
  "chlorine-preparation",
  // ─── 沉淀类 ───
  "agcl-precipitation",
  "baso4-precipitation",
  "cuoh2-precipitation",
  "feoh3-precipitation",
  "caco3-precipitation",
  "mgoh2-precipitation",
  "agi-precipitation",
  "agbr-precipitation",
  "precipitation-conversion",
  "hard-water-softening",
  "baso4-gravimetric",
  "double-decomposition-rule",
  // ─── 氧化还原类 ───
  "kmno4-oxalic-acid",
  "kmno4-fe2",
  "halogen-displacement-cl-br",
  "halogen-displacement-br-i",
  "iodine-starch",
  "so2-bromine-water",
  "h2o2-ki-catalysis",
  "copper-nitric-acid",
  "fe3-reduction-by-iron",
  "kmno4-ethanol",
  "iodine-clock",
  "chlorine-bleaching",
  "fe2-fe3-conversion",
  // ─── 金属类 ───
  "metal-activity-acid",
  "iron-copper-sulfate",
  "copper-silver-nitrate",
  "sodium-water",
  "iron-rusting",
  "aluminum-acid-base",
  "magnesium-burning",
  "thermite-reaction",
  "metal-displacement-series",
  "aluminum-oxide-film",
  // ─── 配位类 ───
  "fe3-scn-coloring",
  "copper-ammonia-complex",
  "fe3-equilibrium-shift",
  "phenol-fecl3-coloring",
  "silver-ammonia-prep",
  "diammine-silver-test",
  "cobalt-chloride-equilibrium",
  "prussian-blue",
  // ─── 有机类 ───
  "ester-synthesis",
  "silver-mirror",
  "glucose-fehling",
  "ethylene-bromine",
  "ethanol-sodium",
  "phenol-bromine-water",
  "starch-iodine-test",
  "sucrose-hydrolysis",
  "ethanol-oxidation-copper",
  "soap-saponification",
  // ─── 热力学类 ───
  "solubility-measurement",
  "dissolution-heat",
  "neutralization-enthalpy",
  "endothermic-reaction",
  "reaction-rate-temperature",
  "concentration-rate",
  "catalyst-rate",
  "surface-area-rate",
  "chemical-equilibrium-temp",
  "instant-cold-pack",
  // ─── 分析检验/电化学类 ───
  "flame-test",
  "chloride-identification",
  "sulfate-identification",
  "carbonate-identification",
  "fe3-identification",
  "ammonium-identification",
  "copper-identification",
  "copper-electrolysis",
  "copper-zinc-cell",
  "electroplating-copper",
  "iron-electrochemical-corrosion",
  "sacrificial-anode",
  "gas-volume-measurement",
  "crystallization-purification",
]);

export function has3D(slug: string): boolean {
  return EXPERIMENTS_WITH_3D.has(slug);
}

export function isSpecial3D(slug: string): boolean {
  return SPECIAL_3D_SCENES.has(slug);
}
