import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, process.cwd(), "FORMA_API").FORMA_API;
  const options = {
    port: 8765,
    strictPort: true,
    proxy: api ? { "/api": { target: api, changeOrigin: false } } : undefined,
  };
  return {
    resolve: { tsconfigPaths: true },
    server: options,
    preview: options,
  };
});
