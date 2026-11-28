import type { NextConfig } from "next";
const config: NextConfig = {
  reactStrictMode: true,
  distDir: process.env.NEXT_DIST_DIR ?? ".next", // فقط برای آزمون robots که دو ساخت جدا با پرچم متفاوت می‌خواهد
  poweredByHeader: false,
  // شناسهٔ فروشندهٔ پلتفرم از khanehara به own تغییر کرد؛ نشانی قدیمی ثابت می‌ماند
  // همهٔ /api/* به سرور Fastify می‌رود تا کوکی نشست و Origin هم‌مبدأ بماند
  // حالت نمایشی (NEXT_PUBLIC_DEMO_CATALOG=1): /api/* به API نمایشی داخلی می‌رود، نه سرور واقعی
  async rewrites() { if (process.env.NEXT_PUBLIC_DEMO_CATALOG === "1") return [{ source: "/api/:path*", destination: "/demo-api/:path*" }]; return [{ source: "/api/:path*", destination: `${process.env.API_ORIGIN ?? `http://127.0.0.1:${process.env.API_PORT ?? "4000"}`}/api/:path*` }]; },
  async redirects() { return [{ source: "/s/khanehara", destination: "/s/own", permanent: true }]; },
};
export default config;
