import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expectTitle, xdo } from "./x11-test.ts";
import { appEnvironment } from "./test-environment.ts";

const app = resolve(process.argv[2] ?? "dist/notes");
const scratch = mkdtempSync(join(tmpdir(), "redframe notes-"));
const env = appEnvironment(scratch);
const storage = join(scratch, "redframe-notes", "blood-storage.json");

async function launch(initial: string, exercise: (id: string) => Promise<void>) {
  const child = spawn(join(app, "notes"), [], {
    cwd: scratch, env: { ...env, XDG_DATA_HOME: scratch }, stdio: "inherit",
  });
  try {
    assert(child.pid);
    const id = xdo("search", "--sync", "--onlyvisible", "--pid", String(child.pid));
    xdo("windowfocus", id);
    await expectTitle(id, initial + " - Notes");
    await exercise(id);
    const closed = once(child, "exit", { signal: AbortSignal.timeout(5000) });
    xdo("windowclose", id);
    assert.deepEqual(await closed, [0, null]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}

function click(id: string, x: number, y: number) {
  xdo("mousemove", "--window", id, String(x), String(y), "click", "1");
}

try {
  const invalid = spawnSync(join(app, "runtime/redframe"), [], {
    env: { ...env, REDFRAME_PROFILE: "relative" }, encoding: "utf8", timeout: 5000,
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /REDFRAME_PROFILE/);

  await launch("No notes", async id => {
    click(id, 220, 40);
    xdo("key", "p", "l", "a", "n", "Tab", "x", "Return", "r", "e", "d");
    await expectTitle(id, "plan - Notes");
    xdo("key", "ctrl+n", "t", "w", "o");
    await expectTitle(id, "two - Notes");
  });
  await launch("two", async id => {
    xdo("key", "ctrl+k", "shift+r", "e", "d");
    await expectTitle(id, "1 results - Notes");
    click(id, 80, 205);
    await expectTitle(id, "plan - Notes");
    click(id, 360, 110);
    xdo("key", "End", "s");
    await expectTitle(id, "plans - Notes");
    click(id, 884, 42);
    await expectTitle(id, "plans - Notes");
    click(id, 884, 42);
    await expectTitle(id, "two - Notes");
  });
  await launch("two", async id => {
    xdo("key", "ctrl+k", "r", "e", "d");
    await expectTitle(id, "0 results - Notes");
  });
  // Break only the demo's value, keeping the renderer's storage envelope valid.
  const profile = JSON.parse(readFileSync(storage, "utf8"));
  profile.storage[0][1]["notes.v1"] = "{";
  writeFileSync(storage, JSON.stringify(profile));
  await launch("Cannot read notes", async id => {
    xdo("key", "ctrl+n", "x");
    await expectTitle(id, "Cannot read notes - Notes");
  });
  assert.equal(JSON.parse(readFileSync(storage, "utf8")).storage[0][1]["notes.v1"], "{");
  console.log("Packaged Notes editing, search, deletion, restart and damaged data checks passed");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
