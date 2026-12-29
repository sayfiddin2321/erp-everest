import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(here, "..");
const sharedConfigPath = path.resolve(desktopDir, "..", "server-config.json");
const sharedIconIco = path.resolve(desktopDir, "..", "shared", "everest-icon.ico");
const sharedIconPng = path.resolve(desktopDir, "..", "shared", "everest-icon.png");

const base = JSON.parse(fs.readFileSync(sharedConfigPath, "utf8"));
const envUrl = (process.env.EVEREST_SERVER_URL || "").trim().replace(/\/+$/, "");

const runtime = {
  serverUrl: envUrl || base.serverUrl.replace(/\/+$/, ""),
  startPath: base.startPath || "/erp/login",
  appName: base.appName || "EVEREST ERP",
};

fs.writeFileSync(path.join(desktopDir, "runtime-config.json"), `${JSON.stringify(runtime, null, 2)}\n`);

const assetsDir = path.join(desktopDir, "assets");
fs.mkdirSync(assetsDir, { recursive: true });
fs.copyFileSync(sharedIconIco, path.join(assetsDir, "icon.ico"));
fs.copyFileSync(sharedIconPng, path.join(assetsDir, "icon.png"));

console.log(`Desktop config tayyor: ${runtime.serverUrl}${runtime.startPath}`);
