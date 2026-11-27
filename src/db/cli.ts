import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadConfig } from "../shared/config.js";
import { createPool } from "./pool.js";
import { down, status, up } from "./migrate.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../../db/migrations");
const cmd = process.argv[2] ?? "status";
const cfg = loadConfig();
const url = process.env.MIGRATE_URL ?? cfg.DATABASE_URL;
if (cfg.APP_ENV === "production" && process.env.ALLOW_PROD_MIGRATE !== "yes") {
  console.error("اجرای مهاجرت در production نیازمند ALLOW_PROD_MIGRATE=yes است"); process.exit(1);
}
const pool = createPool(url, 2);
try {
  if (cmd === "up") console.log("اعمال‌شده:", (await up(pool, dir)).join(", ") || "(چیزی برای اعمال نبود)");
  else if (cmd === "down") console.log("بازگشت:", (await down(pool, dir)) ?? "(چیزی برای بازگشت نبود)");
  else console.table(await status(pool, dir));
} finally { await pool.end(); }
