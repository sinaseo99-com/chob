import { z } from "zod";

const Env = z.object({
  APP_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  DATABASE_URL: z.string().default("postgres://postgres@127.0.0.1:54329/homee_dev"),
  TEST_DATABASE_URL: z.string().default("postgres://postgres@127.0.0.1:54329/homee_test"),
  API_PORT: z.coerce.number().int().default(4000),
  PAYMENT_ADAPTER: z.string().default("sandbox"),
  SMS_ADAPTER: z.string().default("sandbox"),
});
export type AppConfig = z.infer<typeof Env>;

/** OPS-01: کلید/آداپتر آزمایشی هرگز با تولید اشتباه نشود. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const c = Env.parse(env);
  if (c.APP_ENV === "production") {
    const bad = [c.PAYMENT_ADAPTER, c.SMS_ADAPTER].filter((a) => a === "sandbox");
    if (bad.length) throw new Error("در محیط production آداپتر sandbox مجاز نیست");
    if (/127\.0\.0\.1|localhost/.test(c.DATABASE_URL)) throw new Error("در محیط production نشانی پایگاه داده محلی مجاز نیست");
  }
  return c;
}
