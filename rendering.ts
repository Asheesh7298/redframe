import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const runtime = local("dist/runtime/redframe");
const fixture = local("tests/rendering");
const scratch = mkdtempSync(join(tmpdir(), "redframe-input-"));
const probe = join(scratch, "x11");
const app = join(scratch, "app");
const text = "abcdefghijklmnopqrstuvwxyz";

function xdo(...args: string[]) {
  return execFileSync("xdotool", args, { encoding: "utf8", timeout: 5000 }).trim();
}

function measure(id: string, rate: number, keys: string, previousRow: number) {
  const typing = keys === text;
  const step = keys[0] === "-" ? -1 : 1;
  const log = execFileSync(probe, [id, String(rate), keys], { encoding: "utf8", timeout: 10000 });
  const sent: number[] = [];
  const latencies: number[] = [];
  let previous = 0;
  let visibleUpdates = 0;
  let updatesDuringInput = 0;
  for (const line of log.trim().split("\n")) {
    const [kind, timestamp, first, second] = line.split(" ");
    const time = Number(timestamp);
    if (kind === "send") {
      sent.push(time);
      continue;
    }
    const counter = Number(first);
    const stripe = Number(second);
    assert.equal(counter & 0xff00ff, 0x14008c, `Incorrect text or counter at ${time} ms: ${line}`);
    assert.equal(stripe & 0xffff, 0x5a8c, `Missing row stripe at ${time} ms: ${line}`);
    const length = (counter >> 8) & 255;
    const row = stripe >> 16;
    if (typing) assert.equal(row, previousRow);
    else assert.equal(length, text.length);
    const progress = typing ? length : (row - previousRow) * step;
    if (!sent.length) {
      assert(progress === 0, "Incorrect starting state");
      continue;
    }
    assert(progress > previous && progress <= sent.length, `Unexpected position: ${line}`);
    visibleUpdates++;
    if (sent.length < keys.length) updatesDuringInput++;
    // A newer visible state also confirms every earlier input in the same batch.
    while (previous < progress) {
      latencies.push(time - sent[previous]!);
      previous++;
    }
  }
  assert.equal(sent.length, keys.length);
  assert.equal(previous, keys.length, `Only ${previous}/${keys.length} inputs reached the window at ${rate} Hz`);
  assert(updatesDuringInput > 0, "The window stayed stale throughout input");
  const sorted = [...latencies].sort((a, b) => a - b);
  const round = (ms: number) => Number(ms.toFixed(2));
  const percentile = (fraction: number) => round(sorted[Math.ceil(fraction * sorted.length) - 1]!);
  return {
    rate, inputs: sent.length, visibleUpdates, updatesDuringInput,
    overInterval: latencies.filter(ms => ms > 1000 / rate).length,
    p50Ms: percentile(0.50), p95Ms: percentile(0.95), maxMs: percentile(1),
    elapsedInputMs: round(sent.at(-1)! - sent[0]!),
  };
}

async function exercise() {
  const child = spawn(join(app, "redframe"), {
    stdio: ["ignore", "ignore", "inherit"],
    detached: true,
  });
  try {
    assert(child.pid);
    const id = xdo("search", "--onlyvisible", "--sync", "--pid", String(child.pid)).split("\n")[0];
    assert(id);
    xdo("windowfocus", id, "mousemove", "--window", id, "130", "30", "click", "1");
    const typing = measure(id, 10, text, 0);
    const scrollDown = measure(id, 30, "+".repeat(60), 0);
    const scrollUp = measure(id, 60, "-".repeat(60), 60);
    const closed = once(child, "exit", { signal: AbortSignal.timeout(3000) });
    xdo("windowfocus", id, "key", "Escape");
    assert.deepEqual(await closed, [0, null]);
    console.log(JSON.stringify({ typing, scrollDown, scrollUp }, null, 2));
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try { process.kill(-child.pid, "SIGKILL"); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
  }
}

try {
  execFileSync(process.env.CC ?? "cc", [local("tests/rendering/x11.c"), "-o", probe, "-lX11"], { stdio: "inherit" });
  execFileSync(runtime, ["build", fixture, app], { timeout: 10000 });
  await exercise();
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
