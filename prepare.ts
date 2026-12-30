import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmod, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { stripTypeScriptTypes } from "node:module";

const project = fileURLToPath(new URL("./", import.meta.url));
const local = (...parts: string[]) => join(project, ...parts);
const browserRelease = "v0.1.13";
const browserDigest = "9ea35971e51934b295c6e6e6606f6ca60de7f0338057a55712b70b9045dd4727";
const release = `https://github.com/context-dot-dev/blood-browser/releases/download/${browserRelease}`;

function run(program: string, ...args: string[]) {
  execFileSync(program, args, { cwd: project, stdio: "inherit" });
}

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function prepareRenderer() {
  const archive = await download(`${release}/blood-browser-linux-x64.gz`);
  if (createHash("sha256").update(archive).digest("hex") !== browserDigest) {
    throw new Error("Blood Browser archive failed SHA-256 verification");
  }
  const renderer = local("dist/runtime/blood-browser");
  await writeFile(renderer, gunzipSync(archive));
  await chmod(renderer, 0o755);
  const license = `https://raw.githubusercontent.com/context-dot-dev/blood-browser/${browserRelease}/LICENSE`;
  await writeFile(local("dist/runtime/BLOOD-BROWSER-LICENSE"), await download(license));
  await writeFile(local("dist/runtime/BLOOD-BROWSER-NOTICES"), await download(`${release}/NOTICES.txt`));
  const bloodSource = "https://raw.githubusercontent.com/anomalyco/blood/v0.0.28";
  for (const notice of ["LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"]) {
    await writeFile(local(`dist/runtime/BLOOD-${notice}`), await download(`${bloodSource}/${notice}`));
  }
  await cp(local("LICENSE"), local("dist/runtime/REDFRAME-LICENSE"));
}

async function compileElectron(file: string, target: string) {
  const source = await readFile(local(file), "utf8");
  await writeFile(local("dist/electron/resources/app", target), stripTypeScriptTypes(source));
}

if (process.platform !== "linux" || process.arch !== "x64") {
  throw new Error("This prototype packages Linux x86-64 only");
}
const blood = process.env.BLOOD ?? "blood";
const version = execFileSync(blood, ["--version"], { encoding: "utf8" });
if (!/^blood 0\.0\.28\b/.test(version)) throw new Error(`Expected Blood 0.0.28, got ${version.trim()}`);
await mkdir(local("dist/runtime"), { recursive: true });
run(local("node_modules/.bin/vite"), "build");
await cp(local("index.html"), local("dist/web/index.html"));
await cp(local("dashboard.css"), local("dist/web/dashboard.css"));
for (const name of ["react", "react-dom"]) {
  await cp(local("node_modules", name, "LICENSE"), local(`dist/web/${name}-LICENSE`));
}
await prepareRenderer();
run(blood, "build", "--release", "-o", "dist/runtime/redframe");

if (process.argv.includes("--with-electron")) {
  run(process.execPath, local("node_modules/electron/install.js"));
  await rm(local("dist/electron"), { recursive: true, force: true });
  await cp(local("node_modules/electron/dist"), local("dist/electron"), { recursive: true });
  await mkdir(local("dist/electron/resources/app"), { recursive: true });
  await cp(local("dist/web"), local("dist/electron/resources/app/web"), { recursive: true });
  await writeFile(local("dist/electron/resources/app/package.json"), JSON.stringify({
    name: "ledger-dashboard", version: "0.0.1", main: "main.mjs",
  }));
  await compileElectron("electron-main.ts", "main.mjs");
  await compileElectron("electron-preload.ts", "preload.cjs");
}
