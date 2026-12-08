import { defineConfig } from "vite";

// Game on 3946 (pinned in checker/config.py). The bare checker page is a static
// page under public/test and is served at /test/.
// /test and /test/ open the bare checker page.
const testRoute = {
  name: "test-route",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url === "/test" || req.url === "/test/") req.url = "/test/index.html";
      next();
    });
  },
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url === "/test" || req.url === "/test/") req.url = "/test/index.html";
      next();
    });
  },
};

export default defineConfig({
  appType: "mpa",
  plugins: [testRoute],
  server: { port: 3946, strictPort: true, host: "127.0.0.1", fs: { allow: [".."] } },
  preview: { port: 3946, strictPort: true, host: "127.0.0.1" },
  build: { chunkSizeWarningLimit: 2000 },
});
