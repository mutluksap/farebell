import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  // Not for builds: loadEnv would also take NODE_ENV from .env and build the development version.
  const env = command === "serve" ? loadEnv(mode, fileURLToPath(new URL("../..", import.meta.url)), "GOOGLE_CLIENT_") : process.env;
  return {
    plugins: [react()],
    // Only whether the values are there. Adding them later needs a new build.
    define: { __GOOGLE_SIGN_IN__: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) },
    server: {
      proxy: { "/api": "http://localhost:3000" },
    },
  };
});
