import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(here, "..");
const sharedConfigPath = path.resolve(mobileDir, "..", "server-config.json");
const sharedIconPng = path.resolve(mobileDir, "..", "shared", "everest-icon.png");

const base = JSON.parse(fs.readFileSync(sharedConfigPath, "utf8"));
const envUrl = (process.env.EVEREST_SERVER_URL || "").trim().replace(/\/+$/, "");
const serverUrl = envUrl || base.serverUrl.replace(/\/+$/, "");
const startPath = base.startPath || "/erp/login";
const fullUrl = `${serverUrl}${startPath.startsWith("/") ? startPath : `/${startPath}`}`;
const isHttp = serverUrl.startsWith("http://");

// Write Capacitor JSON config directly (no TypeScript build step needed)
const capConfig = {
  appId: base.appId || "uz.everestmebel.erp",
  appName: base.appName || "EVEREST ERP",
  webDir: "www",
  backgroundColor: "#121315",
  server: {
    url: fullUrl,
    cleartext: isHttp,
    androidScheme: isHttp ? "http" : "https",
    errorPath: "index.html",
  },
  android: {
    allowMixedContent: isHttp,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};
fs.writeFileSync(path.join(mobileDir, "capacitor.config.json"), `${JSON.stringify(capConfig, null, 2)}\n`);

// Copy master brand icon for @capacitor/assets (icon + splash)
const assetsDir = path.join(mobileDir, "assets");
fs.mkdirSync(assetsDir, { recursive: true });
fs.copyFileSync(sharedIconPng, path.join(assetsDir, "icon-only.png"));
fs.copyFileSync(sharedIconPng, path.join(assetsDir, "icon-foreground.png"));
fs.copyFileSync(sharedIconPng, path.join(assetsDir, "splash.png"));
fs.copyFileSync(sharedIconPng, path.join(assetsDir, "splash-dark.png"));

// Render offline/fallback page with the single baked server URL
const wwwDir = path.join(mobileDir, "www");
fs.mkdirSync(wwwDir, { recursive: true });
const html = `<!doctype html>
<html lang="uz">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>EVEREST ERP</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: radial-gradient(circle at top, rgba(229,29,42,0.18), transparent 45%), #121315;
      color: #f5f6f8;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 380px;
      background: #1c1e22;
      border: 1px solid #2d3138;
      border-radius: 22px;
      padding: 28px 24px;
      text-align: center;
    }
    .badge {
      display: inline-block;
      padding: 5px 12px;
      border-radius: 999px;
      background: rgba(229,29,42,0.16);
      color: #ff6b75;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    h1 { margin: 14px 0 8px; font-size: 20px; }
    p { margin: 0 0 20px; color: #9aa0aa; font-size: 14px; line-height: 1.5; }
    button {
      width: 100%;
      height: 46px;
      border: 0;
      border-radius: 999px;
      background: #e51d2a;
      color: #fff;
      font-size: 15px;
      font-weight: 700;
    }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">EVEREST MEBEL ERP</span>
    <h1>Server bilan aloqa yo'q</h1>
    <p>Internet ulanishini tekshiring va qayta urinib ko'ring.</p>
    <button onclick="location.href='${fullUrl}'">Qayta ulanish</button>
  </main>
</body>
</html>
`;
fs.writeFileSync(path.join(wwwDir, "index.html"), html);
console.log(`Android APK config tayyor: ${fullUrl}`);
