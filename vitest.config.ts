import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts", "spikes/**/test/**/*.test.ts"],
    // آزمون‌های پایگاه داده روی یک سرور مشترک اجرا می‌شوند؛ فایل‌ها پشت‌سرهم اجرا شوند.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
