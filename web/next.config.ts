import path from "node:path";
import type { NextConfig } from "next";
const config: NextConfig = {
  reactStrictMode: true,
  distDir: process.env.NEXT_DIST_DIR ?? ".next", // فقط برای آزمون robots که دو ساخت جدا با پرچم متفاوت می‌خواهد
  poweredByHeader: false,
  // شناسهٔ فروشندهٔ پلتفرم از khanehara به own تغییر کرد؛ نشانی قدیمی ثابت می‌ماند
  // همهٔ /api/* به سرور Fastify می‌رود تا کوکی نشست و Origin هم‌مبدأ بماند
  // حالت نمایشی (NEXT_PUBLIC_DEMO_CATALOG=1): /api/* به API نمایشی داخلی می‌رود، نه سرور واقعی
  // route.embedded.ts فقط وقتی EMBEDDED_API=1 به‌عنوان route شناخته می‌شود؛ ساخت عادی (Turbopack/دمو) آن را نمی‌بیند
  pageExtensions: process.env.EMBEDDED_API === "1" ? ["embedded.ts", "tsx", "ts"] : ["tsx", "ts"],
  // کد API (ریشهٔ مخزن) با پسوند .js به فایل .ts اشاره می‌کند؛ برای ساخت ورودی هم‌مبدأ لازم است
  turbopack: { resolveExtensions: [".tsx", ".ts", ".jsx", ".js", ".mjs", ".json"], resolveAlias: { "@embedded-app": "./src/lib/embedded-app.stub.ts" } },
  webpack(c) { c.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] }; c.resolve.alias = { ...(c.resolve.alias ?? {}), "@embedded-app": path.join(process.cwd(), process.env.EMBEDDED_API === "1" ? "src/lib/embedded-app.real.ts" : "src/lib/embedded-app.stub.ts") }; return c; },
  serverExternalPackages: ["fastify", "mysql2", "pino", "@vercel/blob"],
  async rewrites() { if (process.env.NEXT_PUBLIC_DEMO_CATALOG === "1") return [{ source: "/api/:path*", destination: "/demo-api/:path*" }]; if (process.env.EMBEDDED_API === "1") return [{ source: "/api/:path*", destination: "/embedded-api/:path*" }];
    return [{ source: "/api/:path*", destination: `${process.env.API_ORIGIN ?? `http://127.0.0.1:${process.env.API_PORT ?? "4000"}`}/api/:path*` }]; },
  async redirects() { return [{ source: "/s/khanehara", destination: "/s/own", permanent: true }]; },
};
export default config;
