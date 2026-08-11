"use client";

// 模型加载容错包装：优先加载专业 glTF 模型，文件缺失/加载失败时回退到
// 程序化几何（fallback），保证未放模型前应用照常可用、不崩溃。
// 关键改进：GltfModel 内部使用 state ref 跟踪加载失败，失败后静默返回 null，
// 避免 React ErrorBoundary 在开发模式下刷屏 console。
import { useState, type ReactNode } from "react";
import { GltfModel } from "./GltfModel";

// 内部组件：尝试加载模型，失败时由外层切换到 fallback
function ModelLoader({
  url,
  scale,
  position,
  onError,
}: {
  url: string;
  scale?: number;
  position?: [number, number, number];
  onError: () => void;
}) {
  return <GltfModel url={url} scale={scale} position={position} onError={onError} />;
}

// url：模型路径；fallback：模型不可用时的程序化几何
export function ModelOrFallback({
  url,
  scale,
  position,
  fallback,
}: {
  url: string;
  scale?: number;
  position?: [number, number, number];
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <>{fallback}</>;
  }

  return (
    <ModelLoader
      url={url}
      scale={scale}
      position={position}
      onError={() => setFailed(true)}
    />
  );
}
