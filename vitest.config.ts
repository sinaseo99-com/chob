import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./web/src", import.meta.url)), "@embedded-app": fileURLToPath(new URL("./web/src/lib/embedded-app.stub.ts", import.meta.url)), "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)) } },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts", "spikes/**/test/**/*.test.ts"],
    // آزمون‌های پایگاه داده روی یک سرور مشترک اجرا می‌شوند؛ فایل‌ها پشت‌سرهم اجرا شوند.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
