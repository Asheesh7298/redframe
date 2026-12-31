import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

function xdo(...args: string[]) {
  return execFileSync("xdotool", args, { encoding: "utf8", timeout: 5000 }).trim();
}

async function expectTitle(id: string, expected: string) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (xdo("getwindowname", id) === expected) return;
    await sleep(30);
  }
  assert.equal(xdo("getwindowname", id), expected);
}

async function expectRepaint(id: string, width: number, height: number) {
  // Read the button's green corner before any further input can trigger a paint.
  for (let attempt = 0; attempt < 30; attempt++) {
    const image: Buffer = execFileSync("xwd", ["-silent", "-id", id], {
      maxBuffer: 12 << 20, timeout: 5000,
    });
    const start = image.readUInt32BE(0) + image.readUInt32BE(76) * 12;
    const offset = start + (height - 10) * image.readUInt32BE(48) + (width - 10) * 4;
    if ((image.readUInt32LE(offset) & 0xffffff) === 0x008866) return;
    await sleep(30);
  }
  assert.fail(`Missing button after resize to ${width}x${height}`);
}

async function exercise(executable: string) {
  const child = spawn(executable, [], { detached: true, stdio: "inherit" });
  try {
    const pid = child.pid;
    assert(pid);
    const id = xdo("search", "--sync", "--onlyvisible", "--pid", String(pid)).split("\n")[0];
    assert(id);
    const renderer = readFileSync(`/proc/${pid}/task/${pid}/children`, "utf8").trim();
    assert.match(renderer, /^\d+$/);
    xdo("windowfocus", id, "mousemove", "--window", id, "40", "20", "click", "1");
    const keys = async (expected: string, ...sequence: string[]) => {
      xdo("key", ...sequence);
      await expectTitle(id, expected);
    };
    await keys("editor:Abc:", "shift+a", "b", "c");
    await keys("editor:Ac:", "Left", "BackSpace");
    await keys("editor:A:", "Delete");
    await keys("editor:A|b:", "Return", "b");
    await keys("search:A|b:x", "Tab", "x");
    await keys("editor:A|b:x", "shift+Tab");
    await keys("editor:z:x", "ctrl+a", "z");
    await keys("search:z:xy", "ctrl+k", "y");

    for (const [width, height] of [[640, 480], [1920, 1080], [960, 600]] as const) {
      xdo("windowsize", "--sync", id, String(width), String(height));
      await expectRepaint(id, width, height);
      xdo("mousemove", "--window", id, String(width - 50), String(height - 40), "click", "1");
      await expectTitle(id, `${width}x${height}`);
    }
    const closed = once(child, "exit", { signal: AbortSignal.timeout(5000) });
    xdo("windowclose", id);
    assert.deepEqual(await closed, [0, null]);
    assert(!existsSync(`/proc/${renderer}`), "Renderer survived window close");
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) child.kill();
  }
}

const scratch = mkdtempSync(join(tmpdir(), "redframe-desktop-"));
try {
  const app = join(scratch, "app");
  execFileSync("dist/runtime/redframe", ["build", "tests/desktop", app], { timeout: 10000 });
  await exercise(join(app, "redframe"));
  console.log("Desktop keyboard, focus, resize and shutdown checks passed");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
