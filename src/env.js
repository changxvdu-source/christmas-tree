// HDRI 环境贴图：Poly Haven「Winter Evening」(CC0) — https://polyhaven.com/a/winter_evening
// 文件被 esbuild 以二进制打包进 dist/app.js，双击 index.html 也能离线使用。
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import hdr from '../assets/winter_evening_1k.hdr';

export async function loadEnv() {
  const url = URL.createObjectURL(new Blob([hdr]));
  try {
    const tex = await new HDRLoader().loadAsync(url);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    return tex;
  } finally {
    URL.revokeObjectURL(url);
  }
}
