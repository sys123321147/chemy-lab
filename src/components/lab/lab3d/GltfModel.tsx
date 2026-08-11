"use client";

// 通用 glTF 模型加载组件：加载 public/models/lab 下的专业器材模型，
// 自动增强玻璃材质（材质名含 glass/玻璃 时提高透明与折射感）。
// 模型缺失时通过 onError 回调通知父组件切换到 fallback，不抛异常。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshPhysicalMaterial, Mesh, type Group, type Object3D } from "three";

interface GltfModelProps {
  url: string;
  scale?: number;
  position?: [number, number, number];
  onError?: () => void;
}

export function GltfModel({ url, scale = 1, position = [0, 0, 0], onError }: GltfModelProps) {
  const [loaded, setLoaded] = useState(false);
  const [obj, setObj] = useState<Object3D | null>(null);
  const erroredRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        if (cancelled) return;
        const scene = gltf.scene;
        scene.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          o.castShadow = true;
          o.receiveShadow = true;
          const mat = o.material;
          const name = (Array.isArray(mat) ? mat[0]?.name : mat?.name) ?? "";
          if (/glass|玻璃|transparent/i.test(name) || /glass|玻璃/i.test(o.name)) {
            const glass = new MeshPhysicalMaterial({
              color: "#eef7ff",
              transparent: true,
              opacity: 0.3,
              roughness: 0.06,
              metalness: 0,
              transmission: 0.7,
              ior: 1.45,
              thickness: 0.3,
              depthWrite: false,
            });
            o.material = glass;
          }
        });
        setObj(scene);
        setLoaded(true);
      },
      undefined,
      () => {
        if (!cancelled && !erroredRef.current) {
          erroredRef.current = true;
          onError?.();
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [url, onError]);

  if (!loaded || !obj) return null;

  return <primitive object={obj as Group} scale={scale} position={position} />;
}
