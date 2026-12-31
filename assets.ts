import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { appEnvironment } from "./test-environment.ts";
import { xdo } from "./x11-test.ts";

const runtime = resolve(process.argv[2] ?? "dist/runtime", "redframe");
const fixture = join(import.meta.dirname, "tests/assets");
const scratch = await mkdtemp(join(tmpdir(), "redframe-assets-"));
const env = appEnvironment(scratch);
const source = join(scratch, "source");
const destination = join(scratch, "extract here");
const app = join(destination, "package");

async function prepare() {
  const assets = join(source, "assets");
  await mkdir(assets, { recursive: true });
  await cp(join(fixture, "index.html"), join(source, "index.html"));
  await cp(join(fixture, "main.css"), join(assets, "main.css"));
  for (const name of ["main", "label"]) {
    const script = await readFile(join(fixture, name + ".ts"), "utf8");
    await writeFile(join(assets, name + ".js"), stripTypeScriptTypes(script));
  }
  await writeFile(join(assets, "sample image.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8"/></svg>');
  const font = process.env.TEST_FONT ?? "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
  await cp(font, join(assets, "sample.ttf"));
  await writeFile(join(scratch, "private.txt"), "Outside asset root");
  await symlink("../private.txt", join(source, "outside.txt"));
  await check(runtime, ["dev", source]);
  await rm(join(source, "outside.txt"));
  execFileSync(runtime, ["build", source, join(scratch, "package")], { env, cwd: scratch, timeout: 10000 });
  execFileSync("tar", ["-czf", "package.tar.gz", "package"], { cwd: scratch });
  await mkdir(destination);
  execFileSync("tar", ["-xzf", "package.tar.gz", "-C", destination], { cwd: scratch });
  assert.deepEqual(await readFile(join(app, "app/index.html")), await readFile(join(source, "index.html")));
  await rm(source, { recursive: true });
  await rm(join(scratch, "package"), { recursive: true });
  await writeFile(join(app, "private.txt"), "Outside asset root");
  await symlink("../private.txt", join(app, "app/outside.txt"));
}

async function check(program: string, args: string[]) {
  const child = spawn(program, args, { env, cwd: scratch, stdio: ["ignore", "ignore", "pipe"] });
  let diagnostics = "";
  child.stderr.on("data", data => { diagnostics += data; });
  try {
    assert(child.pid);
    const id = xdo("search", "--onlyvisible", "--sync", "--pid", String(child.pid)).split("\n")[0];
    assert(id);
    xdo("windowfocus", id);
    await sleep(600);
    for (let retry = 0; retry < 10; ++retry) {
      xdo("mousemove", "--window", id, "70", "30", "click", "1");
      if (xdo("getwindowname", id) === "Assets passed") break;
      await sleep(150);
    }
    assert.equal(xdo("getwindowname", id), "Assets passed", diagnostics);
    assert.match(diagnostics, /unavailable packaged asset .*missing\.txt/);
    const exited = once(child, "exit", { signal: AbortSignal.timeout(3000) });
    xdo("key", "Escape");
    assert.deepEqual(await exited, [0, null]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}

try {
  await prepare();
  await check(join(app, "redframe"), []);
  console.log("Dev and extracted package passed asset, policy and path checks");
} finally {
  await rm(scratch, { recursive: true, force: true });
}
