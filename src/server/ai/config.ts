// AI 导师 API 配置读取
// 严禁硬编码 apiKey：从环境变量读取 OpenAI 兼容的 API 配置，
// 三者缺失则抛出可读错误。兼容硅基流动 / DeepSeek / OpenAI 等兼容端点。
// 环境变量：
//   AI_BASE_URL — API 基础地址（如 https://api.siliconflow.cn/v1）
//   AI_API_KEY  — API 密钥（sk-xxx）
//   AI_MODEL    — 模型名（如 deepseek-ai/DeepSeek-V3）

// 默认模型：硅基流动上的 DeepSeek-V3
export const DEFAULT_AI_MODEL = "deepseek-ai/DeepSeek-V3";

// 对外暴露的 AI API 配置
export interface AiApiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

// 获取 AI API 配置：从环境变量读取，baseUrl/apiKey 任一缺失则抛出可读错误。
export function getAiApiConfig(): AiApiConfig {
  const baseUrl = process.env.AI_BASE_URL?.trim() || "";
  const apiKey = process.env.AI_API_KEY?.trim() || "";
  const model = process.env.AI_MODEL?.trim() || DEFAULT_AI_MODEL;

  if (!baseUrl || !apiKey) {
    const missing = [!baseUrl && "AI_BASE_URL", !apiKey && "AI_API_KEY"]
      .filter(Boolean)
      .join("、");
    throw new Error(
      `未找到可用的 AI API 配置（缺少 ${missing}）。` +
        `请在 .env 中设置 AI_BASE_URL / AI_API_KEY 环境变量。`,
    );
  }

  return { baseUrl, apiKey, model };
}
