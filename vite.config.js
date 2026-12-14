import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";

const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

const UNUSED_GPU_ASSETS = /^(kwvk-naga|virgl)-.*\.(wasm|mjs)$/;

function stripUnusedGpuAssets() {
  let outDir = "dist";
  return {
    name: "strip-unused-gpu-assets",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const assetsDir = path.join(outDir, "assets");
      if (!fs.existsSync(assetsDir)) return;
      for (const name of fs.readdirSync(assetsDir)) {
        if (UNUSED_GPU_ASSETS.test(name)) {
          fs.rmSync(path.join(assetsDir, name), { force: true });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [stripUnusedGpuAssets()],
  server: {
    headers: isolationHeaders,
  },
  preview: {
    headers: isolationHeaders,
  },
  optimizeDeps: {
    exclude: ["unkernel", "ghostty-web"],
  },
});
