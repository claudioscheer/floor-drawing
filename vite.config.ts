import { defineConfig } from "vite";
export default defineConfig({
  resolve: { tsconfigPaths: true },
  server: { port: 8765, strictPort: true },
  preview: { port: 8765, strictPort: true },
});
