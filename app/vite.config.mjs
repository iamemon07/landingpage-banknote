// Builds into the plugin: ../assets/app.js and ../assets/app.css (fixed names; page.php adds a version query).
// Files in public/ (fonts, images) are copied to ../assets as they are.
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "../assets",
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: {
      // build from the script, not index.html (that file is only for local preview)
      input: "src/main.tsx",
      output: {
        entryFileNames: "app.js",
        chunkFileNames: "app-[name].js",
        assetFileNames: (a) => (a.names?.[0]?.endsWith(".css") ? "app.css" : "[name][extname]"),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    cors: true,
    // so a WordPress page using RLBN_DEV_SERVER loads modules and assets from Vite
    origin: "http://localhost:5173",
  },
})
