// Lokal ishlab chiqish uchun haqiqiy PostgreSQL (Docker shart emas).
// Ma'lumotlar .devdb/ ichida saqlanadi. To'xtatish: Ctrl+C.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const databaseDir = join(root, ".devdb");
const port = Number(process.env.DEV_DB_PORT ?? 5433);

const pg = new EmbeddedPostgres({
  databaseDir,
  port,
  user: "everest",
  password: "everest",
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  postgresFlags: ["-c", "listen_addresses=127.0.0.1"],
});

const isNew = !existsSync(join(databaseDir, "PG_VERSION"));
if (isNew) await pg.initialise();
await pg.start();
if (isNew) await pg.createDatabase("everest");
console.log(`PostgreSQL tayyor: 127.0.0.1:${port}`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
