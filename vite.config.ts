import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const backendUrl = env.VITE_BACKEND_URL || "http://localhost:4000";

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: `${backendUrl}/api`,
          changeOrigin: true,
          secure: true,
          rewrite: (path) => path.replace(/^\/api/, "")
        }
      }
    }
  };
});
