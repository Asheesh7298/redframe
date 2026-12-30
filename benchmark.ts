import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { lstat, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const samples = Number(process.argv[2] ?? 7);
assert(Number.isInteger(samples) && samples > 0, "Pass a positive number of launches per runtime");
assert(process.env.DISPLAY, "Run the benchmark on an isolated X11 display");
const programs = [
  { name: "Redframe", directory: local("dist/redframe-app"), executable: "redframe", engine: "blood-browser" },
  { name: "Electron", directory: local("dist/electron"), executable: "electron", engine: "electron" },
] as const;

function xdo(...args: string[]) {
  return execFileSync("xdotool", args, { encoding: "utf8", timeout: 5000 }).trim();
}

function frame(window: string): Buffer {
  const dump = execFileSync("xwd", ["-silent", "-id", window], { maxBuffer: 8 << 20, timeout: 5000 });
  const headerLength = dump.readUInt32BE(0);
  const colorEntries = dump.readUInt32BE(76);
  return dump.subarray(headerLength + 12 * colorEntries);
}

async function idlePss(root: number): Promise<number> {
  const children = new Map<number, number[]>();
  for (const entry of await readdir("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    const status = await readFile(`/proc/${entry}/status`, "utf8").catch(() => "");
    const parent = status.match(/^PPid:\s+(\d+)/m);
    if (!parent) continue;
    const pid = Number(entry);
    const ppid = Number(parent[1]);
    const siblings = children.get(ppid) ?? [];
    siblings.push(pid);
    children.set(ppid, siblings);
  }
  const queue = [root];
  let bytes = 0;
  for (const pid of queue) {
    queue.push(...children.get(pid) ?? []);
    const memory = await readFile(`/proc/${pid}/smaps_rollup`, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (pid !== root && (error.code === "ENOENT" || error.code === "ESRCH")) return "";
      throw error;
    });
    const pss = memory.match(/^Pss:\s+(\d+) kB/m);
    if (pss) bytes += Number(pss[1]) * 1024;
    else assert.equal(memory, "", `No PSS available for PID ${pid}`);
  }
  return bytes;
}

async function packageBytes(path: string): Promise<number> {
  const info = await lstat(path);
  if (!info.isDirectory()) return info.size;
  const entries = await readdir(path);
  const sizes = await Promise.all(entries.map((entry) => packageBytes(join(path, entry))));
  return sizes.reduce((total, size) => total + size, 0);
}

function waitUntilReady(child: ChildProcess) {
  return new Promise<void>((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => finish(new Error(`Launch timed out\n${stderr}`)), 10_000);
    const exit = (code: number | null) => finish(new Error(`App exited before readiness (${code})\n${stderr}`));
    function finish(error?: Error) {
      clearTimeout(timer);
      child.off("exit", exit);
      child.off("error", finish);
      child.stdout?.off("data", output);
      child.stderr?.off("data", diagnostics);
      if (error) reject(error);
      else resolve();
    }
    function output(chunk: Buffer) {
      stdout += chunk.toString();
      if (stdout.includes("REDFRAME_READY\n")) finish();
    }
    function diagnostics(chunk: Buffer) {
      stderr = (stderr + chunk.toString()).slice(-8192);
    }
    child.stdout?.on("data", output);
    child.stderr?.on("data", diagnostics);
    child.once("exit", exit);
    child.once("error", finish);
  });
}

async function measure(program: typeof programs[number]) {
  const profile = await mkdtemp(join(tmpdir(), "redframe-bench-"));
  const env: NodeJS.ProcessEnv = { ...process.env, REDFRAME_BENCH_PROFILE: profile };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.WAYLAND_DISPLAY;
  const flags = program.name === "Electron" ? ["--ozone-platform=x11"] : [];
  const start = performance.now();
  const child = spawn(join(program.directory, program.executable), flags, {
    detached: true,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await waitUntilReady(child);
    const startupMs = performance.now() - start;
    assert(child.pid);
    const id = xdo("search", "--sync", "--onlyvisible", "--pid", String(child.pid)).split("\n")[0];
    assert(id, `${program.name}: no X11 window found`);
    assert.equal(xdo("getwindowname", id), "Ledger");
    await sleep(1000);
    const pssBytes = await idlePss(child.pid);

    const initial = frame(id);
    const desktopTitle = async (period: "Month" | "Week", x: number) => {
      xdo("mousemove", "--window", id, String(x), "127", "click", "1");
      for (let attempt = 0; attempt < 30; ++attempt) {
        if (xdo("getwindowname", id) === `Ledger | ${period}`) return;
        await sleep(30);
      }
      throw new Error(`${program.name}: ${period} did not reach the native title bridge`);
    };
    await desktopTitle("Month", 878);
    await sleep(60);
    assert(!frame(id).equals(initial), `${program.name}: dashboard pixels did not change after clicking Month`);
    await desktopTitle("Week", 811);
    await sleep(60);
    assert(frame(id).equals(initial), `${program.name}: dashboard pixels did not return to Week`);

    const closed = once(child, "exit", { signal: AbortSignal.timeout(3000) });
    xdo("windowfocus", id, "key", "Escape");
    const result = await closed;
    assert.deepEqual(result, [0, null], `${program.name}: expected a clean exit`);
    return { startupMs, pssBytes };
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try { process.kill(-child.pid, "SIGKILL"); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
    await rm(profile, { recursive: true, force: true });
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const high = sorted[middle];
  assert(high !== undefined, "No samples");
  return (high + (sorted.length % 2 ? high : sorted[middle - 1]!)) / 2;
}

type Measurement = Awaited<ReturnType<typeof measure>>;
const runs: [Measurement[], Measurement[]] = [[], []];
for (let i = 0; i < samples; ++i) {
  for (const index of i % 2 ? [1, 0] as const : [0, 1] as const) {
    const measurement = await measure(programs[index]);
    runs[index].push(measurement);
    process.stderr.write(`${programs[index].name} ${i + 1}/${samples}\n`);
  }
}

console.log(JSON.stringify(await Promise.all(programs.map(async (program, index) => ({
  runtime: program.name,
  packageBytes: await packageBytes(program.directory),
  executableBytes: (await stat(join(program.directory, program.executable))).size,
  rendererBytes: program.engine === program.executable ? null : (await stat(join(program.directory, program.engine))).size,
  medianIdlePssBytes: median(runs[index]!.map((sample) => sample.pssBytes)),
  medianColdLaunchMs: median(runs[index]!.map((sample) => sample.startupMs)),
  runs: runs[index],
}))), null, 2));
