import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [preact()],
  server: { port: 5173, hmr: process.env.HMR === '1', watch: { ignored: ['**/blender/**', '**/shots/**', '**/server/data/**'] } },
  optimizeDeps: { include: ['three/webgpu', 'three/tsl', '@pmndrs/assets/hdri/night.exr.js', '@pmndrs/assets/hdri/park.exr.js', '@pmndrs/assets/hdri/dawn.exr.js', '@pmndrs/assets/hdri/sunset.exr.js', 'three/addons/csm/CSMShadowNode.js', '@pmndrs/assets/hdri/warehouse.exr.js', 'three/addons/loaders/EXRLoader.js', 'three/addons/loaders/GLTFLoader.js', 'three/addons/utils/BufferGeometryUtils.js', 'three/addons/tsl/display/BloomNode.js', 'three/addons/tsl/display/TRAANode.js', 'three/addons/tsl/display/DepthOfFieldNode.js', 'preact', 'preact/hooks', '@preact/signals'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 3000, assetsInlineLimit: 0 },
});
